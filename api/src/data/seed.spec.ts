import { appointments, buildAppointments, buildScheduleBlocks, nextMonday, scheduleBlocks, seedAnchorDate } from './seed.js';

const HOUR_MS = 3_600_000;

describe('seed dates', () => {
  describe('nextMonday (Brasília calendar)', () => {
    it.each([
      ['2026-11-30T18:00:00.000Z', '2026-12-07'], // Monday 15:00 BRT -> the following Monday
      ['2026-12-01T12:00:00.000Z', '2026-12-07'], // Tuesday
      ['2026-12-05T12:00:00.000Z', '2026-12-07'], // Saturday
      ['2026-12-06T12:00:00.000Z', '2026-12-07'], // Sunday
      ['2026-12-07T02:30:00.000Z', '2026-12-07'], // Sunday 23:30 BRT, already Monday in UTC
      ['2026-12-07T03:00:00.000Z', '2026-12-14'], // Monday 00:00 BRT
      ['2026-12-28T12:00:00.000Z', '2027-01-04'], // year rollover
    ])('at %s it is %s', (now, expected) => {
      expect(nextMonday(new Date(now))).toBe(expected);
    });
  });

  describe('seedAnchorDate', () => {
    it('uses SEED_ANCHOR_DATE when given', () => {
      expect(seedAnchorDate('2026-11-16')).toBe('2026-11-16');
    });

    it('falls back to the next Monday when SEED_ANCHOR_DATE is empty', () => {
      expect(seedAnchorDate('', new Date('2026-12-01T12:00:00.000Z'))).toBe('2026-12-07');
    });

    it.each(['2026-02-30', '16/11/2026', 'amanhã'])('rejects an invalid SEED_ANCHOR_DATE (%s)', (value) => {
      expect(() => seedAnchorDate(value)).toThrow(`SEED_ANCHOR_DATE inválida: "${value}"`);
    });
  });

  it('the tests run with the anchor fixed on Monday 16/11/2026 (vitest.config*.ts)', () => {
    expect(appointments.find((a) => a.id === 'apt-1')?.startsAt).toBe('2026-11-16T11:00:00.000Z');
    expect(appointments.find((a) => a.id === 'apt-3')?.startsAt).toBe('2026-11-03T11:30:00.000Z');
  });

  it('never goes stale: at any hour, scheduled appointments are ahead and the rest of the data is behind', () => {
    const problems: string[] = [];
    // Every hour for three weeks, so every weekday and the Brasília/UTC midnight gap are covered.
    for (let hour = 0; hour < 24 * 21; hour++) {
      const now = new Date(Date.parse('2026-11-30T00:00:00.000Z') + hour * HOUR_MS);
      const anchor = nextMonday(now);
      for (const a of buildAppointments(anchor)) {
        const startsAt = Date.parse(a.startsAt);
        const createdAt = Date.parse(a.createdAt);
        if (a.status === 'scheduled' && startsAt <= now.getTime()) problems.push(`${now.toISOString()} ${a.id} scheduled in the past`);
        if (a.status === 'completed' && startsAt >= now.getTime()) problems.push(`${now.toISOString()} ${a.id} completed in the future`);
        if (createdAt >= now.getTime()) problems.push(`${now.toISOString()} ${a.id} created in the future`);
        if (createdAt >= startsAt) problems.push(`${now.toISOString()} ${a.id} created after it starts`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('keeps the same week layout for any anchor', () => {
    const shift = (iso: string, days: number) => new Date(Date.parse(iso) + days * 86_400_000).toISOString();
    const base = buildAppointments('2026-11-16');
    const later = buildAppointments('2026-12-07'); // 21 days later
    expect(later.map((a) => a.startsAt)).toEqual(base.map((a) => shift(a.startsAt, 21)));
    const layout = (list: typeof base) =>
      list.map((a) => [a.id, a.patientId, a.professionalId, a.durationMinutes, a.status, a.notes]);
    expect(layout(later)).toEqual(layout(base));
  });

  it('the seed blocks fall on 07/12 (whole clinic) and 14-18/12/2026 (pro-2) with the test anchor', () => {
    expect(scheduleBlocks).toEqual([
      { id: 'blk-1', professionalId: null, startsAt: '2026-12-07T03:00:00.000Z', endsAt: '2026-12-08T03:00:00.000Z', reason: 'Feriado (exemplo)', createdAt: '2026-11-08T12:00:00.000Z' },
      { id: 'blk-2', professionalId: 'pro-2', startsAt: '2026-12-14T03:00:00.000Z', endsAt: '2026-12-19T03:00:00.000Z', reason: 'Férias (exemplo)', createdAt: '2026-11-08T12:01:00.000Z' },
    ]);
  });

  it('the seed blocks never go stale either: at any hour they are ahead, created in the past, and on whole Brasília weekdays', () => {
    const problems: string[] = [];
    for (let hour = 0; hour < 24 * 21; hour++) {
      const now = new Date(Date.parse('2026-11-30T00:00:00.000Z') + hour * HOUR_MS);
      for (const b of buildScheduleBlocks(nextMonday(now))) {
        if (Date.parse(b.startsAt) <= now.getTime()) problems.push(`${now.toISOString()} ${b.id} starts in the past`);
        if (Date.parse(b.createdAt) >= now.getTime()) problems.push(`${now.toISOString()} ${b.id} created in the future`);
        if (!b.startsAt.endsWith('T03:00:00.000Z') || !b.endsAt.endsWith('T03:00:00.000Z')) problems.push(`${b.id} not whole days`);
      }
    }
    expect(problems).toEqual([]);
  });
});
