import { IsISO8601, IsNotEmpty, IsString, ValidateIf } from 'class-validator';

// Partial update: a field left out keeps its current value. `null` is not "left out":
// it fails validation, so a field can never be erased by accident.
const provided = (_: object, value: unknown) => value !== undefined;

export class UpdatePatientDto {
  @ValidateIf(provided)
  @IsString({ message: 'O nome (name) deve ser um texto.' })
  @IsNotEmpty({ message: 'O nome (name) é obrigatório.' })
  name?: string;

  @ValidateIf(provided)
  @IsString({ message: 'O telefone (phone) deve ser um texto.' })
  @IsNotEmpty({ message: 'O telefone (phone) é obrigatório.' })
  phone?: string;

  @ValidateIf(provided)
  @IsISO8601({ strict: true }, { message: 'A data de nascimento (birthDate) deve ser uma data válida (ex.: 1990-05-12).' })
  birthDate?: string;
}
