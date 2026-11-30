// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import RemoveBlockButton from './RemoveBlockButton';
import type { ScheduleBlock } from '@/lib/types';

const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));

const fetchMock = vi.fn<typeof fetch>();
const confirmMock = vi.fn<(message?: string) => boolean>();

const meeting: ScheduleBlock = {
  id: 'blk-x',
  professionalId: 'pro-1',
  startsAt: '2027-01-07T14:00:00.000Z',
  endsAt: '2027-01-07T15:00:00.000Z',
  reason: 'Reunião (exemplo)',
  createdAt: '2026-12-27T12:00:00.000Z',
};

beforeEach(() => {
  fetchMock.mockReset();
  confirmMock.mockReset();
  refresh.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('confirm', confirmMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('RemoveBlockButton', () => {
  it('asks for confirmation and does nothing when declined', () => {
    confirmMock.mockReturnValue(false);
    render(<RemoveBlockButton block={meeting} />);
    fireEvent.click(screen.getByRole('button', { name: 'Remover' }));

    expect(confirmMock).toHaveBeenCalledWith('Remover o bloqueio "Reunião (exemplo)" (07/01/2027, 11:00–12:00)?');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('DELETEs the block (204, no body) and refreshes the page', async () => {
    confirmMock.mockReturnValue(true);
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    render(<RemoveBlockButton block={meeting} />);
    fireEvent.click(screen.getByRole('button', { name: 'Remover' }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/blocks\/blk-x$/);
    expect(init?.method).toBe('DELETE');
  });

  it('shows the API message when it fails', async () => {
    confirmMock.mockReturnValue(true);
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'Bloqueio não encontrado.', statusCode: 404 }), { status: 404 }),
    );
    render(<RemoveBlockButton block={meeting} />);
    fireEvent.click(screen.getByRole('button', { name: 'Remover' }));

    expect((await screen.findByRole('alert')).textContent).toBe('Bloqueio não encontrado.');
    expect(refresh).not.toHaveBeenCalled();
  });
});
