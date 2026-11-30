import type { OccupancyReport } from '@/lib/types';

/** GET /reports/occupancy?from=2027-01-04&to=2027-01-08 with SEED_ANCHOR_DATE=2027-01-04. */
export const weekReport: OccupancyReport = {
  from: '2027-01-04',
  to: '2027-01-08',
  professionals: [
    { professionalId: 'pro-1', professionalName: 'Profissional Teste A', availableMinutes: 2700, bookedMinutes: 390, occupancyRate: 14.4, scheduled: 13, completed: 0, cancelled: 1 },
    { professionalId: 'pro-2', professionalName: 'Profissional Teste B', availableMinutes: 1800, bookedMinutes: 160, occupancyRate: 8.9, scheduled: 8, completed: 0, cancelled: 0 },
    { professionalId: 'pro-3', professionalName: 'Profissional Teste C', availableMinutes: 1800, bookedMinutes: 360, occupancyRate: 20, scheduled: 9, completed: 0, cancelled: 1 },
  ],
  total: { availableMinutes: 6300, bookedMinutes: 910, occupancyRate: 14.4, scheduled: 30, completed: 0, cancelled: 2 },
};
