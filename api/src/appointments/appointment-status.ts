import { ConflictException } from '@nestjs/common';
import type { Appointment, AppointmentStatus } from './appointment.entity.js';
import { clinicDate, formatClinicTime, formatDay } from './clinic-time.js';

// Status life cycle of an appointment. Open statuses still hold the slot and can change;
// final ones never change again.
//
//   scheduled --confirm--> confirmed
//   scheduled | confirmed --cancel-->     cancelled   (before the start)
//   scheduled | confirmed --complete-->   completed   (from the start)
//   scheduled | confirmed --no_show-->    no_show     (from the start)
//   scheduled | confirmed --reschedule--> scheduled   (before the start; a confirmation was for the old time)

export type AppointmentAction = 'confirm' | 'cancel' | 'complete' | 'no_show' | 'reschedule';

const OPEN_STATUSES: readonly AppointmentStatus[] = ['scheduled', 'confirmed'];

/** Scheduled or confirmed: still holds the slot and can still change. */
export function isOpen(status: AppointmentStatus): boolean {
  return OPEN_STATUSES.includes(status);
}

interface Rule {
  from: readonly AppointmentStatus[];
  to: AppointmentStatus;
  /** `before`: only before the start; `after`: only from the start on. */
  when: 'before' | 'after';
  /** "confirmada", used as "não pode ser confirmada". */
  done: string;
  /** "confirmadas", used as "podem ser confirmadas". */
  donePlural: string;
}

const RULES: Record<AppointmentAction, Rule> = {
  confirm: { from: ['scheduled'], to: 'confirmed', when: 'before', done: 'confirmada', donePlural: 'confirmadas' },
  cancel: { from: OPEN_STATUSES, to: 'cancelled', when: 'before', done: 'cancelada', donePlural: 'canceladas' },
  complete: { from: OPEN_STATUSES, to: 'completed', when: 'after', done: 'concluída', donePlural: 'concluídas' },
  no_show: { from: OPEN_STATUSES, to: 'no_show', when: 'after', done: 'marcada como falta', donePlural: 'marcadas como falta' },
  reschedule: { from: OPEN_STATUSES, to: 'scheduled', when: 'before', done: 'remarcada', donePlural: 'remarcadas' },
};

/** "Esta consulta está ___": the status in Portuguese. */
const STATUS_TEXT: Record<AppointmentStatus, string> = {
  scheduled: 'agendada',
  confirmed: 'confirmada',
  cancelled: 'cancelada',
  completed: 'concluída',
  no_show: 'marcada como falta',
};

const FROM_TEXT = (from: readonly AppointmentStatus[]) =>
  from.length === 1 ? `consultas ${STATUS_TEXT[from[0]]}s` : 'consultas agendadas ou confirmadas';

/** "02/02/2027 às 10:00 (horário de Brasília)" */
function startText(startsAt: string): string {
  const start = new Date(startsAt);
  return `${formatDay(clinicDate(start))} às ${formatClinicTime(start)} (horário de Brasília)`;
}

/**
 * The status the appointment goes to with `action` at `now`, or a 409 explaining why not.
 * "Started" is `startsAt <= now`, the same comparison the booking rules use for "in the past".
 */
export function nextStatus(
  appointment: Pick<Appointment, 'status' | 'startsAt'>,
  action: AppointmentAction,
  now: Date,
): AppointmentStatus {
  const rule = RULES[action];
  const { status } = appointment;

  if (action !== 'reschedule' && status === rule.to) {
    throw new ConflictException(`Esta consulta já está ${STATUS_TEXT[status]}.`);
  }
  if (!rule.from.includes(status)) {
    throw new ConflictException(
      `Esta consulta está ${STATUS_TEXT[status]} e não pode ser ${rule.done}. ` +
        `Só ${FROM_TEXT(rule.from)} podem ser ${rule.donePlural}.`,
    );
  }

  const started = Date.parse(appointment.startsAt) <= now.getTime();
  if (rule.when === 'before' && started) {
    throw new ConflictException(
      `Esta consulta começou em ${startText(appointment.startsAt)} e não pode mais ser ${rule.done}. ` +
        `Marque a consulta como concluída ou como falta.`,
    );
  }
  if (rule.when === 'after' && !started) {
    throw new ConflictException(
      `Esta consulta começa em ${startText(appointment.startsAt)} e só pode ser ${rule.done} a partir desse horário.`,
    );
  }
  return rule.to;
}

/** One successful status change, kept in memory (GET /appointments/:id/history). */
export interface StatusChange {
  id: string;
  appointmentId: string;
  action: AppointmentAction;
  previousStatus: AppointmentStatus;
  newStatus: AppointmentStatus;
  reason: string | null;
  changedAt: string; // UTC, ISO 8601
}
