import type { ScheduleBlock } from '@/lib/types';
import { formatBlockPeriod } from '@/lib/blocks';
import RemoveBlockButton from './RemoveBlockButton';

export default function BlockList({ blocks }: { blocks: ScheduleBlock[] }) {
  if (blocks.length === 0) return <p className="muted">Nenhum bloqueio futuro.</p>;
  return (
    <ul className="blocks">
      {blocks.map((b) => (
        <li key={b.id}>
          <span>
            <strong>{formatBlockPeriod(b)}</strong> · {b.reason}
          </span>
          <RemoveBlockButton block={b} />
        </li>
      ))}
    </ul>
  );
}
