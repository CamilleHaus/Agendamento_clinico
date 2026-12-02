import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { AppointmentsService } from './appointments.service.js';
import { CreateAppointmentDto } from './dto/create-appointment.dto.js';
import { RescheduleAppointmentDto } from './dto/reschedule-appointment.dto.js';
import { StatusChangeDto } from './dto/status-change.dto.js';

@Controller('appointments')
export class AppointmentsController {
  constructor(private readonly appointments: AppointmentsService) {}

  @Get()
  findAll(
    @Query('professionalId') professionalId?: string,
    @Query('date') date?: string,
    @Query('patientId') patientId?: string,
  ) {
    return this.appointments.findAll({ professionalId, date, patientId });
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.appointments.findOne(id);
  }

  @Post()
  create(@Body() dto: CreateAppointmentDto) {
    return this.appointments.create(dto);
  }

  @Patch(':id/reschedule')
  reschedule(@Param('id') id: string, @Body() dto: RescheduleAppointmentDto) {
    return this.appointments.reschedule(id, dto);
  }

  @Get(':id/history')
  history(@Param('id') id: string) {
    return this.appointments.history(id);
  }

  @Patch(':id/confirm')
  confirm(@Param('id') id: string, @Body() dto: StatusChangeDto) {
    return this.appointments.confirm(id, dto.reason);
  }

  @Patch(':id/cancel')
  cancel(@Param('id') id: string, @Body() dto: StatusChangeDto) {
    return this.appointments.cancel(id, dto.reason);
  }

  @Patch(':id/complete')
  complete(@Param('id') id: string, @Body() dto: StatusChangeDto) {
    return this.appointments.complete(id, dto.reason);
  }

  @Patch(':id/no-show')
  noShow(@Param('id') id: string, @Body() dto: StatusChangeDto) {
    return this.appointments.noShow(id, dto.reason);
  }
}
