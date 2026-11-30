import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { apiGetOrNull } from '@/lib/api';
import type { Professional } from '@/lib/types';
import ProfessionalForm from '@/components/ProfessionalForm';

async function EditLoader({ params }: { params: PageProps<'/profissionais/[id]/editar'>['params'] }) {
  const { id } = await params;
  const professional = await apiGetOrNull<Professional>(`/professionals/${encodeURIComponent(id)}`);
  if (!professional) notFound();
  return <ProfessionalForm professional={professional} />;
}

export default function EditarProfissionalPage(props: PageProps<'/profissionais/[id]/editar'>) {
  return (
    <>
      <h1>Editar profissional</h1>
      <Suspense fallback={<p className="muted">Carregando…</p>}>
        <EditLoader params={props.params} />
      </Suspense>
    </>
  );
}
