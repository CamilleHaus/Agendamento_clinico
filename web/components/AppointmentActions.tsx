'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ApiError, apiPatch } from '@/lib/api';
import type { Appointment } from '@/lib/types';

interface Props {
  appointment: Appointment;
  /** Shown in the confirmation, e.g. "Paciente Teste 19 às 12:00". */
  description: string;
}

/** "Remarcar" and "Cancelar" for a scheduled appointment in the agenda. */
export default function AppointmentActions({ appointment, description }: Props) {
  const router = useRouter();
  const [error, setError] = useState('');
  const [cancelling, setCancelling] = useState(false);

  if (appointment.status !== 'scheduled') return null;

  async function onCancel() {
    if (!window.confirm(`Cancelar a consulta de ${description}?`)) return;
    setError('');
    setCancelling(true);
    try {
      await apiPatch<Appointment>(`/appointments/${appointment.id}/cancel`, {});
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError) setError(err.messages.join(' '));
      else setError(err instanceof Error ? err.message : 'Erro ao cancelar');
    } finally {
      setCancelling(false);
    }
  }

  return (
    <span className="actions">
      <Link href={`/agendamentos/${appointment.id}/remarcar`}>Remarcar</Link>
      <button type="button" className="link danger" onClick={onCancel} disabled={cancelling}>
        {cancelling ? 'Cancelando…' : 'Cancelar'}
      </button>
      {error && (
        <span className="error" role="alert">
          {error}
        </span>
      )}
    </span>
  );
}
