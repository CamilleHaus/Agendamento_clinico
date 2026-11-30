// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import OccupancyTable from './OccupancyTable';
import { weekReport } from '@/test/occupancy-report';

describe('OccupancyTable', () => {
  it('shows one row per professional and the total last', () => {
    render(<OccupancyTable report={weekReport} />);
    const [header, ...rows] = screen.getAllByRole('row');
    expect(within(header).getAllByRole('columnheader').map((th) => th.textContent)).toEqual([
      'Profissional', 'Disponível (min)', 'Agendado (min)', 'Ocupação (%)', 'Agendadas', 'Concluídas', 'Canceladas',
    ]);
    expect(rows.map((row) => within(row).getAllByRole('cell').map((td) => td.textContent))).toEqual([
      ['Profissional Teste A', '2700', '390', '14,4', '13', '0', '1'],
      ['Profissional Teste B', '1800', '160', '8,9', '8', '0', '0'],
      ['Profissional Teste C', '1800', '360', '20,0', '9', '0', '1'],
      ['Total', '6300', '910', '14,4', '30', '0', '2'],
    ]);
    expect(rows[3].className).toBe('total');
  });
});
