// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import DayNotices from './DayNotices';
import type { Professional, ScheduleBlock } from '@/lib/types';
import { describeInEachTimeZone } from '@/test/time-zones';

const proA: Professional = { id: 'pro-1', name: 'Profissional Teste A', specialty: 'Clínica geral', workStart: '08:00', workEnd: '17:00', slotMinutes: 30, workDays: [1, 2, 3, 4, 5, 6] };
const proB: Professional = { id: 'pro-2', name: 'Profissional Teste B', specialty: 'Pediatria', workStart: '09:00', workEnd: '15:00', slotMinutes: 20, workDays: [1, 2, 3, 4, 5] };

const holiday: ScheduleBlock = { id: 'blk-1', professionalId: null, startsAt: '2027-01-25T03:00:00.000Z', endsAt: '2027-01-26T03:00:00.000Z', reason: 'Feriado (exemplo)', createdAt: '2026-12-27T12:00:00.000Z' };
const meeting: ScheduleBlock = { id: 'blk-x', professionalId: 'pro-1', startsAt: '2027-01-07T14:00:00.000Z', endsAt: '2027-01-07T15:00:00.000Z', reason: 'Reunião (exemplo)', createdAt: '2026-12-27T12:00:00.000Z' };

const texts = () => screen.queryAllByText(/./, { selector: 'p.notice' }).map((p) => p.textContent);

describeInEachTimeZone('DayNotices', () => {
  it('says the professional does not work on that weekday (Saturday 09/01/2027)', () => {
    render(<DayNotices professional={proB} date="2027-01-09" blocks={[]} />);
    expect(texts()).toEqual(['Não atende neste dia']);
  });

  it('shows nothing on a regular working day', () => {
    const { container } = render(<DayNotices professional={proA} date="2027-01-09" blocks={[]} />);
    expect(container.innerHTML).toBe('');
  });

  it('shows a whole-clinic block in every column', () => {
    render(<DayNotices professional={proB} date="2027-01-25" blocks={[holiday]} />);
    expect(texts()).toEqual(['Bloqueado o dia inteiro: Feriado (exemplo) (clínica inteira)']);
  });

  it('shows a partial block, in Brasília time, only for its professional', () => {
    const { unmount } = render(<DayNotices professional={proA} date="2027-01-07" blocks={[meeting]} />);
    expect(texts()).toEqual(['Bloqueado 11:00–12:00: Reunião (exemplo)']);
    unmount();

    const other = render(<DayNotices professional={proB} date="2027-01-07" blocks={[meeting]} />);
    expect(other.container.innerHTML).toBe('');
  });
});
