import { Professional } from '../professionals/professional.entity.js';
import { Patient } from '../patients/patient.entity.js';
import { Appointment } from '../appointments/appointment.entity.js';
import { ScheduleBlock } from '../blocks/schedule-block.entity.js';
import { clinicDate } from '../appointments/clinic-time.js';

// Dados fictícios de teste: nomes, telefones e datas são placeholders.
//
// As datas das consultas são relativas a uma segunda-feira "âncora", para o seed nunca
// ficar no passado: as consultas agendadas caem de segunda a sexta da semana da âncora, e
// as já realizadas ou canceladas, duas semanas antes. Por padrão a âncora é a próxima
// segunda-feira depois de hoje (no horário de Brasília). A variável de ambiente
// SEED_ANCHOR_DATE (AAAA-MM-DD) fixa a âncora; os testes usam 2026-11-16 (ver vitest.config*.ts).
// Os horários (`at(dia, 'HH:MM')`) estão em UTC; Brasília = UTC-3.

const DAY_MS = 86_400_000;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Next Monday strictly after the given instant's calendar day in Brasília, as "YYYY-MM-DD". */
export function nextMonday(now: Date = new Date()): string {
  const today = new Date(`${clinicDate(now)}T00:00:00.000Z`);
  const daysAhead = (8 - today.getUTCDay()) % 7 || 7; // getUTCDay: 0 = Sunday, 1 = Monday
  return new Date(today.getTime() + daysAhead * DAY_MS).toISOString().slice(0, 10);
}

/** The anchor Monday: SEED_ANCHOR_DATE when set, otherwise the next Monday. */
export function seedAnchorDate(override = process.env.SEED_ANCHOR_DATE, now: Date = new Date()): string {
  if (!override) return nextMonday(now);
  const parsed = new Date(`${override}T00:00:00.000Z`);
  if (!ISO_DAY.test(override) || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== override) {
    throw new Error(`SEED_ANCHOR_DATE inválida: "${override}" (use AAAA-MM-DD).`);
  }
  return override;
}

export const professionals: Professional[] = [
  { id: 'pro-1', name: 'Profissional Teste A', specialty: 'Clínica geral', workStart: '08:00', workEnd: '17:00', slotMinutes: 30, workDays: [1, 2, 3, 4, 5, 6] },
  { id: 'pro-2', name: 'Profissional Teste B', specialty: 'Pediatria', workStart: '09:00', workEnd: '15:00', slotMinutes: 20, workDays: [1, 2, 3, 4, 5] },
  { id: 'pro-3', name: 'Profissional Teste C', specialty: 'Dermatologia', workStart: '13:00', workEnd: '19:00', slotMinutes: 40, workDays: [1, 2, 3, 4, 5] },
];

