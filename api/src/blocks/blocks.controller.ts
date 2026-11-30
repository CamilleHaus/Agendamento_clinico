import { Body, Controller, Delete, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { BlocksService } from './blocks.service.js';
import { CreateBlockDto } from './dto/create-block.dto.js';

@Controller('blocks')
export class BlocksController {
  constructor(private readonly blocks: BlocksService) {}

  @Get()
  findAll(
    @Query('professionalId') professionalId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.blocks.findAll({ professionalId, from, to });
  }

  @Post()
  create(@Body() dto: CreateBlockDto) {
    return this.blocks.create(dto);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id') id: string) {
    this.blocks.remove(id);
  }
}
