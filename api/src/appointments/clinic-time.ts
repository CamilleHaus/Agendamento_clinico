// Professionals' working hours (workStart/workEnd) are wall-clock times in
// Brasília time, while appointment instants are stored in UTC. These helpers
// convert between the two using the built-in Intl API, so DST rule changes are
// handled by the runtime's timezone database instead of a hard-coded offset.

export const CLINIC_TIME_ZONE = 'America/Sao_Paulo';

const clinicClock = new Intl.DateTimeFormat('en-US', {
  timeZone: CLINIC_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

/** Minutes since local midnight (Brasília time) for the given instant, including fractions. */
export function clinicMinutesOfDay(instant: Date): number {
  const parts = clinicClock.formatToParts(instant);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((p) => p.type === type)?.value);
  return (
    part('hour') * 60 +
    part('minute') +
    part('second') / 60 +
    instant.getUTCMilliseconds() / 60_000
  );
}

/** Wall-clock time in Brasília for the given instant, e.g. "08:30". */
export function formatClinicTime(instant: Date): string {
  return instant.toLocaleTimeString('pt-BR', {
    timeZone: CLINIC_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
}

const clinicCalendar = new Intl.DateTimeFormat('en-US', {
  timeZone: CLINIC_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/**
 * Calendar day in Brasília for the given instant, as "YYYY-MM-DD".
 * E.g. 2026-11-20T01:30:00Z is 22:30 on 19/11 in Brasília -> "2026-11-19".
 */
export function clinicDate(instant: Date): string {
  const parts = clinicCalendar.formatToParts(instant);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

/** "08:30" -> 510 */
export function parseHHMM(value: string): number {
  const [hours, minutes] = value.split(':').map(Number);
  return hours * 60 + minutes;
}

/** ISO weekday (1 = Monday ... 7 = Sunday) of the given instant's calendar day in Brasília. */
export function clinicWeekday(instant: Date): number {
  return isoWeekdayOf(clinicDate(instant));
}

/** ISO weekday (1 = Monday ... 7 = Sunday) of a calendar day "YYYY-MM-DD". */
export function isoWeekdayOf(day: string): number {
  return new Date(`${day}T00:00:00.000Z`).getUTCDay() || 7;
}

const offsetProbe = new Intl.DateTimeFormat('en-US', {
  timeZone: CLINIC_TIME_ZONE,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

/** First instant (Brasília midnight) of the calendar day "YYYY-MM-DD", as a UTC Date. */
export function clinicDayStart(day: string): Date {
  const guess = new Date(`${day}T00:00:00.000Z`);
  const parts = offsetProbe.formatToParts(guess);
  const part = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((p) => p.type === type)?.value);
  const wallClockAsUtc = Date.UTC(part('year'), part('month') - 1, part('day'), part('hour'), part('minute'), part('second'));
  // Brasília has had a fixed offset since 2019, so a single correction suffices.
  return new Date(guess.getTime() - (wallClockAsUtc - guess.getTime()));
}

/** "2027-01-25" -> "25/01/2027" */
export function formatDay(day: string): string {
  return day.split('-').reverse().join('/');
}

/**
 * A period [start, end) in Brasília time, in Portuguese:
 * "em 07/01/2027 das 11:00 às 12:00 (horário de Brasília)", "em 25/01/2027 (dia inteiro)",
 * "de 01/02/2027 a 05/02/2027 (dias inteiros)" or
 * "de 07/01/2027 às 18:00 a 08/01/2027 às 09:00 (horário de Brasília)".
 */
export function formatClinicPeriod(start: Date, end: Date): string {
  const startDay = clinicDate(start);
  const startTime = formatClinicTime(start);
  const endTime = formatClinicTime(end);
  if (startTime === '00:00' && endTime === '00:00') {
    const lastDay = clinicDate(new Date(end.getTime() - 1));
    return startDay === lastDay
      ? `em ${formatDay(startDay)} (dia inteiro)`
      : `de ${formatDay(startDay)} a ${formatDay(lastDay)} (dias inteiros)`;
  }
  const endDay = clinicDate(end);
  if (startDay === endDay) return `em ${formatDay(startDay)} das ${startTime} às ${endTime} (horário de Brasília)`;
  return `de ${formatDay(startDay)} às ${startTime} a ${formatDay(endDay)} às ${endTime} (horário de Brasília)`;
}
