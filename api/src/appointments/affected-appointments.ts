import { ConflictException } from '@nestjs/common';
import type { Appointment } from './appointment.entity.js';
import { clinicDate, formatClinicTime, formatDay } from './clinic-time.js';

interface Names {
  patientName(id: string): string | undefined;
  professionalName(id: string): string | undefined;
}

/** "1 consulta agendada" / "3 consultas agendadas" */
export function scheduledCount(count: number): string {
  return count === 1 ? '1 consulta agendada' : `${count} consultas agendadas`;
}

/**
 * 409 for a change that would leave scheduled appointments behind (a schedule block, new working
 * hours...). `message` is the header followed by one line per appointment ("apt-30: Paciente Teste 11
 * com Profissional Teste A, 07/01/2027 às 09:30", in Brasília time), and `appointments` has the same
 * data, structured.
 */
export function affectedAppointmentsConflict(header: string, affected: Appointment[], names: Names): ConflictException {
  const list = affected.map((a) => {
    const at = new Date(a.startsAt);
    const patientName = names.patientName(a.patientId) ?? a.patientId;
    const professionalName = names.professionalName(a.professionalId) ?? a.professionalId;
    return {
      id: a.id,
      patientId: a.patientId,
      patientName,
      professionalId: a.professionalId,
      professionalName,
      startsAt: a.startsAt,
      text: `${a.id}: ${patientName} com ${professionalName}, ${formatDay(clinicDate(at))} às ${formatClinicTime(at)}`,
    };
  });
  return new ConflictException({
    statusCode: 409,
    error: 'Conflict',
    message: [header, ...list.map((a) => a.text)],
    appointments: list.map(({ text: _text, ...a }) => a),
  });
}
