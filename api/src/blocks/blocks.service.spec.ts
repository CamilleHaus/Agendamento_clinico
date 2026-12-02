import { BadRequestException, ConflictException, HttpException, NotFoundException } from '@nestjs/common';
import { BlocksService } from './blocks.service.js';
import { ScheduleBlocksStore } from './blocks.store.js';
import { AppointmentsService } from '../appointments/appointments.service.js';
import { PatientsService } from '../patients/patients.service.js';
import { ProfessionalsService } from '../professionals/professionals.service.js';

// Anchor 16/11/2026, clock frozen on Friday 13/11/2026 09:00 BRT.
// apt-30: pat-11 with pro-1 on 19/11 12:30-13:00Z (09:30 BRT), scheduled.
// apt-13: pro-1 on 16/11 17:00Z, cancelled. apt-3: pro-1 on 03/11, completed.
const NOW = new Date('2026-11-13T12:00:00.000Z');

function setup() {
  const store = new ScheduleBlocksStore();
  const patients = new PatientsService();
  const professionals = new ProfessionalsService();
  const appointments = new AppointmentsService(patients, professionals, store);
  return { store, appointments, blocks: new BlocksService(store, professionals, patients, appointments) };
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

const meeting = {
  professionalId: 'pro-1',
  startsAt: '2026-11-19T14:00:00.000Z', // 11:00 BRT
  endsAt: '2026-11-19T15:00:00.000Z', //  12:00 BRT
  reason: 'Reunião (exemplo)',
};

describe('BlocksService', () => {
  let ctx: ReturnType<typeof setup>;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    ctx = setup();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('findAll', () => {
    it('lists the seed blocks, sorted', () => {
      expect(ctx.blocks.findAll({}).map((b) => b.id)).toEqual(['blk-1', 'blk-2']);
    });

    it('with professionalId, includes the whole clinic blocks', () => {
      expect(ctx.blocks.findAll({ professionalId: 'pro-1' }).map((b) => b.id)).toEqual(['blk-1']);
      expect(ctx.blocks.findAll({ professionalId: 'pro-2' }).map((b) => b.id)).toEqual(['blk-1', 'blk-2']);
    });

    it('filters by Brasília days, inclusive', () => {
      // blk-1 is the whole of 07/12 in Brasília (07/12 03:00Z to 08/12 03:00Z).
      expect(ctx.blocks.findAll({ from: '2026-12-07', to: '2026-12-07' }).map((b) => b.id)).toEqual(['blk-1']);
      expect(ctx.blocks.findAll({ from: '2026-12-08', to: '2026-12-13' })).toEqual([]);
      expect(ctx.blocks.findAll({ to: '2026-12-06' })).toEqual([]);
      expect(ctx.blocks.findAll({ from: '2026-12-18' }).map((b) => b.id)).toEqual(['blk-2']);
      expect(ctx.blocks.findAll({ from: '2026-12-19' })).toEqual([]);
    });

    it('400 for invalid days or from after to', () => {
      expectHttpError(() => ctx.blocks.findAll({ from: '2026-02-30' }), BadRequestException);
      expectHttpError(() => ctx.blocks.findAll({ to: '07/12/2026' }), BadRequestException);
      expectHttpError(() => ctx.blocks.findAll({ from: '2026-12-08', to: '2026-12-07' }), BadRequestException);
    });
  });

  describe('create', () => {
    it('creates a professional block and a whole-clinic one', () => {
      const created = ctx.blocks.create(meeting);
      expect(created).toMatchObject({ ...meeting, createdAt: NOW.toISOString() });
      expect(ctx.store.items).toContainEqual(created);

      const clinic = ctx.blocks.create({ ...meeting, professionalId: null, startsAt: '2026-11-23T03:00:00.000Z', endsAt: '2026-11-24T03:00:00.000Z' });
      expect(clinic.professionalId).toBeNull();
      expect(ctx.blocks.create({ ...meeting, professionalId: undefined, startsAt: '2026-11-24T03:00:00.000Z', endsAt: '2026-11-24T04:00:00.000Z' }).professionalId).toBeNull();
    });

    it('400 when endsAt is not after startsAt, the reason is blank or the professional does not exist', () => {
      expect(expectHttpError(() => ctx.blocks.create({ ...meeting, endsAt: meeting.startsAt }), BadRequestException).message).toBe(
        'O fim do bloqueio (endsAt) deve ser depois do início (startsAt).',
      );
      expectHttpError(() => ctx.blocks.create({ ...meeting, endsAt: '2026-11-19T13:00:00.000Z' }), BadRequestException);
      expect(expectHttpError(() => ctx.blocks.create({ ...meeting, reason: '   ' }), BadRequestException).message).toBe(
        'O motivo (reason) é obrigatório.',
      );
      expect(expectHttpError(() => ctx.blocks.create({ ...meeting, professionalId: 'pro-999' }), BadRequestException).message).toBe(
        'Profissional não encontrado.',
      );
    });

    it('409 listing the scheduled appointments in the period, and creates nothing', () => {
      const before = ctx.store.items.length;
      const error = expectHttpError(
        () => ctx.blocks.create({ ...meeting, startsAt: '2026-11-19T12:00:00.000Z', endsAt: '2026-11-19T14:00:00.000Z' }),
        ConflictException,
      );
      expect(error.getResponse()).toEqual({
        statusCode: 409,
        error: 'Conflict',
        message: [
          'Profissional Teste A tem 1 consulta agendada nesse período (horário de Brasília). Remarque ou cancele antes de bloquear a agenda:',
          'apt-30: Paciente Teste 11 com Profissional Teste A, 19/11/2026 às 09:30',
        ],
        appointments: [
          {
            id: 'apt-30',
            patientId: 'pat-11',
            patientName: 'Paciente Teste 11',
            professionalId: 'pro-1',
            professionalName: 'Profissional Teste A',
            startsAt: '2026-11-19T12:30:00.000Z',
          },
        ],
      });
      expect(ctx.store.items).toHaveLength(before);
    });

    it('a whole-clinic block conflicts with every professional', () => {
      // 19/11 09:00-10:00 BRT: apt-30 (pro-1, 09:30) and apt-32 (pro-2, 09:40).
      const error = expectHttpError(
        () => ctx.blocks.create({ ...meeting, professionalId: null, startsAt: '2026-11-19T12:00:00.000Z', endsAt: '2026-11-19T13:00:00.000Z' }),
        ConflictException,
      );
      expect((error.getResponse() as { message: string[] }).message).toEqual([
        'A clínica tem 2 consultas agendadas nesse período (horário de Brasília). Remarque ou cancele antes de bloquear a agenda:',
        'apt-30: Paciente Teste 11 com Profissional Teste A, 19/11/2026 às 09:30',
        'apt-32: Paciente Teste 13 com Profissional Teste B, 19/11/2026 às 09:40',
      ]);
    });

    it('a confirmed appointment is open and blocks the block like a scheduled one', () => {
      ctx.appointments.confirm('apt-30');
      const error = expectHttpError(
        () => ctx.blocks.create({ ...meeting, startsAt: '2026-11-19T12:00:00.000Z', endsAt: '2026-11-19T14:00:00.000Z' }),
        ConflictException,
      );
      expect((error.getResponse() as { appointments: { id: string }[] }).appointments.map((a) => a.id)).toEqual(['apt-30']);
    });

    it('ignores a no-show appointment', () => {
      vi.setSystemTime(new Date('2026-11-19T12:30:00.000Z')); // apt-30 starts
      ctx.appointments.noShow('apt-30');
      expect(ctx.blocks.create({ ...meeting, startsAt: '2026-11-19T12:00:00.000Z', endsAt: '2026-11-19T13:00:00.000Z' }).id).toBeTruthy();
    });

    it('ignores cancelled and completed appointments, and touching ones', () => {
      ctx.appointments.cancel('apt-30');
      expect(ctx.blocks.create({ ...meeting, startsAt: '2026-11-19T12:00:00.000Z', endsAt: '2026-11-19T14:00:00.000Z' }).id).toBeTruthy();
      // apt-13 (cancelled) and apt-3 (completed).
      expect(ctx.blocks.create({ ...meeting, startsAt: '2026-11-16T17:00:00.000Z', endsAt: '2026-11-16T17:30:00.000Z' }).id).toBeTruthy();
      expect(ctx.blocks.create({ ...meeting, startsAt: '2026-11-03T11:00:00.000Z', endsAt: '2026-11-03T12:00:00.000Z' }).id).toBeTruthy();
      // apt-31 is 19/11 17:30-18:00Z: a block ending at 17:30Z only touches it.
      expect(ctx.blocks.create({ ...meeting, startsAt: '2026-11-19T17:00:00.000Z', endsAt: '2026-11-19T17:30:00.000Z' }).id).toBeTruthy();
    });

    it('blocks new appointments in the period, and frees them once removed', () => {
      const created = ctx.blocks.create(meeting);
      const booking = { patientId: 'pat-4', professionalId: 'pro-1', startsAt: '2026-11-19T14:00:00.000Z', durationMinutes: 30 };
      expectHttpError(() => ctx.appointments.create(booking), ConflictException);
      expect(ctx.appointments.create({ ...booking, startsAt: '2026-11-19T15:00:00.000Z' }).status).toBe('scheduled');

      ctx.blocks.remove(created.id);
      expect(ctx.appointments.create(booking).status).toBe('scheduled');
    });
  });

  describe('remove', () => {
    it('removes a block and 404s for an unknown one', () => {
      ctx.blocks.remove('blk-1');
      expect(ctx.blocks.findAll({}).map((b) => b.id)).toEqual(['blk-2']);
      expect(expectHttpError(() => ctx.blocks.remove('blk-1'), NotFoundException).message).toBe('Bloqueio não encontrado.');
    });
  });
});
