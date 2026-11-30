import { Module } from '@nestjs/common';
import { ProfessionalsModule } from './professionals/professionals.module.js';
import { PatientsModule } from './patients/patients.module.js';
import { AppointmentsModule } from './appointments/appointments.module.js';
import { BlocksModule } from './blocks/blocks.module.js';
import { ReportsModule } from './reports/reports.module.js';
import { ProfessionalsApiModule } from './professionals/professionals-api.module.js';

@Module({
  imports: [ProfessionalsModule, PatientsModule, AppointmentsModule, BlocksModule, ReportsModule, ProfessionalsApiModule],
})
export class AppModule {}
