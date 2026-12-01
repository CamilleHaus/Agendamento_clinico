// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import AppointmentForm from './AppointmentForm';
import type { Appointment, Availability, Patient, Professional } from '@/lib/types';
import { clinicDateTimeToUTC } from '@/lib/clinic-time';
import { describeInEachTimeZone } from '@/test/time-zones';

// Only the network (fetch) and Next's router are replaced: the form, apiPost and the
// error parsing in lib/api.ts are the real ones.
const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

// Saving (POST/PATCH) and the available slots (GET .../availability) are answered separately:
// `fetchMock` only sees the saves, `availabilityMock` only the availability requests.
const fetchMock = vi.fn<typeof fetch>();
const availabilityMock = vi.fn<typeof fetch>();
const isAvailability = (input: RequestInfo | URL) => String(input).includes('/availability?');

const jsonResponse = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** An availability answer with the given Brasília times (UTC = Brasília + 3 h). */
function availabilityWith(date: string, times: string[], reason: Availability['reason'] = null): Availability {
  return {
    professionalId: 'pro-1',
    date,
    slotMinutes: 30,
    durationMinutes: 30,
    slots: times.map((time) => ({ startsAt: clinicDateTimeToUTC(date, time).toISOString(), time })),
    reason,
  };
}

const patients: Patient[] = [
  { id: 'pat-11', name: 'Paciente Teste 11', phone: '(00) 00000-0011', birthDate: '1995-01-01' },
];
const professionals: Professional[] = [
  { id: 'pro-1', name: 'Profissional Teste A', specialty: 'Clínica geral', workStart: '08:00', workEnd: '17:00', slotMinutes: 30, workDays: [1, 2, 3, 4, 5, 6] },
];

function replyWith(status: number, body: unknown) {
  fetchMock.mockResolvedValueOnce(
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }),
  );
}

/** Fills the form as a user would (Paciente Teste 11 with Profissional Teste A) and clicks "Agendar". */
function fillAndSubmit(date: string, time: string) {
  render(<AppointmentForm patients={patients} professionals={professionals} />);
  fireEvent.change(screen.getByLabelText('Paciente'), { target: { value: 'pat-11' } });
  fireEvent.change(screen.getByLabelText('Profissional'), { target: { value: 'pro-1' } });
  fireEvent.change(screen.getByLabelText('Data'), { target: { value: date } });
  fireEvent.change(screen.getByLabelText('Hora'), { target: { value: time } });
  fireEvent.click(screen.getByRole('button', { name: 'Agendar' }));
}

/** The single request the form sent to the API, with its JSON body parsed. */
function sentRequest() {
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const [url, init] = fetchMock.mock.calls[0];
  return { url: String(url), method: init?.method, body: JSON.parse(String(init?.body)) };
}

beforeEach(() => {
  fetchMock.mockReset();
  availabilityMock.mockReset();
  // By default every day has a few free slots.
  availabilityMock.mockImplementation(async (input) => {
    const date = new URL(String(input)).searchParams.get('date') ?? '';
    return jsonResponse(200, availabilityWith(date, ['08:00', '08:30', '10:00']));
  });
  push.mockReset();
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) =>
    isAvailability(input) ? availabilityMock(input, init) : fetchMock(input, init),
  );
});

/** Waits for the available slots to finish loading, so no state update happens after the test. */
const slotsLoaded = () => waitFor(() => expect(screen.queryByText('Carregando horários…')).toBeNull());

afterEach(() => {
  vi.unstubAllGlobals();
});

