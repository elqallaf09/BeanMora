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
    expect(animationKind('french_press')).toBe('french_press');
    expect(animationKind('moka_pot')).toBe('moka');
    expect(animationKind('cold_brew')).toBeNull();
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

describe('pour motions and ice', () => {
  it('reads the motion only when a step states it', async () => {
    const { pourMotion, pourMotions, iceFor } = await import('../../apps/mobile/src/brewAnimationModel');
    expect(pourMotion('عند 0:45 أضف 120 g بحركة حلزونية')).toBe('spiral');
    expect(pourMotion('Pour in small circles')).toBe('circles');
    expect(pourMotion('أضف 60 g')).toBeNull();
    const motions = pourMotions(pours, [
      { description: 'عند 0:00 أضف 50 g لترطيب البن' },
      { description: 'عند 0:45 أضف 100 g بحركة حلزونية' },
      { description: 'عند 1:30 صب في المنتصف' },
    ]);
    expect(motions).toEqual({ 2: 'spiral', 3: 'center' });
    expect(iceFor('iced', 60)).toEqual({ iced: true, grams: '60' });
    expect(iceFor('', undefined, 65, 70).grams).toBe('65–70');
    expect(iceFor('hot', undefined).iced).toBe(false);
  });
});

describe('each method keeps its own look and steps', () => {
  it('groups only drippers that look alike', async () => {
    const { dripperShape } = await import('../../apps/mobile/src/brewAnimationModel');
    expect(['v60', 'switch', 'origami', 'kalita_wave', 'april', 'orea', 'chemex'].map(dripperShape)).toEqual(['cone', 'cone', 'origami', 'wave', 'flat', 'flat', 'chemex']);
  });
  it('a French press fills, steeps, then is pressed at the end', async () => {
    const { immersionState } = await import('../../apps/mobile/src/brewAnimationModel');
    expect(immersionState([], 500, 240, 0, false, 20).phase).toBe('ready');
    expect(immersionState([], 500, 240, 10, true, 20).phase).toBe('pour');
    expect(immersionState([], 500, 240, 120, true, 20).phase).toBe('steep');
    expect(immersionState([], 500, 240, 230, true, 20)).toMatchObject({ phase: 'press', pressAt: 220 });
    expect(immersionState([], 500, 240, 245, true, 20).phase).toBe('done');
  });
  it('a moka pot heats, rises and comes off the heat', async () => {
    const { mokaState } = await import('../../apps/mobile/src/brewAnimationModel');
    expect(mokaState(null, 0, false).phase).toBe('ready');
    expect(mokaState(null, 60, true).phase).toBe('heat');
    expect(mokaState(null, 180, true).phase).toBe('flow');
    expect(mokaState(null, 220, true).phase).toBe('off');
  });
});
