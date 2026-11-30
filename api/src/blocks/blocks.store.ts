import { Injectable } from '@nestjs/common';
import { scheduleBlocks as seed } from '../data/seed.js';
import { ScheduleBlock } from './schedule-block.entity.js';

/**
 * In-memory schedule blocks. Kept apart from BlocksService so the appointment rules can read
 * the blocks while BlocksService reads the appointments, without a circular dependency.
 */
@Injectable()
export class ScheduleBlocksStore {
  readonly items: ScheduleBlock[] = seed.map((b) => ({ ...b }));

  /**
   * Blocks that apply to the professional (their own and the whole clinic's) and overlap
   * [start, end). Half-open: a block ending when the period starts does not overlap.
   */
  overlapping(professionalId: string, start: Date, end: Date): ScheduleBlock[] {
    return this.items
      .filter((b) => b.professionalId === null || b.professionalId === professionalId)
      .filter((b) => new Date(b.startsAt) < end && start < new Date(b.endsAt))
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  }
}
