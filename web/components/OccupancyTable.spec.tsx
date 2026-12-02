// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import OccupancyTable from './OccupancyTable';
import { weekReport, weekReportWithStatuses } from '@/test/occupancy-report';

const cellsOfRows = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('cell').map((td) => td.textContent));

describe('OccupancyTable', () => {
  it('shows one row per professional and the total last; "—" without a no-show rate', () => {
    render(<OccupancyTable report={weekReport} />);
    const [header, ...rows] = screen.getAllByRole('row');
    expect(within(header).getAllByRole('columnheader').map((th) => th.textContent)).toEqual([
      'Profissional', 'Disponível (min)', 'Agendado (min)', 'Ocupação (%)', 'Agendadas', 'Concluídas', 'Canceladas',
      'Confirmadas', 'Faltas', 'Taxa de faltas (%)',
    ]);
    expect(cellsOfRows()).toEqual([
      ['Profissional Teste A', '2700', '390', '14,4', '13', '0', '1', '0', '0', '—'],
      ['Profissional Teste B', '1800', '160', '8,9', '8', '0', '0', '0', '0', '—'],
      ['Profissional Teste C', '1800', '360', '20,0', '9', '0', '1', '0', '0', '—'],
      ['Total', '6300', '910', '14,4', '30', '0', '2', '0', '0', '—'],
    ]);
    expect(rows[3].className).toBe('total');
  });

  it('shows confirmed, no-shows and the no-show rate', () => {
    render(<OccupancyTable report={weekReportWithStatuses} />);
    expect(cellsOfRows().map((cells) => cells.slice(7))).toEqual([
      ['2', '1', '25,0'],
      ['0', '0', '0,0'],
      ['0', '0', '—'],
      ['2', '1', '16,7'],
    ]);
  });
});
