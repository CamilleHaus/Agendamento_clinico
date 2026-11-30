import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { patients as seed } from '../data/seed.js';
import { Patient } from './patient.entity.js';
import { CreatePatientDto } from './dto/create-patient.dto.js';
import { UpdatePatientDto } from './dto/update-patient.dto.js';
import { clinicDate } from '../appointments/clinic-time.js';

const MAX_AGE_YEARS = 120;
const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
// Digits plus the usual mask characters: "(00) 00000-0001", "00 0000.0001", "00000000001".
const PHONE_CHARS = /^[\d\s().-]+$/;

/** Only the digits of a phone number: "(00) 00000-0001" -> "00000000001". */
export function phoneDigits(phone: string): string {
  return phone.replace(/\D/g, '');
}

function phoneError(phone: string): string | undefined {
  const digits = phoneDigits(phone).length;
  if (!PHONE_CHARS.test(phone) || digits < 10 || digits > 11) {
    return 'O telefone (phone) deve ter 10 ou 11 dígitos, com DDD (ex.: (00) 00000-0000).';
  }
}

/** `birthDate` must be a real "YYYY-MM-DD" day, not after today and at most 120 years ago (Brasília calendar). */
function birthDateError(birthDate: string): string | undefined {
  const match = ISO_DAY.exec(birthDate);
  const parsed = new Date(`${birthDate}T00:00:00.000Z`);
  if (!match || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== birthDate) {
    return 'A data de nascimento (birthDate) deve ser uma data válida no formato AAAA-MM-DD (ex.: 1990-05-12).';
  }
  // "YYYY-MM-DD" strings compare in calendar order.
  const today = clinicDate(new Date());
  if (birthDate > today) {
    return 'A data de nascimento (birthDate) não pode ser uma data futura.';
  }
  const oldest = `${Number(today.slice(0, 4)) - MAX_AGE_YEARS}`.padStart(4, '0') + today.slice(4);
  if (birthDate < oldest) {
    return `A data de nascimento (birthDate) não pode ser de mais de ${MAX_AGE_YEARS} anos atrás.`;
  }
}

@Injectable()
export class PatientsService {
  private items: Patient[] = seed.map((p) => ({ ...p }));

  findAll(q?: string) {
    const term = q?.trim().toLowerCase();
    return this.items
      .filter((p) => !term || p.name.toLowerCase().includes(term))
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }

  findById(id: string): Patient | undefined {
    return this.items.find((p) => p.id === id);
  }

  findOne(id: string) {
    const found = this.findById(id);
    if (!found) throw new NotFoundException('Paciente não encontrado.');
    return found;
  }

  create(dto: CreatePatientDto) {
    this.validate(dto);
    // The phone is stored exactly as sent; only the duplicate check ignores the mask.
    const patient: Patient = { id: randomUUID(), name: dto.name, phone: dto.phone, birthDate: dto.birthDate };
    this.items.push(patient);
    return patient;
  }

  update(id: string, dto: UpdatePatientDto) {
    const patient = this.findOne(id);
    this.validate(dto, id);
    if (dto.name !== undefined) patient.name = dto.name;
    if (dto.phone !== undefined) patient.phone = dto.phone;
    if (dto.birthDate !== undefined) patient.birthDate = dto.birthDate;
    return patient;
  }

  /** Rules shared by create and update; only the fields present are checked. `selfId` never conflicts with itself. */
  private validate(fields: Partial<Pick<Patient, 'phone' | 'birthDate'>>, selfId?: string) {
    const errors = [
      fields.phone !== undefined ? phoneError(fields.phone) : undefined,
      fields.birthDate !== undefined ? birthDateError(fields.birthDate) : undefined,
    ].filter((e): e is string => e !== undefined);
    if (errors.length === 1) throw new BadRequestException(errors[0]);
    if (errors.length > 1) throw new BadRequestException(errors);

    if (fields.phone !== undefined) {
      const digits = phoneDigits(fields.phone);
      const owner = this.items.find((p) => p.id !== selfId && phoneDigits(p.phone) === digits);
      if (owner) {
        throw new ConflictException(`O telefone ${fields.phone} já está cadastrado para ${owner.name}.`);
      }
    }
  }
}
