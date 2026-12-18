import { queueAnalyticsEvent, sendAnalyticsEvent } from '@/utils/analytics';
import { isAnalyticsSessionLanding } from '@/utils/analyticsSessionLanding';
import {
  GROWTH_FUNNEL_EVENTS,
  trackArticleAnswerImpression,
  trackAiPickClicked,
  trackAiPickImpression,
  trackAppDownloadClicked,
  trackAuthGateSucceeded,
  trackAuthGateViewed,
  trackLoginSucceeded,
  trackPeerBadgePromptClicked,
  trackPeerBadgePromptImpression,
  trackFavoriteIntentGuest,
  trackArticleEditorAutosaveSucceeded,
  trackContentCreateCtaClicked,
  trackContentCreateCtaImpression,
  trackContentScrollDepth,
  trackContextualNextStepClicked,
  trackQuestCardClicked,
  trackRegisterCtaImpression,
  trackRelatedLinksClicked,
  trackRelatedLinksImpression,
  trackRegisterCtaClicked,
  trackRegistrationFailed,
  trackRegistrationSucceeded,
  trackRegistrationViewed,
  trackRouteCreateDraftSaved,
  trackRouteCreateStarted,
  trackRouteCreatePublishAttempted,
  trackRouteCreatePublishBlocked,
  trackRouteCreatePublishSucceeded,
} from '@/utils/growthFunnelAnalytics';

jest.mock('@/utils/analytics', () => ({
  queueAnalyticsEvent: jest.fn(),
  sendAnalyticsEvent: jest.fn(),
}));
jest.mock('@/utils/analyticsSessionLanding', () => ({ isAnalyticsSessionLanding: jest.fn() }));

const mockedQueueAnalyticsEvent = queueAnalyticsEvent as jest.MockedFunction<
  typeof queueAnalyticsEvent
>;
const mockedSendAnalyticsEvent = sendAnalyticsEvent as jest.MockedFunction<
  typeof sendAnalyticsEvent
>;

