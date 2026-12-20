import { describe, expect, it } from 'vitest';
import { calculatePriorityScore, clamp } from '../src/modules/orders/priority.js';

const TODAY = '2026-05-01';

describe('priority score heuristic', () => {
  it('returns null for completed orders', () => {
    expect(
      calculatePriorityScore({ quantity: 500, dueDate: '2026-05-01', status: 'Completed' }, TODAY),
    ).toBeNull();
  });

  it('gives maximum urgency to overdue and due-today orders', () => {
    expect(
      calculatePriorityScore({ quantity: 100, dueDate: '2026-04-20', status: 'Pending' }, TODAY),
    ).toBe(73);
    expect(
      calculatePriorityScore({ quantity: 100, dueDate: TODAY, status: 'In Progress' }, TODAY),
    ).toBe(73);
  });

  it('matches the documented formula at boundary dates', () => {
    // 15 days out: urgency 0.5, quantity 500: size 0.5 => 0.7*0.5 + 0.3*0.5 = 0.5
    expect(
      calculatePriorityScore({ quantity: 500, dueDate: '2026-05-16', status: 'Pending' }, TODAY),
    ).toBe(50);
    // 30 days out: urgency 0, quantity 1000: size 1 => 30
    expect(
      calculatePriorityScore({ quantity: 1000, dueDate: '2026-05-31', status: 'Pending' }, TODAY),
    ).toBe(30);
    // 31 days out: urgency clamps to 0
    expect(
      calculatePriorityScore({ quantity: 1000, dueDate: '2026-06-01', status: 'Pending' }, TODAY),
    ).toBe(30);
    // 10 days out: urgency 0.666…, quantity 120: size 0.12 => 50.266… => 50
    expect(
      calculatePriorityScore({ quantity: 120, dueDate: '2026-05-11', status: 'Pending' }, TODAY),
    ).toBe(50);
  });

  it('caps the size component at 1000 units and keeps small quantities low', () => {
    expect(
      calculatePriorityScore({ quantity: 5000, dueDate: '2026-05-31', status: 'Pending' }, TODAY),
    ).toBe(30);
    expect(
      calculatePriorityScore({ quantity: 1, dueDate: '2026-05-21', status: 'Pending' }, TODAY),
    ).toBe(23);
  });

  it('is deterministic', () => {
    const input = { quantity: 321, dueDate: '2026-05-09', status: 'Pending' as const };
    expect(calculatePriorityScore(input, TODAY)).toBe(calculatePriorityScore(input, TODAY));
  });

  it('clamps values into range', () => {
    expect(clamp(-1, 0, 1)).toBe(0);
    expect(clamp(2, 0, 1)).toBe(1);
    expect(clamp(0.4, 0, 1)).toBe(0.4);
  });

  it('rejects invalid calendar dates', () => {
    expect(() =>
      calculatePriorityScore({ quantity: 1, dueDate: '2026-02-30', status: 'Pending' }, TODAY),
    ).toThrow();
    expect(() =>
      calculatePriorityScore({ quantity: 1, dueDate: '2026-05-01', status: 'Pending' }, 'today'),
    ).toThrow();
  });
});
