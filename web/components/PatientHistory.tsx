import { STATUS_LABEL, type Appointment, type Professional } from '@/lib/types';
import { formatClinicDate, formatClinicTime } from '@/lib/clinic-time';

interface Props {
  appointments: Appointment[];
  professionals: Professional[];
}

/** Every appointment of a patient (past, upcoming and cancelled), in chronological order, in Brasília time. */
export default function PatientHistory({ appointments, professionals }: Props) {
  if (appointments.length === 0) return <p className="muted">Nenhuma consulta registrada.</p>;

  const professionalName = new Map(professionals.map((p) => [p.id, p.name]));
  const sorted = [...appointments].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));

  return (
    <table>
      <thead>
        <tr>
          <th>Data</th>
          <th>Hora</th>
          <th>Profissional</th>
          <th>Status</th>
        </tr>
      </thead>
      <tbody>
        {sorted.map((a) => (
          <tr key={a.id} className={`status-${a.status}`}>
            <td>{formatClinicDate(a.startsAt)}</td>
            <td>{formatClinicTime(a.startsAt)}</td>
            <td>{professionalName.get(a.professionalId) ?? a.professionalId}</td>
            <td>
              <span className="badge">{STATUS_LABEL[a.status]}</span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