export const patients: Patient[] = [
  { id: 'pat-1', name: 'Paciente Teste 01', phone: '(00) 00000-0001', birthDate: '1985-01-01' },
  { id: 'pat-2', name: 'Paciente Teste 02', phone: '(00) 00000-0002', birthDate: '1992-01-01' },
  { id: 'pat-3', name: 'Paciente Teste 03', phone: '(00) 00000-0003', birthDate: '2016-01-01' },
  { id: 'pat-4', name: 'Paciente Teste 04', phone: '(00) 00000-0004', birthDate: '1978-01-01' },
  { id: 'pat-5', name: 'Paciente Teste 05', phone: '(00) 00000-0005', birthDate: '1990-01-01' },
  { id: 'pat-6', name: 'Paciente Teste 06', phone: '(00) 00000-0006', birthDate: '2019-01-01' },
  { id: 'pat-7', name: 'Paciente Teste 07', phone: '(00) 00000-0007', birthDate: '1965-01-01' },
  { id: 'pat-8', name: 'Paciente Teste 08', phone: '(00) 00000-0008', birthDate: '1988-01-01' },
  { id: 'pat-9', name: 'Paciente Teste 09', phone: '(00) 00000-0009', birthDate: '1973-01-01' },
  { id: 'pat-10', name: 'Paciente Teste 10', phone: '(00) 00000-0010', birthDate: '2014-01-01' },
  { id: 'pat-11', name: 'Paciente Teste 11', phone: '(00) 00000-0011', birthDate: '1995-01-01' },
  { id: 'pat-12', name: 'Paciente Teste 12', phone: '(00) 00000-0012', birthDate: '1959-01-01' },
  { id: 'pat-13', name: 'Paciente Teste 13', phone: '(00) 00000-0013', birthDate: '1983-01-01' },
  { id: 'pat-14', name: 'Paciente Teste 14', phone: '(00) 00000-0014', birthDate: '2020-01-01' },
  { id: 'pat-15', name: 'Paciente Teste 15', phone: '(00) 00000-0015', birthDate: '1970-01-01' },
  { id: 'pat-16', name: 'Paciente Teste 16', phone: '(00) 00000-0016', birthDate: '1999-01-01' },
  { id: 'pat-17', name: 'Paciente Teste 17', phone: '(00) 00000-0017', birthDate: '2001-01-01' },
  { id: 'pat-18', name: 'Paciente Teste 18', phone: '(00) 00000-0018', birthDate: '1986-01-01' },
  { id: 'pat-19', name: 'Paciente Teste 19', phone: '(00) 00000-0019', birthDate: '2017-01-01' },
  { id: 'pat-20', name: 'Paciente Teste 20', phone: '(00) 00000-0020', birthDate: '1952-01-01' },
];

/** `at(day, time)`: `day` is relative to the anchor; `time` is the UTC wall clock ("11:00" = 08:00 in Brasília). */
function atFrom(anchor: string) {
  const anchorMs = Date.parse(`${anchor}T00:00:00.000Z`);
  return (day: number, time: string) =>
    `${new Date(anchorMs + day * DAY_MS).toISOString().slice(0, 10)}T${time}:00.000Z`;
}

