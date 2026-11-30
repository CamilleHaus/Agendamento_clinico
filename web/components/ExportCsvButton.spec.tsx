// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import ExportCsvButton from './ExportCsvButton';
import { occupancyCsv } from '@/lib/occupancy';
import { weekReport } from '@/test/occupancy-report';

describe('ExportCsvButton', () => {
  let created: Blob[];
  let clicked: { href: string; download: string }[];

  beforeEach(() => {
    created = [];
    clicked = [];
    // jsdom has no object URLs and does not navigate on click: record what would be downloaded.
    vi.stubGlobal('URL', Object.assign(URL, {
      createObjectURL: vi.fn((blob: Blob) => {
        created.push(blob);
        return 'blob:test';
      }),
      revokeObjectURL: vi.fn(),
    }));
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push({ href: this.href, download: this.download });
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('downloads the CSV, generated in the browser, with 4 data rows', async () => {
    render(<ExportCsvButton report={weekReport} />);
    fireEvent.click(screen.getByRole('button', { name: 'Exportar CSV' }));

    expect(clicked).toEqual([{ href: 'blob:test', download: 'ocupacao_2027-01-04_a_2027-01-08.csv' }]);
    expect(created).toHaveLength(1);
    expect(created[0].type).toBe('text/csv;charset=utf-8');
    const bytes = new Uint8Array(await created[0].arrayBuffer());
    const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);
    expect(text).toBe(`﻿${occupancyCsv(weekReport)}`);
    const lines = text.replace('﻿', '').trimEnd().split('\r\n');
    expect(lines).toHaveLength(5); // header + 3 professionals + total
  });
});
