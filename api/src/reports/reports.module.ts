import { Module } from '@nestjs/common';
import { ReportsController } from './reports.controller.js';
import { ReportsService } from './reports.service.js';
import { AppointmentsModule } from '../appointments/appointments.module.js';
import { BlocksModule } from '../blocks/blocks.module.js';
import { ProfessionalsModule } from '../professionals/professionals.module.js';

/** Read-only reports built from the other modules' services. */
@Module({
  imports: [ProfessionalsModule, AppointmentsModule, BlocksModule],
  controllers: [ReportsController],
  providers: [ReportsService],
})
export class ReportsModule {}
