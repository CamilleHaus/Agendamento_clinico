import { Suspense } from 'react';
import { connection } from 'next/server';
import { ApiError, apiGetOrApiError } from '@/lib/api';
import { clinicDateISO } from '@/lib/clinic-time';
import { weekOf } from '@/lib/occupancy';
import type { OccupancyReport } from '@/lib/types';
import OccupancyTable from '@/components/OccupancyTable';
import ExportCsvButton from '@/components/ExportCsvButton';

async function Report({ searchParams }: { searchParams: PageProps<'/relatorios'>['searchParams'] }) {
  const params = await searchParams;
  const given = (key: 'from' | 'to') => (typeof params[key] === 'string' ? (params[key] as string) : undefined);
  let from = given('from');
  let to = given('to');
  if (from === undefined && to === undefined) {
    // Default: the current week (Monday to Sunday) in Brasília. Reads "now", so it must not be prerendered.
    await connection();
    ({ from, to } = weekOf(clinicDateISO()));
  }

  let report: OccupancyReport | undefined;
  let errors: string[] = [];
  try {
    report = await apiGetOrApiError<OccupancyReport>(
      `/reports/occupancy?from=${encodeURIComponent(from ?? '')}&to=${encodeURIComponent(to ?? '')}`,
    );
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    errors = err.messages;
  }

  return (
    <>
      <form className="toolbar">
        <label>
          De <input type="date" name="from" defaultValue={from} />
        </label>
        <label>
          até <input type="date" name="to" defaultValue={to} />
        </label>
        <button type="submit">Gerar</button>
      </form>

      {errors.length > 0 && (
        <p className="error" role="alert">
          {errors.join(' ')}
        </p>
      )}
      {report && (
        <>
          <p className="muted">
            Ocupação = minutos agendados (todas as consultas que não foram canceladas) ÷ minutos disponíveis (expediente
            nos dias de atendimento, menos os bloqueios). Taxa de faltas = faltas ÷ (concluídas + faltas); consultas
            ainda agendadas ou confirmadas ficam fora dessa conta. Datas e horários de Brasília.
          </p>
          <OccupancyTable report={report} />
          <p>
            <ExportCsvButton report={report} />
          </p>
        </>
      )}
    </>
  );
}

export default function RelatoriosPage(props: PageProps<'/relatorios'>) {
  return (
    <>
      <h1>Relatório de ocupação</h1>
      <Suspense fallback={<p className="muted">Carregando…</p>}>
        <Report searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}
