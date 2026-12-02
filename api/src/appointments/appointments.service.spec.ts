import { BadRequestException, ConflictException, HttpException, NotFoundException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { AppointmentsService } from './appointments.service.js';
import { CreateAppointmentDto } from './dto/create-appointment.dto.js';
import { RescheduleAppointmentDto } from './dto/reschedule-appointment.dto.js';
import { StatusChangeDto } from './dto/status-change.dto.js';
import { clinicDate } from './clinic-time.js';
import { appointments as seed } from '../data/seed.js';
import { PatientsService } from '../patients/patients.service.js';
import { ProfessionalsService } from '../professionals/professionals.service.js';
import { ScheduleBlocksStore } from '../blocks/blocks.store.js';

const makeService = () =>
  new AppointmentsService(new PatientsService(), new ProfessionalsService(), new ScheduleBlocksStore());

// The clock is frozen so the tests do not depend on today's date. "Now" is
// Friday 13/11/2026 09:00 in Brasília, before every scheduled seed appointment.
const NOW = new Date('2026-11-13T12:00:00.000Z');

// Reference (seed times are UTC; Brasília = UTC-3):
//   pro-1 Profissional Teste A  08:00-17:00 BRT (11:00-20:00Z)
//   pro-2 Profissional Teste B  09:00-15:00 BRT (12:00-18:00Z)
//   pro-3 Profissional Teste C  13:00-19:00 BRT (16:00-22:00Z)
//   apt-1  pat-1  pro-1  16/11 11:00-11:30Z  scheduled
//   apt-11 pat-2  pro-1  16/11 12:00-12:30Z  scheduled
//   apt-12 pat-12 pro-1  16/11 13:30-14:00Z  scheduled
//   apt-13 pat-13 pro-1  16/11 17:00-17:30Z  cancelled
//   apt-14 pat-14 pro-2  16/11 13:00-13:20Z  scheduled
//   apt-23 pat-5  pro-3  17/11 20:00-20:40Z  cancelled
// 23/11/2026 (Monday) has no seed appointments and is used for the working-hours tests.

type NewAppointment = Partial<CreateAppointmentDto>;

const base = {
  patientId: 'pat-5',
  professionalId: 'pro-1',
  startsAt: '2026-11-23T11:00:00.000Z',
  durationMinutes: 30,
} satisfies CreateAppointmentDto;

/** Runs fn, asserting it throws an HttpException of the given type and status. */
function expectHttpError(
  fn: () => unknown,
  type: typeof BadRequestException | typeof ConflictException,
  status: number,
): HttpException {
  let error: unknown;
  try {
    fn();
  } catch (e) {
    error = e;
  }
  expect(error).toBeInstanceOf(type);
  expect((error as HttpException).getStatus()).toBe(status);
  return error as HttpException;
}

describe('AppointmentsService', () => {
  let service: AppointmentsService;

  beforeEach(() => {
    service = makeService();
  });

  it('lists all appointments sorted by start time', () => {
    const all = service.findAll({});
    expect(all).toHaveLength(seed.length);
    const starts = all.map((a) => a.startsAt);
    expect(starts).toEqual([...starts].sort());
  });

  it('filters by date and professional', () => {
    const result = service.findAll({ date: '2026-11-16', professionalId: 'pro-1' });
    expect(result.length).toBeGreaterThan(0);
    expect(
      result.every((a) => clinicDate(new Date(a.startsAt)) === '2026-11-16' && a.professionalId === 'pro-1'),
    ).toBe(true);
    expect(result.map((a) => a.id)).toContain('apt-1');
  });

  describe('filter by date uses the Brasília calendar day, not the UTC one', () => {
    // No seed professional works after 19:00 BRT, so these tests give Profissional Teste C
    // (pro-3) round-the-clock hours, as if the working-hours rules changed, and book the
    // late-night appointments through create() like the API would.
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(NOW);
      const professionals = new ProfessionalsService();
      Object.assign(professionals.findById('pro-3')!, { workStart: '00:00', workEnd: '24:00' });
      service = new AppointmentsService(new PatientsService(), professionals, new ScheduleBlocksStore());
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    const book = (startsAt: string) =>
      service.create({ patientId: 'pat-5', professionalId: 'pro-3', startsAt, durationMinutes: 5 });
    const idsOn = (date: string) => service.findAll({ date }).map((a) => a.id);
    const seedIdsOn = (utcDay: string) =>
      seed
        .filter((a) => a.startsAt.startsWith(utcDay))
        .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
        .map((a) => a.id);

    it('lists a 22:30 BRT appointment on the same day, although it is already the next day in UTC', () => {
      const late = book('2026-11-19T22:30:00-03:00');
      expect(late.startsAt).toBe('2026-11-20T01:30:00.000Z');

      expect(idsOn('2026-11-19')).toContain(late.id);
      expect(idsOn('2026-11-20')).not.toContain(late.id);
    });

    it('splits the days exactly at Brasília midnight', () => {
      const at2055 = book('2026-11-19T20:55:00-03:00'); //   23:55Z, UTC still on 19/11
      const at2100 = book('2026-11-19T21:00:00-03:00'); //   00:00Z, UTC already on 20/11
      const at2355 = book('2026-11-19T23:55:00-03:00'); //   02:55Z, last slot of 19/11 in Brasília
      const midnight = book('2026-11-20T00:00:00-03:00'); // 03:00Z, first instant of 20/11 in Brasília

      const day19 = idsOn('2026-11-19');
      const day20 = idsOn('2026-11-20');
      for (const { id } of [at2055, at2100, at2355]) {
        expect(day19).toContain(id);
        expect(day20).not.toContain(id);
      }
      expect(day19).not.toContain(midnight.id);
      expect(day20).toContain(midnight.id);
    });

    it('keeps the day sorted by start time, with the late-night appointments last', () => {
      const at2100 = book('2026-11-19T21:00:00-03:00');
      const at2230 = book('2026-11-19T22:30:00-03:00');

      expect(idsOn('2026-11-19')).toEqual([...seedIdsOn('2026-11-19'), at2100.id, at2230.id]);
    });

    it('returns the same seed appointments as before for every seed day', () => {
      // Every seed appointment is between 08:00 and 19:00 BRT, so its UTC and Brasília days match.
      for (let day = 10; day <= 20; day++) {
        const date = `2026-11-${day}`;
        expect(idsOn(date)).toEqual(seedIdsOn(date));
      }
    });
  });

  describe('before the scheduled week starts', () => {
    // Cancelling is only allowed before the start, so the clock is frozen before the seed week.
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(NOW);
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('cancels an appointment and throws 404 for unknown ids', () => {
      expect(service.cancel('apt-1').status).toBe('cancelled');
      expect(service.findOne('apt-1').status).toBe('cancelled');
      expect(() => service.cancel('nope')).toThrow(NotFoundException);
    });

    it('does not mutate the shared seed', () => {
      service.cancel('apt-2');
      expect(makeService().findOne('apt-2').status).toBe('scheduled');
    });
  });

  describe('create', () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(NOW);
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    const create = (overrides: NewAppointment = {}) => service.create({ ...base, ...overrides });
    const expectBadRequest = (overrides: NewAppointment) =>
      expectHttpError(() => create(overrides), BadRequestException, 400);
    const expectConflict = (overrides: NewAppointment) =>
      expectHttpError(() => create(overrides), ConflictException, 409);

    it('creates a scheduled appointment and stores startsAt in UTC', () => {
      const created = create({ startsAt: '2026-11-23T08:00:00-03:00', notes: 'Primeira consulta' });

      expect(created).toMatchObject({
        patientId: 'pat-5',
        professionalId: 'pro-1',
        startsAt: '2026-11-23T11:00:00.000Z',
        durationMinutes: 30,
        status: 'scheduled',
        notes: 'Primeira consulta',
        createdAt: NOW.toISOString(),
      });
      expect(service.findOne(created.id)).toBe(created);
    });

    it('does not store the appointment when a rule rejects it', () => {
      const before = service.findAll({}).length;
      expectConflict({ startsAt: '2026-11-16T11:00:00.000Z' });
      expect(service.findAll({})).toHaveLength(before);
    });

    describe('patient and professional must exist', () => {
      it('rejects an unknown patient with 400', () => {
        const error = expectBadRequest({ patientId: 'pat-999' });
        expect(error.message).toBe('Paciente não encontrado.');
      });

      it('rejects an unknown professional with 400', () => {
        const error = expectBadRequest({ professionalId: 'pro-999' });
        expect(error.message).toBe('Profissional não encontrado.');
      });
    });

    describe('date in the past', () => {
      it('rejects an appointment on a previous day', () => {
        const error = expectBadRequest({ startsAt: '2026-11-12T12:00:00.000Z' });
        expect(error.message).toBe('Não é possível agendar uma consulta em data ou horário que já passou.');
      });

      it('rejects an appointment earlier today and one starting right now', () => {
        expectBadRequest({ startsAt: '2026-11-13T11:30:00.000Z' });
        expectBadRequest({ startsAt: NOW.toISOString() });
      });

      it('accepts an appointment later today', () => {
        expect(create({ startsAt: '2026-11-13T12:30:00.000Z' }).status).toBe('scheduled');
      });

      it('compares against the current clock, not a fixed date', () => {
        vi.setSystemTime(new Date('2026-11-24T12:00:00.000Z'));
        expectBadRequest({ startsAt: '2026-11-23T11:00:00.000Z' });
      });
    });

    describe('working hours (Brasília time)', () => {
      it('rejects a start before workStart', () => {
        const error = expectBadRequest({ startsAt: '2026-11-23T10:30:00.000Z' }); // 07:30 BRT
        expect(error.message).toBe(
          'Profissional Teste A atende das 08:00 às 17:00 (horário de Brasília). ' +
            'A consulta precisa começar e terminar dentro desse horário.',
        );
      });

      it('accepts a start exactly at workStart', () => {
        expect(create({ startsAt: '2026-11-23T11:00:00.000Z' }).status).toBe('scheduled'); // 08:00 BRT
      });

      it('accepts an appointment ending exactly at workEnd', () => {
        expect(create({ startsAt: '2026-11-23T19:30:00.000Z' }).status).toBe('scheduled'); // 16:30-17:00 BRT
      });

      it('rejects an appointment that starts inside but ends after workEnd', () => {
        expectBadRequest({ startsAt: '2026-11-23T19:45:00.000Z' }); // 16:45-17:15 BRT
        expectBadRequest({ startsAt: '2026-11-23T19:30:30.000Z' }); // ends 30 seconds late
      });

      it('rejects a start at or after workEnd', () => {
        expectBadRequest({ startsAt: '2026-11-23T20:00:00.000Z', durationMinutes: 5 }); // 17:00 BRT
      });

      it('interprets workStart/workEnd in Brasília time, not UTC', () => {
        // 09:00Z is inside 08:00-17:00 if read as UTC, but it is 06:00 in Brasília.
        expectBadRequest({ startsAt: '2026-11-23T09:00:00.000Z' });
        // 19:00Z is outside 08:00-17:00 if read as UTC, but it is 16:00 in Brasília.
        expect(create({ startsAt: '2026-11-23T19:00:00.000Z' }).status).toBe('scheduled');
      });

      it('uses each professional own hours', () => {
        // Profissional Teste C works 13:00-19:00 BRT: 18:20 + 40 min ends exactly at 19:00.
        expect(
          create({ professionalId: 'pro-3', startsAt: '2026-11-23T21:20:00.000Z', durationMinutes: 40 }).status,
        ).toBe('scheduled');
        const error = expectBadRequest({ professionalId: 'pro-3', startsAt: '2026-11-23T15:00:00.000Z' }); // 12:00 BRT
        expect(error.message).toContain('Profissional Teste C atende das 13:00 às 19:00');
      });
    });

    describe('professional conflict', () => {
      it('rejects the exact same slot with 409', () => {
        const error = expectConflict({ startsAt: '2026-11-16T11:00:00.000Z' }); // apt-1
        expect(error.message).toBe(
          'Profissional Teste A já tem uma consulta das 08:00 às 08:30 (horário de Brasília) nesse dia. Escolha outro horário.',
        );
      });

      it('rejects a partial overlap', () => {
        expectConflict({ startsAt: '2026-11-16T11:15:00.000Z' }); // starts inside apt-1
        expectConflict({ startsAt: '2026-11-16T13:15:00.000Z' }); // ends inside apt-12
      });

      it('rejects an appointment that fully contains another', () => {
        // 12:45-14:15Z wraps apt-12 (13:30-14:00Z).
        expectConflict({ startsAt: '2026-11-16T12:45:00.000Z', durationMinutes: 90 });
      });

      it('does not treat touching appointments as a conflict', () => {
        // 11:30-12:00Z starts when apt-1 ends and ends when apt-11 starts.
        expect(create({ startsAt: '2026-11-16T11:30:00.000Z' }).status).toBe('scheduled');
      });

      it('does not block other professionals at the same time', () => {
        expect(create({ professionalId: 'pro-2', startsAt: '2026-11-16T12:00:00.000Z', durationMinutes: 20 }).status).toBe(
          'scheduled',
        );
      });

      it('is blocked by appointments created through the API as well', () => {
        create({ startsAt: '2026-11-23T14:00:00.000Z' });
        expectConflict({ patientId: 'pat-6', startsAt: '2026-11-23T14:00:00.000Z' });
      });
    });

    describe('patient conflict', () => {
      it('rejects a patient already booked with another professional', () => {
        // pat-12 is with Profissional Teste A 13:30-14:00Z; Profissional Teste B is free at 13:40Z.
        const error = expectConflict({
          patientId: 'pat-12',
          professionalId: 'pro-2',
          startsAt: '2026-11-16T13:40:00.000Z',
          durationMinutes: 20,
        });
        expect(error.message).toBe(
          'Paciente Teste 12 já tem uma consulta com Profissional Teste A das 10:30 às 11:00 ' +
            '(horário de Brasília) nesse dia. Escolha outro horário.',
        );
      });

      it('does not treat touching appointments of the same patient as a conflict', () => {
        const created = create({
          patientId: 'pat-12',
          professionalId: 'pro-2',
          startsAt: '2026-11-16T14:00:00.000Z', // right after apt-12 ends
          durationMinutes: 20,
        });
        expect(created.status).toBe('scheduled');
      });
    });

    describe('cancelled appointments free the slot', () => {
      it('allows booking the slot of a cancelled seed appointment', () => {
        // apt-13 (pro-1, 17:00Z) is cancelled in the seed.
        expect(create({ startsAt: '2026-11-16T17:00:00.000Z' }).status).toBe('scheduled');
      });

      it('does not block the patient of a cancelled seed appointment', () => {
        // apt-23 (pat-5 with pro-3, 17/11 20:00Z) is cancelled; same patient, same professional, same time.
        const created = create({ professionalId: 'pro-3', startsAt: '2026-11-17T20:00:00.000Z', durationMinutes: 40 });
        expect(created.status).toBe('scheduled');
      });

      it('frees the slot after cancelling (PATCH /appointments/:id/cancel)', () => {
        const first = create({ startsAt: '2026-11-23T14:00:00.000Z' });
        const rebook = { patientId: 'pat-6', startsAt: '2026-11-23T14:00:00.000Z' };
        expectConflict(rebook);

        service.cancel(first.id);

        expect(create(rebook).status).toBe('scheduled');
      });

      it('frees the patient after cancelling', () => {
        // pat-1 has apt-19 with pro-1 on 17/11 18:00-18:30Z; pro-3 is free at 18:00Z.
        const withProfessionalC = { patientId: 'pat-1', professionalId: 'pro-3', startsAt: '2026-11-17T18:00:00.000Z' };
        expectConflict(withProfessionalC);

        service.cancel('apt-19');

        expect(create(withProfessionalC).status).toBe('scheduled');
      });
    });
  });

  describe('reschedule', () => {
    // Seed with the anchor on 16/11/2026 (times in UTC; Brasília = UTC-3):
    //   apt-30 pat-11 pro-1 19/11 12:30-13:00Z scheduled   apt-31 pat-12 pro-1 19/11 17:30-18:00Z
    //   apt-21 pat-20 pro-2 17/11 16:40-17:00Z scheduled   apt-39 pat-20 pro-3 20/11 17:20-18:00Z
    //   apt-13 cancelled, apt-3 completed
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(NOW);
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    const reschedule = (id: string, startsAt: string) => service.reschedule(id, { startsAt });

    it('moves the appointment, keeping its ID, patient, professional, duration and notes', () => {
      const before = { ...service.findOne('apt-12') };
      const moved = reschedule('apt-12', '2026-11-23T10:00:00-03:00');

      expect(moved).toEqual({ ...before, startsAt: '2026-11-23T13:00:00.000Z' });
      expect(service.findOne('apt-12')).toBe(moved);
      expect(service.findAll({ date: '2026-11-16' }).map((a) => a.id)).not.toContain('apt-12');
      expect(service.findAll({ date: '2026-11-23' }).map((a) => a.id)).toContain('apt-12');
    });

    it('does not conflict with itself when the new time overlaps the old one', () => {
      expect(reschedule('apt-30', '2026-11-19T12:45:00.000Z').startsAt).toBe('2026-11-19T12:45:00.000Z');
    });

    it('409 when another appointment of the professional is at the new time, and keeps the old time', () => {
      const error = expectHttpError(() => reschedule('apt-30', '2026-11-19T17:30:00.000Z'), ConflictException, 409);
      expect(error.message).toBe(
        'Profissional Teste A já tem uma consulta das 14:30 às 15:00 (horário de Brasília) nesse dia. Escolha outro horário.',
      );
      expect(service.findOne('apt-30').startsAt).toBe('2026-11-19T12:30:00.000Z');
    });

    it('409 when the patient has another appointment at the new time', () => {
      const error = expectHttpError(() => reschedule('apt-21', '2026-11-20T17:20:00.000Z'), ConflictException, 409);
      expect(error.message).toBe(
        'Paciente Teste 20 já tem uma consulta com Profissional Teste C das 14:20 às 15:00 ' +
          '(horário de Brasília) nesse dia. Escolha outro horário.',
      );
    });

    it('400 outside working hours and in the past', () => {
      const hours = expectHttpError(() => reschedule('apt-30', '2026-11-19T10:30:00.000Z'), BadRequestException, 400);
      expect(hours.message).toContain('Profissional Teste A atende das 08:00 às 17:00');
      const past = expectHttpError(() => reschedule('apt-30', '2026-11-10T13:00:00.000Z'), BadRequestException, 400);
      expect(past.message).toBe('Não é possível agendar uma consulta em data ou horário que já passou.');
    });

    it('409 for cancelled and completed appointments', () => {
      const cancelled = expectHttpError(() => reschedule('apt-13', '2026-11-23T13:00:00.000Z'), ConflictException, 409);
      expect(cancelled.message).toBe(
        'Esta consulta está cancelada e não pode ser remarcada. Só consultas agendadas ou confirmadas podem ser remarcadas.',
      );
      const completed = expectHttpError(() => reschedule('apt-3', '2026-11-23T13:00:00.000Z'), ConflictException, 409);
      expect(completed.message).toBe(
        'Esta consulta está concluída e não pode ser remarcada. Só consultas agendadas ou confirmadas podem ser remarcadas.',
      );
    });

    it('404 for an unknown appointment', () => {
      expect(() => reschedule('apt-999', '2026-11-23T13:00:00.000Z')).toThrow(NotFoundException);
    });

    it('frees the old slot and takes the new one', () => {
      reschedule('apt-1', '2026-11-23T11:00:00.000Z');
      // The old 08:00 slot on 16/11 is free again...
      expect(service.create({ ...base, startsAt: '2026-11-16T11:00:00.000Z' }).status).toBe('scheduled');
      // ...and the new one is taken.
      expectHttpError(() => service.create({ ...base, patientId: 'pat-6' }), ConflictException, 409);
    });
  });

  describe('working days and schedule blocks', () => {
    // Anchor 16/11/2026. Seed blocks: whole clinic on Monday 07/12 ("Feriado (exemplo)") and
    // Profissional Teste B (pro-2) on 14/12-18/12 ("Férias (exemplo)"). 21/11 is a Saturday.
    let store: ScheduleBlocksStore;
    let professionals: ProfessionalsService;

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(NOW);
      store = new ScheduleBlocksStore();
      professionals = new ProfessionalsService();
      service = new AppointmentsService(new PatientsService(), professionals, store);
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    const create = (overrides: NewAppointment = {}) => service.create({ ...base, ...overrides });

    it('rejects a day outside workDays (400), saying the days the professional works', () => {
      const error = expectHttpError(
        () => create({ professionalId: 'pro-2', startsAt: '2026-11-21T13:00:00.000Z', durationMinutes: 20 }),
        BadRequestException,
        400,
      );
      expect(error.message).toBe('Profissional Teste B não atende aos sábados. Dias de atendimento: segunda a sexta.');
      // Profissional Teste A works on Saturdays.
      expect(create({ startsAt: '2026-11-21T13:00:00.000Z' }).status).toBe('scheduled');
    });

    it('uses the Brasília weekday near midnight, not the UTC one', () => {
      // Round-the-clock hours for pro-3 (Monday to Friday), so only the weekday rule decides.
      Object.assign(professionals.findById('pro-3')!, { workStart: '00:00', workEnd: '24:00' });
      const at = (startsAt: string) => create({ professionalId: 'pro-3', startsAt, durationMinutes: 5 });

      expect(at('2026-11-21T02:30:00.000Z').status).toBe('scheduled'); // Friday 23:30 BRT, Saturday in UTC
      expectHttpError(() => at('2026-11-21T03:00:00.000Z'), BadRequestException, 400); // Saturday 00:00 BRT
      expectHttpError(() => at('2026-11-23T00:30:00.000Z'), BadRequestException, 400); // Sunday 21:30 BRT, Monday in UTC
      expect(at('2026-11-23T03:00:00.000Z').status).toBe('scheduled'); // Monday 00:00 BRT
    });

    it('rejects an appointment on a whole-clinic block (409) with the reason and period', () => {
      const error = expectHttpError(() => create({ startsAt: '2026-12-07T13:00:00.000Z' }), ConflictException, 409);
      expect(error.message).toBe(
        'A clínica não atende nesse horário: Feriado (exemplo), em 07/12/2026 (dia inteiro). Escolha outro horário.',
      );
    });

    it('applies a professional block only to that professional', () => {
      const error = expectHttpError(
        () => create({ professionalId: 'pro-2', startsAt: '2026-12-14T13:00:00.000Z', durationMinutes: 20 }),
        ConflictException,
        409,
      );
      expect(error.message).toBe(
        'Profissional Teste B não atende nesse horário: Férias (exemplo), de 14/12/2026 a 18/12/2026 (dias inteiros). ' +
          'Escolha outro horário.',
      );
      expect(create({ startsAt: '2026-12-14T13:00:00.000Z' }).status).toBe('scheduled');
    });

    it('treats the block as half-open: touching appointments are fine, overlapping ones are not', () => {
      // pro-1 blocked on 23/11 11:00-12:00 BRT (14:00-15:00Z).
      store.items.push({
        id: 'blk-test',
        professionalId: 'pro-1',
        startsAt: '2026-11-23T14:00:00.000Z',
        endsAt: '2026-11-23T15:00:00.000Z',
        reason: 'Reunião (exemplo)',
        createdAt: NOW.toISOString(),
      });
      expect(create({ startsAt: '2026-11-23T13:30:00.000Z' }).status).toBe('scheduled'); // ends when the block starts
      expect(create({ patientId: 'pat-6', startsAt: '2026-11-23T15:00:00.000Z' }).status).toBe('scheduled'); // starts when it ends
      const error = expectHttpError(() => create({ patientId: 'pat-7', startsAt: '2026-11-23T14:45:00.000Z' }), ConflictException, 409);
      expect(error.message).toBe(
        'Profissional Teste A não atende nesse horário: Reunião (exemplo), em 23/11/2026 das 11:00 às 12:00 ' +
          '(horário de Brasília). Escolha outro horário.',
      );
    });

    it('reschedule follows the same rules', () => {
      expectHttpError(() => service.reschedule('apt-30', { startsAt: '2026-12-07T13:00:00.000Z' }), ConflictException, 409);
      expectHttpError(() => service.reschedule('apt-21', { startsAt: '2026-11-21T13:00:00.000Z' }), BadRequestException, 400);
      expect(service.findOne('apt-30').startsAt).toBe('2026-11-19T12:30:00.000Z');
    });

    it('openOverlapping lists only open (scheduled or confirmed) appointments, of one professional or of everyone', () => {
      // 16/11 08:00-14:30 BRT (11:00-17:30Z): apt-1, apt-11, apt-12 (pro-1), apt-2, apt-14 (pro-2), apt-15 (pro-3);
      // apt-13 (cancelled, 17:00Z) is left out; apt-12 is confirmed and still counts.
      service.confirm('apt-12');
      const start = new Date('2026-11-16T11:00:00.000Z');
      const end = new Date('2026-11-16T17:30:00.000Z');
      expect(service.openOverlapping('pro-1', start, end).map((a) => a.id)).toEqual(['apt-1', 'apt-11', 'apt-12']);
      expect(service.openOverlapping(null, start, end).map((a) => a.id)).toEqual([
        'apt-1', 'apt-11', 'apt-2', 'apt-14', 'apt-12', 'apt-15',
      ]);
    });
  });

  describe('status changes and history', () => {
    // apt-1: pat-1 with pro-1 on Monday 16/11/2026 at 08:00 BRT (11:00Z). Before it: NOW (13/11).
    const START = new Date('2026-11-16T11:00:00.000Z');

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(NOW);
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('confirm, then cancel, before the start; each change goes to the history', () => {
      expect(service.confirm('apt-1').status).toBe('confirmed');
      vi.setSystemTime(new Date('2026-11-14T12:00:00.000Z'));
      expect(service.cancel('apt-1', '  Paciente pediu  ').status).toBe('cancelled');

      expect(service.history('apt-1')).toEqual([
        {
          id: expect.any(String),
          appointmentId: 'apt-1',
          action: 'confirm',
          previousStatus: 'scheduled',
          newStatus: 'confirmed',
          reason: null,
          changedAt: '2026-11-13T12:00:00.000Z',
        },
        {
          id: expect.any(String),
          appointmentId: 'apt-1',
          action: 'cancel',
          previousStatus: 'confirmed',
          newStatus: 'cancelled',
          reason: 'Paciente pediu', // trimmed
          changedAt: '2026-11-14T12:00:00.000Z',
        },
      ]);
    });

    it('complete and no-show from the start on', () => {
      vi.setSystemTime(new Date('2026-11-16T12:00:00.000Z')); // 09:00 BRT: apt-1 (08:00) and apt-11 (09:00) started
      expect(service.complete('apt-1').status).toBe('completed');
      expect(service.noShow('apt-11', 'Não veio').status).toBe('no_show');
      expect(service.history('apt-11')[0]).toMatchObject({ action: 'no_show', previousStatus: 'scheduled', newStatus: 'no_show', reason: 'Não veio' });
    });

    it('a blank or null reason is stored as null', () => {
      service.confirm('apt-1', '   ');
      service.cancel('apt-11', null);
      expect(service.history('apt-1')[0].reason).toBeNull();
      expect(service.history('apt-11')[0].reason).toBeNull();
    });

    it('a refusal changes nothing and is not recorded', () => {
      expectHttpError(() => service.complete('apt-1'), ConflictException, 409); // too early
      service.confirm('apt-1');
      expectHttpError(() => service.confirm('apt-1'), ConflictException, 409); // same status
      vi.setSystemTime(START);
      expectHttpError(() => service.cancel('apt-1'), ConflictException, 409); // too late
      expect(service.findOne('apt-1').status).toBe('confirmed');
      expect(service.history('apt-1').map((c) => c.action)).toEqual(['confirm']);
    });

    it('404 for an unknown appointment, before any rule', () => {
      for (const change of [
        () => service.confirm('apt-999'),
        () => service.cancel('apt-999'),
        () => service.complete('apt-999'),
        () => service.noShow('apt-999'),
        () => service.history('apt-999'),
      ]) {
        expect(change).toThrow(new NotFoundException('Consulta não encontrada.'));
      }
    });

    it('rescheduling a scheduled appointment keeps the status and records nothing', () => {
      service.reschedule('apt-1', { startsAt: '2026-11-23T11:00:00.000Z' });
      expect(service.findOne('apt-1').status).toBe('scheduled');
      expect(service.history('apt-1')).toEqual([]);
    });

    it('rescheduling a confirmed appointment puts it back to scheduled and records it', () => {
      service.confirm('apt-1');
      service.reschedule('apt-1', { startsAt: '2026-11-23T11:00:00.000Z' });
      expect(service.findOne('apt-1').status).toBe('scheduled');
      expect(service.history('apt-1').map(({ action, previousStatus, newStatus, reason }) => ({ action, previousStatus, newStatus, reason }))).toEqual([
        { action: 'confirm', previousStatus: 'scheduled', newStatus: 'confirmed', reason: null },
        { action: 'reschedule', previousStatus: 'confirmed', newStatus: 'scheduled', reason: null },
      ]);
    });

    it('a refused reschedule of a confirmed appointment keeps it confirmed, at the old time', () => {
      service.confirm('apt-30');
      expectHttpError(() => service.reschedule('apt-30', { startsAt: '2026-11-19T17:30:00.000Z' }), ConflictException, 409); // apt-31
      expect(service.findOne('apt-30')).toMatchObject({ status: 'confirmed', startsAt: '2026-11-19T12:30:00.000Z' });
      expect(service.history('apt-30')).toHaveLength(1);
    });

    it('cannot reschedule once the appointment started', () => {
      vi.setSystemTime(START);
      const error = expectHttpError(() => service.reschedule('apt-1', { startsAt: '2026-11-23T11:00:00.000Z' }), ConflictException, 409);
      expect(error.message).toBe(
        'Esta consulta começou em 16/11/2026 às 08:00 (horário de Brasília) e não pode mais ser remarcada. ' +
          'Marque a consulta como concluída ou como falta.',
      );
    });

    it('a confirmed appointment still holds its slot; cancelled frees it, final statuses keep it', () => {
      service.confirm('apt-1');
      expectHttpError(() => service.create({ ...base, startsAt: '2026-11-16T11:00:00.000Z' }), ConflictException, 409);
      vi.setSystemTime(START);
      service.noShow('apt-1');
      // A no-show (or completed) appointment is not cancelled, so its slot stays taken.
      expect(service.activeOverlapping(START, new Date('2026-11-16T11:30:00.000Z')).map((a) => a.id)).toEqual(['apt-1']);
    });

    it('the seed appointments start without history', () => {
      expect(service.history('apt-3')).toEqual([]);
    });
  });

  describe('StatusChangeDto reason validation', () => {
    const reasonErrors = (body: object) =>
      validateSync(plainToInstance(StatusChangeDto, body)).flatMap((e) => Object.values(e.constraints ?? {}));

    it('accepts no reason, null, blank and up to 500 characters', () => {
      expect(reasonErrors({})).toEqual([]);
      expect(reasonErrors({ reason: null })).toEqual([]);
      expect(reasonErrors({ reason: '   ' })).toEqual([]);
      expect(reasonErrors({ reason: 'x'.repeat(500) })).toEqual([]);
    });

    it('rejects more than 500 characters and a non-text reason', () => {
      expect(reasonErrors({ reason: 'x'.repeat(501) })).toEqual(['O motivo (reason) pode ter no máximo 500 caracteres.']);
      expect(reasonErrors({ reason: 42 })).toContain('O motivo (reason) deve ser um texto.');
    });
  });

  describe('CreateAppointmentDto startsAt validation', () => {
    const startsAtErrors = (startsAt: string) => {
      const dto = plainToInstance(CreateAppointmentDto, { ...base, startsAt });
      const errors = validateSync(dto).filter((e) => e.property === 'startsAt');
      return errors.flatMap((e) => Object.values(e.constraints ?? {}));
    };

    it('accepts UTC and explicit offsets', () => {
      expect(startsAtErrors('2026-11-16T11:00:00.000Z')).toEqual([]);
      expect(startsAtErrors('2026-11-16T11:00Z')).toEqual([]);
      expect(startsAtErrors('2026-11-16T08:00:00-03:00')).toEqual([]);
    });

    it('rejects a date-time without timezone', () => {
      expect(startsAtErrors('2026-11-16T08:00:00')).toEqual([
        'A data e hora da consulta (startsAt) deve incluir data, hora e fuso horário (ex.: 2026-11-16T11:00:00.000Z).',
      ]);
    });

    it('rejects a date without time', () => {
      expect(startsAtErrors('2026-11-16')).toHaveLength(1);
    });

    it('rejects an impossible date instead of rolling it over', () => {
      expect(startsAtErrors('2027-02-30T12:00:00Z')).toEqual([
        'A data e hora da consulta (startsAt) não é uma data válida.',
      ]);
    });
  });

  describe('RescheduleAppointmentDto uses the same startsAt validation', () => {
    const errorsFor = (startsAt: unknown) =>
      validateSync(plainToInstance(RescheduleAppointmentDto, { startsAt })).flatMap((e) => Object.values(e.constraints ?? {}));

    it('accepts an instant with timezone and rejects one without, or an impossible date', () => {
      expect(errorsFor('2026-11-23T13:00:00.000Z')).toEqual([]);
      expect(errorsFor('2026-11-23T10:00:00')).toEqual([
        'A data e hora da consulta (startsAt) deve incluir data, hora e fuso horário (ex.: 2026-11-16T11:00:00.000Z).',
      ]);
      expect(errorsFor('2027-02-30T12:00:00Z')).toEqual(['A data e hora da consulta (startsAt) não é uma data válida.']);
    });
  });
});