describeInEachTimeZone('AppointmentForm sends the typed time as Brasília time', () => {
  it('sends 09:40 on 19/11 as 12:40Z and opens that day in the agenda', async () => {
    replyWith(201, {});
    fillAndSubmit('2026-11-19', '09:40');

    await waitFor(() => expect(push).toHaveBeenCalledWith('/agenda?date=2026-11-19'));
    const request = sentRequest();
    expect(request.url).toMatch(/\/appointments$/);
    expect(request.method).toBe('POST');
    expect(request.body).toEqual({
      patientId: 'pat-11',
      professionalId: 'pro-1',
      startsAt: '2026-11-19T12:40:00.000Z',
      durationMinutes: 30, // Profissional Teste A's slot, filled in when she is selected
    });
  });

  it('keeps a late-night time on the typed Brasília day, even though it is the next day in UTC', async () => {
    replyWith(201, {});
    fillAndSubmit('2026-11-19', '22:30');

    await waitFor(() => expect(push).toHaveBeenCalledWith('/agenda?date=2026-11-19'));
    expect(sentRequest().body.startsAt).toBe('2026-11-20T01:30:00.000Z');
  });
});

describe('AppointmentForm shows the error the API sends back', () => {
  it('shows a business-rule message (409) and lets the user try again', async () => {
    // Real response of the API for this booking (Paciente Teste 11 already has 09:30-10:00 with Profissional Teste A).
    const message =
      'Profissional Teste A já tem uma consulta das 09:30 às 10:00 (horário de Brasília) nesse dia. Escolha outro horário.';
    replyWith(409, { message, error: 'Conflict', statusCode: 409 });
    fillAndSubmit('2026-11-19', '09:40');

    expect((await screen.findByRole('alert')).textContent).toBe(message);
    expect(push).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Agendar' })).toHaveProperty('disabled', false);
  });

  it('lists every message when the API rejects the payload with several (400)', async () => {
    // Real response shape of the API's ValidationPipe: `message` is an array.
    const messages = [
      'A data e hora da consulta (startsAt) deve incluir data, hora e fuso horário (ex.: 2026-11-16T11:00:00.000Z).',
      'A duração (durationMinutes) deve ser de no mínimo 5 minutos.',
    ];
    replyWith(400, { message: messages, error: 'Bad Request', statusCode: 400 });
    fillAndSubmit('2026-11-19', '09:40');

    const alert = await screen.findByRole('alert');
    expect(within(alert).getAllByRole('listitem').map((li) => li.textContent)).toEqual(messages);
    expect(push).not.toHaveBeenCalled();
  });
});

