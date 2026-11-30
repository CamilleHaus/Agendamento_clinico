import { IsArray, IsInt, IsString, ValidateIf } from 'class-validator';

// Partial update: a field left out keeps its current value. `null` is not "left out": it fails validation.
const provided = (_: object, value: unknown) => value !== undefined;

export class UpdateProfessionalDto {
  @ValidateIf(provided)
  @IsString({ message: 'O nome (name) deve ser um texto.' })
  name?: string;

  @ValidateIf(provided)
  @IsString({ message: 'A especialidade (specialty) deve ser um texto.' })
  specialty?: string;

  @ValidateIf(provided)
  @IsString({ message: 'O início do expediente (workStart) deve ser um texto no formato HH:MM.' })
  workStart?: string;

  @ValidateIf(provided)
  @IsString({ message: 'O fim do expediente (workEnd) deve ser um texto no formato HH:MM.' })
  workEnd?: string;

  @ValidateIf(provided)
  @IsInt({ message: 'A duração padrão (slotMinutes) deve ser um número inteiro de minutos.' })
  slotMinutes?: number;

  @ValidateIf(provided)
  @IsArray({ message: 'Os dias de atendimento (workDays) devem ser uma lista de números de 1 (segunda) a 7 (domingo).' })
  @IsInt({ each: true, message: 'Os dias de atendimento (workDays) devem ser números inteiros de 1 (segunda) a 7 (domingo).' })
  workDays?: number[];
}
