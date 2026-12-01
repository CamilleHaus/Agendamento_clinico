import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { isValidSlotMinutes, MAX_SLOT, MIN_SLOT, ProfessionalsService, SLOT_STEP } from './professionals.service.js';
import { Professional } from './professional.entity.js';
import { formatWorkDays, onWeekday } from './work-days.js';
import { isWithinWorkHours, isWorkDay } from './work-schedule.js';
import { AppointmentsService } from '../appointments/appointments.service.js';
import {
  clinicDate,
  clinicDayStart,
  formatClinicPeriod,
  formatClinicTime,
  formatDay,
  isoWeekdayOf,
  parseHHMM,
} from '../appointments/clinic-time.js';
import { PatientsService } from '../patients/patients.service.js';
import { Patient } from '../patients/patient.entity.js';
import { ScheduleBlocksStore } from '../blocks/blocks.store.js';
import { ScheduleBlock } from '../blocks/schedule-block.entity.js';

const MINUTE_MS = 60_000;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const DIGITS = /^\d+$/;

/** Why a day has no free slots, in the order the reasons are checked (the first that applies wins). */
export type AvailabilityReasonCode =
  | 'past_date'
  | 'not_working_day'
  | 'shift_too_short'
  | 'day_over'
  | 'blocked'
  | 'fully_booked'
  | 'patient_unavailable';

export interface AvailableSlot {
  /** UTC, ready for POST /appointments or the reschedule route. */
  startsAt: string;
  /** Brasília wall clock, "HH:MM". */
  time: string;
}

export interface Availability {
  professionalId: string;
  date: string;
  slotMinutes: number;
  durationMinutes: number;
  slots: AvailableSlot[];
  /** `null` when there are slots; otherwise why there are none, with a message ready to show. */
  reason: { code: AvailabilityReasonCode; message: string } | null;
}

/**
 * Query string values as they reach the controller. Only strings are valid; anything else (e.g. a
 * repeated parameter) is rejected like an invalid value.
 */
export interface AvailabilityQuery {
  date?: unknown;
  durationMinutes?: unknown;
  patientId?: unknown;
  excludeAppointmentId?: unknown;
}

function isValidDay(day: string): boolean {
  const parsed = new Date(`${day}T00:00:00.000Z`);
  return ISO_DAY.test(day) && !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === day;
}

interface CheckedSlot {
  start: Date;
  blocks: ScheduleBlock[];
  professionalBusy: boolean;
  patientBusy: boolean;
}

/**
 * Free slots of a professional on one Brasília day. Every slot offered is accepted by the booking
 * rules (or by the reschedule rules, with `excludeAppointmentId`) with the same duration and patient:
 * it reuses the working day and working hours checks, the blocks store and the appointments' own
 * conflict check.
 */
@Injectable()
export class AvailabilityService {
  constructor(
    private readonly professionals: ProfessionalsService,
    private readonly appointments: AppointmentsService,
    private readonly patients: PatientsService,
    private readonly blocks: ScheduleBlocksStore,
  ) {}

  forDay(professionalId: string, query: AvailabilityQuery): Availability {
    // Validation first, in this order, so an invalid parameter is reported even on a past or blocked day.
    const professional = this.professionals.findOne(professionalId); // 404
    const date = this.validDate(query.date);
    const durationMinutes = this.validDuration(query.durationMinutes, professional.slotMinutes);
    const patient = query.patientId === undefined ? undefined : this.validPatient(query.patientId);
    const excludeId =
      query.excludeAppointmentId === undefined ? undefined : this.validAppointmentId(query.excludeAppointmentId);

    const result = (slots: AvailableSlot[], reason: Availability['reason'] = null): Availability => ({
      professionalId: professional.id,
      date,
      slotMinutes: professional.slotMinutes,
      durationMinutes,
      slots,
      reason,
    });
    const none = (code: AvailabilityReasonCode, message: string) => result([], { code, message });

    if (date < clinicDate(new Date())) {
      return none('past_date', `O dia ${formatDay(date)} já passou. Escolha hoje ou uma data futura.`);
    }

    const dayStart = clinicDayStart(date);
    if (!isWorkDay(professional, dayStart)) {
      return none(
        'not_working_day',
        `${professional.name} não atende ${onWeekday(isoWeekdayOf(date))}. ` +
          `Dias de atendimento: ${formatWorkDays(professional.workDays)}.`,
      );
    }

    const grid = this.grid(professional, dayStart, durationMinutes);
    if (grid.length === 0) {
      return none(
        'shift_too_short',
        `O expediente de ${professional.name} (das ${professional.workStart} às ${professional.workEnd}, ` +
          `horário de Brasília) é menor que a duração de ${durationMinutes} minutos.`,
      );
    }

    // A slot starting right now is already in the past for the booking rules.
    const now = Date.now();
    const upcoming = grid.filter((start) => start.getTime() > now);
    if (upcoming.length === 0) {
      return none('day_over', `Todos os horários de ${professional.name} hoje já começaram. Escolha outro dia.`);
    }

    const checked = upcoming.map((start) => this.check(professional, patient, start, durationMinutes, excludeId));
    const free = checked.filter((c) => c.blocks.length === 0 && !c.professionalBusy && !c.patientBusy);
    if (free.length > 0) {
      return result(free.map(({ start }) => ({ startsAt: start.toISOString(), time: formatClinicTime(start) })));
    }

    if (checked.every((c) => c.blocks.length > 0)) {
      return none('blocked', this.blockedMessage(professional, checked.flatMap((c) => c.blocks)));
    }
    if (checked.every((c) => c.blocks.length > 0 || c.professionalBusy)) {
      return none(
        'fully_booked',
        `Todos os horários de ${professional.name} em ${formatDay(date)} estão ocupados. Escolha outro dia.`,
      );
    }
    // The professional has free slots, but the patient is busy in every one of them.
    return none(
      'patient_unavailable',
      `${patient!.name} já tem consulta em todos os horários livres de ${professional.name} ` +
        `em ${formatDay(date)}. Escolha outro dia.`,
    );
  }

