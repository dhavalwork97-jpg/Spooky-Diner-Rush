import { describe, expect, it } from 'vitest';
import { defaultConfig } from '../src/game/config';
import { dueStory, seenAfter } from '../src/game/story';
import { validateStory } from '../src/data/validate';

const cfg = defaultConfig;
const cards = cfg.story.cards;

describe('story data', () => {
  it('passes validation', () => {
    expect(validateStory(cfg.story)).toEqual([]);
  });
  it('validator catches bad data', () => {
    const errs = validateStory({
      cards: [
        { id: 'a', level: 2, title: 'x'.repeat(40), text: 'ok' },
        { id: 'a', level: 1.5, title: '', text: 'y'.repeat(200) },
      ],
    }).join('\n');
    expect(errs).toMatch(/duplicate id/);
    expect(errs).toMatch(/whole number/);
    expect(errs).toMatch(/title must be/);
    expect(errs).toMatch(/text must be/);
    expect(errs).toMatch(/needs a card for Lv 1/);
    expect(validateStory({})).not.toEqual([]);
  });
});

describe('dueStory', () => {
  it('shows the intro card to a new player at Lv 1', () => {
    expect(dueStory(cfg, 1, [])?.id).toBe('intro');
  });
  it('shows nothing once the card for this level is seen', () => {
    expect(dueStory(cfg, 1, ['intro'])).toBeNull();
    expect(dueStory(cfg, 2, ['intro'])).toBeNull();
  });
  it('shows a card when its level is reached, and not before', () => {
    const lvl = cards[1].level;
    expect(dueStory(cfg, lvl - 1, ['intro'])).toBeNull();
    expect(dueStory(cfg, lvl, ['intro'])?.id).toBe(cards[1].id);
  });
  it('a returning player at a high level gets only the latest card, once', () => {
    const top = cards.filter((c) => c.level <= 12).at(-1)!;
    const first = dueStory(cfg, 12, [])!;
    expect(first.id).toBe(top.id);
    const seen = seenAfter(cfg, [], first);
    expect(dueStory(cfg, 12, seen)).toBeNull();
  });
  it('playing up level by level shows every card exactly once, in order', () => {
    let seen: string[] = [];
    const shown: string[] = [];
    for (let lv = 1; lv <= 60; lv++) {
      const c = dueStory(cfg, lv, seen);
      if (c) {
        shown.push(c.id);
        seen = seenAfter(cfg, seen, c);
      }
      expect(dueStory(cfg, lv, seen)).toBeNull();
    }
    expect(shown).toEqual(cards.map((c) => c.id));
  });
});

describe('seenAfter', () => {
  it('marks the card and everything below it, with no repeats, and does not mutate', () => {
    const seen = ['intro'];
    const out = seenAfter(cfg, seen, cards[2]);
    expect(seen).toEqual(['intro']);
    expect(out).toEqual(cards.filter((c) => c.level <= cards[2].level).map((c) => c.id));
    expect(new Set(out).size).toBe(out.length);
  });
  it('keeps ids from the save that the data no longer has', () => {
    expect(seenAfter(cfg, ['old_card'], cards[0])).toContain('old_card');
  });
});

describe('diner story cards follow the levels where things arrive', () => {
  const byId = (id: string) => defaultConfig.story.cards.find((c) => c.id === id)!;
  const levels = defaultConfig.progression.levels;
  const firstLevel = (type: string) => levels.find((l) => (l.types?.[type] ?? 0) > 0)!.level;
  it('there is at most one card per level (only one can ever be shown)', () => {
    const at = defaultConfig.story.cards.map((c) => c.level);
    expect(new Set(at).size).toBe(at.length);
  });
  it('each is true to the data: three seats, ice cream, impatient and VIP ghosts', () => {
    expect(byId('pizza_oven').level).toBe(levels.find((l) => l.maxCustomers === 3)!.level);
    expect(byId('pizza_oven').text).toContain('three seats');
    expect(byId('ice_cream').level).toBe(8);
    expect(levels[7].items).toContain('icecream');
    expect(levels[6].items).not.toContain('icecream');
    expect(byId('impatient_ghosts').level).toBe(firstLevel('impatient'));
    expect(byId('vip_ghosts').level).toBe(firstLevel('vip'));
  });
  it('texts are 160 characters or fewer', () => {
    for (const c of defaultConfig.story.cards) expect(c.text.length, c.id).toBeLessThanOrEqual(160);
  });
});
