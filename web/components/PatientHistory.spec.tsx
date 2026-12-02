// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import PatientHistory from './PatientHistory';
import type { Appointment, Professional } from '@/lib/types';
import { describeInEachTimeZone } from '@/test/time-zones';

const professionals: Professional[] = [
  { id: 'pro-1', name: 'Profissional Teste A', specialty: 'Clínica geral', workStart: '08:00', workEnd: '17:00', slotMinutes: 30, workDays: [1, 2, 3, 4, 5, 6] },
  { id: 'pro-3', name: 'Profissional Teste C', specialty: 'Dermatologia', workStart: '13:00', workEnd: '19:00', slotMinutes: 40, workDays: [1, 2, 3, 4, 5] },
];

// Paciente Teste 05 with the seed anchored on 04/01/2027 (apt-4 and apt-23), given out of order,
// plus a late-night appointment that is already the next day in UTC.
const appointments: Appointment[] = [
  { id: 'apt-23', patientId: 'pat-5', professionalId: 'pro-3', startsAt: '2027-01-05T20:00:00.000Z', durationMinutes: 40, status: 'cancelled', createdAt: '2026-12-24T12:20:00.000Z' },
  { id: 'apt-4', patientId: 'pat-5', professionalId: 'pro-1', startsAt: '2026-12-22T13:00:00.000Z', durationMinutes: 30, status: 'completed', createdAt: '2026-12-18T12:01:00.000Z' },
  { id: 'apt-x', patientId: 'pat-5', professionalId: 'pro-3', startsAt: '2027-01-08T01:30:00.000Z', durationMinutes: 40, status: 'scheduled', createdAt: '2026-12-24T12:20:00.000Z' },
];

const rows = () =>
  screen
    .getAllByRole('row')
    .slice(1) // header
    .map((row) => within(row).getAllByRole('cell').map((cell) => cell.textContent));

describeInEachTimeZone('PatientHistory shows dates and times in Brasília', () => {
  it('lists past, upcoming and cancelled appointments in chronological order', () => {
    render(<PatientHistory appointments={appointments} professionals={professionals} />);
    expect(rows()).toEqual([
      ['22/12/2026', '10:00', 'Profissional Teste A', 'Concluída'],
      ['05/01/2027', '17:00', 'Profissional Teste C', 'Cancelada'],
      ['07/01/2027', '22:30', 'Profissional Teste C', 'Agendada'], // 08/01 01:30 in UTC
    ]);
  });
});

describe('PatientHistory with the new statuses', () => {
  it('shows Confirmada and Falta, with their badge classes', () => {
    render(
      <PatientHistory
        appointments={[
          { ...appointments[2], id: 'apt-c', status: 'confirmed' },
          { ...appointments[1], id: 'apt-n', status: 'no_show' },
        ]}
        professionals={professionals}
      />,
    );
    expect(rows().map((cells) => cells[3])).toEqual(['Falta', 'Confirmada']);
    expect(screen.getAllByRole('row').slice(1).map((row) => row.className)).toEqual(['status-no_show', 'status-confirmed']);
  });
});

describe('PatientHistory without appointments', () => {
  it('says there is none', () => {
    render(<PatientHistory appointments={[]} professionals={professionals} />);
    expect(screen.getByText('Nenhuma consulta registrada.')).toBeTruthy();
  });
});
