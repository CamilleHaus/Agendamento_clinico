'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ApiError, apiPatch, apiPost } from '@/lib/api';
import type { Professional } from '@/lib/types';

const WEEKDAYS = [
  [1, 'Segunda'],
  [2, 'Terça'],
  [3, 'Quarta'],
  [4, 'Quinta'],
  [5, 'Sexta'],
  [6, 'Sábado'],
  [7, 'Domingo'],
] as const;

interface Props {
  /** When given, the form edits this professional; otherwise it registers a new one. */
  professional?: Professional;
}

export default function ProfessionalForm({ professional }: Props) {
  const router = useRouter();
  const editing = professional !== undefined;
  const [name, setName] = useState(professional?.name ?? '');
  const [specialty, setSpecialty] = useState(professional?.specialty ?? '');
  const [workStart, setWorkStart] = useState(professional?.workStart ?? '');
  const [workEnd, setWorkEnd] = useState(professional?.workEnd ?? '');
  const [slotMinutes, setSlotMinutes] = useState(professional?.slotMinutes ?? 30);
  const [workDays, setWorkDays] = useState<number[]>(professional?.workDays ?? []);
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  function toggleDay(day: number, checked: boolean) {
    setWorkDays((days) => (checked ? [...days, day].sort((a, b) => a - b) : days.filter((d) => d !== day)));
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrors([]);
    setSaving(true);
    try {
      // Working hours are wall-clock Brasília time, sent as typed ("HH:MM").
      const body = { name, specialty, workStart, workEnd, slotMinutes, workDays };
      if (editing) await apiPatch<Professional>(`/professionals/${professional.id}`, body);
      else await apiPost<Professional>('/professionals', body);
      router.push('/profissionais');
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError) setErrors(err.messages);
      else setErrors([err instanceof Error ? err.message : 'Erro ao salvar']);
      setSaving(false);
    }
  }

  return (
    <form className="form" onSubmit={onSubmit}>
      <label>
        Nome
        <input type="text" required value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label>
        Especialidade
        <input type="text" required value={specialty} onChange={(e) => setSpecialty(e.target.value)} />
      </label>

      <div className="row">
        <label>
          Início do expediente
          <input type="time" required value={workStart} onChange={(e) => setWorkStart(e.target.value)} />
        </label>
        <label>
          Fim do expediente
          <input type="time" required value={workEnd} onChange={(e) => setWorkEnd(e.target.value)} />
        </label>
        <label>
          Duração padrão (min)
          <input
            type="number"
            min={5}
            max={240}
            step={5}
            required
            value={slotMinutes}
            onChange={(e) => setSlotMinutes(Number(e.target.value))}
          />
        </label>
      </div>
      <p className="muted">Horário de Brasília.</p>

      <fieldset className="weekdays">
        <legend>Dias de atendimento</legend>
        {WEEKDAYS.map(([day, label]) => (
          <label key={day}>
            <input type="checkbox" checked={workDays.includes(day)} onChange={(e) => toggleDay(day, e.target.checked)} />
            {label}
          </label>
        ))}
      </fieldset>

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

      <div className="actions">
        <button type="submit" disabled={saving}>
          {saving ? 'Salvando…' : editing ? 'Salvar alterações' : 'Cadastrar'}
        </button>
        <Link href="/profissionais">Cancelar</Link>
      </div>
    </form>
  );
}
