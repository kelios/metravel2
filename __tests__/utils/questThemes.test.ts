import {
  filterQuestsByTheme,
  getActiveQuestThemes,
  getPrimaryQuestTheme,
  getQuestThemeById,
  isQuestInTheme,
} from '@/utils/questThemes';
import { getQuestThemeDefinitions, getQuestThemePreviewWindow, isQuestThemeActive } from '@/utils/questThemeRegistry';
import { getSeasonalThemeByCalendar } from '@/constants/seasonalThemes';

const halloween = getQuestThemeById('halloween')!;
const christmas = getQuestThemeById('christmas')!;
const legends = getQuestThemeById('legends')!;

describe('questThemes', () => {
  it('keeps seasonal themes ahead of evergreen ones in the registry', () => {
    const ids = getQuestThemeDefinitions().map((theme) => theme.id);
    expect(ids.indexOf('halloween')).toBeLessThan(ids.indexOf('legends'));
    expect(ids.indexOf('christmas')).toBeLessThan(ids.indexOf('legends'));
  });

  it('activates a seasonal theme from its early preview to the end of its season (inclusive)', () => {
    expect(isQuestThemeActive(halloween, new Date(2026, 8, 30))).toBe(false);
    expect(isQuestThemeActive(halloween, new Date(2026, 9, 1))).toBe(true);
    expect(isQuestThemeActive(halloween, new Date(2026, 9, 14))).toBe(true);
    expect(isQuestThemeActive(halloween, new Date(2026, 9, 15))).toBe(true);
    expect(isQuestThemeActive(halloween, new Date(2026, 10, 1))).toBe(true);
    expect(isQuestThemeActive(halloween, new Date(2026, 10, 2))).toBe(false);
  });

  it('shows the Christmas slice from 15.11 while the site dresses up only from 1.12 (#2409)', () => {
    expect(isQuestThemeActive(christmas, new Date(2026, 10, 14))).toBe(false);
    expect(isQuestThemeActive(christmas, new Date(2026, 10, 15))).toBe(true);
    expect(isQuestThemeActive(christmas, new Date(2026, 10, 30))).toBe(true);
    expect(getSeasonalThemeByCalendar(new Date(2026, 10, 15))).toBeNull();
  });

  it('activates the theme matching a manually chosen site season on any day (#2409)', () => {
    const outOfWindow = new Date(2026, 6, 15);
    expect(isQuestThemeActive(christmas, outOfWindow, 'christmas')).toBe(true);
    expect(isQuestThemeActive(christmas, outOfWindow, 'halloween')).toBe(false);
    expect(isQuestThemeActive(christmas, outOfWindow, null)).toBe(false);
    expect(getActiveQuestThemes(new Date(2026, 9, 11), 'christmas').map((t) => t.id))
      .toEqual(['halloween', 'christmas', 'first-visit', 'for-locals', 'city-event', 'legends', 'detective', 'fairytale', 'puzzle', 'ticket']);
    expect(getPrimaryQuestTheme(['christmas'], outOfWindow, 'christmas')?.id).toBe('christmas');
    expect(getPrimaryQuestTheme(['christmas'], outOfWindow)).toBeNull();
  });

  it('keeps a seasonal theme without previewFrom on the plain season window', () => {
    expect(getQuestThemePreviewWindow({ season: 'christmas' })).toBeNull();
    expect(isQuestThemeActive({ season: 'christmas' }, new Date(2026, 10, 20))).toBe(false);
    expect(isQuestThemeActive({ season: 'christmas' }, new Date(2026, 11, 1))).toBe(true);
    expect(getQuestThemePreviewWindow(christmas)).toEqual({ from: { month: 11, day: 15 }, to: { month: 1, day: 14 } });
  });

  it('handles a season window that wraps over New Year', () => {
    expect(isQuestThemeActive(christmas, new Date(2026, 11, 1))).toBe(true);
    expect(isQuestThemeActive(christmas, new Date(2026, 11, 31))).toBe(true);
    expect(isQuestThemeActive(christmas, new Date(2027, 0, 14))).toBe(true);
    expect(isQuestThemeActive(christmas, new Date(2027, 0, 15))).toBe(false);
    expect(isQuestThemeActive(christmas, new Date(2026, 6, 15))).toBe(false);
  });

  it('always activates evergreen themes and lists seasonal ones first', () => {
    expect(isQuestThemeActive(legends, new Date(2026, 6, 15))).toBe(true);
    expect(getActiveQuestThemes(new Date(2026, 6, 15)).map((t) => t.id)).toEqual(['first-visit', 'for-locals', 'city-event', 'legends', 'detective', 'fairytale', 'puzzle', 'ticket']);
    expect(getActiveQuestThemes(new Date(2026, 9, 11)).map((t) => t.id)).toEqual(['halloween', 'first-visit', 'for-locals', 'city-event', 'legends', 'detective', 'fairytale', 'puzzle', 'ticket']);
    expect(getActiveQuestThemes(new Date(2026, 9, 20)).map((t) => t.id)).toEqual(['halloween', 'first-visit', 'for-locals', 'city-event', 'legends', 'detective', 'fairytale', 'puzzle', 'ticket']);
  });

  it('matches quests by any canonical tag, case- and whitespace-insensitive', () => {
    expect(isQuestInTheme(legends, ['history', ' Mystic '])).toBe(true);
    expect(isQuestInTheme(legends, ['myth'])).toBe(true);
    expect(isQuestInTheme(legends, ['legend', 'history'])).toBe(false);
    expect(isQuestInTheme(halloween, [])).toBe(false);
    expect(isQuestInTheme(halloween, null)).toBe(false);
  });

  it('filters a catalog slice by theme', () => {
    const quests = [
      { id: 'a', tags: ['halloween', 'mystic'] },
      { id: 'b', tags: ['citywalk'] },
      { id: 'c', tags: ['ghost'] },
    ];
    expect(filterQuestsByTheme(quests, legends).map((q) => q.id)).toEqual(['a', 'c']);
    expect(filterQuestsByTheme(quests, halloween).map((q) => q.id)).toEqual(['a']);
  });

  it('prefers the active seasonal theme for the card badge and falls back to evergreen', () => {
    const tags = ['halloween', 'mystic'];
    expect(getPrimaryQuestTheme(tags, new Date(2026, 9, 20))?.id).toBe('halloween');
    expect(getPrimaryQuestTheme(tags, new Date(2026, 6, 15))?.id).toBe('legends');
    expect(getPrimaryQuestTheme(['halloween'], new Date(2026, 6, 15))).toBeNull();
    expect(getPrimaryQuestTheme(['citywalk'], new Date(2026, 9, 20))).toBeNull();
  });

  // #3822: подборка «Вход по билету» фильтрует каталог по обоим форматам тега,
  // но подписи темы на карточке не ставит — у признака свой бейдж «Нужен билет».
  it('collects ticketed quests without a second card badge (#3822)', () => {
    const ticket = getQuestThemeById('ticket')!;
    const quests = [
      { id: 'castle', tags: ['castle', 'ticket-required'] },
      { id: 'walk', tags: ['citywalk'] },
    ];
    expect(filterQuestsByTheme(quests, ticket).map((q) => q.id)).toEqual(['castle']);
    expect(ticket.label).toBe('Вход по билету');
    expect(getPrimaryQuestTheme(['ticket-required'], new Date(2026, 6, 15))).toBeNull();
    expect(getPrimaryQuestTheme(['ticket-required', 'mystic'], new Date(2026, 6, 15))?.id).toBe('legends');
  });

  it('answers «for whom» with one collection per audience tag and no card badge', () => {
    const quests = [
      { id: 'sights', tags: ['first-visit', 'legend'] },
      { id: 'courtyards', tags: ['for-locals'] },
      { id: 'fire', tags: ['city-event', 'mystic'] },
      { id: 'cipher', tags: ['for-locals', 'logic'] },
      { id: 'riddles', tags: ['first-visit', 'puzzle'] },
    ];
    const pick = (id: string) => filterQuestsByTheme(quests, getQuestThemeById(id)!).map((q) => q.id);
    expect(pick('first-visit')).toEqual(['sights', 'riddles']);
    expect(pick('for-locals')).toEqual(['courtyards', 'cipher']);
    expect(pick('city-event')).toEqual(['fire']);
    expect(pick('puzzle')).toEqual(['cipher', 'riddles']);
    const summer = new Date(2026, 6, 15);
    expect(getPrimaryQuestTheme(['first-visit', 'puzzle'], summer)).toBeNull();
    expect(getPrimaryQuestTheme(['city-event', 'mystic'], summer)?.id).toBe('legends');
    expect(getQuestThemeDefinitions().filter((theme) => !theme.secondary).map((theme) => theme.id))
      .toEqual(['halloween', 'christmas', 'first-visit', 'for-locals', 'city-event']);
  });

  it('resolves theme labels through i18n', () => {
    expect(['first-visit', 'for-locals', 'city-event', 'puzzle'].map((id) => getQuestThemeById(id)!.label))
      .toEqual(['Впервые в городе', 'Для местных', 'События города', 'С загадками']);
    expect(halloween.label).toBe('Хэллоуин');
    expect(legends.label).toBe('Легенды и призраки');
    expect(getQuestThemeById('nope')).toBeNull();
  });
});
