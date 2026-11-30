import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { ProfessionalsService } from './professionals.service.js';
import { ProfessionalsAdminService } from './professionals-admin.service.js';
import { CreateProfessionalDto } from './dto/create-professional.dto.js';
import { UpdateProfessionalDto } from './dto/update-professional.dto.js';

@Controller('professionals')
export class ProfessionalsController {
  constructor(
    private readonly professionals: ProfessionalsService,
    private readonly admin: ProfessionalsAdminService,
  ) {}

  @Get()
  findAll() {
    return this.professionals.findAll();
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
