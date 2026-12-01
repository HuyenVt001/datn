import { activePersonalStreak } from './constants';

/**
 * (2026-12-01) Bug "gay streak nhung khong ve 0": personalStreak chi duoc ghi khi dang bai,
 * nen bo 1 ngay thi so cu van nam nguyen. Doc user phai tra streak CON HIEU LUC.
 */
describe('activePersonalStreak', () => {
  const now = new Date('2026-12-01T15:00:00.000Z');

  it('posted today -> streak kept', () => {
    expect(activePersonalStreak(7, '2026-12-01', now)).toBe(7);
  });

  it('posted yesterday (not yet today) -> streak still alive until the day ends', () => {
    expect(activePersonalStreak(7, '2026-11-30', now)).toBe(7);
  });

  it('last post 2+ days ago -> streak broken, reads as 0', () => {
    expect(activePersonalStreak(7, '2026-11-29', now)).toBe(0);
    expect(activePersonalStreak(30, '2026-10-01', now)).toBe(0);
  });

  it('never posted / no streak -> 0', () => {
    expect(activePersonalStreak(0, undefined, now)).toBe(0);
    expect(activePersonalStreak(5, undefined, now)).toBe(0);
    expect(activePersonalStreak(0, '2026-12-01', now)).toBe(0);
  });

  it('uses the same UTC day as the streak writer (dateKey)', () => {
    // 00:30 UTC ngay 1/12: "hom qua" la 30/11
    const justAfterMidnight = new Date('2026-12-01T00:30:00.000Z');
    expect(activePersonalStreak(3, '2026-11-30', justAfterMidnight)).toBe(3);
    expect(activePersonalStreak(3, '2026-11-29', justAfterMidnight)).toBe(0);
  });
});
