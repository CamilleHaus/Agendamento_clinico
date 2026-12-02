import { BadRequestException } from '@nestjs/common';
import { ReportsService } from './reports.service.js';
import { AppointmentsService } from '../appointments/appointments.service.js';
import { BlocksService } from '../blocks/blocks.service.js';
import { ScheduleBlocksStore } from '../blocks/blocks.store.js';
import { PatientsService } from '../patients/patients.service.js';
import { ProfessionalsService } from '../professionals/professionals.service.js';

// Anchor 16/11/2026 (vitest.config.ts), clock frozen on Friday 13/11/2026 09:00 BRT.
//   16-20/11: the scheduled week (same layout as the acceptance week 04-08/01/2027).
//   03-04/11: the completed appointments and the old cancelled one.
//   07/12: whole-clinic holiday. 14-18/12: pro-2 on vacation. 21/11 is a Saturday.
// Working hours: pro-1 08:00-17:00 (540 min/day, Mon-Sat), pro-2 09:00-15:00 and pro-3 13:00-19:00 (360 min/day, Mon-Fri).
const NOW = new Date('2026-11-13T12:00:00.000Z');

function setup() {
  const store = new ScheduleBlocksStore();
  const patients = new PatientsService();
  const professionals = new ProfessionalsService();
  const appointments = new AppointmentsService(patients, professionals, store);
  const blocks = new BlocksService(store, professionals, patients, appointments);
  return { store, appointments, reports: new ReportsService(professionals, appointments, blocks) };
}

/** [name, available, booked, rate, scheduled, completed, cancelled] per professional, then the total. */
function table(report: ReturnType<ReportsService['occupancy']>) {
  const row = (name: string, r: (typeof report)['total']) =>
    [name, r.availableMinutes, r.bookedMinutes, r.occupancyRate, r.scheduled, r.completed, r.cancelled];
  return [...report.professionals.map((r) => row(r.professionalName, r)), row('Total', report.total)];
}

const block = (professionalId: string | null, startsAt: string, endsAt: string) => ({
  id: `blk-${startsAt}`,
  professionalId,
  startsAt,
  endsAt,
  reason: 'Reunião (exemplo)',
  createdAt: NOW.toISOString(),
});

