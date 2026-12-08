import { describe, expect, it } from 'vitest';
import { chooseFirstScene, hasSavedProgress } from '../src/game/startup';
import { defaultSave } from '../src/systems/SaveSystem';

describe('first scene after the loading screen', () => {
  it('a new player goes straight into the game (no title screen)', () => {
    expect(hasSavedProgress(defaultSave())).toBe(false);
    expect(chooseFirstScene({ debug: false, taco: false })).toBe('Game');
  });
  it('a returning player goes to the same place', () => {
    expect(chooseFirstScene({ debug: false, taco: false })).toBe('Game');
  });
  it('plain query flags without ?debug do not change the start', () => {
    expect(chooseFirstScene({ debug: false, taco: true, pizza: true })).toBe('Game');
  });
  it('?debug starts the diner, ?debug&taco the truck, ?debug&pizza the pizza place', () => {
    expect(chooseFirstScene({ debug: true, taco: false })).toBe('Game');
    expect(chooseFirstScene({ debug: true, taco: true })).toBe('Taco');
    expect(chooseFirstScene({ debug: true, taco: false, pizza: true })).toBe('Pizza');
  });
  it('any saved progress still counts as returning (used by the game scene for its welcome-back logic)', () => {
    const s = defaultSave();
    expect(hasSavedProgress({ ...s, level: 2 })).toBe(true);
    expect(hasSavedProgress({ ...s, xp: 5 })).toBe(true);
    expect(hasSavedProgress({ ...s, coins: 1 })).toBe(true);
    expect(hasSavedProgress({ ...s, seenStory: ['intro'] })).toBe(true);
  });
});
