import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';

describe('API (e2e)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('GET /professionals', () => request(app.getHttpServer()).get('/professionals').expect(200));

  it('GET /appointments?date= filters by day', async () => {
    const res = await request(app.getHttpServer()).get('/appointments?date=2026-11-16').expect(200);
    expect(res.body.length).toBeGreaterThan(0);
  });

  it('POST /appointments rejects invalid payload', () =>
    request(app.getHttpServer()).post('/appointments').send({ patientId: 'pat-1' }).expect(400));

  describe('POST /appointments business rules', () => {
    // Frozen clock (13/11/2026 09:00 BRT) so the tests do not depend on today's date.
    // Only Date is faked; real timers keep the HTTP server working.
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-11-13T12:00:00.000Z'));
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    const post = (body: object) => request(app.getHttpServer()).post('/appointments').send(body);
    const valid = {
      patientId: 'pat-5',
      professionalId: 'pro-1',
      startsAt: '2026-11-23T11:00:00.000Z', // Monday 08:00 BRT, no seed appointments that day
      durationMinutes: 30,
    };

    it('201 for a valid appointment', async () => {
      const res = await post(valid).expect(201);
      expect(res.body).toMatchObject({ ...valid, status: 'scheduled' });
    });

    it('400 with a message for an appointment outside working hours', async () => {
      const res = await post({ ...valid, startsAt: '2026-11-23T19:45:00.000Z' }).expect(400); // 16:45-17:15 BRT
      expect(res.body).toEqual({
        statusCode: 400,
        error: 'Bad Request',
        message:
          'Profissional Teste A atende das 08:00 às 17:00 (horário de Brasília). ' +
          'A consulta precisa começar e terminar dentro desse horário.',
      });
    });

    it('400 for a date in the past', async () => {
      const res = await post({ ...valid, startsAt: '2026-11-12T12:00:00.000Z' }).expect(400);
      expect(res.body.message).toBe('Não é possível agendar uma consulta em data ou horário que já passou.');
    });

    it('400 for unknown patient or professional', async () => {
      expect((await post({ ...valid, patientId: 'pat-999' }).expect(400)).body.message).toBe('Paciente não encontrado.');
      expect((await post({ ...valid, professionalId: 'pro-999' }).expect(400)).body.message).toBe(
        'Profissional não encontrado.',
      );
    });

    it('400 from validation for startsAt without timezone or with an impossible date', async () => {
      const noTz = await post({ ...valid, startsAt: '2026-11-23T08:00:00' }).expect(400);
      expect(noTz.body.message).toEqual([
        'A data e hora da consulta (startsAt) deve incluir data, hora e fuso horário (ex.: 2026-11-16T11:00:00.000Z).',
      ]);
      const impossible = await post({ ...valid, startsAt: '2027-02-30T12:00:00Z' }).expect(400);
      expect(impossible.body.message).toEqual(['A data e hora da consulta (startsAt) não é uma data válida.']);
    });

    it('409 when the professional is already booked', async () => {
      const res = await post({ ...valid, startsAt: '2026-11-16T11:15:00.000Z' }).expect(409); // overlaps apt-1
      expect(res.body).toEqual({
        statusCode: 409,
        error: 'Conflict',
        message:
          'Profissional Teste A já tem uma consulta das 08:00 às 08:30 (horário de Brasília) nesse dia. Escolha outro horário.',
      });
    });

    it('409 when the patient is already booked with another professional', async () => {
      // pat-12 is with Profissional Teste A on 16/11 13:30-14:00Z; Profissional Teste B is free at 13:40Z.
      const res = await post({
        patientId: 'pat-12',
        professionalId: 'pro-2',
        startsAt: '2026-11-16T13:40:00.000Z',
        durationMinutes: 20,
      }).expect(409);
      expect(res.body.message).toContain('Paciente Teste 12 já tem uma consulta com Profissional Teste A');
    });

    it('201 for back-to-back appointments', () =>
      post({ ...valid, startsAt: '2026-11-16T11:30:00.000Z' }).expect(201)); // between apt-1 and apt-11

    it('PATCH /appointments/:id/cancel frees the slot', async () => {
      const first = await post(valid).expect(201);
      await post({ ...valid, patientId: 'pat-6' }).expect(409);

      await request(app.getHttpServer()).patch(`/appointments/${first.body.id}/cancel`).expect(200);

      await post({ ...valid, patientId: 'pat-6' }).expect(201);
    });
  });

  describe('patients', () => {
    // Frozen clock (13/11/2026 09:00 BRT): "today" for the birth date rules.
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-11-13T12:00:00.000Z'));
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    const server = () => request(app.getHttpServer());
    const valid = { name: 'Paciente Teste 21', phone: '(00) 00000-0021', birthDate: '1990-01-01' };

    it('POST /patients 201 for a valid patient, then listed', async () => {
      const res = await server().post('/patients').send(valid).expect(201);
      expect(res.body).toMatchObject(valid);
      const list = await server().get('/patients?q=Teste 21').expect(200);
      expect(list.body).toEqual([res.body]);
    });

    it.each([
      [{ phone: '1234' }, 'O telefone (phone) deve ter 10 ou 11 dígitos, com DDD (ex.: (00) 00000-0000).'],
      [{ birthDate: '2030-01-01' }, 'A data de nascimento (birthDate) não pode ser uma data futura.'],
      [{ birthDate: '1890-01-01' }, 'A data de nascimento (birthDate) não pode ser de mais de 120 anos atrás.'],
    ])('POST /patients 400 for %o', async (change, message) => {
      const res = await server().post('/patients').send({ ...valid, ...change }).expect(400);
      expect(res.body).toEqual({ statusCode: 400, error: 'Bad Request', message });
    });

    it.each(['(00) 00000-0001', '00000000001'])('POST /patients 409 for the phone of pat-1 (%s)', async (phone) => {
      const res = await server().post('/patients').send({ ...valid, phone }).expect(409);
      expect(res.body.message).toBe(`O telefone ${phone} já está cadastrado para Paciente Teste 01.`);
    });

    it('PATCH /patients/:id edits only the fields sent', async () => {
      await server().patch('/patients/pat-5').send({ name: 'Paciente Teste 05 Editado' }).expect(200);
      const res = await server().get('/patients/pat-5').expect(200);
      expect(res.body).toEqual({ id: 'pat-5', name: 'Paciente Teste 05 Editado', phone: '(00) 00000-0005', birthDate: '1990-01-01' });
    });

    it('PATCH /patients/:id: own phone 200, another patient’s phone 409, invalid data 400, unknown 404', async () => {
      await server().patch('/patients/pat-5').send({ phone: '(00) 00000-0005' }).expect(200);
      await server().patch('/patients/pat-5').send({ phone: '(00) 00000-0001' }).expect(409);
      await server().patch('/patients/pat-5').send({ birthDate: '2030-01-01' }).expect(400);
      await server().patch('/patients/pat-999').send({ name: 'Paciente Teste 99' }).expect(404);
    });

    it('PATCH /patients/:id rejects null and empty values (400)', async () => {
      const res = await server().patch('/patients/pat-5').send({ name: '', phone: null }).expect(400);
      expect(res.body.message).toEqual([
        'O nome (name) é obrigatório.',
        'O telefone (phone) é obrigatório.',
        'O telefone (phone) deve ser um texto.',
      ]);
    });

    it('GET /appointments?patientId= lists the patient’s history', async () => {
      const res = await server().get('/appointments?patientId=pat-5').expect(200);
      expect(res.body.map((a: { id: string }) => a.id)).toEqual(['apt-4', 'apt-23']);
    });
  });

  describe('PATCH /appointments/:id/reschedule', () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-11-13T12:00:00.000Z'));
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    const reschedule = (id: string, startsAt: unknown) =>
      request(app.getHttpServer()).patch(`/appointments/${id}/reschedule`).send({ startsAt });

    it('200 keeps the ID and moves the appointment to the new day', async () => {
      const res = await reschedule('apt-30', '2026-11-23T13:00:00.000Z').expect(200);
      expect(res.body).toMatchObject({ id: 'apt-30', patientId: 'pat-11', professionalId: 'pro-1', durationMinutes: 30 });
      const found = await request(app.getHttpServer()).get('/appointments/apt-30').expect(200);
      expect(found.body.startsAt).toBe('2026-11-23T13:00:00.000Z');
      const day = await request(app.getHttpServer()).get('/appointments?date=2026-11-23').expect(200);
      expect(day.body.map((a: { id: string }) => a.id)).toContain('apt-30');
      const oldDay = await request(app.getHttpServer()).get('/appointments?date=2026-11-19').expect(200);
      expect(oldDay.body.map((a: { id: string }) => a.id)).not.toContain('apt-30');
    });

    it('applies the booking rules without conflicting with itself', async () => {
      await reschedule('apt-30', '2026-11-19T12:45:00.000Z').expect(200); // overlaps only itself
      await reschedule('apt-30', '2026-11-19T17:30:00.000Z').expect(409); // apt-31
      await reschedule('apt-30', '2026-11-19T10:30:00.000Z').expect(400); // 07:30 BRT
      await reschedule('apt-30', '2026-11-10T13:00:00.000Z').expect(400); // past
      await reschedule('apt-21', '2026-11-20T17:20:00.000Z').expect(409); // pat-20 has apt-39
    });

    it('409 for cancelled or completed, 404 for unknown, 400 for an invalid startsAt', async () => {
      await reschedule('apt-13', '2026-11-23T13:00:00.000Z').expect(409);
      await reschedule('apt-3', '2026-11-23T13:00:00.000Z').expect(409);
      await reschedule('apt-999', '2026-11-23T13:00:00.000Z').expect(404);
      const res = await reschedule('apt-30', '2026-11-23T10:00:00').expect(400);
      expect(res.body.message).toEqual([
        'A data e hora da consulta (startsAt) deve incluir data, hora e fuso horário (ex.: 2026-11-16T11:00:00.000Z).',
      ]);
    });
  });

  describe('working days and schedule blocks', () => {
    // Anchor 16/11/2026: holiday (whole clinic) on 07/12, pro-2 on vacation 14-18/12.
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-11-13T12:00:00.000Z'));
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    const server = () => request(app.getHttpServer());
    const book = (professionalId: string, patientId: string, startsAt: string, durationMinutes: number) =>
      server().post('/appointments').send({ professionalId, patientId, startsAt, durationMinutes });
    const meeting = {
      professionalId: 'pro-1',
      startsAt: '2026-11-19T14:00:00.000Z',
      endsAt: '2026-11-19T15:00:00.000Z',
      reason: 'Reunião (exemplo)',
    };

    it('GET /professionals includes workDays', async () => {
      const res = await server().get('/professionals').expect(200);
      expect(res.body.map((p: { workDays: number[] }) => p.workDays)).toEqual([[1, 2, 3, 4, 5, 6], [1, 2, 3, 4, 5], [1, 2, 3, 4, 5]]);
      expect((await server().get('/professionals/pro-1').expect(200)).body.workDays).toEqual([1, 2, 3, 4, 5, 6]);
    });

    it('POST /appointments respects working days and blocks', async () => {
      const saturday = await book('pro-2', 'pat-1', '2026-11-21T13:00:00.000Z', 20).expect(400);
      expect(saturday.body.message).toBe('Profissional Teste B não atende aos sábados. Dias de atendimento: segunda a sexta.');
      await book('pro-1', 'pat-1', '2026-11-21T13:00:00.000Z', 30).expect(201);
      const holiday = await book('pro-1', 'pat-2', '2026-12-07T13:00:00.000Z', 30).expect(409);
      expect(holiday.body.message).toContain('Feriado (exemplo)');
      const vacation = await book('pro-2', 'pat-3', '2026-12-14T13:00:00.000Z', 20).expect(409);
      expect(vacation.body.message).toContain('Férias (exemplo)');
      await book('pro-1', 'pat-3', '2026-12-14T13:00:00.000Z', 30).expect(201);
    });

    it('GET /blocks filters by professional (with the clinic blocks) and Brasília days; 400 for bad days', async () => {
      const pro1 = await server().get('/blocks?professionalId=pro-1').expect(200);
      expect(pro1.body.map((b: { id: string }) => b.id)).toEqual(['blk-1']);
      const week = await server().get('/blocks?from=2026-12-14&to=2026-12-14').expect(200);
      expect(week.body.map((b: { id: string }) => b.id)).toEqual(['blk-2']);
      await server().get('/blocks?from=2026-12-14&to=2026-12-13').expect(400);
      await server().get('/blocks?from=14/12/2026').expect(400);
    });

    it('POST /blocks: 409 listing the affected appointments, 201, then booking is blocked; DELETE frees it', async () => {
      const conflict = await server()
        .post('/blocks')
        .send({ ...meeting, startsAt: '2026-11-19T12:00:00.000Z', endsAt: '2026-11-19T14:00:00.000Z' })
        .expect(409);
      expect(conflict.body.message).toEqual([
        'Profissional Teste A tem 1 consulta agendada nesse período (horário de Brasília). Remarque ou cancele antes de bloquear a agenda:',
        'apt-30: Paciente Teste 11 com Profissional Teste A, 19/11/2026 às 09:30',
      ]);
      expect(conflict.body.appointments.map((a: { id: string }) => a.id)).toEqual(['apt-30']);

      const created = await server().post('/blocks').send(meeting).expect(201);
      expect(created.body).toMatchObject(meeting);
      await book('pro-1', 'pat-4', '2026-11-19T14:00:00.000Z', 30).expect(409);
      await book('pro-1', 'pat-4', '2026-11-19T15:00:00.000Z', 30).expect(201); // touches the end of the block

      await server().delete(`/blocks/${created.body.id}`).expect(204);
      await book('pro-1', 'pat-5', '2026-11-19T14:00:00.000Z', 30).expect(201);
      await server().delete(`/blocks/${created.body.id}`).expect(404);
    });

    it('PATCH /appointments/:id/reschedule respects blocks and working days', async () => {
      await server().patch('/appointments/apt-30/reschedule').send({ startsAt: '2026-12-07T13:00:00.000Z' }).expect(409);
      await server().patch('/appointments/apt-21/reschedule').send({ startsAt: '2026-11-21T13:00:00.000Z' }).expect(400);
    });

    it('POST /blocks validates the payload (400)', async () => {
      await server().post('/blocks').send({ ...meeting, endsAt: '2026-11-19T13:00:00.000Z' }).expect(400);
      await server().post('/blocks').send({ ...meeting, professionalId: 'pro-999' }).expect(400);
      const res = await server().post('/blocks').send({ professionalId: null, startsAt: '2026-11-19T11:00:00', reason: '' }).expect(400);
      expect(res.body.message).toEqual([
        'O início do bloqueio (startsAt) deve incluir data, hora e fuso horário (ex.: 2026-11-16T11:00:00.000Z).',
        'O fim do bloqueio (endsAt) deve incluir data, hora e fuso horário (ex.: 2026-11-16T11:00:00.000Z).',
        'O fim do bloqueio (endsAt) não é uma data válida.',
        'O motivo (reason) é obrigatório.',
      ]);
    });
  });

  describe('GET /reports/occupancy', () => {
    const report = (query: string) => request(app.getHttpServer()).get(`/reports/occupancy${query}`);

    it('200 with one row per professional and the total', async () => {
      const res = await report('?from=2026-11-16&to=2026-11-20').expect(200);
      expect(res.body.professionals[0]).toEqual({
        professionalId: 'pro-1',
        professionalName: 'Profissional Teste A',
        availableMinutes: 2700,
        bookedMinutes: 390,
        occupancyRate: 14.4,
        scheduled: 13,
        confirmed: 0,
        completed: 0,
        cancelled: 1,
        noShow: 0,
        noShowRate: null,
      });
      expect(res.body.total).toEqual({
        availableMinutes: 6300,
        bookedMinutes: 910,
        occupancyRate: 14.4,
        scheduled: 30,
        confirmed: 0,
        completed: 0,
        cancelled: 2,
        noShow: 0,
        noShowRate: null,
      });
    });

    it('400 for a missing, inverted or too long period', async () => {
      await report('').expect(400);
      await report('?from=2026-11-20&to=2026-11-16').expect(400);
      const tooLong = await report('?from=2026-11-01&to=2027-06-01').expect(400);
      expect(tooLong.body.message).toBe('O período pode ter no máximo 92 dias (foram pedidos 213).');
    });
  });

  describe('POST and PATCH /professionals', () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-11-13T12:00:00.000Z'));
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    const server = () => request(app.getHttpServer());
    const valid = {
      name: 'Profissional Teste D',
      specialty: 'Cardiologia',
      workStart: '07:00',
      workEnd: '12:00',
      slotMinutes: 30,
      workDays: [2, 4],
    };

    it('201 creates a professional that can be booked, blocked and appears in the report', async () => {
      const created = await server().post('/professionals').send(valid).expect(201);
      expect(created.body).toEqual({ id: expect.any(String), ...valid });
      const id = created.body.id as string;

      await server()
        .post('/appointments')
        .send({ professionalId: id, patientId: 'pat-1', startsAt: '2026-11-17T10:00:00.000Z', durationMinutes: 30 })
        .expect(201);
      await server()
        .post('/blocks')
        .send({ professionalId: id, startsAt: '2026-11-19T10:00:00.000Z', endsAt: '2026-11-19T11:00:00.000Z', reason: 'Reunião (exemplo)' })
        .expect(201);
      const report = await server().get('/reports/occupancy?from=2026-11-16&to=2026-11-20').expect(200);
      // Tuesday and Thursday 07:00-12:00 (600 min) minus the 1 h block.
      expect(report.body.professionals.find((r: { professionalId: string }) => r.professionalId === id)).toMatchObject({
        availableMinutes: 540,
        bookedMinutes: 30,
        scheduled: 1,
      });
    });

    it('400 for invalid data, from the DTO (types) and from the rules', async () => {
      const types = await server().post('/professionals').send({ ...valid, slotMinutes: 'trinta', workDays: 'terça' }).expect(400);
      expect(types.body.message).toEqual([
        'A duração padrão (slotMinutes) deve ser um número inteiro de minutos.',
        'Os dias de atendimento (workDays) devem ser números inteiros de 1 (segunda) a 7 (domingo).',
        'Os dias de atendimento (workDays) devem ser uma lista de números de 1 (segunda) a 7 (domingo).',
      ]);
      await server().post('/professionals').send({ ...valid, workStart: '12:00', workEnd: '08:00' }).expect(400);
      await server().post('/professionals').send({ ...valid, workDays: [1, 8] }).expect(400);
      await server().patch('/professionals/pro-1').send({ workStart: '18:00' }).expect(400);
      await server().patch('/professionals/pro-1').send({ name: null }).expect(400);
    });

    it('409 for a duplicate name', async () => {
      const res = await server().post('/professionals').send({ ...valid, name: '  profissional teste a  ' }).expect(409);
      expect(res.body.message).toBe('Já existe um profissional com o nome Profissional Teste A.');
    });

    it('PATCH edits only the fields sent; 404 for an unknown professional', async () => {
      await server().patch('/professionals/pro-2').send({ specialty: 'Pediatria geral' }).expect(200);
      const res = await server().get('/professionals/pro-2').expect(200);
      expect(res.body).toEqual({
        id: 'pro-2',
        name: 'Profissional Teste B',
        specialty: 'Pediatria geral',
        workStart: '09:00',
        workEnd: '15:00',
        slotMinutes: 20,
        workDays: [1, 2, 3, 4, 5],
      });
      await server().patch('/professionals/pro-999').send({ name: 'Profissional Teste Z' }).expect(404);
    });

    it('PATCH 409 listing the scheduled appointments left out of the new schedule', async () => {
      const res = await server().patch('/professionals/pro-1').send({ workEnd: '14:00' }).expect(409);
      expect(res.body.appointments.map((a: { id: string }) => a.id)).toEqual(['apt-19', 'apt-26', 'apt-31', 'apt-37']);
      expect(res.body.message[0]).toContain('Profissional Teste A tem 4 consultas agendadas fora do novo horário');
      await server().patch('/professionals/pro-1').send({ workDays: [1, 2, 3, 4, 5] }).expect(200);
    });
  });

  describe('appointment status: confirm, cancel, complete, no-show and history', () => {
    // Frozen clock (13/11/2026 09:00 BRT), before the seed week. apt-1 starts on 16/11 at 08:00 BRT (11:00Z).
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-11-13T12:00:00.000Z'));
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    const server = () => request(app.getHttpServer());
    const act = (id: string, action: string, body?: object) => {
      const req = server().patch(`/appointments/${id}/${action}`);
      return body === undefined ? req : req.send(body);
    };

    it('confirm (200), again (409), then cancel with a reason (200); the history has both', async () => {
      const confirmed = await act('apt-1', 'confirm').expect(200);
      expect(confirmed.body).toMatchObject({ id: 'apt-1', status: 'confirmed' });
      const again = await act('apt-1', 'confirm').expect(409);
      expect(again.body).toEqual({ statusCode: 409, error: 'Conflict', message: 'Esta consulta já está confirmada.' });
      await act('apt-1', 'cancel', { reason: '  Paciente viajou  ' }).expect(200);

      const history = await server().get('/appointments/apt-1/history').expect(200);
      expect(history.body).toEqual([
        { id: expect.any(String), appointmentId: 'apt-1', action: 'confirm', previousStatus: 'scheduled', newStatus: 'confirmed', reason: null, changedAt: '2026-11-13T12:00:00.000Z' },
        { id: expect.any(String), appointmentId: 'apt-1', action: 'cancel', previousStatus: 'confirmed', newStatus: 'cancelled', reason: 'Paciente viajou', changedAt: '2026-11-13T12:00:00.000Z' },
      ]);
    });

    it('complete and no-show only from the start on (409 before), then nothing else changes it', async () => {
      const early = await act('apt-1', 'complete').expect(409);
      expect(early.body.message).toBe(
        'Esta consulta começa em 16/11/2026 às 08:00 (horário de Brasília) e só pode ser concluída a partir desse horário.',
      );
      await act('apt-1', 'no-show').expect(409);

      vi.setSystemTime(new Date('2026-11-16T11:00:00.000Z'));
      expect((await act('apt-1', 'no-show').expect(200)).body.status).toBe('no_show');
      for (const action of ['cancel', 'confirm', 'complete', 'no-show']) await act('apt-1', action).expect(409);
      await server().patch('/appointments/apt-1/reschedule').send({ startsAt: '2026-11-23T11:00:00.000Z' }).expect(409);
      expect((await act('apt-11', 'complete').expect(409)).body.message).toContain('só pode ser concluída'); // 09:00, not yet
      vi.setSystemTime(new Date('2026-11-16T12:00:00.000Z'));
      await act('apt-11', 'complete').expect(200);

      const history = await server().get('/appointments/apt-1/history').expect(200);
      expect(history.body.map((c: { previousStatus: string; newStatus: string }) => [c.previousStatus, c.newStatus])).toEqual([
        ['scheduled', 'no_show'],
      ]);
    });

    it('cancel is refused once the appointment started', async () => {
      vi.setSystemTime(new Date('2026-11-16T11:00:00.000Z'));
      const res = await act('apt-1', 'cancel').expect(409);
      expect(res.body.message).toBe(
        'Esta consulta começou em 16/11/2026 às 08:00 (horário de Brasília) e não pode mais ser cancelada. ' +
          'Marque a consulta como concluída ou como falta.',
      );
    });

    it('the seed completed appointment refuses every change', async () => {
      for (const action of ['no-show', 'cancel', 'confirm', 'complete']) await act('apt-3', action).expect(409);
      expect((await server().get('/appointments/apt-3/history').expect(200)).body).toEqual([]);
    });

    it('rescheduling a confirmed appointment puts it back to scheduled and records it', async () => {
      await act('apt-30', 'confirm').expect(200);
      const moved = await server().patch('/appointments/apt-30/reschedule').send({ startsAt: '2026-11-23T13:00:00.000Z' }).expect(200);
      expect(moved.body.status).toBe('scheduled');
      const history = await server().get('/appointments/apt-30/history').expect(200);
      expect(history.body.map((c: { action: string }) => c.action)).toEqual(['confirm', 'reschedule']);
    });

    it('404 for an unknown appointment in every action and in the history', async () => {
      for (const action of ['confirm', 'cancel', 'complete', 'no-show']) {
        expect((await act('apt-999', action).expect(404)).body.message).toBe('Consulta não encontrada.');
      }
      await server().get('/appointments/apt-999/history').expect(404);
    });

    it('400 for a reason longer than 500 characters or not a text, and nothing changes', async () => {
      const long = await act('apt-1', 'confirm', { reason: 'x'.repeat(501) }).expect(400);
      expect(long.body.message).toEqual(['O motivo (reason) pode ter no máximo 500 caracteres.']);
      await act('apt-1', 'cancel', { reason: 42 }).expect(400);
      expect((await server().get('/appointments/apt-1').expect(200)).body.status).toBe('scheduled');
      expect((await server().get('/appointments/apt-1/history').expect(200)).body).toEqual([]);
      // Exactly 500, null and blank are fine.
      await act('apt-1', 'confirm', { reason: 'x'.repeat(500) }).expect(200);
      await act('apt-1', 'cancel', { reason: '   ' }).expect(200);
      const history = await server().get('/appointments/apt-1/history').expect(200);
      expect(history.body.map((c: { reason: string | null }) => c.reason?.length ?? null)).toEqual([500, null]);
      await act('apt-11', 'confirm', { reason: null }).expect(200);
    });

    it('a confirmed appointment still holds its slot and blocks a schedule block', async () => {
      await act('apt-30', 'confirm').expect(200);
      await server()
        .post('/appointments')
        .send({ patientId: 'pat-5', professionalId: 'pro-1', startsAt: '2026-11-19T12:30:00.000Z', durationMinutes: 30 })
        .expect(409);
      await server()
        .post('/blocks')
        .send({ professionalId: 'pro-1', startsAt: '2026-11-19T12:00:00.000Z', endsAt: '2026-11-19T14:00:00.000Z', reason: 'Reunião (exemplo)' })
        .expect(409);
    });

    it('the report counts confirmed and no-show appointments', async () => {
      await act('apt-12', 'confirm').expect(200);
      vi.setSystemTime(new Date('2026-11-16T23:00:00.000Z'));
      await act('apt-1', 'complete').expect(200);
      await act('apt-11', 'no-show').expect(200);
      const res = await server().get('/reports/occupancy?from=2026-11-16&to=2026-11-16').expect(200);
      expect(res.body.professionals[0]).toMatchObject({ bookedMinutes: 90, scheduled: 0, confirmed: 1, completed: 1, noShow: 1, noShowRate: 50 });
      expect(res.body.total).toMatchObject({ confirmed: 1, completed: 1, noShow: 1, noShowRate: 50 });
    });
  });

  describe('GET /professionals/:id/availability', () => {
    // Frozen clock (13/11/2026 09:00 BRT); seed anchored on 16/11/2026, holiday on 07/12.
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-11-13T12:00:00.000Z'));
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    const server = () => request(app.getHttpServer());
    const availability = (professionalId: string, query: string) =>
      server().get(`/professionals/${professionalId}/availability${query}`);
    const timesOf = (body: { slots: { time: string }[] }) => body.slots.map((s) => s.time);
    const PRO1_DAY = [
      '08:00', '08:30', '09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '12:00',
      '12:30', '13:00', '13:30', '14:00', '14:30', '15:00', '15:30', '16:00', '16:30',
    ];

    it('200 with the free slots: UTC startsAt and Brasília time', async () => {
      const res = await availability('pro-1', '?date=2026-11-19').expect(200);
      expect(res.body).toMatchObject({ professionalId: 'pro-1', date: '2026-11-19', slotMinutes: 30, durationMinutes: 30, reason: null });
      expect(timesOf(res.body)).toEqual(PRO1_DAY.filter((t) => t !== '09:30' && t !== '14:30')); // apt-30, apt-31
      expect(res.body.slots[0]).toEqual({ startsAt: '2026-11-19T11:00:00.000Z', time: '08:00' });
    });

    it('200 with an empty list and the reason', async () => {
      const res = await availability('pro-1', '?date=2026-12-07').expect(200);
      expect(res.body).toEqual({
        professionalId: 'pro-1',
        date: '2026-12-07',
        slotMinutes: 30,
        durationMinutes: 30,
        slots: [],
        reason: { code: 'blocked', message: 'A clínica não atende nesse dia: Feriado (exemplo), em 07/12/2026 (dia inteiro).' },
      });
      const saturday = await availability('pro-2', '?date=2026-11-21').expect(200);
      expect(saturday.body.reason.code).toBe('not_working_day');
    });

    it('patientId, durationMinutes and excludeAppointmentId', async () => {
      const patient = await availability('pro-2', '?date=2026-11-20&patientId=pat-20').expect(200);
      expect(timesOf(patient.body)).not.toContain('14:20'); // pat-20 has apt-39 with pro-3 from 14:20 to 15:00
      expect(timesOf(patient.body)).not.toContain('14:40');
      const hour = await availability('pro-1', '?date=2026-11-23&durationMinutes=60').expect(200);
      expect(hour.body).toMatchObject({ slotMinutes: 30, durationMinutes: 60 });
      expect(timesOf(hour.body).at(-1)).toBe('16:00');
      const reschedule = await availability(
        'pro-1',
        '?date=2026-11-19&durationMinutes=30&patientId=pat-11&excludeAppointmentId=apt-30',
      ).expect(200);
      expect(timesOf(reschedule.body)).toContain('09:30');
    });

    it('changes after booking and cancelling an appointment', async () => {
      const booked = await server()
        .post('/appointments')
        .send({ patientId: 'pat-5', professionalId: 'pro-1', startsAt: '2026-11-23T11:00:00.000Z', durationMinutes: 30 })
        .expect(201);
      expect(timesOf((await availability('pro-1', '?date=2026-11-23').expect(200)).body)).not.toContain('08:00');

      await server().patch(`/appointments/${booked.body.id}/cancel`).expect(200);
      expect(timesOf((await availability('pro-1', '?date=2026-11-23').expect(200)).body)).toEqual(PRO1_DAY);
    });

    it('changes after creating and removing a block', async () => {
      const block = await server()
        .post('/blocks')
        .send({ professionalId: 'pro-1', startsAt: '2026-11-23T13:00:00.000Z', endsAt: '2026-11-23T14:00:00.000Z', reason: 'Reunião (exemplo)' })
        .expect(201);
      const blocked = timesOf((await availability('pro-1', '?date=2026-11-23').expect(200)).body);
      expect(blocked).toEqual(PRO1_DAY.filter((t) => t !== '10:00' && t !== '10:30'));

      await server().delete(`/blocks/${block.body.id}`).expect(204);
      expect(timesOf((await availability('pro-1', '?date=2026-11-23').expect(200)).body)).toEqual(PRO1_DAY);
    });

    it.each([
      ['pro-999', '?date=2026-11-23', 404, 'Profissional não encontrado.'],
      ['pro-1', '', 400, 'Informe o dia com date (AAAA-MM-DD).'],
      ['pro-1', '?date=', 400, 'Informe o dia com date (AAAA-MM-DD).'],
      ['pro-1', '?date=2027-02-30', 400, 'O parâmetro date deve ser uma data válida no formato AAAA-MM-DD.'],
      ['pro-1', '?date=2026-11-23&date=2026-11-23', 400, 'O parâmetro date deve ser uma data válida no formato AAAA-MM-DD.'],
      ['pro-1', '?date=2026-11-23&durationMinutes=7', 400, 'A duração (durationMinutes) deve ser um número inteiro de 5 a 240 minutos, múltiplo de 5.'],
      ['pro-1', '?date=2026-11-23&durationMinutes=', 400, 'A duração (durationMinutes) deve ser um número inteiro de 5 a 240 minutos, múltiplo de 5.'],
      ['pro-1', '?date=2026-11-23&durationMinutes=30&durationMinutes=30', 400, 'A duração (durationMinutes) deve ser um número inteiro de 5 a 240 minutos, múltiplo de 5.'],
      ['pro-1', '?date=2026-11-23&patientId=pat-999', 400, 'Paciente não encontrado.'],
      ['pro-1', '?date=2026-11-23&patientId=', 400, 'Paciente não encontrado.'],
      ['pro-1', '?date=2026-11-23&patientId=pat-1&patientId=pat-1', 400, 'Paciente não encontrado.'],
      ['pro-1', '?date=2026-11-23&excludeAppointmentId=apt-999', 404, 'Consulta não encontrada.'],
      ['pro-1', '?date=2026-11-23&excludeAppointmentId=', 404, 'Consulta não encontrada.'],
      ['pro-1', '?date=2026-11-23&excludeAppointmentId=apt-1&excludeAppointmentId=apt-1', 404, 'Consulta não encontrada.'],
      ['pro-1', '?date=2026-11-12&durationMinutes=7', 400, 'A duração (durationMinutes) deve ser um número inteiro de 5 a 240 minutos, múltiplo de 5.'],
    ])('%s%s -> %i', async (professionalId, query, status, message) => {
      const res = await availability(professionalId, query).expect(status);
      expect(res.body.message).toBe(message);
    });
  });
});
