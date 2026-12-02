export interface Professional {
  id: string;
  name: string;
  specialty: string;
  workStart: string;
  workEnd: string;
  slotMinutes: number;
  /** ISO weekdays in Brasília time: 1 = Monday ... 7 = Sunday. */
  workDays: number[];
}

export interface ScheduleBlock {
  id: string;
  /** `null` blocks the whole clinic. */
  professionalId: string | null;
  startsAt: string;
  endsAt: string;
  reason: string;
  createdAt: string;
}

export interface Patient {
  id: string;
  name: string;
  phone: string;
  birthDate: string;
}

/** Open: scheduled, confirmed. Final: cancelled, completed, no_show. */
export type AppointmentStatus = 'scheduled' | 'confirmed' | 'cancelled' | 'completed' | 'no_show';

export interface Appointment {
  id: string;
  patientId: string;
  professionalId: string;
  startsAt: string;
  durationMinutes: number;
  status: AppointmentStatus;
  notes?: string;
  createdAt: string;
}

export const STATUS_LABEL: Record<AppointmentStatus, string> = {
  scheduled: 'Agendada',
  confirmed: 'Confirmada',
  cancelled: 'Cancelada',
  completed: 'Concluída',
  no_show: 'Falta',
};

export interface AvailableSlot {
  /** UTC, ready for POST /appointments or the reschedule route. */
  startsAt: string;
  /** Brasília wall clock, "HH:MM". */
  time: string;
}

export type AvailabilityReasonCode =
  | 'past_date'
  | 'not_working_day'
  | 'shift_too_short'
  | 'day_over'
  | 'blocked'
  | 'fully_booked'
  | 'patient_unavailable';

/** GET /professionals/:id/availability */
export interface Availability {
  professionalId: string;
  date: string;
  slotMinutes: number;
  durationMinutes: number;
  slots: AvailableSlot[];
  /** `null` when there are slots; otherwise why there are none, with a message ready to show. */
  reason: { code: AvailabilityReasonCode; message: string } | null;
}

export interface OccupancyRow {
  availableMinutes: number;
  bookedMinutes: number;
  /** Percent with one decimal place, e.g. 14.4. */
  occupancyRate: number;
  scheduled: number;
  confirmed: number;
  completed: number;
  cancelled: number;
  noShow: number;
  /** noShow / (completed + noShow) in percent, one decimal place; `null` when both are 0. */
  noShowRate: number | null;
}

export interface OccupancyReport {
  from: string;
  to: string;
  professionals: (OccupancyRow & { professionalId: string; professionalName: string })[];
  total: OccupancyRow;
}
