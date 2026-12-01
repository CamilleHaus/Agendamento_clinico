import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { professionals as seed } from '../data/seed.js';
import { Professional } from './professional.entity.js';
import { CreateProfessionalDto } from './dto/create-professional.dto.js';
import { UpdateProfessionalDto } from './dto/update-professional.dto.js';
import { parseHHMM } from '../appointments/clinic-time.js';

type ProfessionalData = Omit<Professional, 'id'>;

const HHMM = /^(([01]\d|2[0-3]):[0-5]\d|24:00)$/;

/** Limits of `slotMinutes`, also used for the `durationMinutes` of the availability route. */
export const MIN_SLOT = 5;
export const MAX_SLOT = 240;
export const SLOT_STEP = 5;

/** Integer from MIN_SLOT to MAX_SLOT minutes, multiple of SLOT_STEP. */
export function isValidSlotMinutes(minutes: number): boolean {
  return Number.isInteger(minutes) && minutes >= MIN_SLOT && minutes <= MAX_SLOT && minutes % SLOT_STEP === 0;
}

/** Name comparison for duplicates: ignores case and surrounding spaces; accents count. */
const nameKey = (name: string) => name.trim().toLocaleLowerCase('pt-BR');

@Injectable()
export class ProfessionalsService {
  private items: Professional[] = seed.map((p) => ({ ...p, workDays: [...p.workDays] }));

  findAll() {
    return this.items;
  }

  findById(id: string): Professional | undefined {
    return this.items.find((p) => p.id === id);
  }

  findOne(id: string) {
    const found = this.findById(id);
    if (!found) throw new NotFoundException('Profissional não encontrado.');
    return found;
  }

  create(dto: CreateProfessionalDto): Professional {
    const professional: Professional = { id: randomUUID(), ...this.validated(dto) };
    this.items.push(professional);
    return professional;
  }

  /**
   * The professional as it would be after the partial edit, validated as a whole (e.g. a new
   * workEnd against the current workStart). Nothing is changed: see `apply`. 404 for an unknown id.
   */
  withChanges(id: string, dto: UpdateProfessionalDto): Professional {
    const current = this.findOne(id);
    const merged: ProfessionalData = {
      name: dto.name ?? current.name,
      specialty: dto.specialty ?? current.specialty,
      workStart: dto.workStart ?? current.workStart,
      workEnd: dto.workEnd ?? current.workEnd,
      slotMinutes: dto.slotMinutes ?? current.slotMinutes,
      workDays: dto.workDays ?? current.workDays,
    };
    return { id, ...this.validated(merged, id) };
  }

  /** Stores a result of `withChanges`. The object is updated in place, so every reader sees the change. */
  apply(next: Professional): Professional {
    return Object.assign(this.findOne(next.id), next);
  }

  /** Checks the rules (400) and the duplicate name (409); returns the data as stored (trimmed, days sorted). */
  private validated(data: ProfessionalData, selfId?: string): ProfessionalData {
    const name = data.name.trim();
    const specialty = data.specialty.trim();
    const errors: string[] = [];

    if (!name) errors.push('O nome (name) é obrigatório.');
    if (!specialty) errors.push('A especialidade (specialty) é obrigatória.');

    const startValid = HHMM.test(data.workStart);
    const endValid = HHMM.test(data.workEnd);
    if (!startValid) errors.push('O início do expediente (workStart) deve estar no formato HH:MM, de 00:00 a 24:00.');
    if (!endValid) errors.push('O fim do expediente (workEnd) deve estar no formato HH:MM, de 00:00 a 24:00.');
    if (startValid && endValid && parseHHMM(data.workStart) >= parseHHMM(data.workEnd)) {
      errors.push(
        `O início do expediente (${data.workStart}) deve ser antes do fim (${data.workEnd}).`,
      );
    }

    if (!isValidSlotMinutes(data.slotMinutes)) {
      errors.push(`A duração padrão (slotMinutes) deve ser um número inteiro de ${MIN_SLOT} a ${MAX_SLOT} minutos, múltiplo de ${SLOT_STEP}.`);
    }

    if (data.workDays.length === 0) {
      errors.push('Os dias de atendimento (workDays) devem ter pelo menos um dia.');
    } else if (data.workDays.some((d) => !Number.isInteger(d) || d < 1 || d > 7)) {
      errors.push('Os dias de atendimento (workDays) devem ser números de 1 (segunda) a 7 (domingo).');
    } else if (new Set(data.workDays).size !== data.workDays.length) {
      errors.push('Os dias de atendimento (workDays) não podem ter dias repetidos.');
    }

    if (errors.length === 1) throw new BadRequestException(errors[0]);
    if (errors.length > 1) throw new BadRequestException(errors);

    const duplicate = this.items.find((p) => p.id !== selfId && nameKey(p.name) === nameKey(name));
    if (duplicate) throw new ConflictException(`Já existe um profissional com o nome ${duplicate.name}.`);

    return {
      name,
      specialty,
      workStart: data.workStart,
      workEnd: data.workEnd,
      slotMinutes: data.slotMinutes,
      workDays: [...data.workDays].sort((a, b) => a - b),
    };
  }
}
