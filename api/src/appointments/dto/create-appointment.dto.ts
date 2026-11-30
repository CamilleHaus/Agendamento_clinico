import { IsISO8601, IsInt, IsOptional, IsString, Matches, Min } from 'class-validator';

// Full date-time with an explicit offset ("Z" or "-03:00"). Without an offset,
// "2026-11-16T08:00" would be interpreted in the server's own timezone.
const DATE_TIME_WITH_OFFSET = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;

/**
 * An instant with date, time and an explicit timezone, e.g. "2026-11-16T11:00:00.000Z".
 * `label` names the field in the messages, e.g. "A data e hora da consulta (startsAt)".
 */
export function IsInstantWithOffset(label: string): PropertyDecorator {
  return (target, property) => {
    // Same order as stacking the decorators (they apply bottom-up).
    Matches(DATE_TIME_WITH_OFFSET, {
      message: `${label} deve incluir data, hora e fuso horário (ex.: 2026-11-16T11:00:00.000Z).`,
    })(target, property);
    IsISO8601({ strict: true }, { message: `${label} não é uma data válida.` })(target, property);
  };
}

/** Validation of `startsAt`, shared by booking and rescheduling. */
export function IsStartsAt(): PropertyDecorator {
  return IsInstantWithOffset('A data e hora da consulta (startsAt)');
}

export class CreateAppointmentDto {
  @IsString({ message: 'Informe o paciente (patientId).' })
  patientId: string;

  @IsString({ message: 'Informe o profissional (professionalId).' })
  professionalId: string;

  @IsStartsAt()
  startsAt: string;

  @IsInt({ message: 'A duração (durationMinutes) deve ser um número inteiro de minutos.' })
  @Min(5, { message: 'A duração (durationMinutes) deve ser de no mínimo 5 minutos.' })
  durationMinutes: number;

  @IsOptional()
  @IsString({ message: 'As observações (notes) devem ser um texto.' })
  notes?: string;
}
