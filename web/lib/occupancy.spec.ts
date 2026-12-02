import { formatRate, occupancyCsv, occupancyCsvFilename, weekOf } from './occupancy';
import { clinicDateISO } from './clinic-time';
import { weekReport, weekReportWithStatuses } from '@/test/occupancy-report';
import { describeInEachTimeZone } from '@/test/time-zones';

describe('weekOf (Monday to Sunday)', () => {
  it.each([
    ['2027-01-04', '2027-01-04', '2027-01-10'], // Monday
    ['2027-01-07', '2027-01-04', '2027-01-10'], // Thursday
    ['2027-01-10', '2027-01-04', '2027-01-10'], // Sunday
    ['2026-12-30', '2026-12-28', '2027-01-03'], // across the new year
  ])('%s -> %s..%s', (today, from, to) => {
    expect(weekOf(today)).toEqual({ from, to });
  });
});

describeInEachTimeZone('the default week follows the Brasília calendar', () => {
  it('Sunday 23:30 BRT (already Monday in UTC) is still the previous week', () => {
    expect(weekOf(clinicDateISO(new Date('2027-01-11T02:30:00.000Z')))).toEqual({ from: '2027-01-04', to: '2027-01-10' });
  });
});

describe('formatRate', () => {
  it.each([
    [14.4, '14,4'],
    [20, '20,0'],
    [0, '0,0'],
  ])('%d -> %s', (rate, expected) => {
    expect(formatRate(rate)).toBe(expected);
  });
});

describe('occupancyCsv', () => {
  it('has the table columns, ";" as separator, the 3 professionals and the total; no rate is an empty cell', () => {
    expect(occupancyCsv(weekReport)).toBe(
      [
        'Profissional;Disponível (min);Agendado (min);Ocupação (%);Agendadas;Concluídas;Canceladas;Confirmadas;Faltas;Taxa de faltas (%)',
        'Profissional Teste A;2700;390;14,4;13;0;1;0;0;',
        'Profissional Teste B;1800;160;8,9;8;0;0;0;0;',
        'Profissional Teste C;1800;360;20,0;9;0;1;0;0;',
        'Total;6300;910;14,4;30;0;2;0;0;',
        '',
      ].join('\r\n'),
    );
  });

  it('adds confirmed, no-shows and the no-show rate at the end; the older columns keep their position', () => {
    expect(occupancyCsv(weekReportWithStatuses).split('\r\n').slice(1, 5)).toEqual([
      'Profissional Teste A;2700;390;14,4;7;3;1;2;1;25,0',
      'Profissional Teste B;1800;160;8,9;6;2;0;0;0;0,0',
      'Profissional Teste C;1800;360;20,0;9;0;1;0;0;',
      'Total;6300;910;14,4;22;5;2;2;1;16,7',
    ]);
  });

  it('quotes cells containing the separator or quotes', () => {
    const report = {
      ...weekReport,
      professionals: [{ ...weekReport.professionals[0], professionalName: 'Profissional "Teste"; A' }],
    };
    expect(occupancyCsv(report).split('\r\n')[1]).toBe('"Profissional ""Teste""; A";2700;390;14,4;13;0;1;0;0;');
  });

  it('names the file after the period', () => {
    expect(occupancyCsvFilename(weekReport)).toBe('ocupacao_2027-01-04_a_2027-01-08.csv');
  });
});
