import { clinicDate, clinicDayStart, clinicWeekday, formatClinicPeriod, isoWeekdayOf } from './clinic-time.js';

describe('clinicDate (calendar day in Brasília)', () => {
  it.each([
    // [instant (UTC), Brasília wall clock, expected Brasília day]
    ['2026-11-19T23:59:59.999Z', '19/11 20:59:59.999', '2026-11-19'],
    ['2026-11-20T00:00:00.000Z', '19/11 21:00', '2026-11-19'], // UTC day already changed, Brasília's did not
    ['2026-11-20T01:30:00.000Z', '19/11 22:30', '2026-11-19'],
    ['2026-11-20T02:59:59.999Z', '19/11 23:59:59.999', '2026-11-19'], // last instant of 19/11 in Brasília
    ['2026-11-20T03:00:00.000Z', '20/11 00:00', '2026-11-20'], // Brasília midnight
    ['2026-12-01T01:00:00.000Z', '30/11 22:00', '2026-11-30'], // month rollover
    ['2027-01-01T02:30:00.000Z', '31/12 23:30', '2026-12-31'], // year rollover
  ])('%s (%s BRT) -> %s', (instant, _brt, expected) => {
    expect(clinicDate(new Date(instant))).toBe(expected);
  });
});

describe('clinicWeekday (ISO weekday in Brasília)', () => {
  it.each([
    ['2026-11-21T02:59:59.999Z', 5], // Friday 23:59 BRT, already Saturday in UTC
    ['2026-11-21T03:00:00.000Z', 6], // Saturday 00:00 BRT
    ['2026-11-23T02:30:00.000Z', 7], // Sunday 23:30 BRT, already Monday in UTC
    ['2026-11-23T03:00:00.000Z', 1], // Monday 00:00 BRT
  ])('%s -> %i', (instant, expected) => {
    expect(clinicWeekday(new Date(instant))).toBe(expected);
  });

  it('isoWeekdayOf a calendar day', () => {
    expect(isoWeekdayOf('2027-01-09')).toBe(6);
    expect(isoWeekdayOf('2027-01-10')).toBe(7);
    expect(isoWeekdayOf('2027-01-11')).toBe(1);
  });
});

describe('clinicDayStart', () => {
  it('is Brasília midnight of the day, in UTC', () => {
    expect(clinicDayStart('2027-01-25').toISOString()).toBe('2027-01-25T03:00:00.000Z');
    expect(clinicDayStart('2027-01-01').toISOString()).toBe('2027-01-01T03:00:00.000Z');
  });
});

describe('formatClinicPeriod', () => {
  const period = (start: string, end: string) => formatClinicPeriod(new Date(start), new Date(end));

  it.each([
    ['2027-01-07T14:00:00.000Z', '2027-01-07T15:00:00.000Z', 'em 07/01/2027 das 11:00 às 12:00 (horário de Brasília)'],
    ['2027-01-25T03:00:00.000Z', '2027-01-26T03:00:00.000Z', 'em 25/01/2027 (dia inteiro)'],
    ['2027-02-01T03:00:00.000Z', '2027-02-06T03:00:00.000Z', 'de 01/02/2027 a 05/02/2027 (dias inteiros)'],
    ['2027-01-07T21:00:00.000Z', '2027-01-08T12:00:00.000Z', 'de 07/01/2027 às 18:00 a 08/01/2027 às 09:00 (horário de Brasília)'],
  ])('%s .. %s', (start, end, expected) => {
    expect(period(start, end)).toBe(expected);
  });
});
