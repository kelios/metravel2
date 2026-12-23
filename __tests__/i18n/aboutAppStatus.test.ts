import { SUPPORTED_LOCALES, type SupportedLocale } from '@/i18n/config';
import { resources } from '@/i18n/resources';

const OFFLINE_MARKERS: Record<SupportedLocale, RegExp> = {
  ru: /офлайн/i,
  be: /афлайн/i,
  uk: /офлайн/i,
  pl: /offline/i,
  en: /offline/i,
};

const OFFLINE_SCOPE_MARKERS: Record<SupportedLocale, RegExp> = {
  ru: /выбран.*маршрут.*стать.*квест.*област.*карт/i,
  be: /выбран.*маршрут.*артыкул.*квэст.*вобласц.*карт/i,
  uk: /вибран.*маршрут.*статт.*квест.*област.*карт/i,
  pl: /wybran.*tras.*artyku.*quest.*obszar.*map/i,
  en: /selected.*route.*article.*quest.*map area/i,
};

describe('/about app and offline status copy (#1611, #2655)', () => {
  it.each(SUPPORTED_LOCALES)('%s lists the iPhone and Android apps as current, not in the roadmap', (locale) => {
    const copy = resources[locale].homeStatic;

    expect(copy['about.features.current.apps']).toMatch(/iPhone/);
    expect(copy['about.features.current.apps']).toMatch(/Android/);
    expect(copy['about.features.current.apps']).toMatch(/App Store/);
    expect(copy['about.features.current.apps']).toMatch(/Google Play/);
    expect(copy['about.features.current.offline']).toMatch(OFFLINE_MARKERS[locale]);
    expect(copy['about.features.current.offline']).toMatch(OFFLINE_SCOPE_MARKERS[locale]);
    expect('about.features.current.android' in copy).toBe(false);
    expect('about.features.roadmap.ios' in copy).toBe(false);
    expect('about.features.roadmap.mobile' in copy).toBe(false);
    expect('about.features.roadmap.offline' in copy).toBe(false);
    expect('about.features.roadmap.planner' in copy).toBe(false);
    expect(copy['about.features.current.planner']).toBeTruthy();
  });
});


describe('/about natural English and Polish public copy (#4631)', () => {
  const categoryCta = 'components.about.CategoriesShowcase.smotret_8159b3d6';
  const dm = 'components.about.AboutIntroCard.hotite_v_instagram_napishite_v_direkt_metrav_2250a3fe';
  const museum = 'about.category.museums.description';
  const stats = 'components.about.StatsBanner.marshrutov_ot_puteshestvennikov_7b635034';
  it('distinguishes browsing collections from actual YouTube videos', () => {
    expect(resources.en.home[categoryCta]).toBe('Explore collection');
    expect(resources.pl.home[categoryCta]).toBe('Zobacz zestawienie');
    const categoryCopy = 'components.about.CategoriesShowcase.desyatki_realnyh_puteshestviy_ot_tihih_ozer__f87ec9ab';
    expect(resources.en.home[categoryCopy]).toBe('Dozens of real trips, from quiet lakes to city walks. Open a category card to explore its routes.');
    expect(resources.pl.home[categoryCopy]).toBe('Dziesiątki prawdziwych wypraw — od spokojnych jezior po spacery po mieście. Otwórz kartę kategorii, aby zobaczyć jej trasy.');
    expect(resources.en.home['components.about.VideoCard.smotret_instruktsiyu_na_youtube_c3930b0b']).toMatch(/Watch.*YouTube/);
    expect(resources.pl.home['components.about.VideoCard.smotret_instruktsiyu_na_youtube_c3930b0b']).toMatch(/Obejrzyj.*YouTube/);
    expect(resources.ru.home[categoryCta]).toBe('Смотреть');
  });
  it('preserves the meaning and contact handle with natural labels', () => {
    expect(resources.en.home[dm]).toMatch(/direct message at @metravelby/);
    expect(resources.pl.home[dm]).toMatch(/prywatną wiadomość.*@metravelby/);
    expect(resources.en.homeStatic[museum]).toContain('open-air museums');
    expect(resources.pl.homeStatic[museum]).toContain('zabytkowe dwory');
    expect(`${resources.pl.homeStatic['about.stats.hundreds']} ${resources.pl.homeStatic[stats]}`).toBe('Setki tras od podróżników');
    expect(resources.pl.homeStatic['about.stats.free']).toBe('Za darmo');
  });
});
