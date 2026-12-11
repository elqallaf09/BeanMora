import { describe, expect, it } from 'vitest';
import { animationKind, pourState } from '../../apps/mobile/src/brewAnimationModel';

const pours = [
  { number: 1, grams: 50, at: 0, bloom: true, cumulative: 50 },
  { number: 2, grams: 100, at: 45, bloom: false, cumulative: 150 },
  { number: 3, grams: 150, at: 90, bloom: false, cumulative: 300 },
];
describe('brew animation', () => {
  it('draws a cup for espresso and a dripper for pour-over only', () => {
    expect(animationKind('espresso')).toBe('espresso');
    expect(animationKind('v60')).toBe('pour');
    expect(animationKind('french_press')).toBeNull();
  });
  it('follows the recipe pours: pouring, waiting for the next, then all water in', () => {
    const blooming = pourState(pours, 300, 180, 5);
    expect(blooming.current).toBe(0);
    expect(blooming.poured).toBeGreaterThan(0);
    const waiting = pourState(pours, 300, 180, 30);
    expect(waiting.current).toBeNull();
    expect(waiting.poured).toBe(50);
    expect(waiting.next?.number).toBe(2);
    expect(pourState(pours, 300, 180, 150).poured).toBe(300);
  });
});
