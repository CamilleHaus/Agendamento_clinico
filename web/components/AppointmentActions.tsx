'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ApiError, apiPatch } from '@/lib/api';
import { agendaActions, msUntilActionsChange } from '@/lib/appointment-actions';
import type { Appointment } from '@/lib/types';

interface Props {
  appointment: Appointment;
  /** Shown in the confirmation, e.g. "Paciente Teste 19 às 12:00". */
  description: string;
}

type StatusAction = 'confirm' | 'cancel' | 'complete' | 'no_show';

const IRREVERSIBLE = 'Depois disso, não é possível desfazer.';

const BUTTONS: Record<StatusAction, { route: string; label: string; busy: string; danger?: boolean; ask?: (d: string) => string }> = {
  confirm: { route: 'confirm', label: 'Confirmar', busy: 'Confirmando…' },
  cancel: { route: 'cancel', label: 'Cancelar', busy: 'Cancelando…', danger: true, ask: (d) => `Cancelar a consulta de ${d}? ${IRREVERSIBLE}` },
  complete: { route: 'complete', label: 'Concluir', busy: 'Concluindo…', ask: (d) => `Concluir a consulta de ${d}? ${IRREVERSIBLE}` },
  no_show: { route: 'no-show', label: 'Marcar falta', busy: 'Marcando…', danger: true, ask: (d) => `Marcar falta na consulta de ${d}? ${IRREVERSIBLE}` },
};

// setTimeout handles at most ~24.8 days; longer waits are done in steps.
const MAX_TIMEOUT_MS = 2_147_483_647;

/** The agenda buttons for an appointment, by status and by whether it has started (see lib/appointment-actions). */
export default function AppointmentActions({ appointment, description }: Props) {
  const router = useRouter();
  const [now, setNow] = useState(() => Date.now());
  const [error, setError] = useState('');
  const [pending, setPending] = useState<StatusAction | null>(null);

  // The buttons change on their own when the start time arrives, without reloading the page.
  const wait = msUntilActionsChange(appointment, now);
  useEffect(() => {
    if (wait === null) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.min(wait, MAX_TIMEOUT_MS));
    return () => clearTimeout(timer);
  }, [wait]);

  const actions = agendaActions(appointment, now);
  if (actions.length === 0) return null;

  async function run(action: StatusAction) {
    const button = BUTTONS[action];
    if (button.ask && !window.confirm(button.ask(description))) return;
    setError('');
    setPending(action);
    try {
      await apiPatch<Appointment>(`/appointments/${appointment.id}/${button.route}`, {});
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError) setError(err.messages.join(' '));
      else setError(err instanceof Error ? err.message : 'Erro ao atualizar a consulta');
    } finally {
      setPending(null);
    }
  }

  return (
    <span className="actions">
      {actions.map((action) =>
        action === 'reschedule' ? (
          <Link key={action} href={`/agendamentos/${appointment.id}/remarcar`}>
            Remarcar
          </Link>
        ) : (
          <button
            key={action}
            type="button"
            className={BUTTONS[action].danger ? 'link danger' : 'link'}
            onClick={() => run(action)}
            disabled={pending !== null}
          >
            {pending === action ? BUTTONS[action].busy : BUTTONS[action].label}
          </button>
        ),
      )}
      {error && (
        <span className="error" role="alert">
          {error}
        </span>
      )}
    </span>
  );
}
