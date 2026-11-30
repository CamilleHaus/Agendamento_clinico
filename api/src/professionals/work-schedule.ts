import { clinicMinutesOfDay, clinicWeekday, parseHHMM } from '../appointments/clinic-time.js';
import type { Professional } from './professional.entity.js';

type Schedule = Pick<Professional, 'workStart' | 'workEnd' | 'workDays'>;

/** Whether the appointment starting at `start` falls on one of the schedule's working days (Brasília weekday). */
export function isWorkDay(schedule: Schedule, start: Date): boolean {
  return schedule.workDays.includes(clinicWeekday(start));
}

/**
 * Whether [start, start + duration) is within the working hours (wall-clock Brasília time).
 * Checking the end against workEnd also rejects appointments that would cross midnight, so the
 * start day is the only one `isWorkDay` needs to check.
 */
export function isWithinWorkHours(schedule: Schedule, start: Date, durationMinutes: number): boolean {
  const startMinutes = clinicMinutesOfDay(start);
  return startMinutes >= parseHHMM(schedule.workStart) && startMinutes + durationMinutes <= parseHHMM(schedule.workEnd);
}
