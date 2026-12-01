import { Module } from '@nestjs/common';
import { ProfessionalsController } from './professionals.controller.js';
import { ProfessionalsAdminService } from './professionals-admin.service.js';
import { AvailabilityService } from './availability.service.js';
import { ProfessionalsModule } from './professionals.module.js';
import { AppointmentsModule } from '../appointments/appointments.module.js';
import { PatientsModule } from '../patients/patients.module.js';
import { BlocksStoreModule } from '../blocks/blocks-store.module.js';

/**
 * /professionals routes. Separate from ProfessionalsModule because editing a professional and the
 * availability read the appointments, and AppointmentsModule imports ProfessionalsModule.
 */
@Module({
  imports: [ProfessionalsModule, AppointmentsModule, PatientsModule, BlocksStoreModule],
  controllers: [ProfessionalsController],
  providers: [ProfessionalsAdminService, AvailabilityService],
})
export class ProfessionalsApiModule {}
