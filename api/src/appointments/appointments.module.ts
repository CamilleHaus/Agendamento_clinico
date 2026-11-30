import { Module } from '@nestjs/common';
import { AppointmentsController } from './appointments.controller.js';
import { AppointmentsService } from './appointments.service.js';
import { PatientsModule } from '../patients/patients.module.js';
import { ProfessionalsModule } from '../professionals/professionals.module.js';
import { BlocksStoreModule } from '../blocks/blocks-store.module.js';

@Module({
  imports: [PatientsModule, ProfessionalsModule, BlocksStoreModule],
  controllers: [AppointmentsController],
  providers: [AppointmentsService],
  exports: [AppointmentsService],
})
export class AppointmentsModule {}