describe('ReportsService.occupancy', () => {
  let ctx: ReturnType<typeof setup>;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    ctx = setup();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('the scheduled week: cancelled appointments are counted but book no minutes', () => {
    const report = ctx.reports.occupancy('2026-11-16', '2026-11-20');
    expect(report.from).toBe('2026-11-16');
    expect(report.to).toBe('2026-11-20');
    expect(report.professionals.map((r) => r.professionalId)).toEqual(['pro-1', 'pro-2', 'pro-3']);
    expect(table(report)).toEqual([
      ['Profissional Teste A', 2700, 390, 14.4, 13, 0, 1],
      ['Profissional Teste B', 1800, 160, 8.9, 8, 0, 0],
      ['Profissional Teste C', 1800, 360, 20, 9, 0, 1],
      ['Total', 6300, 910, 14.4, 30, 0, 2],
    ]);
  });

  it('completed appointments book minutes', () => {
    expect(table(ctx.reports.occupancy('2026-11-03', '2026-11-04'))).toEqual([
      ['Profissional Teste A', 1080, 90, 8.3, 0, 3, 0],
      ['Profissional Teste B', 720, 40, 5.6, 0, 2, 0],
      ['Profissional Teste C', 720, 80, 11.1, 0, 2, 1],
      ['Total', 2520, 210, 8.3, 0, 7, 1],
    ]);
  });

  it('a single day', () => {
    // 16/11: apt-1, apt-11, apt-12 (pro-1, 90 min) + apt-13 cancelled; apt-2, apt-14 (pro-2); apt-15, apt-16 (pro-3).
    expect(table(ctx.reports.occupancy('2026-11-16', '2026-11-16'))).toEqual([
      ['Profissional Teste A', 540, 90, 16.7, 3, 0, 1],
      ['Profissional Teste B', 360, 40, 11.1, 2, 0, 0],
      ['Profissional Teste C', 360, 80, 22.2, 2, 0, 0],
      ['Total', 1260, 210, 16.7, 7, 0, 1],
    ]);
  });

  it('counts only working days: on the weekend only pro-1 (Monday to Saturday) is available', () => {
    expect(table(ctx.reports.occupancy('2026-11-21', '2026-11-22')).map((r) => r[1])).toEqual([540, 0, 0, 540]);
  });

  it('a whole-clinic block takes the whole day from everyone (rate 0, not a division by zero)', () => {
    expect(table(ctx.reports.occupancy('2026-12-07', '2026-12-07'))).toEqual([
      ['Profissional Teste A', 0, 0, 0, 0, 0, 0],
      ['Profissional Teste B', 0, 0, 0, 0, 0, 0],
      ['Profissional Teste C', 0, 0, 0, 0, 0, 0],
      ['Total', 0, 0, 0, 0, 0, 0],
    ]);
  });

  it('a professional block only affects that professional', () => {
    expect(table(ctx.reports.occupancy('2026-12-14', '2026-12-18')).map((r) => r[1])).toEqual([2700, 0, 1800, 4500]);
  });

  it('a partial block subtracts only the part inside the working hours, and overlapping blocks count once', () => {
    // Monday 23/11. pro-1: 06:00-09:00 BRT (only 08:00-09:00 is working time: 60 min),
    // plus a clinic block 08:30-10:00 BRT overlapping it (adds 09:00-10:00: 60 min more).
    ctx.store.items.push(block('pro-1', '2026-11-23T09:00:00.000Z', '2026-11-23T12:00:00.000Z'));
    ctx.store.items.push(block(null, '2026-11-23T11:30:00.000Z', '2026-11-23T13:00:00.000Z'));
    // The clinic block is before pro-2's 09:00 start for 0 min and covers 09:00-10:00 (60 min); pro-3 starts at 13:00.
    expect(table(ctx.reports.occupancy('2026-11-23', '2026-11-23')).map((r) => r[1])).toEqual([420, 300, 360, 1080]);
  });

  it('a block spanning several days is clipped to the period', () => {
    // pro-3 blocked from Wednesday 18/11 17:00 BRT to Thursday 19/11 15:00 BRT: 120 + 120 minutes.
    ctx.store.items.push(block('pro-3', '2026-11-18T20:00:00.000Z', '2026-11-19T18:00:00.000Z'));
    expect(ctx.reports.occupancy('2026-11-19', '2026-11-19').professionals[2].availableMinutes).toBe(240);
    expect(ctx.reports.occupancy('2026-11-18', '2026-11-19').professionals[2].availableMinutes).toBe(480);
  });

  it('uses the Brasília day of each appointment', () => {
    // A 22:30 BRT appointment on 19/11 is already 20/11 in UTC.
    ctx.appointments['items'].push({
      id: 'apt-late',
      patientId: 'pat-1',
      professionalId: 'pro-3',
      startsAt: '2026-11-20T01:30:00.000Z',
      durationMinutes: 40,
      status: 'scheduled',
      createdAt: NOW.toISOString(),
    });
    expect(ctx.reports.occupancy('2026-11-19', '2026-11-19').professionals[2].scheduled).toBe(3);
    expect(ctx.reports.occupancy('2026-11-20', '2026-11-20').professionals[2].scheduled).toBe(2);
  });

  describe('confirmed and no-show appointments', () => {
    // 16/11: pro-1 has apt-1 (08:00), apt-11 (09:00), apt-12 (10:30) and apt-13 (cancelled);
    // pro-2 has apt-2 (09:20) and apt-14 (10:00); pro-3 has apt-15 (13:40) and apt-16 (16:20).
    const counters = (r: ReturnType<ReportsService['occupancy']>['total']) => ({
      bookedMinutes: r.bookedMinutes,
      scheduled: r.scheduled,
      confirmed: r.confirmed,
      completed: r.completed,
      cancelled: r.cancelled,
      noShow: r.noShow,
      noShowRate: r.noShowRate,
    });

    it('starts with no confirmed or no-show appointments and no rate', () => {
      const report = ctx.reports.occupancy('2026-11-16', '2026-11-16');
      expect(counters(report.professionals[0])).toEqual({
        bookedMinutes: 90, scheduled: 3, confirmed: 0, completed: 0, cancelled: 1, noShow: 0, noShowRate: null,
      });
      expect(report.total.noShowRate).toBeNull();
    });

    it('counts confirmed, completed and no-show; all of them book minutes; the rate leaves open ones out', () => {
      ctx.appointments.confirm('apt-12');
      vi.setSystemTime(new Date('2026-11-16T23:00:00.000Z')); // the whole day has started
      ctx.appointments.complete('apt-1');
      ctx.appointments.noShow('apt-11');
      ctx.appointments.complete('apt-2');
      ctx.appointments.complete('apt-14');
      ctx.appointments.noShow('apt-15');

      const report = ctx.reports.occupancy('2026-11-16', '2026-11-16');
      // pro-1: 1 completed, 1 no-show, apt-12 confirmed (open, outside the rate) -> 1 / 2 = 50%.
      expect(counters(report.professionals[0])).toEqual({
        bookedMinutes: 90, scheduled: 0, confirmed: 1, completed: 1, cancelled: 1, noShow: 1, noShowRate: 50,
      });
      // pro-2: 2 completed, 0 no-show -> 0% (not null).
      expect(report.professionals[1].noShowRate).toBe(0);
      // pro-3: 0 completed, 1 no-show -> 100%; apt-16 is still open.
      expect(counters(report.professionals[2])).toMatchObject({ scheduled: 1, noShow: 1, noShowRate: 100 });
      // Total from the sums: 2 no-shows / (3 completed + 2 no-shows) = 40%, not the average of the rows (50%).
      expect(counters(report.total)).toEqual({
        bookedMinutes: 210, scheduled: 1, confirmed: 1, completed: 3, cancelled: 1, noShow: 2, noShowRate: 40,
      });
    });

    it('rounds the rate to one decimal place', () => {
      vi.setSystemTime(new Date('2026-11-16T23:00:00.000Z'));
      ctx.appointments.noShow('apt-1');
      ctx.appointments.complete('apt-11');
      ctx.appointments.complete('apt-12');
      expect(ctx.reports.occupancy('2026-11-16', '2026-11-16').professionals[0].noShowRate).toBe(33.3);
    });
  });

  describe('validation (400)', () => {
    it.each([
      [undefined, '2026-11-20', 'Informe o período com from e to (AAAA-MM-DD).'],
      ['2026-11-16', undefined, 'Informe o período com from e to (AAAA-MM-DD).'],
      ['2026-02-30', '2026-11-20', 'O parâmetro from deve ser uma data válida no formato AAAA-MM-DD.'],
      ['2026-11-16', '20/11/2026', 'O parâmetro to deve ser uma data válida no formato AAAA-MM-DD.'],
      ['2026-11-20', '2026-11-16', 'A data inicial (from) deve ser igual ou anterior à final (to).'],
      ['2026-11-01', '2027-02-01', 'O período pode ter no máximo 92 dias (foram pedidos 93).'],
    ])('from=%s to=%s', (from, to, message) => {
      expect(() => ctx.reports.occupancy(from, to)).toThrow(new BadRequestException(message));
    });

    it('accepts exactly 92 days', () => {
      expect(ctx.reports.occupancy('2026-11-01', '2027-01-31').total.availableMinutes).toBeGreaterThan(0);
    });
  });
});
