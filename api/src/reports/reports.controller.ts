import { Controller, Get, Query } from '@nestjs/common';
import { ReportsService } from './reports.service.js';

@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('occupancy')
  occupancy(@Query('from') from?: string, @Query('to') to?: string) {
    return this.reports.occupancy(from, to);
  }
}