describeInEachTimeZone('AppointmentForm in reschedule mode', () => {
  // apt-30 (Paciente Teste 11 with Profissional Teste A) with the seed anchored on 04/01/2027.
  const apt30: Appointment = {
    id: 'apt-30',
    patientId: 'pat-11',
    professionalId: 'pro-1',
    startsAt: '2027-01-07T12:30:00.000Z', // 09:30 BRT
    durationMinutes: 30,
    status: 'scheduled',
    createdAt: '2026-12-23T12:27:00.000Z',
  };

  const renderFor = (appointment: Appointment) =>
    render(<AppointmentForm patients={patients} professionals={professionals} appointment={appointment} />);

  it('pre-fills the date and time in Brasília, with patient, professional and duration read-only', async () => {
    renderFor(apt30);
    await slotsLoaded();
    expect(screen.getByLabelText('Data')).toHaveProperty('value', '2027-01-07');
    expect(screen.getByLabelText('Hora')).toHaveProperty('value', '09:30');
    expect(screen.getByLabelText('Paciente')).toHaveProperty('value', 'pat-11');
    expect(screen.getByLabelText('Paciente')).toHaveProperty('disabled', true);
    expect(screen.getByLabelText('Profissional')).toHaveProperty('value', 'pro-1');
    expect(screen.getByLabelText('Profissional')).toHaveProperty('disabled', true);
    expect(screen.getByLabelText('Duração (min)')).toHaveProperty('disabled', true);
    expect(screen.queryByLabelText('Observações')).toBeNull();
  });

  it('pre-fills a late-night appointment on its Brasília day, not the UTC one', async () => {
    renderFor({ ...apt30, startsAt: '2027-01-08T01:30:00.000Z' });
    await slotsLoaded();
    expect(screen.getByLabelText('Data')).toHaveProperty('value', '2027-01-07');
    expect(screen.getByLabelText('Hora')).toHaveProperty('value', '22:30');
  });

  it('sends only the new startsAt to the reschedule route and opens the new day in the agenda', async () => {
    replyWith(200, { ...apt30, startsAt: '2027-01-11T13:00:00.000Z' });
    renderFor(apt30);
    fireEvent.change(screen.getByLabelText('Data'), { target: { value: '2027-01-11' } });
    fireEvent.change(screen.getByLabelText('Hora'), { target: { value: '10:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Remarcar' }));

    await waitFor(() => expect(push).toHaveBeenCalledWith('/agenda?date=2027-01-11'));
    const request = sentRequest();
    expect(request.url).toMatch(/\/appointments\/apt-30\/reschedule$/);
    expect(request.method).toBe('PATCH');
    expect(request.body).toEqual({ startsAt: '2027-01-11T13:00:00.000Z' });
  });

  it('shows the conflict message from the API and stays on the form', async () => {
    const message =
      'Profissional Teste A já tem uma consulta das 09:30 às 10:00 (horário de Brasília) nesse dia. Escolha outro horário.';
    replyWith(409, { message, error: 'Conflict', statusCode: 409 });
    renderFor({ ...apt30, id: 'apt-36', patientId: 'pat-11', startsAt: '2027-01-08T13:00:00.000Z' });
    fireEvent.change(screen.getByLabelText('Data'), { target: { value: '2027-01-07' } });
    fireEvent.change(screen.getByLabelText('Hora'), { target: { value: '09:40' } });
    fireEvent.click(screen.getByRole('button', { name: 'Remarcar' }));

    expect((await screen.findByRole('alert')).textContent).toBe(message);
    expect(push).not.toHaveBeenCalled();
  });
});

const slotsSection = () => screen.getByRole('region', { name: 'Horários disponíveis' });
const requestedUrls = () => availabilityMock.mock.calls.map(([input]) => String(input).replace(/^https?:\/\/[^/]+/, ''));

