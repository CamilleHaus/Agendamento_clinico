import { formatWorkDays, onWeekday } from './work-days.js';

describe('work days', () => {
  it.each([
    [[1, 2, 3, 4, 5], 'segunda a sexta'],
    [[1, 2, 3, 4, 5, 6], 'segunda a sábado'],
    [[1, 3, 5], 'segunda, quarta e sexta'],
    [[6, 7], 'sábado e domingo'],
    [[1, 2, 3, 5, 6, 7], 'segunda a quarta e sexta a domingo'],
    [[4], 'quinta'],
    [[], 'nenhum dia'],
  ])('formatWorkDays(%j) = %s', (days, expected) => {
    expect(formatWorkDays(days)).toBe(expected);
  });

  it('onWeekday', () => {
    expect(onWeekday(6)).toBe('aos sábados');
    expect(onWeekday(1)).toBe('às segundas-feiras');
  });
});
