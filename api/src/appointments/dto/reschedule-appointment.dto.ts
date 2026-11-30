import { IsStartsAt } from './create-appointment.dto.js';

export class RescheduleAppointmentDto {
  @IsStartsAt()
  startsAt: string;
}
