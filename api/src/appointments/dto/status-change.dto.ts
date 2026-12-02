import { IsOptional, IsString, MaxLength } from 'class-validator';

export const MAX_REASON_LENGTH = 500;

/** Optional body of confirm, cancel, complete and no-show. */
export class StatusChangeDto {
  // `null` or absent is accepted; blank becomes null in the service.
  @IsOptional()
  @IsString({ message: 'O motivo (reason) deve ser um texto.' })
  @MaxLength(MAX_REASON_LENGTH, { message: `O motivo (reason) pode ter no máximo ${MAX_REASON_LENGTH} caracteres.` })
  reason?: string | null;
}
