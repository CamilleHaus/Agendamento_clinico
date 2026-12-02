import { agendaActions, hasStarted, msUntilActionsChange, rescheduleRefusal } from './appointment-actions';
import type { AppointmentStatus } from './types';
import { describeInEachTimeZone } from '@/test/time-zones';

// An appointment on 02/02/2027 at 10:00 in Brasília (13:00Z).
const STARTS_AT = '2027-02-02T13:00:00.000Z';
const START = Date.parse(STARTS_AT);
const BEFORE = START - 1;
const AFTER = START + 3_600_000;
const at = (status: AppointmentStatus) => ({ status, startsAt: STARTS_AT });

describe('agendaActions', () => {
  it.each([
    ['scheduled', BEFORE, ['confirm', 'reschedule', 'cancel']],
    ['confirmed', BEFORE, ['reschedule', 'cancel']],
    ['scheduled', START, ['complete', 'no_show']],
    ['confirmed', START, ['complete', 'no_show']],
    ['scheduled', AFTER, ['complete', 'no_show']],
    ['confirmed', AFTER, ['complete', 'no_show']],
    ['cancelled', BEFORE, []],
    ['cancelled', AFTER, []],
    ['completed', AFTER, []],
    ['no_show', AFTER, []],
  ] as const)('%s at %i', (status, now, expected) => {
    expect(agendaActions(at(status), now)).toEqual(expected);
  });

  it('switches exactly when the start arrives ("started" is startsAt <= now)', () => {
    expect(hasStarted(at('scheduled'), BEFORE)).toBe(false);
    expect(hasStarted(at('scheduled'), START)).toBe(true);
  });
});

describe('msUntilActionsChange', () => {
  it('is the time left until the start for an open appointment, and null otherwise', () => {
    expect(msUntilActionsChange(at('scheduled'), START - 60_000)).toBe(60_000);
    expect(msUntilActionsChange(at('confirmed'), BEFORE)).toBe(1);
    expect(msUntilActionsChange(at('scheduled'), START)).toBeNull();
    expect(msUntilActionsChange(at('cancelled'), BEFORE)).toBeNull();
  });
});

describeInEachTimeZone('rescheduleRefusal (the API message, in Brasília time)', () => {
  it('allows an open appointment before the start', () => {
    expect(rescheduleRefusal(at('scheduled'), BEFORE)).toBeNull();
    expect(rescheduleRefusal(at('confirmed'), BEFORE)).toBeNull();
  });

  it('refuses once it started', () => {
    expect(rescheduleRefusal(at('confirmed'), START)).toBe(
      'Esta consulta começou em 02/02/2027 às 10:00 (horário de Brasília) e não pode mais ser remarcada. ' +
        'Marque a consulta como concluída ou como falta.',
    );
  });

  it.each([
    ['cancelled', 'cancelada'],
    ['completed', 'concluída'],
    ['no_show', 'marcada como falta'],
  ] as const)('refuses a %s appointment', (status, text) => {
    expect(rescheduleRefusal(at(status), BEFORE)).toBe(
      `Esta consulta está ${text} e não pode ser remarcada. Só consultas agendadas ou confirmadas podem ser remarcadas.`,
    );
  });
});
