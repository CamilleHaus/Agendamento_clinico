'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ApiError, apiPatch, apiPost } from '@/lib/api';
import type { Patient } from '@/lib/types';

interface Props {
  /** When given, the form edits this patient; otherwise it registers a new one. */
  patient?: Patient;
}

export default function PatientForm({ patient }: Props) {
  const router = useRouter();
  const editing = patient !== undefined;
  const [name, setName] = useState(patient?.name ?? '');
  const [phone, setPhone] = useState(patient?.phone ?? '');
  const [birthDate, setBirthDate] = useState(patient?.birthDate ?? '');
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrors([]);
    setSaving(true);
    try {
      const body = { name: name.trim(), phone: phone.trim(), birthDate };
      if (editing) {
        await apiPatch<Patient>(`/patients/${patient.id}`, body);
        router.push(`/pacientes/${patient.id}`);
      } else {
        await apiPost<Patient>('/patients', body);
        router.push('/pacientes');
      }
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

      <div className="row two">
        <label>
          Telefone
          <input
            type="tel"
            required
            placeholder="(00) 00000-0000"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
        </label>
        <label>
          Data de nascimento
          <input type="date" required value={birthDate} onChange={(e) => setBirthDate(e.target.value)} />
        </label>
      </div>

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
        <Link href={editing ? `/pacientes/${patient.id}` : '/pacientes'}>Cancelar</Link>
      </div>
    </form>
  );
}
