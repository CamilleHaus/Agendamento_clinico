import { IsArray, IsInt, IsString } from 'class-validator';

// The DTOs only check the types; the rules (HH:MM, workStart before workEnd, 5-240 minutes,
// days 1-7...) are checked by ProfessionalsService on the final result, so a partial edit is
// validated together with the fields it keeps.
export class CreateProfessionalDto {
  @IsString({ message: 'O nome (name) deve ser um texto.' })
  name: string;

  @IsString({ message: 'A especialidade (specialty) deve ser um texto.' })
  specialty: string;

  @IsString({ message: 'O início do expediente (workStart) deve ser um texto no formato HH:MM.' })
  workStart: string;

  @IsString({ message: 'O fim do expediente (workEnd) deve ser um texto no formato HH:MM.' })
  workEnd: string;

  @IsInt({ message: 'A duração padrão (slotMinutes) deve ser um número inteiro de minutos.' })
  slotMinutes: number;

  @IsArray({ message: 'Os dias de atendimento (workDays) devem ser uma lista de números de 1 (segunda) a 7 (domingo).' })
  @IsInt({ each: true, message: 'Os dias de atendimento (workDays) devem ser números inteiros de 1 (segunda) a 7 (domingo).' })
  workDays: number[];
}
