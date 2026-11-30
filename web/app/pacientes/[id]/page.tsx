import { Suspense } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { apiGet, apiGetOrNull } from '@/lib/api';
import type { Appointment, Patient, Professional } from '@/lib/types';
import PatientHistory from '@/components/PatientHistory';

async function PatientDetails({ params }: { params: PageProps<'/pacientes/[id]'>['params'] }) {
  const { id } = await params;
  const patient = await apiGetOrNull<Patient>(`/patients/${encodeURIComponent(id)}`);
  if (!patient) notFound();

  const [appointments, professionals] = await Promise.all([
    apiGet<Appointment[]>(`/appointments?patientId=${encodeURIComponent(patient.id)}`),
    apiGet<Professional[]>('/professionals'),
  ]);

  return (
    <>
      <div className="toolbar">
        <h1>{patient.name}</h1>
        <Link href={`/pacientes/${patient.id}/editar`} className="button">
          Editar
        </Link>
      </div>
      <dl className="details">
        <dt>Telefone</dt>
        <dd>{patient.phone}</dd>
        <dt>Nascimento</dt>
        <dd>{patient.birthDate.split('-').reverse().join('/')}</dd>
      </dl>

      <h2>Histórico de consultas</h2>
      <PatientHistory appointments={appointments} professionals={professionals} />
    </>
  );
}

export default function PacientePage(props: PageProps<'/pacientes/[id]'>) {
  return (
    <>
      <p>
        <Link href="/pacientes">← Pacientes</Link>
      </p>
      <Suspense fallback={<p className="muted">Carregando…</p>}>
        <PatientDetails params={props.params} />
      </Suspense>
    </>
  );
}
