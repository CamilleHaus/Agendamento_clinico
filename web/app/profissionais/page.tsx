import { Suspense } from 'react';
import Link from 'next/link';
import { connection } from 'next/server';
import { apiGet } from '@/lib/api';
import { clinicDateISO } from '@/lib/clinic-time';
import { formatWorkDays } from '@/lib/work-days';
import { upcomingBlocks } from '@/lib/blocks';
import type { Professional, ScheduleBlock } from '@/lib/types';
import BlockForm from '@/components/BlockForm';
import BlockList from '@/components/BlockList';

async function Professionals() {
  // "Future" depends on the current instant, which must not be baked into a prerender.
  await connection();
  const [professionals, blocks] = await Promise.all([
    apiGet<Professional[]>('/professionals'),
    apiGet<ScheduleBlock[]>(`/blocks?from=${clinicDateISO()}`),
  ]);
  const upcoming = upcomingBlocks(blocks);

  return (
    <>
      <div className="columns">
        {professionals.map((pro) => (
          <section key={pro.id} className="column">
            <div className="column-header">
              <h2>{pro.name}</h2>
              <Link href={`/profissionais/${pro.id}/editar`}>Editar</Link>
            </div>
            <p className="muted">
              {pro.specialty} · {pro.workStart}–{pro.workEnd} · {formatWorkDays(pro.workDays)}
            </p>
            <h3>Bloqueios</h3>
            <BlockList blocks={upcoming.filter((b) => b.professionalId === pro.id)} />
          </section>
        ))}
        <section className="column">
          <h2>Clínica inteira</h2>
          <p className="muted">Feriados e outros bloqueios que valem para todos os profissionais.</p>
          <h3>Bloqueios</h3>
          <BlockList blocks={upcoming.filter((b) => b.professionalId === null)} />
        </section>
      </div>

      <h2>Novo bloqueio</h2>
      <BlockForm professionals={professionals} />
    </>
  );
}

export default function ProfissionaisPage() {
  return (
    <>
      <div className="toolbar">
        <h1>Profissionais</h1>
        <Link href="/profissionais/novo" className="button">
          Novo profissional
        </Link>
      </div>
      <Suspense fallback={<p className="muted">Carregando…</p>}>
        <Professionals />
      </Suspense>
    </>
  );
}
