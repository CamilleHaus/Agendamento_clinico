import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { appointments as seed } from '../data/seed.js';
import { Appointment, AppointmentStatus } from './appointment.entity.js';
import { AppointmentAction, isOpen, nextStatus, StatusChange } from './appointment-status.js';
import { CreateAppointmentDto } from './dto/create-appointment.dto.js';
import { RescheduleAppointmentDto } from './dto/reschedule-appointment.dto.js';
import { PatientsService } from '../patients/patients.service.js';
import { ProfessionalsService } from '../professionals/professionals.service.js';
import { clinicDate, clinicWeekday, formatClinicPeriod, formatClinicTime } from './clinic-time.js';
import { ScheduleBlocksStore } from '../blocks/blocks.store.js';
import { formatWorkDays, onWeekday } from '../professionals/work-days.js';
import { isWithinWorkHours, isWorkDay } from '../professionals/work-schedule.js';

const MINUTE_MS = 60_000;

function startOf(a: Pick<Appointment, 'startsAt'>): Date {
  return new Date(a.startsAt);
}

function endOf(a: Pick<Appointment, 'startsAt' | 'durationMinutes'>): Date {
  return new Date(startOf(a).getTime() + a.durationMinutes * MINUTE_MS);
}

/** Half-open intervals [start, end): back-to-back appointments do not overlap. */
function overlaps(a: Appointment, start: Date, end: Date): boolean {
  return startOf(a) < end && start < endOf(a);
}

function timeRange(a: Appointment): string {
  return `das ${formatClinicTime(startOf(a))} às ${formatClinicTime(endOf(a))}`;
}

@Injectable()
export class AppointmentsService {
  private items: Appointment[] = seed.map((a) => ({ ...a }));
  /** Status history, in memory like the rest of the data; the seed appointments start without history. */
  private changes: StatusChange[] = [];

  constructor(
    private readonly patients: PatientsService,
    private readonly professionals: ProfessionalsService,
    private readonly blocks: ScheduleBlocksStore,
  ) {}

  findAll(filter: { professionalId?: string; date?: string; patientId?: string }) {
    return this.items
      .filter((a) => !filter.professionalId || a.professionalId === filter.professionalId)
      .filter((a) => !filter.patientId || a.patientId === filter.patientId)
      // `date` is a calendar day in Brasília, not in UTC: 22:30 BRT on 19/11 is
      // already 01:30Z on 20/11, but belongs to the clinic's 19/11.
      .filter((a) => !filter.date || clinicDate(startOf(a)) === filter.date)
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  }

  findOne(id: string) {
    const found = this.items.find((a) => a.id === id);
    if (!found) throw new NotFoundException('Consulta não encontrada.');
    return found;
  }

  create(dto: CreateAppointmentDto) {
    const start = this.validateSlot(dto);
    const appointment: Appointment = {
      id: randomUUID(),
      ...dto,
      // Normalised to UTC like the seed, so date filtering and sorting by string keep working.
      startsAt: start.toISOString(),
      status: 'scheduled',
      createdAt: new Date().toISOString(),
    };
    this.items.push(appointment);
    return appointment;
  }

  /**
   * Moves an open appointment, before it starts, to a new date and time; everything else (including
   * the ID) stays. A confirmed appointment goes back to scheduled: the confirmation was for the old
   * time, and that change goes to the history.
   */
  reschedule(id: string, dto: RescheduleAppointmentDto) {
    const appointment = this.findOne(id);
    const status = nextStatus(appointment, 'reschedule', new Date());
    const start = this.validateSlot({ ...appointment, startsAt: dto.startsAt }, appointment.id);
    appointment.startsAt = start.toISOString();
    if (status !== appointment.status) this.record(appointment, 'reschedule', status, null);
    return appointment;
  }

  confirm(id: string, reason?: string | null) {
    return this.changeStatus(id, 'confirm', reason);
  }

  cancel(id: string, reason?: string | null) {
    return this.changeStatus(id, 'cancel', reason);
  }

  complete(id: string, reason?: string | null) {
    return this.changeStatus(id, 'complete', reason);
  }

  noShow(id: string, reason?: string | null) {
    return this.changeStatus(id, 'no_show', reason);
  }

  /** Successful status changes of the appointment, oldest first. 404 for an unknown appointment. */
  history(id: string): StatusChange[] {
    this.findOne(id);
    return this.changes.filter((c) => c.appointmentId === id);
  }

