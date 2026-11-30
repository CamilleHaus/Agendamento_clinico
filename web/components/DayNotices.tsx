import type { Professional, ScheduleBlock } from '@/lib/types';
import { isoWeekdayOf } from '@/lib/clinic-time';
import { blockLabelForDay } from '@/lib/blocks';

interface Props {
  professional: Professional;
  /** Brasília calendar day "YYYY-MM-DD". */
  date: string;
  /** Blocks that may touch the day; the professional's own and the whole clinic's are shown. */
  blocks: ScheduleBlock[];
}

/** Agenda column notices: the professional does not work that weekday, and/or the day's blocks. */
export default function DayNotices({ professional, date, blocks }: Props) {
  const worksToday = professional.workDays.includes(isoWeekdayOf(date));
  const today = blocks
    .filter((b) => b.professionalId === null || b.professionalId === professional.id)
    .map((b) => ({ block: b, label: blockLabelForDay(b, date) }))
    .filter((b): b is { block: ScheduleBlock; label: string } => b.label !== undefined);

  if (worksToday && today.length === 0) return null;
  return (
    <div className="notices">
      {!worksToday && <p className="notice">Não atende neste dia</p>}
      {today.map(({ block, label }) => (
        <p key={block.id} className="notice blocked">
          Bloqueado {label === 'dia inteiro' ? 'o dia inteiro' : label}: {block.reason}
          {block.professionalId === null ? ' (clínica inteira)' : ''}
        </p>
      ))}
    </div>
  );
}
