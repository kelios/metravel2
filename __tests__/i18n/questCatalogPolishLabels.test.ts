// #3607: польские подписи каталога квестов. Доступное имя поиска говорило «działki»
// (земельный участок), часть стран стояла в родительном падеже («Austrii», «Albanii»),
// а тумблер страны склеивался из глагола и «grupa <страна>» без согласования.
import { questsGenerated1 } from '@/i18n/locales/pl/generated/quests_01';
import { questsGenerated2 } from '@/i18n/locales/pl/generated/quests_02';

const pl: Record<string, string> = { ...questsGenerated1, ...questsGenerated2 };

describe('польские подписи каталога квестов (#3607)', () => {
  it('доступное имя поиска совпадает по смыслу с видимой подсказкой', () => {
    expect(pl['screens.tabs.QuestsContentPanel.poisk_kvestov_po_nazvaniyu_gorodu_ili_syuzhe_8ff547ba'])
      .toBe('Szukaj questów według tytułu, miasta lub tematu');
    expect(pl['screens.tabs.QuestsContentPanel.poisk_po_nazvaniyu_gorodu_ili_syuzhetu_cb3eef48'])
      .toBe('Szukaj według tytułu, miasta lub tematu');
  });

  it('названия стран — в именительном падеже', () => {
    const countries = Object.entries(pl).filter(([key]) => key.startsWith('screens.tabs.QuestsScreen.country.'));
    expect(countries.length).toBeGreaterThan(40);
    expect(pl['screens.tabs.QuestsScreen.country.AT']).toBe('Austria');
    expect(pl['screens.tabs.QuestsScreen.country.AL']).toBe('Albania');
    expect(pl['screens.tabs.QuestsScreen.country.AU']).toBe('Australia');
    // Родительный падеж на -ii у названий на -ia: такой строки в списке стран быть не должно.
    expect(countries.filter(([, name]) => /ii$/.test(name))).toEqual([]);
  });

  it('тумблер страны — естественная фраза, без «grupa»', () => {
    expect(pl['screens.tabs.QuestsSidebar.showCountryQuests']).toBe('Pokaż questy: {{value1}}, {{value2}}');
    expect(pl['screens.tabs.QuestsSidebar.hideCountryQuests']).toBe('Ukryj questy: {{value1}}, {{value2}}');
    expect(Object.values(pl).some((value) => /\bgrupa\b/.test(value) && value.includes('{{'))).toBe(false);
  });
});
