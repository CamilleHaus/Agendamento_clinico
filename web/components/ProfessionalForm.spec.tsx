// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import ProfessionalForm from './ProfessionalForm';
import type { Professional } from '@/lib/types';
import { describeInEachTimeZone } from '@/test/time-zones';

// Only the network (fetch) and Next's router are replaced.
const { push, refresh } = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh }) }));

const fetchMock = vi.fn<typeof fetch>();

const proA: Professional = {
  id: 'pro-1',
  name: 'Profissional Teste A',
  specialty: 'Clínica geral',
  workStart: '08:00',
  workEnd: '17:00',
  slotMinutes: 30,
  workDays: [1, 2, 3, 4, 5, 6],
};

const DAYS = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'];

function replyWith(status: number, body: unknown) {
  fetchMock.mockResolvedValueOnce(
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }),
  );
}

const set = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const checked = () => DAYS.filter((d) => (screen.getByLabelText(d) as HTMLInputElement).checked);

function sentRequest() {
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const [url, init] = fetchMock.mock.calls[0];
  return { url: String(url), method: init?.method, body: JSON.parse(String(init?.body)) };
}

beforeEach(() => {
  fetchMock.mockReset();
  push.mockReset();
  refresh.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describeInEachTimeZone('ProfessionalForm: new professional', () => {
  it('starts empty, POSTs the data with the hours as typed (Brasília) and goes back to the list', async () => {
    render(<ProfessionalForm />);
    expect(checked()).toEqual([]);
    set('Nome', 'Profissional Teste D');
    set('Especialidade', 'Cardiologia');
    set('Início do expediente', '07:00');
    set('Fim do expediente', '12:00');
    set('Duração padrão (min)', '30');
    fireEvent.click(screen.getByLabelText('Quinta'));
    fireEvent.click(screen.getByLabelText('Terça'));
    expect(checked()).toEqual(['Terça', 'Quinta']);

    replyWith(201, { id: 'new' });
    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar' }));

    await waitFor(() => expect(push).toHaveBeenCalledWith('/profissionais'));
    const request = sentRequest();
    expect(request.url).toMatch(/\/professionals$/);
    expect(request.method).toBe('POST');
    expect(request.body).toEqual({
      name: 'Profissional Teste D',
      specialty: 'Cardiologia',
      workStart: '07:00',
      workEnd: '12:00',
      slotMinutes: 30,
      workDays: [2, 4],
    });
  });
});

describe('ProfessionalForm: editing', () => {
  it('starts filled in, with the working days checked', () => {
    render(<ProfessionalForm professional={proA} />);
    expect(screen.getByLabelText('Nome')).toHaveProperty('value', 'Profissional Teste A');
    expect(screen.getByLabelText('Especialidade')).toHaveProperty('value', 'Clínica geral');
    expect(screen.getByLabelText('Início do expediente')).toHaveProperty('value', '08:00');
    expect(screen.getByLabelText('Fim do expediente')).toHaveProperty('value', '17:00');
    expect(screen.getByLabelText('Duração padrão (min)')).toHaveProperty('value', '30');
    expect(checked()).toEqual(['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']);
  });

  it('unchecking Saturday PATCHes the professional and goes back to the list', async () => {
    render(<ProfessionalForm professional={proA} />);
    fireEvent.click(screen.getByLabelText('Sábado'));
    replyWith(200, { ...proA, workDays: [1, 2, 3, 4, 5] });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }));

    await waitFor(() => expect(push).toHaveBeenCalledWith('/profissionais'));
    const request = sentRequest();
    expect(request.url).toMatch(/\/professionals\/pro-1$/);
    expect(request.method).toBe('PATCH');
    expect(request.body.workDays).toEqual([1, 2, 3, 4, 5]);
  });

  it('shows a single error message (400)', async () => {
    const message = 'O início do expediente (18:00) deve ser antes do fim (17:00).';
    replyWith(400, { message, error: 'Bad Request', statusCode: 400 });
    render(<ProfessionalForm professional={proA} />);
    set('Início do expediente', '18:00');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }));

    expect((await screen.findByRole('alert')).textContent).toBe(message);
    expect(push).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Salvar alterações' })).toHaveProperty('disabled', false);
  });

  it('lists several error messages (400)', async () => {
    const messages = [
      'O nome (name) é obrigatório.',
      'A duração padrão (slotMinutes) deve ser um número inteiro de 5 a 240 minutos, múltiplo de 5.',
    ];
    replyWith(400, { message: messages, error: 'Bad Request', statusCode: 400 });
    render(<ProfessionalForm professional={proA} />);
    fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }));

    const alert = await screen.findByRole('alert');
    expect(within(alert).getAllByRole('listitem').map((li) => li.textContent)).toEqual(messages);
  });

  it('lists the affected appointments of the 409 and stays on the form', async () => {
    const messages = [
      'Profissional Teste A tem 4 consultas agendadas fora do novo horário de atendimento (horário de Brasília). ' +
        'Remarque ou cancele antes de mudar o horário:',
      'apt-19: Paciente Teste 01 com Profissional Teste A, 05/01/2027 às 15:00',
      'apt-26: Paciente Teste 08 com Profissional Teste A, 06/01/2027 às 16:30',
      'apt-31: Paciente Teste 12 com Profissional Teste A, 07/01/2027 às 14:30',
      'apt-37: Paciente Teste 18 com Profissional Teste A, 08/01/2027 às 15:30',
    ];
    replyWith(409, { message: messages, error: 'Conflict', statusCode: 409, appointments: [] });
    render(<ProfessionalForm professional={proA} />);
    set('Fim do expediente', '14:00');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }));

    const alert = await screen.findByRole('alert');
    expect(within(alert).getAllByRole('listitem').map((li) => li.textContent)).toEqual(messages);
    expect(push).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Fim do expediente')).toHaveProperty('value', '14:00');
  });
});
