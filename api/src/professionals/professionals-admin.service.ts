import { Injectable } from '@nestjs/common';
import { ProfessionalsService } from './professionals.service.js';
import { Professional } from './professional.entity.js';
import { CreateProfessionalDto } from './dto/create-professional.dto.js';
import { UpdateProfessionalDto } from './dto/update-professional.dto.js';
import { isWithinWorkHours, isWorkDay } from './work-schedule.js';
import { AppointmentsService } from '../appointments/appointments.service.js';
import { affectedAppointmentsConflict, scheduledCount } from '../appointments/affected-appointments.js';
import { PatientsService } from '../patients/patients.service.js';
import { isOpen } from '../appointments/appointment-status.js';

/**
 * Creating and editing professionals. Kept apart from ProfessionalsService because editing reads
 * the appointments, and AppointmentsService already depends on ProfessionalsService.
 */
@Injectable()
export class ProfessionalsAdminService {
  constructor(
    private readonly professionals: ProfessionalsService,
    private readonly appointments: AppointmentsService,
    private readonly patients: PatientsService,
  ) {}

  create(dto: CreateProfessionalDto): Professional {
    return this.professionals.create(dto);
  }

  /**
   * Partial edit. A new schedule (workStart, workEnd, workDays) must still fit every scheduled,
   * future appointment of the professional, otherwise 409 listing them. Cancelled, completed and
   * past appointments do not matter, and slotMinutes never affects existing appointments.
   */
  update(id: string, dto: UpdateProfessionalDto): Professional {
    const next = this.professionals.withChanges(id, dto);
    const current = this.professionals.findOne(id);

    const now = Date.now();
    const affected = this.appointments
      .findAll({ professionalId: id })
      .filter((a) => isOpen(a.status) && Date.parse(a.startsAt) > now)
      .filter((a) => {
        const start = new Date(a.startsAt);
        return !isWorkDay(next, start) || !isWithinWorkHours(next, start, a.durationMinutes);
      });
    if (affected.length > 0) {
      throw affectedAppointmentsConflict(
        `${current.name} tem ${scheduledCount(affected.length)} fora do novo horário de atendimento ` +
          `(horário de Brasília). Remarque ou cancele antes de mudar o horário:`,
        affected,
        {
          patientName: (patientId) => this.patients.findById(patientId)?.name,
          professionalName: () => current.name,
        },
      );
    }

    return this.professionals.apply(next);
  }
}
