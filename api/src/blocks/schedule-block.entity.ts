export interface ScheduleBlock {
  id: string;
  /** `null` blocks the whole clinic (e.g. a holiday). */
  professionalId: string | null;
  startsAt: string; // UTC, ISO 8601
  endsAt: string; // UTC, ISO 8601; half-open interval [startsAt, endsAt)
  reason: string;
  createdAt: string;
}