describe('growthFunnelAnalytics', () => {
  beforeEach(() => {
    mockedQueueAnalyticsEvent.mockClear();
    mockedSendAnalyticsEvent.mockClear();
  });

  it('bounds an optional contribution variant without changing existing create-click payloads', () => {
    trackContentCreateCtaClicked({ contentType: 'route', source: 'home', action: 'learn_more', variant: 'author-home' });
    expect(mockedQueueAnalyticsEvent).toHaveBeenLastCalledWith('content_create_cta_click', {
      content_type: 'route', source: 'home', action: 'learn_more', variant: 'author-home',
    });
    trackContentCreateCtaClicked({ contentType: 'route', variant: { private: 'not an event value' } });
    expect(mockedQueueAnalyticsEvent).toHaveBeenLastCalledWith('content_create_cta_click', { content_type: 'route' });
  });

  it('queues a peer prompt impression with only the bounded travel id', () => {
    trackPeerBadgePromptImpression({ travelId: 42 });
    expect(mockedQueueAnalyticsEvent).toHaveBeenCalledWith('peer_badge_prompt_impression', {
      travel_id: '42',
    });
    expect(mockedSendAnalyticsEvent).not.toHaveBeenCalled();
  });

  it('sends the peer prompt click immediately before navigation can interrupt an idle queue', () => {
    trackPeerBadgePromptClicked({ travelId: ' 42 ' });
    expect(mockedSendAnalyticsEvent).toHaveBeenCalledWith('peer_badge_prompt_click', { travel_id: '42' });
    expect(mockedQueueAnalyticsEvent).not.toHaveBeenCalled();
  });

  it('drops invalid peer prompt ids and bounds scalar event values', () => {
    trackPeerBadgePromptClicked({ travelId: { name: 'private content' } });
    expect(mockedSendAnalyticsEvent).toHaveBeenLastCalledWith('peer_badge_prompt_click', {});
    trackPeerBadgePromptImpression({ travelId: 'x'.repeat(180) });
    expect(mockedQueueAnalyticsEvent).toHaveBeenLastCalledWith('peer_badge_prompt_impression', {
      travel_id: 'x'.repeat(120),
    });
  });

  it('keeps the source article id distinct from the newly created travel across the funnel', () => {
    trackContentCreateCtaImpression({
      contentType: 'route', source: 'travel_article', sourceTravelId: 42,
      authState: 'guest', intent: 'share-trip',
    });
    trackContentCreateCtaClicked({
      contentType: 'route', source: 'travel_article', sourceTravelId: 42,
      authState: 'guest', intent: 'share-trip', action: 'register',
    });
    trackRouteCreateStarted({ source: 'travel_article_cta', sourceTravelId: 42, travelId: 999, step: 1 });
    expect(mockedQueueAnalyticsEvent).toHaveBeenNthCalledWith(1, 'content_create_cta_impression', {
      content_type: 'route', source: 'travel_article', source_travel_id: '42',
      auth_state: 'guest', intent: 'share-trip',
    });
    expect(mockedQueueAnalyticsEvent).toHaveBeenNthCalledWith(2, 'content_create_cta_click', {
      content_type: 'route', source: 'travel_article', source_travel_id: '42',
      auth_state: 'guest', intent: 'share-trip', action: 'register',
    });
    expect(mockedQueueAnalyticsEvent).toHaveBeenNthCalledWith(3, 'route_create_started', {
      content_type: 'route', mode: 'full', source: 'travel_article_cta', source_travel_id: '42', travel_id: '999', step: 1,
    });
  });

  it('labels route creation events with the note or full editor mode (#2666)', () => {
    trackRouteCreateStarted({ mode: 'note', source: 'travel_new', step: 1 });
    trackRouteCreatePublishAttempted({ mode: 'note', travelId: 7, step: 2, isNew: false, missingFieldsCount: 0 });
    trackRouteCreatePublishSucceeded({ mode: 'note', travelId: 7, step: 2 });
    trackRouteCreatePublishAttempted({ travelId: 8, step: 6 });

    const routeEvents = new Set(['route_create_started', 'route_create_publish_attempt', 'travel_publish']);
    expect(mockedQueueAnalyticsEvent.mock.calls
      .filter(([event]) => routeEvents.has(event))
      .map(([event, params]) => [event, (params as { mode?: string }).mode]))
      .toEqual([
        ['route_create_started', 'note'],
        ['route_create_publish_attempt', 'note'],
        ['travel_publish', 'note'],
        ['route_create_publish_attempt', 'full'],
      ]);
  });

  it('tracks registration views with safe funnel dimensions', () => {
    trackRegistrationViewed({
      source: 'registration',
      intent: 'create-travel',
      redirect: '/travel/new?token=secret',
    });

    expect(mockedQueueAnalyticsEvent).toHaveBeenCalledWith(
      GROWTH_FUNNEL_EVENTS.registrationView,
      {
        source: 'registration',
        intent: 'create-travel',
        redirect: '/travel/new',
      },
    );
  });

  it('keeps activation goal ids aligned with the Metrika task contract', () => {
    expect([
      GROWTH_FUNNEL_EVENTS.registrationSuccess,
      'login_success',
      'quest_start',
      'quest_point_done',
      'quest_finish',
      'favorite_add',
      GROWTH_FUNNEL_EVENTS.favoriteIntentGuest,
      GROWTH_FUNNEL_EVENTS.routeCreatePublishSuccess,
      'cta_register_click',
    ]).toEqual([
      'registration_complete',
      'login_success',
      'quest_start',
      'quest_point_done',
      'quest_finish',
      'favorite_add',
      'favorite_intent_guest',
      'travel_publish',
      'cta_register_click',
    ]);
  });

  it('sends the unified app download goal id from every install surface and store', () => {
    trackAppDownloadClicked({ source: 'home_promo', platform: 'android' });
    trackAppDownloadClicked({ source: 'install_bar', platform: 'ios' });
    trackAppDownloadClicked({ source: 'app_page', platform: 'ios' });
    trackAppDownloadClicked({ source: 'about_page', platform: 'android' });

    expect(GROWTH_FUNNEL_EVENTS.appDownloadClick).toBe('app_download_click');
    expect(mockedSendAnalyticsEvent.mock.calls).toEqual([
      ['app_download_click', { source: 'home_promo', platform: 'android' }],
      ['app_download_click', { source: 'install_bar', platform: 'ios' }],
      ['app_download_click', { source: 'app_page', platform: 'ios' }],
      ['app_download_click', { source: 'about_page', platform: 'android' }],
    ]);
    // Конверсионный клик уводит в витрину — очередь requestIdleCallback его теряет.
    expect(mockedQueueAnalyticsEvent).not.toHaveBeenCalled();
  });

  it('tracks unified register CTA clicks with the contract goal id', () => {
    trackRegisterCtaClicked({ source: 'login_form', intent: 'quest', authState: 'guest' });

    expect(mockedQueueAnalyticsEvent).toHaveBeenCalledWith(
      GROWTH_FUNNEL_EVENTS.registerCtaClick,
      {
        source: 'login_form',
        intent: 'quest',
        auth_state: 'guest',
      },
    );
    expect(GROWTH_FUNNEL_EVENTS.registerCtaClick).toBe('cta_register_click');
  });

  it('falls back to unknown source and drops empty register CTA params', () => {
    trackRegisterCtaClicked();

    expect(mockedQueueAnalyticsEvent).toHaveBeenCalledWith(
      GROWTH_FUNNEL_EVENTS.registerCtaClick,
      { source: 'unknown' },
    );
  });

  it('tracks CTA visibility separately from clicks', () => {
    trackRegisterCtaImpression({ source: 'travel_article', intent: 'favorite', authState: 'guest' });

    expect(mockedQueueAnalyticsEvent).toHaveBeenCalledWith('register_cta_impression', {
      source: 'travel_article',
      intent: 'favorite',
      auth_state: 'guest',
    });
  });

  it('tracks contextual continuation, quest discovery, and scroll depth', () => {
    trackContextualNextStepClicked({
      source: 'article_detail_intro',
      contentType: 'article',
      contentId: 42,
      action: 'quests',
    });
    trackQuestCardClicked({ source: 'travel_detail', questId: 19, cityId: 3, contextId: 42 });
    trackContentScrollDepth({
      source: 'travel_detail',
      contentType: 'travel',
      contentId: 42,
      depth: 50,
    });

    expect(mockedQueueAnalyticsEvent).toHaveBeenNthCalledWith(1, 'contextual_next_step_click', {
      source: 'article_detail_intro',
      content_type: 'article',
      content_id: '42',
      action: 'quests',
    });
    expect(mockedQueueAnalyticsEvent).toHaveBeenNthCalledWith(2, 'quest_card_click', {
      source: 'travel_detail',
      quest_id: '19',
      city_id: '3',
      context_id: '42',
    });
    expect(mockedQueueAnalyticsEvent).toHaveBeenNthCalledWith(3, 'content_scroll_depth', {
      source: 'travel_detail',
      content_type: 'travel',
      content_id: '42',
      depth_pct: 50,
    });
  });

  it('emits contract registration and publish goal ids', () => {
    trackRegistrationSucceeded({ source: 'registration', method: 'email' });
    trackRouteCreatePublishSucceeded({
      travelId: '42',
      step: 6,
      checklistCompletedCount: 5,
      checklistTotalCount: 5,
    });

    expect(mockedQueueAnalyticsEvent).toHaveBeenNthCalledWith(
      1,
      'registration_complete',
      {
        source: 'registration',
        method: 'email',
      },
    );
    expect(mockedQueueAnalyticsEvent).toHaveBeenNthCalledWith(
      2,
      'travel_publish',
      {
        content_type: 'route', mode: 'full',
        travel_id: '42',
        step: 6,
        checklist_completed_count: 5,
        checklist_total_count: 5,
      },
    );
  });

  it.each(['validation', 'email_exists', 'network', 'throttled', 'server'] as const)(
    'preserves the registration category alongside %s', code => {
      trackRegistrationFailed({ method: 'email', reason: 'api', code, redirect: '/quests/21/test?email=guest@example.com' });
      expect(mockedQueueAnalyticsEvent).toHaveBeenCalledWith('registration_error', {
        method: 'email', source: 'registration', redirect: '/quests/21/test', error_type: 'api', reason: code,
      });
    },
  );

  it('keeps mailbox addresses out of registration dimensions supplied through route params', () => {
    trackRegistrationFailed({
      intent: 'guest@example.com', redirect: '/quests/21/guest%40example.com',
      method: 'email', reason: 'api', code: 'validation',
    });
    expect(mockedQueueAnalyticsEvent).toHaveBeenCalledWith('registration_error', {
      method: 'email', source: 'registration', error_type: 'api', reason: 'validation',
    });
  });

  it('omits unsafe or empty registration values', () => {
    trackRegistrationFailed({
      source: '',
      intent: undefined,
      redirect: 'https://example.com/reset?token=secret',
      method: 'email',
      reason: 'api',
      code: 'guest@example.com' as never,
    });

    expect(mockedQueueAnalyticsEvent).toHaveBeenCalledWith(
      GROWTH_FUNNEL_EVENTS.registrationError,
      {
        source: 'registration',
        method: 'email',
        error_type: 'api',
        reason: 'server',
      },
    );
  });

  it('passes the wizard mode of a create entry and drops anything but note/full (#2829)', () => {
    trackContentCreateCtaClicked({ contentType: 'route', source: 'travel_article', mode: 'note' });
    trackContentCreateCtaClicked({ contentType: 'route', source: 'search_toolbar', mode: 'full' });
    trackContentCreateCtaClicked({ contentType: 'route', source: 'home', mode: 'draft' as never });

    const calls = mockedQueueAnalyticsEvent.mock.calls
      .filter(([event]) => event === GROWTH_FUNNEL_EVENTS.contentCreateCtaClick)
      .map(([, params]) => (params as Record<string, unknown>).mode);
    expect(calls).toEqual(['note', 'full', undefined]);
  });

  it('tracks content creation CTA clicks as a normalized funnel step', () => {
    trackContentCreateCtaClicked({
      contentType: 'route',
      source: 'contribution_banner_articles',
      authState: 'guest',
      intent: 'add-place',
      action: 'register',
    });

    expect(mockedQueueAnalyticsEvent).toHaveBeenCalledWith(
      GROWTH_FUNNEL_EVENTS.contentCreateCtaClick,
      {
        content_type: 'route',
        source: 'contribution_banner_articles',
        auth_state: 'guest',
        intent: 'add-place',
        action: 'register',
      },
    );
  });

  it('tracks guest favorite intent before auth wall without leaking query params', () => {
    trackFavoriteIntentGuest({
      itemType: 'article',
      itemId: 7,
      source: 'article_detail',
      url: '/article/test?token=secret',
    });

    expect(mockedQueueAnalyticsEvent).toHaveBeenCalledWith(
      GROWTH_FUNNEL_EVENTS.favoriteIntentGuest,
      {
        item_type: 'article',
        item_id: '7',
        source: 'article_detail',
        url: '/article/test',
        auth_state: 'guest',
      },
    );
  });

  it('tracks route draft completeness without text content', () => {
    trackRouteCreateDraftSaved({
      travelId: '42',
      step: 6,
      fieldsCompletedCount: 4,
      hasName: true,
      hasDescription: false,
      hasCountries: true,
      hasRoute: true,
      hasPhotos: true,
    });

    expect(mockedQueueAnalyticsEvent).toHaveBeenCalledWith(
      GROWTH_FUNNEL_EVENTS.routeCreateDraftSaved,
      {
        content_type: 'route', mode: 'full',
        travel_id: '42',
        step: 6,
        fields_completed_count: 4,
        has_name: true,
        has_description: false,
        has_countries: true,
        has_route: true,
        has_photos: true,
      },
    );
  });

  it('tracks publish blockers with field keys only', () => {
    trackRouteCreatePublishBlocked({
      travelId: '42',
      step: 6,
      missingFieldsCount: 2,
      firstMissingField: 'categories',
    });

    expect(mockedQueueAnalyticsEvent).toHaveBeenCalledWith(
      GROWTH_FUNNEL_EVENTS.routeCreatePublishBlocked,
      {
        content_type: 'route', mode: 'full',
        travel_id: '42',
        step: 6,
        missing_fields_count: 2,
        first_missing_field: 'categories',
      },
    );
  });

  it('tracks article autosave metadata without article body', () => {
    trackArticleEditorAutosaveSucceeded({
      source: 'article_editor_web',
      travelId: '42',
      variant: 'compact',
      contentLength: 1280,
    });

    expect(mockedQueueAnalyticsEvent).toHaveBeenCalledWith(
      GROWTH_FUNNEL_EVENTS.articleEditorAutosaveSuccess,
      {
        content_type: 'article',
        source: 'article_editor_web',
        travel_id: '42',
        variant: 'compact',
        content_length: 1280,
      },
    );
  });

  it('keeps login and auth-gate goals distinct, with the intent as the gate source (#2908)', () => {
    trackLoginSucceeded({ method: 'google', intent: ['build-pdf'] });
    trackLoginSucceeded({ method: 'email' });
    trackAuthGateSucceeded({ flow: 'registration', method: 'apple', intent: 'share-trip' });
    trackAuthGateSucceeded({ flow: 'login', method: 'email', intent: '' });
    trackAuthGateSucceeded({ flow: 'login', method: 'email' });
    trackAuthGateViewed({ intent: [' share-trip '] });
    trackAuthGateViewed({});

    expect(mockedSendAnalyticsEvent.mock.calls).toEqual([
      ['login_success', { method: 'google', intent: 'build-pdf' }],
      ['login_success', { method: 'email', intent: '' }],
      ['AuthSuccess', { source: 'share-trip', intent: 'share-trip', flow: 'registration', method: 'apple' }],
      ['AuthViewed', { source: 'share-trip', intent: 'share-trip' }],
    ]);
  });

  it('measures the article "read next" blocks: impression queued, click sent at once (#3505)', () => {
    trackRelatedLinksImpression({ travelId: 816, items: 3 });
    trackRelatedLinksClicked({ travelId: 816, position: 2, targetPath: '/travels/torun?x=1#a' });
    trackAiPickImpression({ block: 'similar_quest', items: 4, sourceType: 'quest', sourceId: 'q-7' });
    trackAiPickClicked({ block: 'assistant', targetType: 'travel', targetId: 12 });

    expect(mockedQueueAnalyticsEvent.mock.calls).toEqual([
      ['related_links_impression', { travel_id: '816', items: 3 }],
      ['AiPick_Impression', { block: 'similar_quest', items: 4, quest_id: 'q-7' }],
    ]);
    expect(mockedSendAnalyticsEvent.mock.calls).toEqual([
      ['related_links_click', { travel_id: '816', position: 2, target_path: '/travels/torun' }],
      ['AiPick_Click', { block: 'assistant', type: 'travel', id: 12 }],
    ]);
  });

  it('queues the article answer impression with a numeric travel id and the landing flag (#4223)', async () => {
    const landing = isAnalyticsSessionLanding as jest.MockedFunction<typeof isAnalyticsSessionLanding>;
    landing.mockReturnValueOnce(true).mockReturnValueOnce(false).mockReturnValueOnce(undefined);

    await trackArticleAnswerImpression({ travelId: 816 });
    await trackArticleAnswerImpression({ travelId: 817 });
    await trackArticleAnswerImpression({ travelId: 818 });

    expect(mockedQueueAnalyticsEvent.mock.calls).toEqual([
      ['article_answer_impression', { travel_id: 816, landing: true }],
      ['article_answer_impression', { travel_id: 817, landing: false }],
      // Без согласия признака нет, а само событие не уйдёт дальше analytics.ts.
      ['article_answer_impression', { travel_id: 818 }],
    ]);
    expect(GROWTH_FUNNEL_EVENTS.articleAnswerImpression).toBe('article_answer_impression');
    expect(mockedSendAnalyticsEvent).not.toHaveBeenCalled();
  });

  it('still queues the answer impression when the landing chunk fails to load (#4223)', async () => {
    jest.resetModules();
    jest.doMock('@/utils/analyticsSessionLanding', () => {
      throw new Error('ChunkLoadError');
    });
    try {
      const queue: jest.Mock = require('@/utils/analytics').queueAnalyticsEvent;
      const { trackArticleAnswerImpression: track } = require('@/utils/growthFunnelAnalytics');

      await track({ travelId: 816 });

      expect(queue.mock.calls).toEqual([['article_answer_impression', { travel_id: 816 }]]);
    } finally {
      jest.dontMock('@/utils/analyticsSessionLanding');
    }
  });
});
