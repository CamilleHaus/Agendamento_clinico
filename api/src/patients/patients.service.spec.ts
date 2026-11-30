import { BadRequestException, ConflictException, HttpException, NotFoundException } from '@nestjs/common';
import { PatientsService, phoneDigits } from './patients.service.js';

// Frozen clock: Friday 13/11/2026 09:00 in Brasília (12:00Z).
const NOW = new Date('2026-11-13T12:00:00.000Z');

const valid = { name: 'Paciente Teste 21', phone: '(00) 00000-0021', birthDate: '1990-01-01' };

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

describe('PatientsService', () => {
  let service: PatientsService;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    service = new PatientsService();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('phoneDigits keeps only the digits', () => {
    expect(phoneDigits('(00) 00000-0001')).toBe('00000000001');
  });

  describe('create', () => {
    it('creates a valid patient and stores the phone exactly as sent', () => {
      const created = service.create(valid);
      expect(created).toMatchObject(valid);
      expect(service.findById(created.id)).toEqual(created);

      const unmasked = service.create({ ...valid, name: 'Paciente Teste 22', phone: '0000000022' });
      expect(unmasked.phone).toBe('0000000022'); // 10 digits, no mask, kept as is
    });

    it.each(['1234', '(00) 0000-000', '000000000001', '(00) 00000-00ab', '+00 00000 0001x'])(
      'rejects the phone %s (400)',
      (phone) => {
        const error = expectHttpError(() => service.create({ ...valid, phone }), BadRequestException);
        expect(messageOf(error)).toBe('O telefone (phone) deve ter 10 ou 11 dígitos, com DDD (ex.: (00) 00000-0000).');
      },
    );

    it.each([
      ['2030-01-01', 'A data de nascimento (birthDate) não pode ser uma data futura.'],
      ['2026-11-14', 'A data de nascimento (birthDate) não pode ser uma data futura.'],
      ['1890-01-01', 'A data de nascimento (birthDate) não pode ser de mais de 120 anos atrás.'],
      ['1906-11-12', 'A data de nascimento (birthDate) não pode ser de mais de 120 anos atrás.'],
      ['2026-02-30', 'A data de nascimento (birthDate) deve ser uma data válida no formato AAAA-MM-DD (ex.: 1990-05-12).'],
      ['1990-01-01T00:00:00Z', 'A data de nascimento (birthDate) deve ser uma data válida no formato AAAA-MM-DD (ex.: 1990-05-12).'],
    ])('rejects the birth date %s (400)', (birthDate, message) => {
      const error = expectHttpError(() => service.create({ ...valid, birthDate }), BadRequestException);
      expect(messageOf(error)).toBe(message);
    });

    it('accepts the limits: born today, and exactly 120 years ago', () => {
      expect(service.create({ ...valid, birthDate: '2026-11-13' }).birthDate).toBe('2026-11-13');
      expect(service.create({ ...valid, phone: '(00) 00000-0022', birthDate: '1906-11-13' }).birthDate).toBe('1906-11-13');
    });

    it('uses the Brasília calendar day for "today", not the UTC one', () => {
      // 23:00 on 13/11 in Brasília is already 14/11 in UTC: being born on 14/11 is still in the future.
      vi.setSystemTime(new Date('2026-11-14T02:00:00.000Z'));
      expectHttpError(() => service.create({ ...valid, birthDate: '2026-11-14' }), BadRequestException);
      // 00:30 on 14/11 in Brasília: now it is today.
      vi.setSystemTime(new Date('2026-11-14T03:30:00.000Z'));
      expect(service.create({ ...valid, birthDate: '2026-11-14' }).birthDate).toBe('2026-11-14');
    });

    it('lists every message when both phone and birth date are invalid', () => {
      const error = expectHttpError(() => service.create({ ...valid, phone: '1234', birthDate: '2030-01-01' }), BadRequestException);
      expect(messageOf(error)).toEqual([
        'O telefone (phone) deve ter 10 ou 11 dígitos, com DDD (ex.: (00) 00000-0000).',
        'A data de nascimento (birthDate) não pode ser uma data futura.',
      ]);
    });

    it.each(['(00) 00000-0001', '00000000001', '00 00000 0001'])(
      'rejects a phone already in use, with or without mask (%s -> 409)',
      (phone) => {
        const error = expectHttpError(() => service.create({ ...valid, phone }), ConflictException);
        expect(messageOf(error)).toBe(`O telefone ${phone} já está cadastrado para Paciente Teste 01.`);
      },
    );

    it('does not create anything when rejected', () => {
      const before = service.findAll().length;
      expectHttpError(() => service.create({ ...valid, phone: '(00) 00000-0001' }), ConflictException);
      expect(service.findAll()).toHaveLength(before);
    });
  });

  describe('update', () => {
    it('changes only the fields sent', () => {
      const updated = service.update('pat-5', { name: 'Paciente Teste 05 Editado' });
      expect(updated).toEqual({ id: 'pat-5', name: 'Paciente Teste 05 Editado', phone: '(00) 00000-0005', birthDate: '1990-01-01' });
      expect(service.findById('pat-5')?.name).toBe('Paciente Teste 05 Editado');
    });

    it('accepts the patient’s own phone, with or without mask', () => {
      expect(service.update('pat-5', { phone: '(00) 00000-0005' }).phone).toBe('(00) 00000-0005');
      expect(service.update('pat-5', { phone: '00000000005' }).phone).toBe('00000000005');
    });

    it('rejects another patient’s phone (409) and keeps the data', () => {
      const error = expectHttpError(() => service.update('pat-5', { phone: '(00) 00000-0001' }), ConflictException);
      expect(messageOf(error)).toBe('O telefone (00) 00000-0001 já está cadastrado para Paciente Teste 01.');
      expect(service.findById('pat-5')?.phone).toBe('(00) 00000-0005');
    });

    it('applies the same validations as create (400) and keeps the data', () => {
      expectHttpError(() => service.update('pat-5', { phone: '123' }), BadRequestException);
      expectHttpError(() => service.update('pat-5', { birthDate: '2030-01-01' }), BadRequestException);
      expectHttpError(() => service.update('pat-5', { name: 'Outro', birthDate: '1890-01-01' }), BadRequestException);
      expect(service.findById('pat-5')).toEqual({ id: 'pat-5', name: 'Paciente Teste 05', phone: '(00) 00000-0005', birthDate: '1990-01-01' });
    });

    it('404 for an unknown patient', () => {
      const error = expectHttpError(() => service.update('pat-999', { name: 'Paciente Teste 99' }), NotFoundException);
      expect(messageOf(error)).toBe('Paciente não encontrado.');
    });
  });

  it('findById still returns undefined for an unknown patient (used by the appointment rules)', () => {
    expect(service.findById('pat-999')).toBeUndefined();
  });
});
