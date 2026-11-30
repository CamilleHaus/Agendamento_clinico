import { clinicDateISO, formatClinicDate, formatClinicTime } from './clinic-time';
import type { ScheduleBlock } from './types';

/** The day before "YYYY-MM-DD". */
function previousDay(day: string): string {
  return new Date(Date.parse(`${day}T00:00:00.000Z`) - 86_400_000).toISOString().slice(0, 10);
}

const dayOf = (iso: string) => clinicDateISO(new Date(iso));
const dmy = (day: string) => day.split('-').reverse().join('/');

/**
 * The block's period in Brasília time: "25/01/2027 (dia inteiro)", "01/02/2027 a 05/02/2027 (dias inteiros)",
 * "07/01/2027, 11:00–12:00" or "07/01/2027 18:00 a 08/01/2027 09:00".
 */
export function formatBlockPeriod(block: Pick<ScheduleBlock, 'startsAt' | 'endsAt'>): string {
  const startTime = formatClinicTime(block.startsAt);
  const endTime = formatClinicTime(block.endsAt);
  const startDay = dayOf(block.startsAt);
  if (startTime === '00:00' && endTime === '00:00') {
    const lastDay = previousDay(dayOf(block.endsAt));
    return startDay === lastDay ? `${dmy(startDay)} (dia inteiro)` : `${dmy(startDay)} a ${dmy(lastDay)} (dias inteiros)`;
  }
  if (startDay === dayOf(block.endsAt)) return `${formatClinicDate(block.startsAt)}, ${startTime}–${endTime}`;
  return `${formatClinicDate(block.startsAt)} ${startTime} a ${formatClinicDate(block.endsAt)} ${endTime}`;
}

/**
 * The part of the block that falls on the Brasília day `day`: "dia inteiro", "11:00–12:00",
 * "a partir das 18:00" or "até as 09:00". `undefined` when the block does not touch that day.
 */
export function blockLabelForDay(block: Pick<ScheduleBlock, 'startsAt' | 'endsAt'>, day: string): string | undefined {
  const startDay = dayOf(block.startsAt);
  // The end is exclusive: a block ending at 00:00 does not touch that day.
  const lastDay = dayOf(new Date(Date.parse(block.endsAt) - 1).toISOString());
  if (day < startDay || day > lastDay) return undefined;
  const from = day === startDay ? formatClinicTime(block.startsAt) : '00:00';
  const endsThatDay = day === dayOf(block.endsAt);
  const to = endsThatDay ? formatClinicTime(block.endsAt) : '24:00';
  if (from === '00:00' && to === '24:00') return 'dia inteiro';
  if (to === '24:00') return `a partir das ${from}`;
  if (from === '00:00') return `até as ${to}`;
  return `${from}–${to}`;
}

/** Blocks that have not ended yet at `now`. */
export function upcomingBlocks<T extends Pick<ScheduleBlock, 'endsAt'>>(blocks: T[], now: Date = new Date()): T[] {
  return blocks.filter((b) => Date.parse(b.endsAt) > now.getTime());
}
