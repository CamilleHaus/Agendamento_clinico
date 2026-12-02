import { BadRequestException, Injectable } from '@nestjs/common';
import { AppointmentsService } from '../appointments/appointments.service.js';
import { BlocksService } from '../blocks/blocks.service.js';
import { ProfessionalsService } from '../professionals/professionals.service.js';
import { clinicDate, clinicDayStart, isoWeekdayOf, parseHHMM } from '../appointments/clinic-time.js';
import type { Professional } from '../professionals/professional.entity.js';
import type { ScheduleBlock } from '../blocks/schedule-block.entity.js';
import type { Appointment } from '../appointments/appointment.entity.js';

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;
const MAX_DAYS = 92;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

export interface OccupancyRow {
  availableMinutes: number;
  bookedMinutes: number;
  /** bookedMinutes / availableMinutes, in percent with one decimal place; 0 when nothing is available. */
  occupancyRate: number;
  scheduled: number;
  confirmed: number;
  completed: number;
  cancelled: number;
  noShow: number;
  /**
   * noShow / (completed + noShow), in percent with one decimal place; `null` when both are 0.
   * Open appointments (scheduled, confirmed) are left out.
   */
  noShowRate: number | null;
}

type Counter = 'availableMinutes' | 'bookedMinutes' | 'scheduled' | 'confirmed' | 'completed' | 'cancelled' | 'noShow';

export interface OccupancyReport {
  from: string;
  to: string;
  professionals: (OccupancyRow & { professionalId: string; professionalName: string })[];
  total: OccupancyRow;
}

type Interval = [start: number, end: number];

function isValidDay(day: string): boolean {
  const parsed = new Date(`${day}T00:00:00.000Z`);
  return ISO_DAY.test(day) && !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === day;
}

/** Every calendar day from `from` to `to`, inclusive. */
function daysBetween(from: string, to: string): string[] {
  const days: string[] = [];
  for (let t = Date.parse(`${from}T00:00:00.000Z`); t <= Date.parse(`${to}T00:00:00.000Z`); t += DAY_MS) {
    days.push(new Date(t).toISOString().slice(0, 10));
  }
  return days;
}

/** Total length in minutes of the union of the intervals, clipped to `within` (overlapping blocks count once). */
function coveredMinutes(intervals: Interval[], within: Interval): number {
  const clipped = intervals
    .map(([s, e]): Interval => [Math.max(s, within[0]), Math.min(e, within[1])])
    .filter(([s, e]) => s < e)
    .sort((a, b) => a[0] - b[0]);
  let total = 0;
  let current: Interval | undefined;
  for (const [s, e] of clipped) {
    if (current && s <= current[1]) current[1] = Math.max(current[1], e);
    else {
      if (current) total += current[1] - current[0];
      current = [s, e];
    }
  }
  if (current) total += current[1] - current[0];
  return total / MINUTE_MS;
}

const percent = (part: number, whole: number) => Math.round((part / whole) * 1000) / 10;

const rate = (booked: number, available: number) => (available === 0 ? 0 : percent(booked, available));

const noShowRate = (completed: number, noShow: number) =>
  completed + noShow === 0 ? null : percent(noShow, completed + noShow);

@Injectable()
export class ReportsService {
  constructor(
    private readonly professionals: ProfessionalsService,
    private readonly appointments: AppointmentsService,
    private readonly blocks: BlocksService,
  ) {}

  /** Occupancy per professional and in total over the Brasília days `from`..`to` (inclusive). */
  occupancy(from?: string, to?: string): OccupancyReport {
    if (!from || !to) {
      throw new BadRequestException('Informe o período com from e to (AAAA-MM-DD).');
    }
    if (!isValidDay(from)) throw new BadRequestException('O parâmetro from deve ser uma data válida no formato AAAA-MM-DD.');
    if (!isValidDay(to)) throw new BadRequestException('O parâmetro to deve ser uma data válida no formato AAAA-MM-DD.');
    if (from > to) throw new BadRequestException('A data inicial (from) deve ser igual ou anterior à final (to).');
    const days = daysBetween(from, to);
    if (days.length > MAX_DAYS) {
      throw new BadRequestException(`O período pode ter no máximo ${MAX_DAYS} dias (foram pedidos ${days.length}).`);
    }

    const blocks = this.blocks.findAll({ from, to });
    const inPeriod = this.appointments.findAll({}).filter((a) => {
      const day = clinicDate(new Date(a.startsAt));
      return day >= from && day <= to;
    });

    const rows = this.professionals.findAll().map((pro) => {
      const mine = inPeriod.filter((a) => a.professionalId === pro.id);
      // Every appointment that is not cancelled books its minutes (scheduled, confirmed, completed, no-show).
      const bookedMinutes = mine
        .filter((a) => a.status !== 'cancelled')
        .reduce((sum, a) => sum + a.durationMinutes, 0);
      const availableMinutes = this.availableMinutes(pro, days, blocks);
      const count = (status: Appointment['status']) => mine.filter((a) => a.status === status).length;
      const completed = count('completed');
      const noShow = count('no_show');
      return {
        professionalId: pro.id,
        professionalName: pro.name,
        availableMinutes,
        bookedMinutes,
        occupancyRate: rate(bookedMinutes, availableMinutes),
        scheduled: count('scheduled'),
        confirmed: count('confirmed'),
        completed,
        cancelled: count('cancelled'),
        noShow,
        noShowRate: noShowRate(completed, noShow),
      };
    });

    // The total's rates come from the sums, not from the average of the rows.
    const sum = (key: Counter) => rows.reduce((total, row) => total + row[key], 0);
    const total: OccupancyRow = {
      availableMinutes: sum('availableMinutes'),
      bookedMinutes: sum('bookedMinutes'),
      occupancyRate: rate(sum('bookedMinutes'), sum('availableMinutes')),
      scheduled: sum('scheduled'),
      confirmed: sum('confirmed'),
      completed: sum('completed'),
      cancelled: sum('cancelled'),
      noShow: sum('noShow'),
      noShowRate: noShowRate(sum('completed'), sum('noShow')),
    };
    return { from, to, professionals: rows, total };
  }

  /** Working minutes on the professional's working days, minus the part covered by their own or the clinic's blocks. */
  private availableMinutes(pro: Professional, days: string[], blocks: ScheduleBlock[]): number {
    const blocked: Interval[] = blocks
      .filter((b) => b.professionalId === null || b.professionalId === pro.id)
      .map((b) => [Date.parse(b.startsAt), Date.parse(b.endsAt)]);
    let total = 0;
    for (const day of days) {
      if (!pro.workDays.includes(isoWeekdayOf(day))) continue;
      const midnight = clinicDayStart(day).getTime();
      const shift: Interval = [
        midnight + parseHHMM(pro.workStart) * MINUTE_MS,
        midnight + parseHHMM(pro.workEnd) * MINUTE_MS,
      ];
      total += (shift[1] - shift[0]) / MINUTE_MS - coveredMinutes(blocked, shift);
    }
    return total;
  }
}
