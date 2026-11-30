import { BadRequestException, ConflictException, HttpException, NotFoundException } from '@nestjs/common';
import { ProfessionalsService } from './professionals.service.js';

const valid = {
  name: 'Profissional Teste D',
  specialty: 'Cardiologia',
  workStart: '07:00',
  workEnd: '12:00',
  slotMinutes: 30,
  workDays: [4, 2],
};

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

const messageOf = (error: HttpException) => (error.getResponse() as { message: string | string[] }).message;

describe('ProfessionalsService', () => {
  let service: ProfessionalsService;

  beforeEach(() => {
    service = new ProfessionalsService();
  });

  describe('create', () => {
    it('creates a professional with a new id, trimmed texts and sorted days', () => {
      const created = service.create({ ...valid, name: '  Profissional Teste D ', specialty: ' Cardiologia ' });
      expect(created).toEqual({ id: expect.any(String), ...valid, workDays: [2, 4] });
      expect(created.id).not.toMatch(/^pro-[123]$/);
      expect(service.findById(created.id)).toBe(created);
    });

    it('accepts the limits: 00:00 to 24:00, 5 and 240 minutes, every day', () => {
      expect(service.create({ ...valid, workStart: '00:00', workEnd: '24:00', slotMinutes: 5, workDays: [1, 2, 3, 4, 5, 6, 7] }).workEnd).toBe('24:00');
      expect(service.create({ ...valid, name: 'Profissional Teste E', slotMinutes: 240 }).slotMinutes).toBe(240);
    });

    it.each([
      [{ name: '   ' }, 'O nome (name) é obrigatório.'],
      [{ specialty: '' }, 'A especialidade (specialty) é obrigatória.'],
      [{ workStart: '25:00' }, 'O início do expediente (workStart) deve estar no formato HH:MM, de 00:00 a 24:00.'],
      [{ workStart: '7:00' }, 'O início do expediente (workStart) deve estar no formato HH:MM, de 00:00 a 24:00.'],
      [{ workEnd: '24:30' }, 'O fim do expediente (workEnd) deve estar no formato HH:MM, de 00:00 a 24:00.'],
      [{ workStart: '12:00', workEnd: '08:00' }, 'O início do expediente (12:00) deve ser antes do fim (08:00).'],
      [{ workStart: '12:00', workEnd: '12:00' }, 'O início do expediente (12:00) deve ser antes do fim (12:00).'],
      [{ slotMinutes: 7 }, 'A duração padrão (slotMinutes) deve ser um número inteiro de 5 a 240 minutos, múltiplo de 5.'],
      [{ slotMinutes: 0 }, 'A duração padrão (slotMinutes) deve ser um número inteiro de 5 a 240 minutos, múltiplo de 5.'],
      [{ slotMinutes: 245 }, 'A duração padrão (slotMinutes) deve ser um número inteiro de 5 a 240 minutos, múltiplo de 5.'],
      [{ workDays: [] }, 'Os dias de atendimento (workDays) devem ter pelo menos um dia.'],
      [{ workDays: [1, 8] }, 'Os dias de atendimento (workDays) devem ser números de 1 (segunda) a 7 (domingo).'],
      [{ workDays: [0] }, 'Os dias de atendimento (workDays) devem ser números de 1 (segunda) a 7 (domingo).'],
      [{ workDays: [2, 2] }, 'Os dias de atendimento (workDays) não podem ter dias repetidos.'],
    ])('400 for %o', (change, message) => {
      const before = service.findAll().length;
      expect(messageOf(expectHttpError(() => service.create({ ...valid, ...change }), BadRequestException))).toBe(message);
      expect(service.findAll()).toHaveLength(before);
    });

    it('lists every message when several rules fail', () => {
      const error = expectHttpError(() => service.create({ ...valid, name: '', slotMinutes: 7 }), BadRequestException);
      expect(messageOf(error)).toEqual([
        'O nome (name) é obrigatório.',
        'A duração padrão (slotMinutes) deve ser um número inteiro de 5 a 240 minutos, múltiplo de 5.',
      ]);
    });

    it.each(['Profissional Teste A', '  profissional teste a  ', 'PROFISSIONAL TESTE A'])('409 for a duplicate name (%s)', (name) => {
      expect(messageOf(expectHttpError(() => service.create({ ...valid, name }), ConflictException))).toBe(
        'Já existe um profissional com o nome Profissional Teste A.',
      );
    });

    it('accents count: "Profissional Testé A" is a different name', () => {
      expect(service.create({ ...valid, name: 'Profissional Testé A' }).name).toBe('Profissional Testé A');
    });
  });

  describe('withChanges and apply (partial edit)', () => {
    it('keeps the fields not sent, and only apply() stores the result', () => {
      const next = service.withChanges('pro-2', { specialty: 'Pediatria geral' });
      expect(next).toEqual({ ...service.findOne('pro-2'), specialty: 'Pediatria geral' });
      expect(service.findOne('pro-2').specialty).toBe('Pediatria');

      service.apply(next);
      expect(service.findOne('pro-2')).toEqual(next);
    });

    it('validates the final result: a new workEnd against the current workStart (and vice versa)', () => {
      expect(messageOf(expectHttpError(() => service.withChanges('pro-1', { workEnd: '07:30' }), BadRequestException))).toBe(
        'O início do expediente (08:00) deve ser antes do fim (07:30).',
      );
      expect(messageOf(expectHttpError(() => service.withChanges('pro-1', { workStart: '18:00' }), BadRequestException))).toBe(
        'O início do expediente (18:00) deve ser antes do fim (17:00).',
      );
      expect(service.withChanges('pro-1', { workStart: '18:00', workEnd: '22:00' }).workStart).toBe('18:00');
    });

    it('does not conflict with its own name, but does with another one', () => {
      expect(service.withChanges('pro-1', { name: ' PROFISSIONAL TESTE A ' }).name).toBe('PROFISSIONAL TESTE A');
      expectHttpError(() => service.withChanges('pro-1', { name: 'Profissional Teste B' }), ConflictException);
    });

    it('404 for an unknown professional', () => {
      expect(expectHttpError(() => service.withChanges('pro-999', { name: 'Profissional Teste Z' }), NotFoundException).message).toBe(
        'Profissional não encontrado.',
      );
    });
  });
});
