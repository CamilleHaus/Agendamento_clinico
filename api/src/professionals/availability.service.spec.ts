import { BadRequestException, HttpException, NotFoundException } from '@nestjs/common';
import { Availability, AvailabilityQuery, AvailabilityService } from './availability.service.js';
import { ProfessionalsService } from './professionals.service.js';
import { AppointmentsService } from '../appointments/appointments.service.js';
import { PatientsService } from '../patients/patients.service.js';
import { ScheduleBlocksStore } from '../blocks/blocks.store.js';
import { clinicDayStart, parseHHMM } from '../appointments/clinic-time.js';

// Seed anchored on Monday 16/11/2026 (vitest.config.ts). "Now" is Friday 13/11/2026 09:00 in Brasília.
//   pro-1 Profissional Teste A  08:00-17:00 BRT, 30 min, Monday to Saturday
//   pro-2 Profissional Teste B  09:00-15:00 BRT, 20 min, Monday to Friday
//   pro-3 Profissional Teste C  13:00-19:00 BRT, 40 min, Monday to Friday
//   16/11 pro-1: apt-1 08:00, apt-11 09:00, apt-12 10:30 (scheduled), apt-13 14:00 (cancelled)
//   19/11 pro-1: apt-30 09:30 (pat-11), apt-31 14:30 | pro-2: apt-32 09:40
//   20/11 pro-2: apt-38 12:00 | pat-20 with pro-3: apt-39 14:20-15:00
//   Blocks: whole clinic on 07/12 ("Feriado (exemplo)"), pro-2 from 14/12 to 18/12 ("Férias (exemplo)").
// 23/11 and 24/11/2026 (Monday and Tuesday) have no seed appointments.
const NOW = new Date('2026-11-13T12:00:00.000Z');

interface World {
  patients: PatientsService;
  professionals: ProfessionalsService;
  blocks: ScheduleBlocksStore;
  appointments: AppointmentsService;
  availability: AvailabilityService;
}

/** Fresh in-memory services from the seed, optionally changed by `setup`. */
function world(setup?: (w: World) => void): World {
  const patients = new PatientsService();
  const professionals = new ProfessionalsService();
  const blocks = new ScheduleBlocksStore();
  const appointments = new AppointmentsService(patients, professionals, blocks);
  const availability = new AvailabilityService(professionals, appointments, patients, blocks);
  const w = { patients, professionals, blocks, appointments, availability };
  setup?.(w);
  return w;
}

function addBlock(w: World, professionalId: string | null, startsAt: string, endsAt: string, reason = 'Reunião (exemplo)') {
  w.blocks.items.push({ id: `blk-test-${w.blocks.items.length}`, professionalId, startsAt, endsAt, reason, createdAt: NOW.toISOString() });
}

/** "HH:MM" from `first` to `last`, every `step` minutes. */
function times(first: string, last: string, step: number): string[] {
  const list: string[] = [];
  for (let m = parseHHMM(first); m <= parseHHMM(last); m += step) {
    list.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
  }
  return list;
}

const without = (list: string[], ...removed: string[]) => list.filter((t) => !removed.includes(t));
const timesOf = (a: Availability) => a.slots.map((s) => s.time);

const PRO1_DAY = times('08:00', '16:30', 30);
const PRO2_DAY = times('09:00', '14:40', 20);
const PRO3_DAY = times('13:00', '18:20', 40);

function expectHttpError(fn: () => unknown, type: typeof BadRequestException | typeof NotFoundException, message: string) {
  let error: unknown;
  try {
    fn();
  } catch (e) {
    error = e;
  }
  expect(error).toBeInstanceOf(type);
  expect((error as HttpException).message).toBe(message);
}

