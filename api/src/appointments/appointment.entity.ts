/** Open: scheduled, confirmed. Final: cancelled, completed, no_show. See appointment-status.ts. */
export type AppointmentStatus = 'scheduled' | 'confirmed' | 'cancelled' | 'completed' | 'no_show';

export interface Appointment {
  id: string;
  patientId: string;
  professionalId: string;
  startsAt: string; // ISO 8601
  durationMinutes: number;
  status: AppointmentStatus;
  notes?: string;
  createdAt: string;
}
