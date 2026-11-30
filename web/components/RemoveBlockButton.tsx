'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ApiError, apiDelete } from '@/lib/api';
import { formatBlockPeriod } from '@/lib/blocks';
import type { ScheduleBlock } from '@/lib/types';

export default function RemoveBlockButton({ block }: { block: ScheduleBlock }) {
  const router = useRouter();
  const [error, setError] = useState('');
  const [removing, setRemoving] = useState(false);

  async function onRemove() {
    if (!window.confirm(`Remover o bloqueio "${block.reason}" (${formatBlockPeriod(block)})?`)) return;
    setError('');
    setRemoving(true);
    try {
      await apiDelete(`/blocks/${block.id}`);
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError) setError(err.messages.join(' '));
      else setError(err instanceof Error ? err.message : 'Erro ao remover');
    } finally {
      setRemoving(false);
    }
  }

  return (
    <>
      <button type="button" className="link danger" onClick={onRemove} disabled={removing}>
        {removing ? 'Removendo…' : 'Remover'}
      </button>
      {error && (
        <span className="error" role="alert">
          {error}
        </span>
      )}
    </>
  );
}
