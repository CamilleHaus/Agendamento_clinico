// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import BlockForm from './BlockForm';
import type { Professional } from '@/lib/types';
import { describeInEachTimeZone } from '@/test/time-zones';

const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));

const fetchMock = vi.fn<typeof fetch>();

const professionals: Professional[] = [
  { id: 'pro-1', name: 'Profissional Teste A', specialty: 'Clínica geral', workStart: '08:00', workEnd: '17:00', slotMinutes: 30, workDays: [1, 2, 3, 4, 5, 6] },
];

function replyWith(status: number, body: unknown) {
  fetchMock.mockResolvedValueOnce(
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }),
  );
}

function fillAndSubmit(professionalId: string, start: [string, string], end: [string, string], reason: string) {
  render(<BlockForm professionals={professionals} />);
  const set = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  set('Bloquear a agenda de', professionalId);
  set('Data de início', start[0]);
  set('Hora de início', start[1]);
  set('Data de fim', end[0]);
  set('Hora de fim', end[1]);
  set('Motivo', reason);
  fireEvent.click(screen.getByRole('button', { name: 'Criar bloqueio' }));
}

function sentBody() {
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const [url, init] = fetchMock.mock.calls[0];
  expect(String(url)).toMatch(/\/blocks$/);
  expect(init?.method).toBe('POST');
  return JSON.parse(String(init?.body));
}

beforeEach(() => {
  fetchMock.mockReset();
  refresh.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describeInEachTimeZone('BlockForm sends Brasília times', () => {
  it('creates a block for a professional and refreshes the page', async () => {
    replyWith(201, {});
    fillAndSubmit('pro-1', ['2027-01-07', '11:00'], ['2027-01-07', '12:00'], 'Reunião (exemplo)');

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(sentBody()).toEqual({
      professionalId: 'pro-1',
      startsAt: '2027-01-07T14:00:00.000Z',
      endsAt: '2027-01-07T15:00:00.000Z',
      reason: 'Reunião (exemplo)',
    });
    expect(screen.getByLabelText('Motivo')).toHaveProperty('value', ''); // cleared for the next one
  });

  it('sends null for the whole clinic, with whole days from 00:00 to 00:00', async () => {
    replyWith(201, {});
    fillAndSubmit('', ['2027-01-25', '00:00'], ['2027-01-26', '00:00'], 'Feriado (exemplo)');

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(sentBody()).toEqual({
      professionalId: null,
      startsAt: '2027-01-25T03:00:00.000Z',
      endsAt: '2027-01-26T03:00:00.000Z',
      reason: 'Feriado (exemplo)',
    });
  });
});

describe('BlockForm errors', () => {
  it('lists the affected appointments from the 409', async () => {
    const messages = [
      'Profissional Teste A tem 1 consulta agendada nesse período (horário de Brasília). Remarque ou cancele antes de bloquear a agenda:',
      'apt-30: Paciente Teste 11 com Profissional Teste A, 07/01/2027 às 09:30',
    ];
    replyWith(409, { message: messages, error: 'Conflict', statusCode: 409, appointments: [] });
    fillAndSubmit('pro-1', ['2027-01-07', '09:00'], ['2027-01-07', '11:00'], 'Reunião (exemplo)');

    const alert = await screen.findByRole('alert');
    expect(within(alert).getAllByRole('listitem').map((li) => li.textContent)).toEqual(messages);
    expect(refresh).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Motivo')).toHaveProperty('value', 'Reunião (exemplo)'); // kept to try again
  });

  it('shows a single message', async () => {
    const message = 'O fim do bloqueio (endsAt) deve ser depois do início (startsAt).';
    replyWith(400, { message, error: 'Bad Request', statusCode: 400 });
    fillAndSubmit('pro-1', ['2027-01-07', '11:00'], ['2027-01-07', '09:00'], 'Reunião (exemplo)');

    expect((await screen.findByRole('alert')).textContent).toBe(message);
  });
});
