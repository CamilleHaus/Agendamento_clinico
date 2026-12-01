'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { ApiError, apiPatch, apiPost } from '@/lib/api';
import { clinicDateISO, clinicDateTimeToUTC, formatClinicTime } from '@/lib/clinic-time';
import type { Appointment, Patient, Professional } from '@/lib/types';
import AvailableSlots from './AvailableSlots';

interface Props {
  patients: Patient[];
  professionals: Professional[];
  /**
   * When given, the form reschedules this appointment: patient, professional and duration are
   * fixed, and only the date and time (pre-filled in Brasília time) can change.
   */
  appointment?: Appointment;
}

export default function AppointmentForm({ patients, professionals, appointment }: Props) {
  const router = useRouter();
  const rescheduling = appointment !== undefined;
  const [patientId, setPatientId] = useState(appointment?.patientId ?? '');
  const [professionalId, setProfessionalId] = useState(appointment?.professionalId ?? '');
  const [date, setDate] = useState(appointment ? clinicDateISO(new Date(appointment.startsAt)) : '');
  const [time, setTime] = useState(appointment ? formatClinicTime(appointment.startsAt) : '');
  const [durationMinutes, setDurationMinutes] = useState(appointment?.durationMinutes ?? 30);
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  function onProfessionalChange(id: string) {
    setProfessionalId(id);
    const pro = professionals.find((p) => p.id === id);
    if (pro) setDurationMinutes(pro.slotMinutes);
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrors([]);
    setSaving(true);
    try {
      // `date` and `time` are the wall-clock values typed by the user, always in
      // Brasília time regardless of the browser's own timezone.
      const startsAt = clinicDateTimeToUTC(date, time).toISOString();
      if (rescheduling) {
        await apiPatch<Appointment>(`/appointments/${appointment.id}/reschedule`, { startsAt });
      } else {
        await apiPost<Appointment>('/appointments', {
          patientId,
          professionalId,
          startsAt,
          durationMinutes,
          ...(notes.trim() ? { notes: notes.trim() } : {}),
        });
      }
      router.push(`/agenda?date=${date}`);
    } catch (err) {
      if (err instanceof ApiError) setErrors(err.messages);
      else setErrors([err instanceof Error ? err.message : 'Erro ao salvar']);
      setSaving(false);
    }
  }

  return (
    <form className="form" onSubmit={onSubmit}>
      <label>
        Paciente
        <select required disabled={rescheduling} value={patientId} onChange={(e) => setPatientId(e.target.value)}>
          <option value="">Selecione…</option>
          {patients.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>

      <label>
        Profissional
        <select required disabled={rescheduling} value={professionalId} onChange={(e) => onProfessionalChange(e.target.value)}>
          <option value="">Selecione…</option>
          {professionals.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} — {p.specialty}
            </option>
          ))}
        </select>
      </label>

      <div className="row">
        <label>
          Data
          <input type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label>
          Hora
          <input type="time" required value={time} onChange={(e) => setTime(e.target.value)} />
        </label>
        <label>
          Duração (min)
          <input
            type="number"
            min={5}
            step={5}
            required
            disabled={rescheduling}
            value={durationMinutes}
            onChange={(e) => setDurationMinutes(Number(e.target.value))}
          />
        </label>
      </div>

      {/* The time field stays editable by hand; a slot click only fills it in. */}
      <AvailableSlots
        professionalId={professionalId}
        date={date}
        patientId={patientId || undefined}
        durationMinutes={durationMinutes}
        excludeAppointmentId={appointment?.id}
        selectedTime={time}
        onSelect={setTime}
      />

      {!rescheduling && (
        <label>
          Observações
          <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>
      )}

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
        {saving ? 'Salvando…' : rescheduling ? 'Remarcar' : 'Agendar'}
      </button>
    </form>
  );
}
