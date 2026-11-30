import { IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { IsInstantWithOffset } from '../../appointments/dto/create-appointment.dto.js';

export class CreateBlockDto {
  /** Left out or `null`: the block applies to the whole clinic. */
  @IsOptional()
  @IsString({ message: 'O profissional (professionalId) deve ser um texto, ou null para a clínica inteira.' })
  professionalId?: string | null;

  @IsInstantWithOffset('O início do bloqueio (startsAt)')
  startsAt: string;

  @IsInstantWithOffset('O fim do bloqueio (endsAt)')
  endsAt: string;

  @IsString({ message: 'O motivo (reason) deve ser um texto.' })
  @IsNotEmpty({ message: 'O motivo (reason) é obrigatório.' })
  reason: string;
}
