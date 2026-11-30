// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import AppointmentActions from './AppointmentActions';
import type { Appointment, AppointmentStatus } from '@/lib/types';

const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));

const fetchMock = vi.fn<typeof fetch>();
const confirmMock = vi.fn<(message?: string) => boolean>();

const apt38: Appointment = {
  id: 'apt-38',
  patientId: 'pat-19',
  professionalId: 'pro-2',
  startsAt: '2027-01-08T15:00:00.000Z',
  durationMinutes: 20,
  status: 'scheduled',
  createdAt: '2026-12-24T12:35:00.000Z',
};

const renderFor = (status: AppointmentStatus) =>
  render(<AppointmentActions appointment={{ ...apt38, status }} description="Paciente Teste 19 às 12:00" />);

function replyWith(status: number, body: unknown) {
  fetchMock.mockResolvedValueOnce(
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }),
  );
}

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

describe('AppointmentActions', () => {
  it('shows Remarcar (to the reschedule page) and Cancelar for a scheduled appointment', () => {
    renderFor('scheduled');
    expect(screen.getByRole('link', { name: 'Remarcar' }).getAttribute('href')).toBe('/agendamentos/apt-38/remarcar');
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeTruthy();
  });

  it.each(['cancelled', 'completed'] as const)('shows no buttons for a %s appointment', (status) => {
    const { container } = renderFor(status);
    expect(container.innerHTML).toBe('');
  });

  it('asks for confirmation and does nothing when the user declines', () => {
    confirmMock.mockReturnValue(false);
    renderFor('scheduled');
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(confirmMock).toHaveBeenCalledWith('Cancelar a consulta de Paciente Teste 19 às 12:00?');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('cancels after confirmation and refreshes the agenda', async () => {
    confirmMock.mockReturnValue(true);
    replyWith(200, { ...apt38, status: 'cancelled' });
    renderFor('scheduled');
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/appointments\/apt-38\/cancel$/);
    expect(init?.method).toBe('PATCH');
  });

  it('shows the API message when cancelling fails', async () => {
    confirmMock.mockReturnValue(true);
    replyWith(404, { message: 'Consulta não encontrada.', error: 'Not Found', statusCode: 404 });
    renderFor('scheduled');
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect((await screen.findByRole('alert')).textContent).toBe('Consulta não encontrada.');
    expect(refresh).not.toHaveBeenCalled();
  });
});
