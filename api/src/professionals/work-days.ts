// Working days are ISO weekdays (1 = Monday ... 7 = Sunday) in Brasília time.

const DAY_NAMES = ['', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo'];
const ON_DAY = [
  '',
  'às segundas-feiras',
  'às terças-feiras',
  'às quartas-feiras',
  'às quintas-feiras',
  'às sextas-feiras',
  'aos sábados',
  'aos domingos',
];

/** "aos sábados", "às segundas-feiras"... */
export function onWeekday(isoWeekday: number): string {
  return ON_DAY[isoWeekday];
}

/** [1,2,3,4,5] -> "segunda a sexta"; [1,3,5] -> "segunda, quarta e sexta"; [6,7] -> "sábado e domingo". */
export function formatWorkDays(workDays: number[]): string {
  const days = [...new Set(workDays)].sort((a, b) => a - b);
  if (days.length === 0) return 'nenhum dia';
  // Runs of three or more consecutive days read as a range.
  const parts: string[] = [];
  for (let i = 0; i < days.length; ) {
    let j = i;
    while (j + 1 < days.length && days[j + 1] === days[j] + 1) j++;
    if (j - i >= 2) parts.push(`${DAY_NAMES[days[i]]} a ${DAY_NAMES[days[j]]}`);
    else for (let k = i; k <= j; k++) parts.push(DAY_NAMES[days[k]]);
    i = j + 1;
  }
  return parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} e ${parts[parts.length - 1]}`;
}
