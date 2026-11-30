// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import PatientForm from './PatientForm';
import type { Patient } from '@/lib/types';

// Only the network (fetch) and Next's router are replaced: the form, apiPost/apiPatch and the
// error parsing in lib/api.ts are the real ones.
const { push, refresh } = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh }) }));

const fetchMock = vi.fn<typeof fetch>();

const pat5: Patient = { id: 'pat-5', name: 'Paciente Teste 05', phone: '(00) 00000-0005', birthDate: '1990-01-01' };

function replyWith(status: number, body: unknown) {
  fetchMock.mockResolvedValueOnce(
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }),
  );
}

function type(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

/** The single request the form sent to the API, with its JSON body parsed. */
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

describe('PatientForm: new patient', () => {
  function fillAndSubmit() {
    render(<PatientForm />);
    type('Nome', 'Paciente Teste 30');
    type('Telefone', '(00) 00000-0030');
    type('Data de nascimento', '1995-01-01');
    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar' }));
  }

  it('starts empty, POSTs the patient and goes back to the list', async () => {
    replyWith(201, { id: 'new', name: 'Paciente Teste 30', phone: '(00) 00000-0030', birthDate: '1995-01-01' });
    fillAndSubmit();

    await waitFor(() => expect(push).toHaveBeenCalledWith('/pacientes'));
    const request = sentRequest();
    expect(request.url).toMatch(/\/patients$/);
    expect(request.method).toBe('POST');
    expect(request.body).toEqual({ name: 'Paciente Teste 30', phone: '(00) 00000-0030', birthDate: '1995-01-01' });
  });

  it('shows the conflict message (409) and stays on the form', async () => {
    const message = 'O telefone (00) 00000-0030 já está cadastrado para Paciente Teste 30.';
    replyWith(409, { message, error: 'Conflict', statusCode: 409 });
    fillAndSubmit();

    expect((await screen.findByRole('alert')).textContent).toBe(message);
    expect(push).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Cadastrar' })).toHaveProperty('disabled', false);
  });

  it('lists every message when the API sends several (400)', async () => {
    const messages = [
      'O telefone (phone) deve ter 10 ou 11 dígitos, com DDD (ex.: (00) 00000-0000).',
      'A data de nascimento (birthDate) não pode ser uma data futura.',
    ];
    replyWith(400, { message: messages, error: 'Bad Request', statusCode: 400 });
    fillAndSubmit();

    const alert = await screen.findByRole('alert');
    expect(within(alert).getAllByRole('listitem').map((li) => li.textContent)).toEqual(messages);
    expect(push).not.toHaveBeenCalled();
  });
});

describe('PatientForm: editing a patient', () => {
  it('starts with the current data, PATCHes it and goes back to the patient page', async () => {
    render(<PatientForm patient={pat5} />);
    expect(screen.getByLabelText('Nome')).toHaveProperty('value', 'Paciente Teste 05');
    expect(screen.getByLabelText('Telefone')).toHaveProperty('value', '(00) 00000-0005');
    expect(screen.getByLabelText('Data de nascimento')).toHaveProperty('value', '1990-01-01');

    replyWith(200, { ...pat5, name: 'Paciente Teste 05 Editado' });
    type('Nome', 'Paciente Teste 05 Editado');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }));

    await waitFor(() => expect(push).toHaveBeenCalledWith('/pacientes/pat-5'));
    const request = sentRequest();
    expect(request.url).toMatch(/\/patients\/pat-5$/);
    expect(request.method).toBe('PATCH');
    expect(request.body).toEqual({ name: 'Paciente Teste 05 Editado', phone: '(00) 00000-0005', birthDate: '1990-01-01' });
  });

  it('shows the invalid phone message (400)', async () => {
    const message = 'O telefone (phone) deve ter 10 ou 11 dígitos, com DDD (ex.: (00) 00000-0000).';
    replyWith(400, { message, error: 'Bad Request', statusCode: 400 });
    render(<PatientForm patient={pat5} />);
    type('Telefone', '123');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }));

    expect((await screen.findByRole('alert')).textContent).toBe(message);
    expect(push).not.toHaveBeenCalled();
  });
});
