'use client';

import { useEffect, useState } from 'react';
import { ApiError, apiGetClient } from '@/lib/api';
import type { Availability } from '@/lib/types';

interface Props {
  professionalId: string;
  /** "YYYY-MM-DD", a Brasília calendar day. */
  date: string;
  patientId?: string;
  durationMinutes: number;
  /** Rescheduling: the appointment being moved, so its current slot shows as free. */
  excludeAppointmentId?: string;
  /** Time currently in the form ("HH:MM", Brasília); highlighted when it is one of the slots. */
  selectedTime: string;
  onSelect: (time: string) => void;
}

/** The API answer for one set of parameters (`path`), so an answer for older parameters is never shown. */
type Result = { path: string } & ({ availability: Availability } | { messages: string[] });

function availabilityPath({ professionalId, date, patientId, durationMinutes, excludeAppointmentId }: Props): string {
  const query = new URLSearchParams({ date, durationMinutes: String(durationMinutes) });
  if (patientId) query.set('patientId', patientId);
  if (excludeAppointmentId) query.set('excludeAppointmentId', excludeAppointmentId);
  return `/professionals/${encodeURIComponent(professionalId)}/availability?${query}`;
}

function errorMessages(err: unknown): string[] {
  if (err instanceof ApiError) return err.messages;
  return [err instanceof Error ? err.message : 'Erro ao carregar os horários.'];
}

/** Free slots of the professional on the chosen day; clicking one fills the time in the form. */
export default function AvailableSlots(props: Props) {
  const { professionalId, date, selectedTime, onSelect } = props;
  const path = professionalId && date ? availabilityPath(props) : null;
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    if (path === null) return;
    // Reloads whenever any parameter changes; a response that arrives after a change is ignored.
    let current = true;
    apiGetClient<Availability>(path).then(
      (availability) => {
        if (current) setResult({ path, availability });
      },
      (err: unknown) => {
        if (current) setResult({ path, messages: errorMessages(err) });
      },
    );
    return () => {
      current = false;
    };
  }, [path]);

  const loaded = result !== null && result.path === path ? result : null;

  return (
    <section className="slots" aria-label="Horários disponíveis">
      <h2>Horários disponíveis (horário de Brasília)</h2>
      {path === null ? (
        <p className="muted">Selecione o profissional e a data para ver os horários disponíveis.</p>
      ) : loaded === null ? (
        <p className="muted" role="status">
          Carregando horários…
        </p>
      ) : 'messages' in loaded ? (
        loaded.messages.length === 1 ? (
          <p className="error" role="alert">
            {loaded.messages[0]}
          </p>
        ) : (
          <ul className="error" role="alert">
            {loaded.messages.map((message, i) => (
              <li key={i}>{message}</li>
            ))}
          </ul>
        )
      ) : loaded.availability.slots.length === 0 ? (
        <p className="muted">{loaded.availability.reason?.message ?? 'Nenhum horário disponível nesse dia.'}</p>
      ) : (
        <div className="slot-list">
          {loaded.availability.slots.map((slot) => (
            <button
              key={slot.startsAt}
              type="button"
              aria-pressed={slot.time === selectedTime}
              onClick={() => onSelect(slot.time)}
            >
              {slot.time}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