describe('AppointmentForm: available slots on a new appointment', () => {
  /** The next availability request gets a response the test resolves by hand. */
  function deferredResponse() {
    let resolve!: (response: Response) => void;
    const promise = new Promise<Response>((r) => (resolve = r));
    availabilityMock.mockImplementationOnce(() => promise);
    return resolve;
  }

  const renderForm = () => render(<AppointmentForm patients={patients} professionals={professionals} />);
  const choose = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

  it('asks only once the professional and the date are chosen', async () => {
    renderForm();
    expect(within(slotsSection()).getByRole('heading', { name: 'Horários disponíveis (horário de Brasília)' })).toBeTruthy();
    expect(within(slotsSection()).getByText('Selecione o profissional e a data para ver os horários disponíveis.')).toBeTruthy();
    choose('Profissional', 'pro-1');
    expect(availabilityMock).not.toHaveBeenCalled();

    choose('Data', '2027-01-07');
    await slotsLoaded();
    expect(requestedUrls()).toEqual(['/professionals/pro-1/availability?date=2027-01-07&durationMinutes=30']);
  });

  it('sends the patient (once chosen) and the duration, and reloads on every change', async () => {
    renderForm();
    choose('Profissional', 'pro-1');
    choose('Data', '2027-01-07');
    await slotsLoaded();
    choose('Paciente', 'pat-11');
    await slotsLoaded();
    choose('Duração (min)', '60');
    await slotsLoaded();
    choose('Data', '2027-01-08');
    await slotsLoaded();

    expect(requestedUrls()).toEqual([
      '/professionals/pro-1/availability?date=2027-01-07&durationMinutes=30',
      '/professionals/pro-1/availability?date=2027-01-07&durationMinutes=30&patientId=pat-11',
      '/professionals/pro-1/availability?date=2027-01-07&durationMinutes=60&patientId=pat-11',
      '/professionals/pro-1/availability?date=2027-01-08&durationMinutes=60&patientId=pat-11',
    ]);
  });

  it('shows "Carregando horários…" while loading', async () => {
    const resolve = deferredResponse();
    renderForm();
    choose('Profissional', 'pro-1');
    choose('Data', '2027-01-07');
    expect(within(slotsSection()).getByRole('status').textContent).toBe('Carregando horários…');

    resolve(jsonResponse(200, availabilityWith('2027-01-07', ['08:00'])));
    expect(await within(slotsSection()).findByRole('button', { name: '08:00' })).toBeTruthy();
    expect(within(slotsSection()).queryByRole('status')).toBeNull();
  });

  it('a click fills the time and highlights the slot; booking sends that time', async () => {
    replyWith(201, {});
    renderForm();
    choose('Paciente', 'pat-11');
    choose('Profissional', 'pro-1');
    choose('Data', '2027-01-07');
    const slot = await within(slotsSection()).findByRole('button', { name: '10:00' });
    expect(slot.getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(slot);
    expect(screen.getByLabelText('Hora')).toHaveProperty('value', '10:00');
    expect(slot.getAttribute('aria-pressed')).toBe('true');
    expect(within(slotsSection()).getByRole('button', { name: '08:00' }).getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(screen.getByRole('button', { name: 'Agendar' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/agenda?date=2027-01-07'));
    expect(sentRequest().body).toEqual({
      patientId: 'pat-11',
      professionalId: 'pro-1',
      startsAt: '2027-01-07T13:00:00.000Z',
      durationMinutes: 30,
    });
  });

  it('keeps the time field editable by hand', async () => {
    renderForm();
    choose('Profissional', 'pro-1');
    choose('Data', '2027-01-07');
    await slotsLoaded();
    choose('Hora', '09:10');
    expect(screen.getByLabelText('Hora')).toHaveProperty('value', '09:10');
    expect(within(slotsSection()).getAllByRole('button').every((b) => b.getAttribute('aria-pressed') === 'false')).toBe(true);
  });

  it('shows the reason when there are no slots', async () => {
    const message = 'A clínica não atende nesse dia: Feriado (exemplo), em 25/01/2027 (dia inteiro).';
    availabilityMock.mockResolvedValueOnce(jsonResponse(200, availabilityWith('2027-01-25', [], { code: 'blocked', message })));
    renderForm();
    choose('Profissional', 'pro-1');
    choose('Data', '2027-01-25');
    expect(await within(slotsSection()).findByText(message)).toBeTruthy();
    expect(within(slotsSection()).queryAllByRole('button')).toEqual([]);
  });

  it.each([
    [400, 'A duração (durationMinutes) deve ser um número inteiro de 5 a 240 minutos, múltiplo de 5.'],
    [404, 'Profissional não encontrado.'],
  ])('shows the API message of a %i', async (status, message) => {
    availabilityMock.mockResolvedValueOnce(jsonResponse(status, { message, statusCode: status }));
    renderForm();
    choose('Profissional', 'pro-1');
    choose('Data', '2027-01-07');
    expect((await within(slotsSection()).findByRole('alert')).textContent).toBe(message);
  });

  it('shows the connection message when the API cannot be reached', async () => {
    availabilityMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    renderForm();
    choose('Profissional', 'pro-1');
    choose('Data', '2027-01-07');
    expect((await within(slotsSection()).findByRole('alert')).textContent).toBe(
      'Não foi possível conectar ao servidor. Verifique sua conexão e tente novamente.',
    );
  });

  it('ignores a response that arrives after the parameters changed', async () => {
    const resolveOld = deferredResponse();
    renderForm();
    choose('Profissional', 'pro-1');
    choose('Data', '2027-01-07');
    availabilityMock.mockResolvedValueOnce(jsonResponse(200, availabilityWith('2027-01-08', ['14:00'])));
    choose('Data', '2027-01-08');
    expect(await within(slotsSection()).findByRole('button', { name: '14:00' })).toBeTruthy();

    resolveOld(jsonResponse(200, availabilityWith('2027-01-07', ['08:00'])));
    await new Promise((r) => setTimeout(r, 20));
    expect(within(slotsSection()).queryByRole('button', { name: '08:00' })).toBeNull();
    expect(within(slotsSection()).getByRole('button', { name: '14:00' })).toBeTruthy();
  });
});

describe('AppointmentForm: available slots when rescheduling', () => {
  // A 45-minute appointment, unlike Profissional Teste A's 30-minute slot, so the request
  // proves it sends the appointment's own duration.
  const apt30: Appointment = {
    id: 'apt-30',
    patientId: 'pat-11',
    professionalId: 'pro-1',
    startsAt: '2027-01-07T12:30:00.000Z', // 09:30 BRT
    durationMinutes: 45,
    status: 'scheduled',
    createdAt: '2026-12-23T12:27:00.000Z',
  };
  const renderFor = () => render(<AppointmentForm patients={patients} professionals={professionals} appointment={apt30} />);

  it('asks as soon as it opens, with the duration, the patient and the appointment to exclude', async () => {
    renderFor();
    await slotsLoaded();
    expect(requestedUrls()).toEqual([
      '/professionals/pro-1/availability?date=2027-01-07&durationMinutes=45&patientId=pat-11&excludeAppointmentId=apt-30',
    ]);
  });

  it('reloads when the date changes', async () => {
    renderFor();
    await slotsLoaded();
    fireEvent.change(screen.getByLabelText('Data'), { target: { value: '2027-01-11' } });
    await slotsLoaded();
    expect(requestedUrls()).toEqual([
      '/professionals/pro-1/availability?date=2027-01-07&durationMinutes=45&patientId=pat-11&excludeAppointmentId=apt-30',
      '/professionals/pro-1/availability?date=2027-01-11&durationMinutes=45&patientId=pat-11&excludeAppointmentId=apt-30',
    ]);
  });

  it('highlights the current time; a click and Remarcar send the new slot', async () => {
    availabilityMock.mockResolvedValueOnce(jsonResponse(200, availabilityWith('2027-01-07', ['09:00', '09:30', '11:00'])));
    replyWith(200, { ...apt30, startsAt: '2027-01-07T14:00:00.000Z' });
    renderFor();
    const current = await within(slotsSection()).findByRole('button', { name: '09:30' });
    expect(current.getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(within(slotsSection()).getByRole('button', { name: '11:00' }));
    expect(screen.getByLabelText('Hora')).toHaveProperty('value', '11:00');
    expect(current.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: 'Remarcar' }));

    await waitFor(() => expect(push).toHaveBeenCalledWith('/agenda?date=2027-01-07'));
    expect(sentRequest()).toMatchObject({ method: 'PATCH', body: { startsAt: '2027-01-07T14:00:00.000Z' } });
  });

  it('shows the reason when there are no slots', async () => {
    const message = 'O dia 07/01/2027 já passou. Escolha hoje ou uma data futura.';
    availabilityMock.mockResolvedValueOnce(jsonResponse(200, availabilityWith('2027-01-07', [], { code: 'past_date', message })));
    renderFor();
    expect(await within(slotsSection()).findByText(message)).toBeTruthy();
  });

  it.each([
    [400, 'A duração (durationMinutes) deve ser um número inteiro de 5 a 240 minutos, múltiplo de 5.'],
    [404, 'Consulta não encontrada.'],
  ])('shows the API message of a %i', async (status, message) => {
    availabilityMock.mockResolvedValueOnce(jsonResponse(status, { message, statusCode: status }));
    renderFor();
    expect((await within(slotsSection()).findByRole('alert')).textContent).toBe(message);
  });
});
