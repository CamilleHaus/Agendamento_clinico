import { Module } from '@nestjs/common';
import { ProfessionalsController } from './professionals.controller.js';
import { ProfessionalsAdminService } from './professionals-admin.service.js';
import { ProfessionalsModule } from './professionals.module.js';
import { AppointmentsModule } from '../appointments/appointments.module.js';
import { PatientsModule } from '../patients/patients.module.js';

/**
 * /professionals routes. Separate from ProfessionalsModule because editing a professional reads
 * the appointments, and AppointmentsModule imports ProfessionalsModule.
 */
@Module({
  imports: [ProfessionalsModule, AppointmentsModule, PatientsModule],
  controllers: [ProfessionalsController],
  providers: [ProfessionalsAdminService],
})
export class ProfessionalsApiModule {}
