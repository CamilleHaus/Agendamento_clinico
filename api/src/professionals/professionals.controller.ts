import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ProfessionalsService } from './professionals.service.js';
import { ProfessionalsAdminService } from './professionals-admin.service.js';
import { AvailabilityService } from './availability.service.js';
import { CreateProfessionalDto } from './dto/create-professional.dto.js';
import { UpdateProfessionalDto } from './dto/update-professional.dto.js';

@Controller('professionals')
export class ProfessionalsController {
  constructor(
    private readonly professionals: ProfessionalsService,
    private readonly admin: ProfessionalsAdminService,
    private readonly availability: AvailabilityService,
  ) {}

  @Get()
  findAll() {
    return this.professionals.findAll();
  }

  @Get(':id/availability')
  findAvailability(
    @Param('id') id: string,
    @Query('date') date?: string,
    @Query('durationMinutes') durationMinutes?: string,
    @Query('patientId') patientId?: string,
    @Query('excludeAppointmentId') excludeAppointmentId?: string,
  ) {
    return this.availability.forDay(id, { date, durationMinutes, patientId, excludeAppointmentId });
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.professionals.findOne(id);
  }

  @Post()
  create(@Body() dto: CreateProfessionalDto) {
    return this.admin.create(dto);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateProfessionalDto) {
    return this.admin.update(id, dto);
  }
}
