import { ConflictException } from '@nestjs/common';
import { AppointmentAction, isOpen, nextStatus } from './appointment-status.js';
import type { AppointmentStatus } from './appointment.entity.js';

// An appointment on 02/02/2027 at 10:00 in Brasília (13:00Z).
const STARTS_AT = '2027-02-02T13:00:00.000Z';
const BEFORE = new Date('2027-02-02T12:59:59.999Z');
const AT_START = new Date(STARTS_AT); // "started" is startsAt <= now
const AFTER = new Date('2027-02-03T12:00:00.000Z');

const next = (status: AppointmentStatus, action: AppointmentAction, now: Date) =>
  nextStatus({ status, startsAt: STARTS_AT }, action, now);

function refusal(status: AppointmentStatus, action: AppointmentAction, now: Date): string {
  try {
    next(status, action, now);
  } catch (e) {
    expect(e).toBeInstanceOf(ConflictException);
    return (e as ConflictException).message;
  }
  throw new Error(`${action} on ${status} was allowed`);
}

describe('isOpen', () => {
  it.each([
    ['scheduled', true],
    ['confirmed', true],
    ['cancelled', false],
    ['completed', false],
    ['no_show', false],
  ] as const)('%s -> %s', (status, open) => {
    expect(isOpen(status)).toBe(open);
  });
});

describe('nextStatus: allowed transitions', () => {
  it.each([
    ['scheduled', 'confirm', BEFORE, 'confirmed'],
    ['scheduled', 'cancel', BEFORE, 'cancelled'],
    ['confirmed', 'cancel', BEFORE, 'cancelled'],
    ['scheduled', 'complete', AT_START, 'completed'],
    ['confirmed', 'complete', AFTER, 'completed'],
    ['scheduled', 'no_show', AT_START, 'no_show'],
    ['confirmed', 'no_show', AFTER, 'no_show'],
    ['scheduled', 'reschedule', BEFORE, 'scheduled'],
    ['confirmed', 'reschedule', BEFORE, 'scheduled'], // the confirmation was for the old time
  ] as const)('%s + %s -> %s', (status, action, now, expected) => {
    expect(next(status, action, now)).toBe(expected);
  });
});

describe('nextStatus: refusals (409)', () => {
  it.each([
    ['confirmed', 'confirm', 'Esta consulta já está confirmada.'],
    ['cancelled', 'cancel', 'Esta consulta já está cancelada.'],
    ['completed', 'complete', 'Esta consulta já está concluída.'],
    ['no_show', 'no_show', 'Esta consulta já está marcada como falta.'],
  ] as const)('same status: %s + %s', (status, action, message) => {
    expect(refusal(status, action, status === 'confirmed' || status === 'cancelled' ? BEFORE : AFTER)).toBe(message);
  });

  it.each([
    ['cancelled', 'confirm', BEFORE, 'Esta consulta está cancelada e não pode ser confirmada. Só consultas agendadas podem ser confirmadas.'],
    ['completed', 'confirm', AFTER, 'Esta consulta está concluída e não pode ser confirmada. Só consultas agendadas podem ser confirmadas.'],
    ['no_show', 'confirm', AFTER, 'Esta consulta está marcada como falta e não pode ser confirmada. Só consultas agendadas podem ser confirmadas.'],
    ['completed', 'cancel', AFTER, 'Esta consulta está concluída e não pode ser cancelada. Só consultas agendadas ou confirmadas podem ser canceladas.'],
    ['no_show', 'cancel', AFTER, 'Esta consulta está marcada como falta e não pode ser cancelada. Só consultas agendadas ou confirmadas podem ser canceladas.'],
    ['cancelled', 'complete', AFTER, 'Esta consulta está cancelada e não pode ser concluída. Só consultas agendadas ou confirmadas podem ser concluídas.'],
    ['no_show', 'complete', AFTER, 'Esta consulta está marcada como falta e não pode ser concluída. Só consultas agendadas ou confirmadas podem ser concluídas.'],
    ['cancelled', 'no_show', AFTER, 'Esta consulta está cancelada e não pode ser marcada como falta. Só consultas agendadas ou confirmadas podem ser marcadas como falta.'],
    ['completed', 'no_show', AFTER, 'Esta consulta está concluída e não pode ser marcada como falta. Só consultas agendadas ou confirmadas podem ser marcadas como falta.'],
    ['cancelled', 'reschedule', BEFORE, 'Esta consulta está cancelada e não pode ser remarcada. Só consultas agendadas ou confirmadas podem ser remarcadas.'],
    ['completed', 'reschedule', AFTER, 'Esta consulta está concluída e não pode ser remarcada. Só consultas agendadas ou confirmadas podem ser remarcadas.'],
    ['no_show', 'reschedule', AFTER, 'Esta consulta está marcada como falta e não pode ser remarcada. Só consultas agendadas ou confirmadas podem ser remarcadas.'],
  ] as const)('wrong status: %s + %s', (status, action, now, message) => {
    expect(refusal(status, action, now)).toBe(message);
  });

  it.each([
    ['scheduled', 'confirm', 'confirmada'],
    ['scheduled', 'cancel', 'cancelada'],
    ['confirmed', 'cancel', 'cancelada'],
    ['scheduled', 'reschedule', 'remarcada'],
    ['confirmed', 'reschedule', 'remarcada'],
  ] as const)('too late (from the start on): %s + %s', (status, action, done) => {
    const message =
      `Esta consulta começou em 02/02/2027 às 10:00 (horário de Brasília) e não pode mais ser ${done}. ` +
      'Marque a consulta como concluída ou como falta.';
    expect(refusal(status, action, AT_START)).toBe(message);
    expect(refusal(status, action, AFTER)).toBe(message);
  });

  it.each([
    ['scheduled', 'complete', 'concluída'],
    ['confirmed', 'complete', 'concluída'],
    ['scheduled', 'no_show', 'marcada como falta'],
    ['confirmed', 'no_show', 'marcada como falta'],
  ] as const)('too early (before the start): %s + %s', (status, action, done) => {
    expect(refusal(status, action, BEFORE)).toBe(
      `Esta consulta começa em 02/02/2027 às 10:00 (horário de Brasília) e só pode ser ${done} a partir desse horário.`,
    );
  });

  it('a final status is refused before the timing is checked', () => {
    expect(refusal('cancelled', 'confirm', AFTER)).toContain('Esta consulta está cancelada');
  });
});
