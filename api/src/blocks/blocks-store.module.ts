import { Module } from '@nestjs/common';
import { ScheduleBlocksStore } from './blocks.store.js';

@Module({
  providers: [ScheduleBlocksStore],
  exports: [ScheduleBlocksStore],
})
export class BlocksStoreModule {}
