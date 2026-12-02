import { Suspense } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { apiGet, apiGetOrNull } from '@/lib/api';
import { clinicDateISO } from '@/lib/clinic-time';
import { rescheduleRefusal } from '@/lib/appointment-actions';
import type { Appointment, Patient, Professional } from '@/lib/types';
import AppointmentForm from '@/components/AppointmentForm';

async function RescheduleLoader({ params }: { params: PageProps<'/agendamentos/[id]/remarcar'>['params'] }) {
  const { id } = await params;
  const appointment = await apiGetOrNull<Appointment>(`/appointments/${encodeURIComponent(id)}`);
  if (!appointment) notFound();

  const agendaLink = `/agenda?date=${clinicDateISO(new Date(appointment.startsAt))}`;
  // The same refusal the API would give: a final status, or an appointment that already started.
  // It reads "now", so it must not be prerendered.
  await connection();
  const refusal = rescheduleRefusal(appointment);
  if (refusal) {
    return (
      <>
        <p className="error" role="alert">
          {refusal}
        </p>
        <Link href={agendaLink}>← Voltar para a agenda</Link>
      </>
    );
  }

  const [patients, professionals] = await Promise.all([
    apiGet<Patient[]>('/patients'),
    apiGet<Professional[]>('/professionals'),
  ]);
  return (
    <>
      <AppointmentForm patients={patients} professionals={professionals} appointment={appointment} />
      <p>
        <Link href={agendaLink}>← Voltar para a agenda</Link>
      </p>
    </>
  );
}

export default function RemarcarPage(props: PageProps<'/agendamentos/[id]/remarcar'>) {
  return (
    <>
      <h1>Remarcar consulta</h1>
      <Suspense fallback={<p className="muted">Carregando…</p>}>
        <RescheduleLoader params={props.params} />
      </Suspense>
    </>
  );
}
