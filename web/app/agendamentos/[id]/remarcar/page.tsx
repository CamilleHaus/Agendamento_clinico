import { Suspense } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { apiGet, apiGetOrNull } from '@/lib/api';
import { clinicDateISO } from '@/lib/clinic-time';
import { STATUS_LABEL, type Appointment, type Patient, type Professional } from '@/lib/types';
import AppointmentForm from '@/components/AppointmentForm';

async function RescheduleLoader({ params }: { params: PageProps<'/agendamentos/[id]/remarcar'>['params'] }) {
  const { id } = await params;
  const appointment = await apiGetOrNull<Appointment>(`/appointments/${encodeURIComponent(id)}`);
  if (!appointment) notFound();

  const agendaLink = `/agenda?date=${clinicDateISO(new Date(appointment.startsAt))}`;
  if (appointment.status !== 'scheduled') {
    return (
      <>
        <p>
          Esta consulta está {STATUS_LABEL[appointment.status].toLowerCase()}. Só consultas agendadas podem ser
          remarcadas.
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
