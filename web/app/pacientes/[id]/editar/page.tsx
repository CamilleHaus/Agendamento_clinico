import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { apiGetOrNull } from '@/lib/api';
import type { Patient } from '@/lib/types';
import PatientForm from '@/components/PatientForm';

async function EditLoader({ params }: { params: PageProps<'/pacientes/[id]/editar'>['params'] }) {
  const { id } = await params;
  const patient = await apiGetOrNull<Patient>(`/patients/${encodeURIComponent(id)}`);
  if (!patient) notFound();
  return <PatientForm patient={patient} />;
}

export default function EditarPacientePage(props: PageProps<'/pacientes/[id]/editar'>) {
  return (
    <>
      <h1>Editar paciente</h1>
      <Suspense fallback={<p className="muted">Carregando…</p>}>
        <EditLoader params={props.params} />
      </Suspense>
    </>
  );
}
