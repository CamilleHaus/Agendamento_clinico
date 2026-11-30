'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { ApiError, apiPost } from '@/lib/api';
import { clinicDateTimeToUTC } from '@/lib/clinic-time';
import type { Professional, ScheduleBlock } from '@/lib/types';

interface Props {
  professionals: Professional[];
}

/** Creates a schedule block for one professional or for the whole clinic. Dates and times are in Brasília time. */
export default function BlockForm({ professionals }: Props) {
  const router = useRouter();
  const [professionalId, setProfessionalId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [startTime, setStartTime] = useState('');
  const [endDate, setEndDate] = useState('');
  const [endTime, setEndTime] = useState('');
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrors([]);
    setSaving(true);
    try {
      await apiPost<ScheduleBlock>('/blocks', {
        professionalId: professionalId || null,
        startsAt: clinicDateTimeToUTC(startDate, startTime).toISOString(),
        endsAt: clinicDateTimeToUTC(endDate, endTime).toISOString(),
        reason: reason.trim(),
      });
      setStartDate('');
      setStartTime('');
      setEndDate('');
      setEndTime('');
      setReason('');
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError) setErrors(err.messages);
      else setErrors([err instanceof Error ? err.message : 'Erro ao salvar']);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="form" onSubmit={onSubmit}>
      <label>
        Bloquear a agenda de
        <select value={professionalId} onChange={(e) => setProfessionalId(e.target.value)}>
          <option value="">Clínica inteira</option>
          {professionals.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>

      <div className="row four">
        <label>
          Data de início
          <input type="date" required value={startDate} onChange={(e) => setStartDate(e.target.value)} />
        </label>
        <label>
          Hora de início
          <input type="time" required value={startTime} onChange={(e) => setStartTime(e.target.value)} />
        </label>
        <label>
          Data de fim
          <input type="date" required value={endDate} onChange={(e) => setEndDate(e.target.value)} />
        </label>
        <label>
          Hora de fim
          <input type="time" required value={endTime} onChange={(e) => setEndTime(e.target.value)} />
        </label>
      </div>
      <p className="muted">Horário de Brasília. Para bloquear dias inteiros, use 00:00 no início e 00:00 do dia seguinte no fim.</p>

      <label>
        Motivo
        <input type="text" required value={reason} onChange={(e) => setReason(e.target.value)} />
      </label>

      {errors.length === 1 && (
        <p className="error" role="alert">
          {errors[0]}
        </p>
      )}
      {errors.length > 1 && (
        <ul className="error" role="alert">
          {errors.map((message, i) => (
            <li key={i}>{message}</li>
          ))}
        </ul>
      )}

      <button type="submit" disabled={saving}>
        {saving ? 'Salvando…' : 'Criar bloqueio'}
      </button>
    </form>
  );
}
