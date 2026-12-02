// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import AppointmentActions from './AppointmentActions';
import type { Appointment, AppointmentStatus } from '@/lib/types';

const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));

const fetchMock = vi.fn<typeof fetch>();
const confirmMock = vi.fn<(message?: string) => boolean>();

// apt-38 on 08/01/2027 at 12:00 in Brasília (15:00Z).
const apt38: Appointment = {
  id: 'apt-38',
  patientId: 'pat-19',
  professionalId: 'pro-2',
  startsAt: '2027-01-08T15:00:00.000Z',
  durationMinutes: 20,
  status: 'scheduled',
  createdAt: '2026-12-24T12:35:00.000Z',
};
const BEFORE = new Date('2027-01-07T12:00:00.000Z');
const AFTER = new Date('2027-01-08T15:30:00.000Z');

const renderFor = (status: AppointmentStatus) =>
  render(<AppointmentActions appointment={{ ...apt38, status }} description="Paciente Teste 19 às 12:00" />);

const buttonNames = () => [
  ...screen.queryAllByRole('link').map((l) => l.textContent),
  ...screen.queryAllByRole('button').map((b) => b.textContent),
];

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
  // Only Date is faked, so the API calls and waitFor keep working.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(BEFORE);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('AppointmentActions: buttons by status and time', () => {
  it('scheduled, before the start: Confirmar, Remarcar (to the reschedule page) and Cancelar', () => {
    renderFor('scheduled');
    expect(buttonNames()).toEqual(['Remarcar', 'Confirmar', 'Cancelar']);
    expect(screen.getByRole('link', { name: 'Remarcar' }).getAttribute('href')).toBe('/agendamentos/apt-38/remarcar');
  });

  it('confirmed, before the start: Remarcar and Cancelar', () => {
    renderFor('confirmed');
    expect(buttonNames()).toEqual(['Remarcar', 'Cancelar']);
  });

  it.each(['scheduled', 'confirmed'] as const)('%s, from the start: Concluir and Marcar falta', (status) => {
    vi.setSystemTime(AFTER);
    renderFor(status);
    expect(buttonNames()).toEqual(['Concluir', 'Marcar falta']);
  });

  it.each(['cancelled', 'completed', 'no_show'] as const)('shows no buttons for a %s appointment', (status) => {
    const { container } = renderFor(status);
    expect(container.innerHTML).toBe('');
  });

  it('switches the buttons on its own when the start arrives, without reloading', () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    vi.setSystemTime(new Date(Date.parse(apt38.startsAt) - 60_000)); // one minute before
    renderFor('scheduled');
    expect(buttonNames()).toEqual(['Remarcar', 'Confirmar', 'Cancelar']);

    act(() => vi.advanceTimersByTime(59_999));
    expect(buttonNames()).toEqual(['Remarcar', 'Confirmar', 'Cancelar']);
    act(() => vi.advanceTimersByTime(1));
    expect(buttonNames()).toEqual(['Concluir', 'Marcar falta']);
  });
});

describe('AppointmentActions: calling the API', () => {
  const sent = () => {
    const [url, init] = fetchMock.mock.calls[0];
    return { url: String(url), method: init?.method };
  };

  it('Confirmar calls the confirm route without asking (it can still be cancelled later)', async () => {
    replyWith(200, { ...apt38, status: 'confirmed' });
    renderFor('scheduled');
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(confirmMock).not.toHaveBeenCalled();
    expect(sent()).toEqual({ url: expect.stringMatching(/\/appointments\/apt-38\/confirm$/), method: 'PATCH' });
  });

  it.each([
    ['scheduled', BEFORE, 'Cancelar', 'Cancelar a consulta de Paciente Teste 19 às 12:00? Depois disso, não é possível desfazer.', 'cancel'],
    ['confirmed', AFTER, 'Concluir', 'Concluir a consulta de Paciente Teste 19 às 12:00? Depois disso, não é possível desfazer.', 'complete'],
    ['scheduled', AFTER, 'Marcar falta', 'Marcar falta na consulta de Paciente Teste 19 às 12:00? Depois disso, não é possível desfazer.', 'no-show'],
  ] as const)('%s: %s asks for confirmation, then calls /%s', async (status, now, button, question, route) => {
    vi.setSystemTime(now);
    confirmMock.mockReturnValue(true);
    replyWith(200, apt38);
    renderFor(status);
    fireEvent.click(screen.getByRole('button', { name: button }));

    expect(confirmMock).toHaveBeenCalledWith(question);
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(sent()).toEqual({ url: expect.stringMatching(new RegExp(`/appointments/apt-38/${route}$`)), method: 'PATCH' });
  });

  it('does nothing when the user declines the confirmation', () => {
    confirmMock.mockReturnValue(false);
    renderFor('scheduled');
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('shows the API refusal and does not refresh', async () => {
    const message =
      'Esta consulta começou em 08/01/2027 às 12:00 (horário de Brasília) e não pode mais ser cancelada. ' +
      'Marque a consulta como concluída ou como falta.';
    confirmMock.mockReturnValue(true);
    replyWith(409, { message, error: 'Conflict', statusCode: 409 });
    renderFor('scheduled');
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect((await screen.findByRole('alert')).textContent).toBe(message);
    expect(refresh).not.toHaveBeenCalled();
  });

  it('shows a 404 message', async () => {
    replyWith(404, { message: 'Consulta não encontrada.', error: 'Not Found', statusCode: 404 });
    renderFor('scheduled');
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Consulta não encontrada.');
  });
});
