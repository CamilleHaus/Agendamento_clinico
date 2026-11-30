import { formatWorkDays } from './work-days';

describe('formatWorkDays', () => {
  it.each([
    [[1, 2, 3, 4, 5], 'segunda a sexta'],
    [[1, 2, 3, 4, 5, 6], 'segunda a sábado'],
    [[1, 3, 5], 'segunda, quarta e sexta'],
    [[7, 6], 'sábado e domingo'],
    [[], 'nenhum dia'],
  ])('%j -> %s', (days, expected) => {
    expect(formatWorkDays(days)).toBe(expected);
  });
});
