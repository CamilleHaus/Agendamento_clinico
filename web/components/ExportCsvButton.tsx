'use client';

import type { OccupancyReport } from '@/lib/types';
import { occupancyCsv, occupancyCsvFilename } from '@/lib/occupancy';

/** Builds the CSV in the browser and downloads it. */
export default function ExportCsvButton({ report }: { report: OccupancyReport }) {
  function onExport() {
    // The BOM makes spreadsheet apps (e.g. Excel) read the accents as UTF-8.
    const blob = new Blob(['﻿', occupancyCsv(report)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = occupancyCsvFilename(report);
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <button type="button" onClick={onExport}>
      Exportar CSV
    </button>
  );
}
