import { BadRequestException, ConflictException, HttpException } from '@nestjs/common';
import { ProfessionalsAdminService } from './professionals-admin.service.js';
import { ProfessionalsService } from './professionals.service.js';
import { AppointmentsService } from '../appointments/appointments.service.js';
import { ScheduleBlocksStore } from '../blocks/blocks.store.js';
import { PatientsService } from '../patients/patients.service.js';

// Anchor 16/11/2026 (Monday). Clock frozen on Friday 13/11/2026 09:00 BRT, before the scheduled week.
// Brasília = UTC-3. Relevant seed appointments:
//   pro-1 08:00-17:00: apt-19 17/11 15:00, apt-26 18/11 16:30, apt-31 19/11 14:30, apt-37 20/11 15:30 (scheduled);
//                      apt-13 16/11 14:00 (cancelled)
//   pro-3 13:00-19:00: apt-15 16/11 13:40, apt-28 18/11 13:00 (scheduled); apt-10 04/11 13:00 (completed)
//   pro-2 Mon-Fri:     apt-38 Friday 20/11 (scheduled)
const NOW = new Date('2026-11-13T12:00:00.000Z');

function setup() {
  const patients = new PatientsService();
  const professionals = new ProfessionalsService();
  const appointments = new AppointmentsService(patients, professionals, new ScheduleBlocksStore());
  return { professionals, appointments, admin: new ProfessionalsAdminService(professionals, appointments, patients) };
}

function expectHttpError(fn: () => unknown, type: new (...args: never[]) => HttpException): HttpException {
  let error: unknown;
  try {
    fn();
  } catch (e) {
    error = e;
  }
  expect(error).toBeInstanceOf(type);
  return error as HttpException;
}

const conflictOf = (fn: () => unknown) =>
  expectHttpError(fn, ConflictException).getResponse() as { message: string[]; appointments: { id: string }[] };

describe('ProfessionalsAdminService', () => {
  let ctx: ReturnType<typeof setup>;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    ctx = setup();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('409 when an earlier end leaves scheduled appointments out (the cancelled one does not count), and nothing changes', () => {
    const conflict = conflictOf(() => ctx.admin.update('pro-1', { workEnd: '14:00' }));
    expect(conflict.message).toEqual([
      'Profissional Teste A tem 4 consultas agendadas fora do novo horário de atendimento (horário de Brasília). ' +
        'Remarque ou cancele antes de mudar o horário:',
      'apt-19: Paciente Teste 01 com Profissional Teste A, 17/11/2026 às 15:00',
      'apt-26: Paciente Teste 08 com Profissional Teste A, 18/11/2026 às 16:30',
      'apt-31: Paciente Teste 12 com Profissional Teste A, 19/11/2026 às 14:30',
      'apt-37: Paciente Teste 18 com Profissional Teste A, 20/11/2026 às 15:30',
    ]);
    expect(conflict.appointments.map((a) => a.id)).toEqual(['apt-19', 'apt-26', 'apt-31', 'apt-37']);
    expect(ctx.professionals.findOne('pro-1').workEnd).toBe('17:00');
  });

  it('409 when a later start leaves scheduled appointments out (the completed one does not count)', () => {
    const conflict = conflictOf(() => ctx.admin.update('pro-3', { workStart: '14:00' }));
    expect(conflict.appointments.map((a) => a.id)).toEqual(['apt-15', 'apt-28']);
  });

  it('409 when a removed working day has scheduled appointments', () => {
    const conflict = conflictOf(() => ctx.admin.update('pro-2', { workDays: [1, 2, 3, 4] }));
    expect(conflict.message).toEqual([
      'Profissional Teste B tem 1 consulta agendada fora do novo horário de atendimento (horário de Brasília). ' +
        'Remarque ou cancele antes de mudar o horário:',
      'apt-38: Paciente Teste 19 com Profissional Teste B, 20/11/2026 às 12:00',
    ]);
  });

  it('past appointments do not block the change', () => {
    // Wednesday 18/11 21:00 BRT: apt-19 and apt-26 have already happened.
    vi.setSystemTime(new Date('2026-11-19T00:00:00.000Z'));
    const conflict = conflictOf(() => ctx.admin.update('pro-1', { workEnd: '14:00' }));
    expect(conflict.appointments.map((a) => a.id)).toEqual(['apt-31', 'apt-37']);
  });

  it('confirmed appointments are open and block the change like scheduled ones', () => {
    for (const id of ['apt-19', 'apt-26', 'apt-31', 'apt-37']) ctx.appointments.confirm(id);
    const conflict = conflictOf(() => ctx.admin.update('pro-1', { workEnd: '14:00' }));
    expect(conflict.appointments.map((a) => a.id)).toEqual(['apt-19', 'apt-26', 'apt-31', 'apt-37']);
  });

  it('cancelled appointments do not block the change', () => {
    for (const id of ['apt-19', 'apt-26', 'apt-31', 'apt-37']) ctx.appointments.cancel(id);
    expect(ctx.admin.update('pro-1', { workEnd: '14:00' }).workEnd).toBe('14:00');
  });

  it('a change that keeps every appointment inside is saved (no appointments on Saturdays)', () => {
    expect(ctx.admin.update('pro-1', { workDays: [1, 2, 3, 4, 5] }).workDays).toEqual([1, 2, 3, 4, 5]);
    expect(ctx.professionals.findOne('pro-1').workDays).toEqual([1, 2, 3, 4, 5]);
  });

  it('slotMinutes never affects existing appointments', () => {
    expect(ctx.admin.update('pro-1', { slotMinutes: 45 }).slotMinutes).toBe(45);
    expect(new Set(ctx.appointments.findAll({ professionalId: 'pro-1' }).map((a) => a.durationMinutes))).toEqual(new Set([30]));
  });

  it('applies the new schedule to new bookings', () => {
    ctx.admin.update('pro-1', { workDays: [1, 2, 3, 4, 5] });
    const saturday = { patientId: 'pat-5', professionalId: 'pro-1', startsAt: '2026-11-21T13:00:00.000Z', durationMinutes: 30 };
    expectHttpError(() => ctx.appointments.create(saturday), BadRequestException);
  });

  it('a new professional can receive appointments on their working days only', () => {
    const created = ctx.admin.create({
      name: 'Profissional Teste D',
      specialty: 'Cardiologia',
      workStart: '07:00',
      workEnd: '12:00',
      slotMinutes: 30,
      workDays: [2, 4],
    });
    // Tuesday 17/11 07:00 BRT.
    const booked = ctx.appointments.create({ patientId: 'pat-5', professionalId: created.id, startsAt: '2026-11-17T10:00:00.000Z', durationMinutes: 30 });
    expect(booked.status).toBe('scheduled');
    // Monday 16/11 07:00 BRT.
    const monday = expectHttpError(
      () => ctx.appointments.create({ patientId: 'pat-6', professionalId: created.id, startsAt: '2026-11-16T10:00:00.000Z', durationMinutes: 30 }),
      BadRequestException,
    );
    expect(monday.message).toBe('Profissional Teste D não atende às segundas-feiras. Dias de atendimento: terça e quinta.');
  });
});
