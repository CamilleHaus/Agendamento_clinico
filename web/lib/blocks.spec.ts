import { blockLabelForDay, formatBlockPeriod, upcomingBlocks } from './blocks';
import { isoWeekdayOf } from './clinic-time';
import { describeInEachTimeZone } from '@/test/time-zones';

// Seed blocks with the anchor on 04/01/2027 (Brasília = UTC-3).
const holiday = { startsAt: '2027-01-25T03:00:00.000Z', endsAt: '2027-01-26T03:00:00.000Z' }; // 25/01, whole day
const vacation = { startsAt: '2027-02-01T03:00:00.000Z', endsAt: '2027-02-06T03:00:00.000Z' }; // 01-05/02
const meeting = { startsAt: '2027-01-07T14:00:00.000Z', endsAt: '2027-01-07T15:00:00.000Z' }; // 07/01 11:00-12:00
const overnight = { startsAt: '2027-01-07T21:00:00.000Z', endsAt: '2027-01-08T12:00:00.000Z' }; // 07/01 18:00 to 08/01 09:00

describeInEachTimeZone('blocks helpers (Brasília time)', () => {
  it('formatBlockPeriod', () => {
    expect(formatBlockPeriod(holiday)).toBe('25/01/2027 (dia inteiro)');
    expect(formatBlockPeriod(vacation)).toBe('01/02/2027 a 05/02/2027 (dias inteiros)');
    expect(formatBlockPeriod(meeting)).toBe('07/01/2027, 11:00–12:00');
    expect(formatBlockPeriod(overnight)).toBe('07/01/2027 18:00 a 08/01/2027 09:00');
  });

  it('blockLabelForDay', () => {
    expect(blockLabelForDay(holiday, '2027-01-25')).toBe('dia inteiro');
    expect(blockLabelForDay(holiday, '2027-01-24')).toBeUndefined();
    expect(blockLabelForDay(holiday, '2027-01-26')).toBeUndefined(); // ends at 00:00 on 26/01: exclusive
    expect(blockLabelForDay(vacation, '2027-02-03')).toBe('dia inteiro');
    expect(blockLabelForDay(meeting, '2027-01-07')).toBe('11:00–12:00');
    expect(blockLabelForDay(overnight, '2027-01-07')).toBe('a partir das 18:00');
    expect(blockLabelForDay(overnight, '2027-01-08')).toBe('até as 09:00');
  });

  it('upcomingBlocks keeps the blocks that have not ended', () => {
    const now = new Date('2027-01-07T14:30:00.000Z');
    expect(upcomingBlocks([meeting, holiday, { ...meeting, endsAt: '2027-01-07T14:30:00.000Z' }], now)).toEqual([meeting, holiday]);
  });

  it('isoWeekdayOf a calendar day', () => {
    expect(isoWeekdayOf('2027-01-09')).toBe(6);
    expect(isoWeekdayOf('2027-01-10')).toBe(7);
    expect(isoWeekdayOf('2027-01-11')).toBe(1);
  });
});