  /** 404 first, then the transition rules (409); only a successful change is recorded. */
  private changeStatus(id: string, action: Exclude<AppointmentAction, 'reschedule'>, reason?: string | null) {
    const appointment = this.findOne(id);
    const status = nextStatus(appointment, action, new Date());
    this.record(appointment, action, status, reason?.trim() || null);
    return appointment;
  }

  private record(appointment: Appointment, action: AppointmentAction, newStatus: AppointmentStatus, reason: string | null) {
    this.changes.push({
      id: randomUUID(),
      appointmentId: appointment.id,
      action,
      previousStatus: appointment.status,
      newStatus,
      reason,
      changedAt: new Date().toISOString(),
    });
    appointment.status = newStatus;
  }

  /**
   * Booking rules shared by create and reschedule: patient and professional exist, not in the
   * past, within the professional's working hours (Brasília time), and no overlap with another
   * active appointment of the professional or of the patient. `ignoreId` is left out of the
   * conflict checks (an appointment being rescheduled never conflicts with itself).
   * Returns the parsed start instant.
   */
  private validateSlot(
    slot: Pick<Appointment, 'patientId' | 'professionalId' | 'startsAt' | 'durationMinutes'>,
    ignoreId?: string,
  ): Date {
    const patient = this.patients.findById(slot.patientId);
    if (!patient) throw new BadRequestException('Paciente não encontrado.');

    const professional = this.professionals.findById(slot.professionalId);
    if (!professional) throw new BadRequestException('Profissional não encontrado.');

    const start = new Date(slot.startsAt);
    if (Number.isNaN(start.getTime())) {
      throw new BadRequestException('Data e hora da consulta inválidas.');
    }
    const end = new Date(start.getTime() + slot.durationMinutes * MINUTE_MS);

    if (start.getTime() <= Date.now()) {
      throw new BadRequestException(
        'Não é possível agendar uma consulta em data ou horário que já passou.',
      );
    }

    // Working days are weekdays of the Brasília calendar.
    if (!isWorkDay(professional, start)) {
      throw new BadRequestException(
        `${professional.name} não atende ${onWeekday(clinicWeekday(start))}. ` +
          `Dias de atendimento: ${formatWorkDays(professional.workDays)}.`,
      );
    }

    // Working hours are wall-clock Brasília time.
    if (!isWithinWorkHours(professional, start, slot.durationMinutes)) {
      throw new BadRequestException(
        `${professional.name} atende das ${professional.workStart} às ${professional.workEnd} ` +
          `(horário de Brasília). A consulta precisa começar e terminar dentro desse horário.`,
      );
    }

    const block = this.blocks.overlapping(professional.id, start, end)[0];
    if (block) {
      const who = block.professionalId === null ? 'A clínica' : professional.name;
      throw new ConflictException(
        `${who} não atende nesse horário: ${block.reason}, ` +
          `${formatClinicPeriod(new Date(block.startsAt), new Date(block.endsAt))}. ` +
          `Escolha outro horário.`,
      );
    }

    const active = this.activeOverlapping(start, end, ignoreId);

    const professionalClash = active.find((a) => a.professionalId === professional.id);
    if (professionalClash) {
      throw new ConflictException(
        `${professional.name} já tem uma consulta ${timeRange(professionalClash)} ` +
          `(horário de Brasília) nesse dia. Escolha outro horário.`,
      );
    }

    const patientClash = active.find((a) => a.patientId === patient.id);
    if (patientClash) {
      const other = this.professionals.findById(patientClash.professionalId);
      throw new ConflictException(
        `${patient.name} já tem uma consulta${other ? ` com ${other.name}` : ''} ` +
          `${timeRange(patientClash)} (horário de Brasília) nesse dia. Escolha outro horário.`,
      );
    }

    return start;
  }

  /**
   * Appointments of anyone that are not cancelled and overlap [start, end), leaving out `ignoreId`.
   * Cancelled appointments free up their slot. The conflict check of the booking rules, also used
   * by the availability route so a free slot is always one the booking rules accept.
   */
  activeOverlapping(start: Date, end: Date, ignoreId?: string): Appointment[] {
    return this.items.filter((a) => a.id !== ignoreId && a.status !== 'cancelled' && overlaps(a, start, end));
  }

  /**
   * Open (scheduled or confirmed) appointments overlapping [start, end): of one professional, or of
   * everyone when `professionalId` is null. Used to refuse a schedule block over existing appointments.
   */
  openOverlapping(professionalId: string | null, start: Date, end: Date): Appointment[] {
    return this.items
      .filter((a) => isOpen(a.status) && overlaps(a, start, end))
      .filter((a) => professionalId === null || a.professionalId === professionalId)
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  }
}
