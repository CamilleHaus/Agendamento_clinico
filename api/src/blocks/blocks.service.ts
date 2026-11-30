import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { ScheduleBlock } from './schedule-block.entity.js';
import { ScheduleBlocksStore } from './blocks.store.js';
import { CreateBlockDto } from './dto/create-block.dto.js';
import { AppointmentsService } from '../appointments/appointments.service.js';
import { PatientsService } from '../patients/patients.service.js';
import { ProfessionalsService } from '../professionals/professionals.service.js';
import { clinicDate, clinicDayStart, formatClinicTime, formatDay } from '../appointments/clinic-time.js';

const DAY_MS = 86_400_000;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

function isValidDay(day: string): boolean {
  const parsed = new Date(`${day}T00:00:00.000Z`);
  return ISO_DAY.test(day) && !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === day;
}

/** The day after "YYYY-MM-DD". */
function nextDay(day: string): string {
  return new Date(Date.parse(`${day}T00:00:00.000Z`) + DAY_MS).toISOString().slice(0, 10);
}

@Injectable()
export class BlocksService {
  constructor(
    private readonly store: ScheduleBlocksStore,
    private readonly professionals: ProfessionalsService,
    private readonly patients: PatientsService,
    private readonly appointments: AppointmentsService,
  ) {}

  /**
   * Blocks overlapping the Brasília days `from`..`to` (inclusive, "YYYY-MM-DD", both optional),
   * sorted by start. With `professionalId`, the professional's own blocks plus the whole clinic's.
   */
  findAll(filter: { professionalId?: string; from?: string; to?: string }): ScheduleBlock[] {
    for (const [name, day] of [['from', filter.from], ['to', filter.to]] as const) {
      if (day !== undefined && !isValidDay(day)) {
        throw new BadRequestException(`O parâmetro ${name} deve ser uma data válida no formato AAAA-MM-DD.`);
      }
    }
    if (filter.from && filter.to && filter.from > filter.to) {
      throw new BadRequestException('O parâmetro from deve ser igual ou anterior a to.');
    }
    const from = filter.from ? clinicDayStart(filter.from) : undefined;
    const to = filter.to ? clinicDayStart(nextDay(filter.to)) : undefined;

    return this.store.items
      .filter((b) => !filter.professionalId || b.professionalId === null || b.professionalId === filter.professionalId)
      .filter((b) => !from || new Date(b.endsAt) > from)
      .filter((b) => !to || new Date(b.startsAt) < to)
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  }

  create(dto: CreateBlockDto): ScheduleBlock {
    const professionalId = dto.professionalId ?? null;
    const professional = professionalId === null ? undefined : this.professionals.findById(professionalId);
    if (professionalId !== null && !professional) throw new BadRequestException('Profissional não encontrado.');

    const reason = dto.reason.trim();
    if (!reason) throw new BadRequestException('O motivo (reason) é obrigatório.');

    const start = new Date(dto.startsAt);
    const end = new Date(dto.endsAt);
    if (end <= start) {
      throw new BadRequestException('O fim do bloqueio (endsAt) deve ser depois do início (startsAt).');
    }

    // Scheduled appointments must be rescheduled or cancelled first; cancelled and completed ones do not matter.
    const affected = this.appointments.scheduledOverlapping(professionalId, start, end);
    if (affected.length > 0) {
      const describe = (a: (typeof affected)[number]) => {
        const at = new Date(a.startsAt);
        const patient = this.patients.findById(a.patientId)?.name ?? a.patientId;
        const pro = this.professionals.findById(a.professionalId)?.name ?? a.professionalId;
        return {
          id: a.id,
          patientId: a.patientId,
          patientName: patient,
          professionalId: a.professionalId,
          professionalName: pro,
          startsAt: a.startsAt,
          text: `${a.id}: ${patient} com ${pro}, ${formatDay(clinicDate(at))} às ${formatClinicTime(at)}`,
        };
      };
      const list = affected.map(describe);
      const who = professional ? professional.name : 'A clínica';
      throw new ConflictException({
        statusCode: 409,
        error: 'Conflict',
        message: [
          `${who} tem ${list.length === 1 ? '1 consulta agendada' : `${list.length} consultas agendadas`} nesse período ` +
            `(horário de Brasília). Remarque ou cancele antes de bloquear a agenda:`,
          ...list.map((a) => a.text),
        ],
        appointments: list.map(({ text: _text, ...a }) => a),
      });
    }

    const block: ScheduleBlock = {
      id: randomUUID(),
      professionalId,
      startsAt: start.toISOString(),
      endsAt: end.toISOString(),
      reason,
      createdAt: new Date().toISOString(),
    };
    this.store.items.push(block);
    return block;
  }

  remove(id: string): void {
    const index = this.store.items.findIndex((b) => b.id === id);
    if (index === -1) throw new NotFoundException('Bloqueio não encontrado.');
    this.store.items.splice(index, 1);
  }
}
