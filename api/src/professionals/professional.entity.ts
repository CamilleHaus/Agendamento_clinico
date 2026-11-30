export interface Professional {
  id: string;
  name: string;
  specialty: string; // "Clínica geral", "Pediatria"...
  workStart: string; // "08:00"
  workEnd: string; // "17:00"
  slotMinutes: number; // 30
  workDays: number[]; // ISO weekdays in Brasília time: 1 = Monday ... 7 = Sunday
}