  /**
   * The fixed grid of the day: from workStart, every slotMinutes, each lasting `durationMinutes`
   * and ending by workEnd (wall-clock Brasília time, checked by the booking rules' own function).
   */
  private grid(professional: Professional, dayStart: Date, durationMinutes: number): Date[] {
    const slots: Date[] = [];
    const end = parseHHMM(professional.workEnd);
    for (let minutes = parseHHMM(professional.workStart); minutes + durationMinutes <= end; minutes += professional.slotMinutes) {
      const start = new Date(dayStart.getTime() + minutes * MINUTE_MS);
      if (isWithinWorkHours(professional, start, durationMinutes)) slots.push(start);
    }
    return slots;
  }

  /** Blocks and appointment conflicts of one slot, with half-open intervals like the booking rules. */
  private check(
    professional: Professional,
    patient: Patient | undefined,
    start: Date,
    durationMinutes: number,
    excludeId: string | undefined,
  ): CheckedSlot {
    const end = new Date(start.getTime() + durationMinutes * MINUTE_MS);
    const active = this.appointments.activeOverlapping(start, end, excludeId);
    return {
      start,
      blocks: this.blocks.overlapping(professional.id, start, end),
      professionalBusy: active.some((a) => a.professionalId === professional.id),
      patientBusy: patient !== undefined && active.some((a) => a.patientId === patient.id),
    };
  }

  /** "A clínica não atende nesse dia: Feriado (exemplo), em 25/01/2027 (dia inteiro)." */
  private blockedMessage(professional: Professional, blocks: ScheduleBlock[]): string {
    const unique = [...new Map(blocks.map((b) => [b.id, b])).values()].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    const who = unique.every((b) => b.professionalId === null) ? 'A clínica' : professional.name;
    const periods = unique
      .map((b) => `${b.reason}, ${formatClinicPeriod(new Date(b.startsAt), new Date(b.endsAt))}`)
      .join('; ');
    return `${who} não atende nesse dia: ${periods}.`;
  }

  private validDate(value: unknown): string {
    if (value === undefined || value === '') {
      throw new BadRequestException('Informe o dia com date (AAAA-MM-DD).');
    }
    if (typeof value !== 'string' || !isValidDay(value)) {
      throw new BadRequestException('O parâmetro date deve ser uma data válida no formato AAAA-MM-DD.');
    }
    return value;
  }

  /** Same rule as the professional's slotMinutes; defaults to it. */
  private validDuration(value: unknown, slotMinutes: number): number {
    if (value === undefined) return slotMinutes;
    const minutes = typeof value === 'string' && DIGITS.test(value) ? Number(value) : NaN;
    if (!isValidSlotMinutes(minutes)) {
      throw new BadRequestException(
        `A duração (durationMinutes) deve ser um número inteiro de ${MIN_SLOT} a ${MAX_SLOT} minutos, múltiplo de ${SLOT_STEP}.`,
      );
    }
    return minutes;
  }

  private validPatient(value: unknown): Patient {
    const patient = typeof value === 'string' ? this.patients.findById(value) : undefined;
    if (!patient) throw new BadRequestException('Paciente não encontrado.');
    return patient;
  }

  private validAppointmentId(value: unknown): string {
    if (typeof value !== 'string') throw new NotFoundException('Consulta não encontrada.');
    return this.appointments.findOne(value).id; // 404 "Consulta não encontrada."
  }
}
