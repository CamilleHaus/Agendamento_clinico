import type { OccupancyReport } from '@/lib/types';
import { OCCUPANCY_COLUMNS, occupancyRows } from '@/lib/occupancy';

export default function OccupancyTable({ report }: { report: OccupancyReport }) {
  const rows = occupancyRows(report);
  return (
    <table className="report">
      <thead>
        <tr>
          {OCCUPANCY_COLUMNS.map((c) => (
            <th key={c}>{c}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((cells, i) => (
          <tr key={cells[0]} className={i === rows.length - 1 ? 'total' : undefined}>
            {cells.map((cell, j) => (
              <td key={j}>{cell}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
