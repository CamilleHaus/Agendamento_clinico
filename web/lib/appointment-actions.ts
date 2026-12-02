import { formatClinicDate, formatClinicTime } from './clinic-time';
import type { Appointment, AppointmentStatus } from './types';

// Which buttons the agenda shows for an appointment. The API decides (and refuses with 409);
// this only hides the buttons that would be refused, with the same rules:
//   scheduled, before the start:            Confirmar, Remarcar, Cancelar
//   confirmed, before the start:            Remarcar, Cancelar
//   scheduled or confirmed, from the start: Concluir, Marcar falta
//   cancelled, completed or no-show:        nothing

export type AgendaAction = 'confirm' | 'reschedule' | 'cancel' | 'complete' | 'no_show';

type Timed = Pick<Appointment, 'status' | 'startsAt'>;

export function isOpen(status: AppointmentStatus): boolean {
  return status === 'scheduled' || status === 'confirmed';
}

/** "Started" is startsAt <= now, like the API. */
export function hasStarted(appointment: Pick<Appointment, 'startsAt'>, now: number): boolean {
  return Date.parse(appointment.startsAt) <= now;
}

export function agendaActions(appointment: Timed, now: number): AgendaAction[] {
  if (!isOpen(appointment.status)) return [];
  if (hasStarted(appointment, now)) return ['complete', 'no_show'];
  return appointment.status === 'scheduled' ? ['confirm', 'reschedule', 'cancel'] : ['reschedule', 'cancel'];
}

/**
 * Milliseconds until the buttons change on their own (when the start arrives), or `null` when they
 * never change again (a final status, or already started).
 */
export function msUntilActionsChange(appointment: Timed, now: number): number | null {
  if (!isOpen(appointment.status) || hasStarted(appointment, now)) return null;
  return Date.parse(appointment.startsAt) - now;
}

const STATUS_TEXT: Record<AppointmentStatus, string> = {
  scheduled: 'agendada',
  confirmed: 'confirmada',
  cancelled: 'cancelada',
  completed: 'concluída',
  no_show: 'marcada como falta',
};

/**
 * Why the appointment can no longer be rescheduled at `now` (default: the current instant), with
 * the API's own 409 message, or `null` when it can.
 */
export function rescheduleRefusal(appointment: Timed, now: number = Date.now()): string | null {
  if (!isOpen(appointment.status)) {
    return (
      `Esta consulta está ${STATUS_TEXT[appointment.status]} e não pode ser remarcada. ` +
      'Só consultas agendadas ou confirmadas podem ser remarcadas.'
    );
  }
  if (hasStarted(appointment, now)) {
    return (
      `Esta consulta começou em ${formatClinicDate(appointment.startsAt)} às ${formatClinicTime(appointment.startsAt)} ` +
      '(horário de Brasília) e não pode mais ser remarcada. Marque a consulta como concluída ou como falta.'
    );
  }
  return null;
}