describe('AvailabilityService', () => {
  let w: World;
  const find = (professionalId: string, query: AvailabilityQuery) => w.availability.forDay(professionalId, query);

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    w = world();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('grid', () => {
    it('starts at workStart and steps by slotMinutes, each slot ending by workEnd (pro-1, 30 min)', () => {
      const result = find('pro-1', { date: '2026-11-23' });
      expect(result).toMatchObject({ professionalId: 'pro-1', date: '2026-11-23', slotMinutes: 30, durationMinutes: 30, reason: null });
      expect(timesOf(result)).toEqual(PRO1_DAY);
      // startsAt is UTC, time is Brasília.
      expect(result.slots[0]).toEqual({ startsAt: '2026-11-23T11:00:00.000Z', time: '08:00' });
      expect(result.slots.at(-1)).toEqual({ startsAt: '2026-11-23T19:30:00.000Z', time: '16:30' });
    });

    it('uses each professional own hours and slot (pro-2, 20 min; pro-3, 40 min)', () => {
      expect(timesOf(find('pro-2', { date: '2026-11-23' }))).toEqual(PRO2_DAY);
      const pro3 = find('pro-3', { date: '2026-11-23' });
      expect(pro3).toMatchObject({ slotMinutes: 40, durationMinutes: 40 });
      expect(timesOf(pro3)).toEqual(PRO3_DAY); // 18:20 + 40 min ends exactly at 19:00
    });

    it('handles a shift that ends at 24:00, with the last slot already on the next UTC day', () => {
      w = world((x) => Object.assign(x.professionals.findById('pro-3')!, { workStart: '22:00', workEnd: '24:00' }));
      const result = find('pro-3', { date: '2026-11-23' });
      expect(timesOf(result)).toEqual(['22:00', '22:40', '23:20']);
      expect(result.slots.at(-1)!.startsAt).toBe('2026-11-24T02:20:00.000Z');
      expect(timesOf(find('pro-3', { date: '2026-11-23', durationMinutes: '60' }))).toEqual(['22:00', '22:40']);
    });
  });

  describe('appointments', () => {
    it('leaves out the professional’s appointments; cancelled ones free the slot', () => {
      // apt-13 (14:00) is cancelled in the seed.
      expect(timesOf(find('pro-1', { date: '2026-11-16' }))).toEqual(without(PRO1_DAY, '08:00', '09:00', '10:30'));
      expect(timesOf(find('pro-1', { date: '2026-11-19' }))).toEqual(without(PRO1_DAY, '09:30', '14:30'));
    });

    it('frees the slot when an appointment is cancelled', () => {
      w.appointments.cancel('apt-1');
      expect(timesOf(find('pro-1', { date: '2026-11-16' }))).toEqual(without(PRO1_DAY, '09:00', '10:30'));
    });

    it('leaves out every slot that overlaps an appointment off the grid', () => {
      w.appointments.create({ patientId: 'pat-5', professionalId: 'pro-1', startsAt: '2026-11-23T11:15:00.000Z', durationMinutes: 30 }); // 08:15-08:45
      expect(timesOf(find('pro-1', { date: '2026-11-23' }))).toEqual(without(PRO1_DAY, '08:00', '08:30'));
    });

    it('does not count other professionals’ appointments without patientId', () => {
      expect(timesOf(find('pro-2', { date: '2026-11-20' }))).toEqual(without(PRO2_DAY, '12:00'));
    });
  });

  describe('blocks', () => {
    it('leaves out the slots that overlap a partial block; touching slots stay', () => {
      addBlock(w, 'pro-1', '2026-11-23T13:00:00.000Z', '2026-11-23T14:00:00.000Z'); // 10:00-11:00 BRT
      const result = timesOf(find('pro-1', { date: '2026-11-23' }));
      expect(result).toEqual(without(PRO1_DAY, '10:00', '10:30'));
      expect(result).toContain('09:30'); // ends when the block starts
      expect(result).toContain('11:00'); // starts when the block ends
    });

    it('counts whole-clinic blocks for everyone and a professional’s block only for them', () => {
      addBlock(w, null, '2026-11-23T11:00:00.000Z', '2026-11-23T12:00:00.000Z'); // 08:00-09:00 BRT
      addBlock(w, 'pro-2', '2026-11-23T15:00:00.000Z', '2026-11-23T16:00:00.000Z'); // 12:00-13:00 BRT
      expect(timesOf(find('pro-1', { date: '2026-11-23' }))).toEqual(without(PRO1_DAY, '08:00', '08:30'));
      expect(timesOf(find('pro-2', { date: '2026-11-23' }))).toEqual(without(PRO2_DAY, '12:00', '12:20', '12:40'));
    });
  });

  describe('today', () => {
    it('leaves out the slots that already started, including one starting right now', () => {
      expect(timesOf(find('pro-1', { date: '2026-11-13' }))).toEqual(times('09:30', '16:30', 30));
      vi.setSystemTime(new Date('2026-11-13T12:00:01.000Z'));
      expect(timesOf(find('pro-1', { date: '2026-11-13' }))[0]).toBe('09:30');
    });
  });

  describe('reasons for an empty list', () => {
    const reasonOf = (professionalId: string, query: AvailabilityQuery) => {
      const result = find(professionalId, query);
      expect(result.slots).toEqual([]);
      return result.reason;
    };

    it('past_date', () => {
      expect(reasonOf('pro-1', { date: '2026-11-12' })).toEqual({
        code: 'past_date',
        message: 'O dia 12/11/2026 já passou. Escolha hoje ou uma data futura.',
      });
    });

    it('not_working_day, citing the working days', () => {
      expect(reasonOf('pro-2', { date: '2026-11-21' })).toEqual({
        code: 'not_working_day',
        message: 'Profissional Teste B não atende aos sábados. Dias de atendimento: segunda a sexta.',
      });
      expect(timesOf(find('pro-1', { date: '2026-11-21' }))).toEqual(PRO1_DAY); // pro-1 works on Saturdays
    });

    it('shift_too_short', () => {
      w = world((x) => Object.assign(x.professionals.findById('pro-2')!, { workEnd: '11:00' }));
      expect(reasonOf('pro-2', { date: '2026-11-23', durationMinutes: '180' })).toEqual({
        code: 'shift_too_short',
        message: 'O expediente de Profissional Teste B (das 09:00 às 11:00, horário de Brasília) é menor que a duração de 180 minutos.',
      });
    });

    it('day_over', () => {
      vi.setSystemTime(new Date('2026-11-13T19:30:00.000Z')); // 16:30 BRT, the last slot starts now
      expect(reasonOf('pro-1', { date: '2026-11-13' })).toEqual({
        code: 'day_over',
        message: 'Todos os horários de Profissional Teste A hoje já começaram. Escolha outro dia.',
      });
    });

    it('blocked, with the reason and the period of a whole-clinic block', () => {
      expect(reasonOf('pro-1', { date: '2026-12-07' })).toEqual({
        code: 'blocked',
        message: 'A clínica não atende nesse dia: Feriado (exemplo), em 07/12/2026 (dia inteiro).',
      });
    });

    it('blocked, with the professional’s own block', () => {
      expect(reasonOf('pro-2', { date: '2026-12-15' })).toEqual({
        code: 'blocked',
        message: 'Profissional Teste B não atende nesse dia: Férias (exemplo), de 14/12/2026 a 18/12/2026 (dias inteiros).',
      });
      expect(timesOf(find('pro-1', { date: '2026-12-15' }))).toEqual(PRO1_DAY);
    });

    it('blocked lists every block involved', () => {
      addBlock(w, 'pro-3', '2026-11-23T16:00:00.000Z', '2026-11-23T19:00:00.000Z', 'Reunião (exemplo)'); // 13:00-16:00
      addBlock(w, null, '2026-11-23T19:00:00.000Z', '2026-11-23T22:00:00.000Z', 'Dedetização (exemplo)'); // 16:00-19:00
      expect(reasonOf('pro-3', { date: '2026-11-23' })).toEqual({
        code: 'blocked',
        message:
          'Profissional Teste C não atende nesse dia: Reunião (exemplo), em 23/11/2026 das 13:00 às 16:00 (horário de Brasília); ' +
          'Dedetização (exemplo), em 23/11/2026 das 16:00 às 19:00 (horário de Brasília).',
      });
    });

    const bookPro3 = (x: World, day: string, slots: string[]) =>
      slots.forEach((time, i) =>
        x.appointments.create({
          patientId: `pat-${i + 1}`,
          professionalId: 'pro-3',
          startsAt: `${day}T${time}:00-03:00`,
          durationMinutes: 40,
        }),
      );

    it('fully_booked by appointments', () => {
      bookPro3(w, '2026-11-24', PRO3_DAY);
      expect(reasonOf('pro-3', { date: '2026-11-24' })).toEqual({
        code: 'fully_booked',
        message: 'Todos os horários de Profissional Teste C em 24/11/2026 estão ocupados. Escolha outro dia.',
      });
    });

    it('fully_booked by appointments and blocks', () => {
      addBlock(w, 'pro-3', '2026-11-23T16:00:00.000Z', '2026-11-23T19:20:00.000Z'); // 13:00-16:20, covers up to the 15:40 slot
      bookPro3(w, '2026-11-23', ['16:20', '17:00', '17:40', '18:20']);
      expect(reasonOf('pro-3', { date: '2026-11-23' })?.code).toBe('fully_booked');
    });

    it('patient_unavailable: the professional has free slots, but the patient is busy in all of them', () => {
      // Paciente Teste 05 with pro-1 from 09:00 to 15:00, exactly pro-2's shift.
      w.appointments.create({ patientId: 'pat-5', professionalId: 'pro-1', startsAt: '2026-11-23T12:00:00.000Z', durationMinutes: 360 });
      expect(reasonOf('pro-2', { date: '2026-11-23', patientId: 'pat-5' })).toEqual({
        code: 'patient_unavailable',
        message: 'Paciente Teste 05 já tem consulta em todos os horários livres de Profissional Teste B em 23/11/2026. Escolha outro dia.',
      });
      expect(timesOf(find('pro-2', { date: '2026-11-23' }))).toEqual(PRO2_DAY);
    });

    describe('the first reason that applies wins', () => {
      it('past_date before not_working_day', () => {
        expect(reasonOf('pro-2', { date: '2026-11-08' })?.code).toBe('past_date'); // a past Sunday
      });

      it('not_working_day before blocked', () => {
        addBlock(w, null, '2026-11-22T03:00:00.000Z', '2026-11-23T03:00:00.000Z'); // Sunday 22/11
        expect(reasonOf('pro-2', { date: '2026-11-22' })?.code).toBe('not_working_day');
      });

      it('shift_too_short before past slots and blocks', () => {
        w = world((x) => Object.assign(x.professionals.findById('pro-2')!, { workEnd: '10:00' }));
        expect(reasonOf('pro-2', { date: '2026-12-15', durationMinutes: '120' })?.code).toBe('shift_too_short');
      });

      it('day_over before blocked', () => {
        addBlock(w, 'pro-1', '2026-11-13T11:00:00.000Z', '2026-11-13T20:00:00.000Z');
        vi.setSystemTime(new Date('2026-11-13T19:45:00.000Z'));
        expect(reasonOf('pro-1', { date: '2026-11-13' })?.code).toBe('day_over');
      });

      it('blocked when every slot still ahead is blocked, even if earlier ones already started', () => {
        addBlock(w, 'pro-1', '2026-11-13T12:30:00.000Z', '2026-11-13T20:00:00.000Z'); // 09:30-17:00 today
        expect(reasonOf('pro-1', { date: '2026-11-13' })?.code).toBe('blocked');
      });

      it('fully_booked before patient_unavailable', () => {
        bookPro3(w, '2026-11-24', PRO3_DAY);
        expect(reasonOf('pro-3', { date: '2026-11-24', patientId: 'pat-1' })?.code).toBe('fully_booked');
      });
    });
  });

  describe('parameters', () => {
    describe('durationMinutes', () => {
      it('defaults to the professional’s slotMinutes', () => {
        expect(find('pro-2', { date: '2026-11-23' }).durationMinutes).toBe(20);
      });

      it('keeps the slotMinutes grid and only changes how long each slot lasts', () => {
        const hour = find('pro-1', { date: '2026-11-23', durationMinutes: '60' });
        expect(hour).toMatchObject({ slotMinutes: 30, durationMinutes: 60 });
        expect(timesOf(hour)).toEqual(times('08:00', '16:00', 30));
        // 08:30-09:30 overlaps apt-11 (09:00) on 16/11, 08:00-09:00 overlaps apt-1.
        expect(timesOf(find('pro-1', { date: '2026-11-16', durationMinutes: '60' }))).not.toContain('08:30');
      });

      it('accepts the limits 5 and 240', () => {
        expect(timesOf(find('pro-1', { date: '2026-11-23', durationMinutes: '5' }))).toEqual(PRO1_DAY);
        expect(timesOf(find('pro-1', { date: '2026-11-23', durationMinutes: '240' }))).toEqual(times('08:00', '13:00', 30));
      });

      it.each([['7'], ['0'], ['245'], ['30.5'], [''], ['-30'], ['abc'], [['30', '30']]])('rejects %j with 400', (durationMinutes) => {
        expectHttpError(
          () => find('pro-1', { date: '2026-11-23', durationMinutes }),
          BadRequestException,
          'A duração (durationMinutes) deve ser um número inteiro de 5 a 240 minutos, múltiplo de 5.',
        );
      });
    });

    describe('patientId', () => {
      it('leaves out the slots where the patient has an appointment with any professional', () => {
        // pat-20 has apt-39 with pro-3 from 14:20 to 15:00; pro-2 itself has apt-38 at 12:00.
        expect(timesOf(find('pro-2', { date: '2026-11-20', patientId: 'pat-20' }))).toEqual(
          without(PRO2_DAY, '12:00', '14:20', '14:40'),
        );
      });

      it.each([['pat-999'], [''], [['pat-1', 'pat-1']]])('rejects %j with 400', (patientId) => {
        expectHttpError(() => find('pro-1', { date: '2026-11-23', patientId }), BadRequestException, 'Paciente não encontrado.');
      });
    });

    describe('excludeAppointmentId', () => {
      it('shows the slot of the excluded appointment as free', () => {
        expect(timesOf(find('pro-1', { date: '2026-11-19', excludeAppointmentId: 'apt-30' }))).toEqual(without(PRO1_DAY, '14:30'));
      });

      it('ignores the excluded appointment in the patient conflicts as well', () => {
        // pat-11 has apt-30 with pro-1 from 09:30 to 10:00; pro-2 has apt-32 at 09:40 and apt-33 at 14:20.
        const query = { date: '2026-11-19', patientId: 'pat-11' };
        expect(timesOf(find('pro-2', query))).toEqual(without(PRO2_DAY, '09:20', '09:40', '14:20'));
        expect(timesOf(find('pro-2', { ...query, excludeAppointmentId: 'apt-30' }))).toEqual(without(PRO2_DAY, '09:40', '14:20'));
      });

      it.each([['apt-999'], [''], [['apt-1', 'apt-1']]])('rejects %j with 404', (excludeAppointmentId) => {
        expectHttpError(
          () => find('pro-1', { date: '2026-11-23', excludeAppointmentId }),
          NotFoundException,
          'Consulta não encontrada.',
        );
      });
    });

    describe('date', () => {
      it.each([[undefined], ['']])('rejects a missing date (%j) with 400', (date) => {
        expectHttpError(() => find('pro-1', { date }), BadRequestException, 'Informe o dia com date (AAAA-MM-DD).');
      });

      it.each([['2027-02-30'], ['07/01/2027'], ['2027-1-7'], [['2026-11-23', '2026-11-23']]])('rejects %j with 400', (date) => {
        expectHttpError(
          () => find('pro-1', { date }),
          BadRequestException,
          'O parâmetro date deve ser uma data válida no formato AAAA-MM-DD.',
        );
      });
    });

    it('404 for an unknown professional', () => {
      expectHttpError(() => find('pro-999', { date: '2026-11-23' }), NotFoundException, 'Profissional não encontrado.');
    });

    it('validates in order: professional, date, duration, patient, appointment', () => {
      const all = { date: '2027-02-30', durationMinutes: '7', patientId: 'pat-999', excludeAppointmentId: 'apt-999' };
      expectHttpError(() => find('pro-999', all), NotFoundException, 'Profissional não encontrado.');
      expectHttpError(() => find('pro-1', { ...all, date: undefined }), BadRequestException, 'Informe o dia com date (AAAA-MM-DD).');
      expectHttpError(() => find('pro-1', all), BadRequestException, 'O parâmetro date deve ser uma data válida no formato AAAA-MM-DD.');
      const valid = { ...all, date: '2026-11-23' };
      expectHttpError(
        () => find('pro-1', valid),
        BadRequestException,
        'A duração (durationMinutes) deve ser um número inteiro de 5 a 240 minutos, múltiplo de 5.',
      );
      expectHttpError(() => find('pro-1', { ...valid, durationMinutes: '30' }), BadRequestException, 'Paciente não encontrado.');
      expectHttpError(
        () => find('pro-1', { ...valid, durationMinutes: '30', patientId: 'pat-1' }),
        NotFoundException,
        'Consulta não encontrada.',
      );
    });

    it('reports an invalid parameter even on a past or blocked day', () => {
      expectHttpError(
        () => find('pro-1', { date: '2026-11-12', durationMinutes: '7' }),
        BadRequestException,
        'A duração (durationMinutes) deve ser um número inteiro de 5 a 240 minutos, múltiplo de 5.',
      );
      expectHttpError(() => find('pro-1', { date: '2026-12-07', patientId: 'pat-999' }), BadRequestException, 'Paciente não encontrado.');
      expectHttpError(() => find('pro-2', { date: '2026-11-21', excludeAppointmentId: 'x' }), NotFoundException, 'Consulta não encontrada.');
    });

    it('combines the three parameters (reschedule of apt-30)', () => {
      const result = find('pro-1', { date: '2026-11-19', durationMinutes: '30', patientId: 'pat-11', excludeAppointmentId: 'apt-30' });
      expect(timesOf(result)).toEqual(without(PRO1_DAY, '14:30'));
      expect(result.slots.find((s) => s.time === '09:30')).toEqual({ startsAt: '2026-11-19T12:30:00.000Z', time: '09:30' });
    });
  });

  describe('every slot offered is accepted by the booking rules, and every grid slot accepted is offered', () => {
    // Extra state shared by the world that answers and the worlds that try to book.
    const setup = (x: World) => {
      addBlock(x, 'pro-1', '2026-11-19T15:00:00.000Z', '2026-11-19T16:00:00.000Z'); // 12:00-13:00 BRT
      Object.assign(x.professionals.findById('pro-3')!, { workEnd: '24:00' });
    };

    const accepted = (fn: () => unknown) => {
      try {
        fn();
        return true;
      } catch (e) {
        if (e instanceof HttpException) return false;
        throw e;
      }
    };

    /** The fixed grid of the day, as UTC instants. */
    function gridOf(professionalId: string, date: string, durationMinutes: number): string[] {
      const p = world(setup).professionals.findById(professionalId)!;
      const starts: string[] = [];
      for (let m = parseHHMM(p.workStart); m + durationMinutes <= parseHHMM(p.workEnd); m += p.slotMinutes) {
        starts.push(new Date(clinicDayStart(date).getTime() + m * 60_000).toISOString());
      }
      return starts;
    }

    // Today (partly past), busy days, a Saturday, the clinic holiday and pro-2's vacation.
    const DAYS = ['2026-11-13', '2026-11-16', '2026-11-17', '2026-11-19', '2026-11-20', '2026-11-21', '2026-12-07', '2026-12-15'];

    it.each([
      ['pro-1', undefined, undefined],
      ['pro-1', 'pat-12', '60'],
      ['pro-2', 'pat-20', undefined],
      ['pro-2', 'pat-11', '40'],
      ['pro-3', 'pat-16', undefined],
      ['pro-3', undefined, '90'],
    ])('POST /appointments: %s, patient %s, duration %s', (professionalId, patientId, durationParam) => {
      for (const date of DAYS) {
        const answer = world(setup).availability.forDay(professionalId, { date, patientId, durationMinutes: durationParam });
        const offered = answer.slots.map((s) => s.startsAt);
        // Without patientId, book for pat-5, who has no active appointments in these days.
        const bookingPatient = patientId ?? 'pat-5';
        const acceptedSlots = gridOf(professionalId, date, answer.durationMinutes).filter((startsAt) =>
          accepted(() =>
            world(setup).appointments.create({ patientId: bookingPatient, professionalId, startsAt, durationMinutes: answer.durationMinutes }),
          ),
        );
        expect(offered, `${professionalId} ${date}`).toEqual(acceptedSlots);
      }
    });

    it.each([['apt-30'], ['apt-21'], ['apt-34'], ['apt-1']])('PATCH reschedule with the three parameters: %s', (id) => {
      const appointment = world().appointments.findOne(id);
      for (const date of DAYS) {
        const answer = world(setup).availability.forDay(appointment.professionalId, {
          date,
          durationMinutes: String(appointment.durationMinutes),
          patientId: appointment.patientId,
          excludeAppointmentId: id,
        });
        const acceptedSlots = gridOf(appointment.professionalId, date, appointment.durationMinutes).filter((startsAt) =>
          accepted(() => world(setup).appointments.reschedule(id, { startsAt })),
        );
        expect(answer.slots.map((s) => s.startsAt), `${id} ${date}`).toEqual(acceptedSlots);
      }
    });
  });
});
