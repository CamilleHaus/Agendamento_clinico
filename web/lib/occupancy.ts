import type { OccupancyReport } from './types';

const DAY_MS = 86_400_000;

const shift = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00.000Z`) + days * DAY_MS).toISOString().slice(0, 10);

/** Monday to Sunday of the week containing `today` ("YYYY-MM-DD", a Brasília calendar day). */
export function weekOf(today: string): { from: string; to: string } {
  const weekday = new Date(`${today}T00:00:00.000Z`).getUTCDay() || 7; // 1 = Monday ... 7 = Sunday
  const from = shift(today, 1 - weekday);
  return { from, to: shift(from, 6) };
}

/** 14.4 -> "14,4" (pt-BR decimal comma, always one decimal place). */
export function formatRate(rate: number): string {
  return rate.toFixed(1).replace('.', ',');
}

export const OCCUPANCY_COLUMNS = [
  'Profissional',
  'Disponível (min)',
  'Agendado (min)',
  'Ocupação (%)',
  'Agendadas',
  'Concluídas',
  'Canceladas',
  // Added later, at the end, so the older columns keep their position in the CSV.
  'Confirmadas',
  'Faltas',
  'Taxa de faltas (%)',
] as const;

/**
 * The table rows (professionals, then the total), with the same cells as the CSV. A row without a
 * no-show rate (no completed and no no-show appointments) shows `noRate`: "—" in the table, empty in the CSV.
 */
export function occupancyRows(report: OccupancyReport, noRate = '—'): string[][] {
  const cells = (name: string, r: OccupancyReport['total']) => [
    name,
    String(r.availableMinutes),
    String(r.bookedMinutes),
    formatRate(r.occupancyRate),
    String(r.scheduled),
    String(r.completed),
    String(r.cancelled),
    String(r.confirmed),
    String(r.noShow),
    r.noShowRate === null ? noRate : formatRate(r.noShowRate),
  ];
  return [...report.professionals.map((r) => cells(r.professionalName, r)), cells('Total', report.total)];
}

function csvCell(value: string): string {
  return /[";\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** CSV with the table's columns, ";" as separator and CRLF line endings. */
export function occupancyCsv(report: OccupancyReport): string {
  return [[...OCCUPANCY_COLUMNS], ...occupancyRows(report, '')]
    .map((row) => row.map(csvCell).join(';'))
    .join('\r\n')
    .concat('\r\n');
}

export function occupancyCsvFilename(report: Pick<OccupancyReport, 'from' | 'to'>): string {
  return `ocupacao_${report.from}_a_${report.to}.csv`;
}
