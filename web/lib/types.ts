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

export type AppointmentStatus = 'scheduled' | 'cancelled' | 'completed';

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
  cancelled: 'Cancelada',
  completed: 'Concluída',
};
