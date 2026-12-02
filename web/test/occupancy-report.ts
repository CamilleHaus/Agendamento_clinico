import type { OccupancyReport } from '@/lib/types';

/** GET /reports/occupancy?from=2027-01-04&to=2027-01-08 with SEED_ANCHOR_DATE=2027-01-04. */
export const weekReport: OccupancyReport = {
  from: '2027-01-04',
  to: '2027-01-08',
  professionals: [
    { professionalId: 'pro-1', professionalName: 'Profissional Teste A', availableMinutes: 2700, bookedMinutes: 390, occupancyRate: 14.4, scheduled: 13, confirmed: 0, completed: 0, cancelled: 1, noShow: 0, noShowRate: null },
    { professionalId: 'pro-2', professionalName: 'Profissional Teste B', availableMinutes: 1800, bookedMinutes: 160, occupancyRate: 8.9, scheduled: 8, confirmed: 0, completed: 0, cancelled: 0, noShow: 0, noShowRate: null },
    { professionalId: 'pro-3', professionalName: 'Profissional Teste C', availableMinutes: 1800, bookedMinutes: 360, occupancyRate: 20, scheduled: 9, confirmed: 0, completed: 0, cancelled: 1, noShow: 0, noShowRate: null },
  ],
  total: { availableMinutes: 6300, bookedMinutes: 910, occupancyRate: 14.4, scheduled: 30, confirmed: 0, completed: 0, cancelled: 2, noShow: 0, noShowRate: null },
};

/**
 * The same week after some changes: pro-1 with 2 confirmed, 3 completed and 1 no-show (25%);
 * pro-2 with 2 completed and no no-show (0%); pro-3 still without completed or no-show (no rate).
 * The total's rate comes from the sums: 1 / (5 + 1) = 16.7%.
 */
export const weekReportWithStatuses: OccupancyReport = {
  ...weekReport,
  professionals: [
    { ...weekReport.professionals[0], scheduled: 7, confirmed: 2, completed: 3, noShow: 1, noShowRate: 25 },
    { ...weekReport.professionals[1], scheduled: 6, completed: 2, noShowRate: 0 },
    weekReport.professionals[2],
  ],
  total: { ...weekReport.total, scheduled: 22, confirmed: 2, completed: 5, noShow: 1, noShowRate: 16.7 },
};