/** Seed appointments for the week of the given anchor Monday ("YYYY-MM-DD"). */
export function buildAppointments(anchor: string): Appointment[] {
  const at = atFrom(anchor);

  return [
    { id: 'apt-1', patientId: 'pat-1', professionalId: 'pro-1', startsAt: at(0, '11:00'), durationMinutes: 30, status: 'scheduled', createdAt: at(-15, '12:00') },
    { id: 'apt-2', patientId: 'pat-3', professionalId: 'pro-2', startsAt: at(0, '12:20'), durationMinutes: 20, status: 'scheduled', createdAt: at(-15, '12:05') },
    { id: 'apt-3', patientId: 'pat-4', professionalId: 'pro-1', startsAt: at(-13, '11:30'), durationMinutes: 30, status: 'completed', createdAt: at(-16, '12:00') },
    { id: 'apt-4', patientId: 'pat-5', professionalId: 'pro-1', startsAt: at(-13, '13:00'), durationMinutes: 30, status: 'completed', createdAt: at(-17, '12:01') },
    { id: 'apt-5', patientId: 'pat-6', professionalId: 'pro-2', startsAt: at(-13, '12:20'), durationMinutes: 20, status: 'completed', notes: 'Observação de exemplo 1', createdAt: at(-18, '12:02') },
    { id: 'apt-6', patientId: 'pat-7', professionalId: 'pro-3', startsAt: at(-13, '17:20'), durationMinutes: 40, status: 'cancelled', createdAt: at(-19, '12:03') },
    { id: 'apt-7', patientId: 'pat-8', professionalId: 'pro-3', startsAt: at(-13, '18:40'), durationMinutes: 40, status: 'completed', createdAt: at(-16, '12:04') },
    { id: 'apt-8', patientId: 'pat-9', professionalId: 'pro-1', startsAt: at(-12, '12:00'), durationMinutes: 30, status: 'completed', createdAt: at(-16, '12:05') },
    { id: 'apt-9', patientId: 'pat-10', professionalId: 'pro-2', startsAt: at(-12, '14:00'), durationMinutes: 20, status: 'completed', createdAt: at(-17, '12:06') },
    { id: 'apt-10', patientId: 'pat-11', professionalId: 'pro-3', startsAt: at(-12, '16:00'), durationMinutes: 40, status: 'completed', notes: 'Observação de exemplo 2', createdAt: at(-18, '12:07') },
    { id: 'apt-11', patientId: 'pat-2', professionalId: 'pro-1', startsAt: at(0, '12:00'), durationMinutes: 30, status: 'scheduled', createdAt: at(-12, '12:08') },
    { id: 'apt-12', patientId: 'pat-12', professionalId: 'pro-1', startsAt: at(0, '13:30'), durationMinutes: 30, status: 'scheduled', notes: 'Observação de exemplo 3', createdAt: at(-13, '12:09') },
    { id: 'apt-13', patientId: 'pat-13', professionalId: 'pro-1', startsAt: at(0, '17:00'), durationMinutes: 30, status: 'cancelled', createdAt: at(-14, '12:10') },
    { id: 'apt-14', patientId: 'pat-14', professionalId: 'pro-2', startsAt: at(0, '13:00'), durationMinutes: 20, status: 'scheduled', createdAt: at(-15, '12:11') },
    { id: 'apt-15', patientId: 'pat-15', professionalId: 'pro-3', startsAt: at(0, '16:40'), durationMinutes: 40, status: 'scheduled', createdAt: at(-12, '12:12') },
    { id: 'apt-16', patientId: 'pat-16', professionalId: 'pro-3', startsAt: at(0, '19:20'), durationMinutes: 40, status: 'scheduled', createdAt: at(-13, '12:13') },
    { id: 'apt-17', patientId: 'pat-17', professionalId: 'pro-1', startsAt: at(1, '11:00'), durationMinutes: 30, status: 'scheduled', createdAt: at(-13, '12:14') },
    { id: 'apt-18', patientId: 'pat-18', professionalId: 'pro-1', startsAt: at(1, '14:30'), durationMinutes: 30, status: 'scheduled', createdAt: at(-14, '12:15') },
    { id: 'apt-19', patientId: 'pat-1', professionalId: 'pro-1', startsAt: at(1, '18:00'), durationMinutes: 30, status: 'scheduled', notes: 'Observação de exemplo 4', createdAt: at(-11, '12:16') },
    { id: 'apt-20', patientId: 'pat-19', professionalId: 'pro-2', startsAt: at(1, '12:00'), durationMinutes: 20, status: 'scheduled', createdAt: at(-12, '12:17') },
    { id: 'apt-21', patientId: 'pat-20', professionalId: 'pro-2', startsAt: at(1, '16:40'), durationMinutes: 20, status: 'scheduled', createdAt: at(-13, '12:18') },
    { id: 'apt-22', patientId: 'pat-4', professionalId: 'pro-3', startsAt: at(1, '17:20'), durationMinutes: 40, status: 'scheduled', createdAt: at(-14, '12:19') },
    { id: 'apt-23', patientId: 'pat-5', professionalId: 'pro-3', startsAt: at(1, '20:00'), durationMinutes: 40, status: 'cancelled', createdAt: at(-11, '12:20') },
    { id: 'apt-24', patientId: 'pat-6', professionalId: 'pro-1', startsAt: at(2, '11:30'), durationMinutes: 30, status: 'scheduled', createdAt: at(-11, '12:21') },
    { id: 'apt-25', patientId: 'pat-7', professionalId: 'pro-1', startsAt: at(2, '16:00'), durationMinutes: 30, status: 'scheduled', createdAt: at(-12, '12:22') },
    { id: 'apt-26', patientId: 'pat-8', professionalId: 'pro-1', startsAt: at(2, '19:30'), durationMinutes: 30, status: 'scheduled', createdAt: at(-13, '12:23') },
    { id: 'apt-27', patientId: 'pat-3', professionalId: 'pro-2', startsAt: at(2, '13:40'), durationMinutes: 20, status: 'scheduled', notes: 'Observação de exemplo 5', createdAt: at(-10, '12:24') },
    { id: 'apt-28', patientId: 'pat-9', professionalId: 'pro-3', startsAt: at(2, '16:00'), durationMinutes: 40, status: 'scheduled', createdAt: at(-11, '12:25') },
    { id: 'apt-29', patientId: 'pat-10', professionalId: 'pro-3', startsAt: at(2, '18:00'), durationMinutes: 40, status: 'scheduled', createdAt: at(-12, '12:26') },
    { id: 'apt-30', patientId: 'pat-11', professionalId: 'pro-1', startsAt: at(3, '12:30'), durationMinutes: 30, status: 'scheduled', createdAt: at(-12, '12:27') },
    { id: 'apt-31', patientId: 'pat-12', professionalId: 'pro-1', startsAt: at(3, '17:30'), durationMinutes: 30, status: 'scheduled', createdAt: at(-9, '12:28') },
    { id: 'apt-32', patientId: 'pat-13', professionalId: 'pro-2', startsAt: at(3, '12:40'), durationMinutes: 20, status: 'scheduled', createdAt: at(-10, '12:29') },
    { id: 'apt-33', patientId: 'pat-14', professionalId: 'pro-2', startsAt: at(3, '17:20'), durationMinutes: 20, status: 'scheduled', createdAt: at(-11, '12:30') },
    { id: 'apt-34', patientId: 'pat-15', professionalId: 'pro-3', startsAt: at(3, '18:40'), durationMinutes: 40, status: 'scheduled', createdAt: at(-12, '12:31') },
    { id: 'apt-35', patientId: 'pat-16', professionalId: 'pro-3', startsAt: at(3, '21:20'), durationMinutes: 40, status: 'scheduled', createdAt: at(-9, '12:32') },
    { id: 'apt-36', patientId: 'pat-17', professionalId: 'pro-1', startsAt: at(4, '13:00'), durationMinutes: 30, status: 'scheduled', createdAt: at(-9, '12:33') },
    { id: 'apt-37', patientId: 'pat-18', professionalId: 'pro-1', startsAt: at(4, '18:30'), durationMinutes: 30, status: 'scheduled', createdAt: at(-10, '12:34') },
    { id: 'apt-38', patientId: 'pat-19', professionalId: 'pro-2', startsAt: at(4, '15:00'), durationMinutes: 20, status: 'scheduled', createdAt: at(-11, '12:35') },
    { id: 'apt-39', patientId: 'pat-20', professionalId: 'pro-3', startsAt: at(4, '17:20'), durationMinutes: 40, status: 'scheduled', createdAt: at(-8, '12:36') },
    { id: 'apt-40', patientId: 'pat-2', professionalId: 'pro-3', startsAt: at(4, '20:40'), durationMinutes: 40, status: 'scheduled', createdAt: at(-9, '12:37') },
  ];
}

/**
 * Seed schedule blocks, relative to the anchor like the appointments. Whole Brasília days run
 * from 03:00Z to 03:00Z of the next day (Brasília = UTC-3).
 *   blk-1: whole clinic, anchor + 21 (a Monday), "Feriado (exemplo)"
 *   blk-2: pro-2, anchor + 28 to anchor + 32 (Monday to Friday), "Férias (exemplo)"
 */
export function buildScheduleBlocks(anchor: string): ScheduleBlock[] {
  const at = atFrom(anchor);
  return [
    { id: 'blk-1', professionalId: null, startsAt: at(21, '03:00'), endsAt: at(22, '03:00'), reason: 'Feriado (exemplo)', createdAt: at(-8, '12:00') },
    { id: 'blk-2', professionalId: 'pro-2', startsAt: at(28, '03:00'), endsAt: at(33, '03:00'), reason: 'Férias (exemplo)', createdAt: at(-8, '12:01') },
  ];
}

const anchor = seedAnchorDate();

export const appointments: Appointment[] = buildAppointments(anchor);

export const scheduleBlocks: ScheduleBlock[] = buildScheduleBlocks(anchor);
