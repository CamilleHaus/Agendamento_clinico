import { Module } from '@nestjs/common';
import { BlocksController } from './blocks.controller.js';
import { BlocksService } from './blocks.service.js';
import { BlocksStoreModule } from './blocks-store.module.js';
import { AppointmentsModule } from '../appointments/appointments.module.js';
import { PatientsModule } from '../patients/patients.module.js';
import { ProfessionalsModule } from '../professionals/professionals.module.js';

@Module({
  imports: [BlocksStoreModule, AppointmentsModule, PatientsModule, ProfessionalsModule],
  controllers: [BlocksController],
  providers: [BlocksService],
  exports: [BlocksService],
})
export class BlocksModule {}
