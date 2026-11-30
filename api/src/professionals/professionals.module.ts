import { Module } from '@nestjs/common';
import { ProfessionalsService } from './professionals.service.js';

/** The professionals' data and rules, used by the other modules. The HTTP routes are in ProfessionalsApiModule. */
@Module({
  providers: [ProfessionalsService],
  exports: [ProfessionalsService],
})
export class ProfessionalsModule {}
