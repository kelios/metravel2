import type React from 'react';
import type { Root } from 'react-dom/client';

let act: typeof import('react').act;
let createElement: typeof import('react').createElement;
let createRoot: typeof import('react-dom/client').createRoot;
let Platform: typeof import('react-native').Platform;
let Text: typeof import('react-native').Text;
let RadioPressable: typeof import('@/components/ui/RadioPressable').default;
let ThemeOptionGroup: typeof import('@/components/layout/ThemeOptionGroup').default;
let ThemeSection: typeof import('@/components/settings/ThemeSection').default;
let PrivacySettingsMatrix: typeof import('@/components/settings/PrivacySettingsMatrix').default;
let LanguageSection: typeof import('@/components/settings/LanguageSection').default;
let ProfileSection: typeof import('@/components/settings/ProfileSection').default;
const mockAudience = jest.fn();
const mockLocale = jest.fn(async () => {});
const mockSystemLocale = jest.fn(async () => {});
let createSettingsStyles: typeof import('@/components/screens/settings/settings.styles').createSettingsStyles;
let getThemedColors: typeof import('@/constants/designSystem').getThemedColors;
const mockPressableProps = jest.fn();

beforeAll(() => {
  // Load real RNW into a fresh registry; setup.ts otherwise caches native mocks.
  jest.resetModules();
  jest.doMock('react-native', () => {
    const actual = jest.requireActual('react-native-web');
    const React = require('react');
    const CapturedPressable = React.forwardRef((props: Record<string, unknown>, ref: unknown) => {
      mockPressableProps(props);
      return React.createElement(actual.Pressable, { ...props, ref });
    });
    return { ...actual, Pressable: CapturedPressable };
  });
  jest.doMock('@expo/vector-icons/Feather', () => ({ __esModule: true, default: () => null }));
  jest.doMock('@/hooks/useTheme', () => ({ useThemedColors: () => require('@/constants/designSystem').getThemedColors(false) }));
  jest.doMock('@/i18n', () => ({ translate: (key: string) => key }));
  jest.doMock('@/hooks/usePrivacySettings', () => ({ usePrivacySettings: () => ({
    settings: { trips:'only_me', routes:'followers', social:'registered', achievements:'all', visited_places:'all' },
    isLoading:false,isError:false,isSaving:false,setAudience:mockAudience,refetch:jest.fn(),
  }) }));
  jest.doMock('@/i18n/LocaleProvider', () => ({ useLocale: () => ({
    locale:'ru', preference:{mode:'explicit',locale:'ru'}, supportedLocales:['ru','be','uk','pl','en'],
    setLocale:mockLocale,useSystemLocale:mockSystemLocale,
  }) }));
  ({ act, createElement } = require('react'));
  ({ createRoot } = require('react-dom/client'));
  ({ Platform, Text } = require('react-native'));
  RadioPressable = require('@/components/ui/RadioPressable').default;
  ThemeOptionGroup = require('@/components/layout/ThemeOptionGroup').default;
  ThemeSection = require('@/components/settings/ThemeSection').default;
  PrivacySettingsMatrix = require('@/components/settings/PrivacySettingsMatrix').default;
  LanguageSection = require('@/components/settings/LanguageSection').default;
  ProfileSection = require('@/components/settings/ProfileSection').default;
  ({ createSettingsStyles } = require('@/components/screens/settings/settings.styles'));
  ({ getThemedColors } = require('@/constants/designSystem'));
});

describe('radio activation in real React Native Web DOM', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
  });

  const render = async (element: React.ReactElement) => {
    await act(async () => root.render(element));
    return container.querySelector<HTMLElement>('[role="radio"]')!;
  };
  const key = async (node: HTMLElement, value: string, type: 'keydown' | 'keyup' = 'keydown', repeat = false) => {
    const event = new KeyboardEvent(type, { key: value, bubbles: true, cancelable: true, repeat });
    await act(async () => { node.dispatchEvent(event); });
    return event;
  };

  it.each([' ', 'Spacebar'])('selects a focused radio once with %j and prevents scrolling', async value => {
    const onSelect = jest.fn();
    const radio = await render(createElement(RadioPressable, { onSelect, accessibilityState: { checked: false } }));
    radio.focus();
    expect((await key(radio, value)).defaultPrevented).toBe(true);
    expect((await key(radio, value, 'keydown', true)).defaultPrevented).toBe(true);
    await key(radio, value, 'keyup');
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(radio.getAttribute('aria-checked')).toBe('false');
  });

  it('leaves Enter to RNW and preserves pointer activation', async () => {
    const onSelect = jest.fn();
    const radio = await render(createElement(RadioPressable, { onSelect }));
    radio.focus();
    await key(radio, 'Enter');
    await key(radio, 'Enter', 'keyup');
    expect(onSelect).toHaveBeenCalledTimes(1);
    await act(async () => radio.click());
    expect(onSelect).toHaveBeenCalledTimes(2);
  });

  it('ignores unfocused, disabled and bubbled Space', async () => {
    const onSelect = jest.fn();
    let radio = await render(createElement(RadioPressable, { onSelect }, createElement(Text, { testID: 'nested' }, 'Label')));
    expect((await key(radio, ' ')).defaultPrevented).toBe(false);
    radio.focus();
    expect((await key(container.querySelector<HTMLElement>('[data-testid="nested"]')!, ' ')).defaultPrevented).toBe(false);
    expect(onSelect).not.toHaveBeenCalled();
    radio = await render(createElement(RadioPressable, { onSelect, disabled: true }));
    radio.focus();
    await key(radio, ' ');
    await act(async () => radio.click());
    expect(onSelect).not.toHaveBeenCalled();
  });

  it.each(['ios', 'android'] as const)('delegates native %s activation to Pressable without a web key handler', async platform => {
    const originalPlatform = Platform.OS;
    const onSelect = jest.fn();
    try {
      Platform.OS = platform;
      mockPressableProps.mockClear();
      await render(createElement(RadioPressable, { onSelect, accessibilityState: { checked: true } }));
      const pressableProps = mockPressableProps.mock.calls.at(-1)![0];
      expect(pressableProps.onKeyDown).toBeUndefined();
      expect(pressableProps.accessibilityRole).toBe('radio');
      expect(pressableProps.accessibilityState).toEqual({ checked: true });
      await act(async () => { pressableProps.onPress(); });
      expect(onSelect).toHaveBeenCalledTimes(1);
    } finally {
      Platform.OS = originalPlatform;
    }
  });

  it.each(['menu', 'settings'] as const)('uses the shared Space selection in %s theme options', async location => {
    const onChange = jest.fn();
    const options = [{ value: 'easter', label: 'Easter', description: 'Spring celebration', renderIcon: () => null }];
    const colors = getThemedColors(false);
    const element = location === 'menu'
      ? createElement(ThemeOptionGroup, { options, value: 'auto', onChange, testID: 'themes', getAccessibilityLabel: option => option.label })
      : createElement(ThemeSection, { styles: createSettingsStyles(colors), colors, theme: 'auto', setTheme: onChange, themeOptions: options });
    const radio = await render(element);
    expect(radio.getAttribute('aria-checked')).toBe('false');
    radio.focus();
    await key(radio, ' ');
    await key(radio, ' ', 'keyup');
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith('easter');
  });

  const groups = () => Array.from(container.querySelectorAll<HTMLElement>('[role="radiogroup"]'));
  const radios = (group: HTMLElement) => Array.from(group.querySelectorAll<HTMLElement>('[role="radio"]'));
  const assertRoving = (group: HTMLElement) => {
    const items = radios(group);
    expect(items.filter(el => el.getAttribute('aria-checked') === 'true')).toHaveLength(1);
    expect(items.filter(el => el.tabIndex === 0)).toHaveLength(1);
    expect(items.every(el => ['true','false'].includes(el.getAttribute('aria-checked') ?? ''))).toBe(true);
    expect(items.find(el => el.tabIndex === 0)?.getAttribute('aria-checked')).toBe('true');
  };

  it('privacy groups expose checked and one tab stop; mere focus never saves, arrows and Space do (#4465)', async () => {
    mockAudience.mockClear();
    await render(createElement(PrivacySettingsMatrix));
    expect(groups()).toHaveLength(5);
    groups().forEach(assertRoving);
    const first = radios(groups()[0]);
    first[3].focus();
    expect(mockAudience).not.toHaveBeenCalled();
    await key(first[3], 'ArrowRight');
    expect(document.activeElement).toBe(first[0]);
    expect(mockAudience).toHaveBeenCalledTimes(1);
    expect(mockAudience).toHaveBeenLastCalledWith('trips','all');
    await key(first[0], ' ');
    expect(mockAudience).toHaveBeenCalledTimes(2);
  });

  it('settings language and theme each expose one checked tab stop, and keyboard changes deliberately (#4465)', async () => {
    const colors=getThemedColors(false), styles=createSettingsStyles(colors);
    mockLocale.mockClear();mockSystemLocale.mockClear();
    await render(createElement(LanguageSection,{colors,styles}));
    assertRoving(groups()[0]);
    const options=radios(groups()[0]);
    options[1].focus();
    expect(mockLocale).not.toHaveBeenCalled();
    await key(options[1],'ArrowRight');
    expect(mockLocale).toHaveBeenCalledWith('be');
    const change=jest.fn();
    const themeOptions=[{value:'light',label:'Light',description:'',renderIcon:()=>null},{value:'dark',label:'Dark',description:'',renderIcon:()=>null}];
    await render(createElement(ThemeSection,{colors,styles,theme:'light',setTheme:change,themeOptions}));
    assertRoving(groups()[0]);
    const themeItems=radios(groups()[0]);
    themeItems[0].focus();
    expect(change).not.toHaveBeenCalled();
    await key(themeItems[0],'ArrowRight');
    expect(change).toHaveBeenCalledWith('dark');
  });

  it('social inputs have distinct accessible labels and messenger has checked/roving focus (#4463/#4465)', async () => {
    const colors=getThemedColors(false), styles=createSettingsStyles(colors),change=jest.fn();
    const profileProps = {
      colors,styles,isWeb:true,profile:null,profileLoading:false,firstName:'',lastName:'',
      youtube:'',instagram:'',twitter:'',vk:'',telegramUsername:'',
      derivedDisplayName:'Synthetic',preferredMessenger:'telegram',messengerOptions:[
        {value:'telegram',label:'Telegram'},{value:'whatsapp',label:'WhatsApp'},{value:'other',label:'Other'}
      ],
      changePreferredMessenger:change,
      emailNotifyComments:false,emailNotifyMessages:false,
    } as unknown as Parameters<typeof ProfileSection>[0];
    await render(createElement(ProfileSection,profileProps));
    const networks=['youtube_29434c67','instagram_d26e2d37','twitter_8c8cc55b','vk_97b4803e'];
    networks.forEach(label=>expect(container.querySelectorAll(`input[aria-label="profile:components.settings.ProfileSection.${label}"]`)).toHaveLength(1));
    expect(groups()).toHaveLength(1);
    assertRoving(groups()[0]);
    const items=radios(groups()[0]);
    items[0].focus();
    expect(change).not.toHaveBeenCalled();
    await key(items[0],'ArrowRight');
    expect(change).toHaveBeenCalledWith('whatsapp');
  });


  it('email notification switches have distinct names independent of checked state (#4496)', async () => {
    const colors=getThemedColors(false),styles=createSettingsStyles(colors),changeComments=jest.fn(),changeMessages=jest.fn();
    const props = { colors,styles,isWeb:true,profile:null,firstName:'',lastName:'',youtube:'',instagram:'',twitter:'',vk:'',
      telegramUsername:'',messengerOptions:[],emailNotifyComments:false,emailNotifyMessages:true,
      handleEmailNotifyCommentsChange:changeComments,handleEmailNotifyMessagesChange:changeMessages,
    } as unknown as Parameters<typeof ProfileSection>[0];
    await render(createElement(ProfileSection,props));
    const switches=Array.from(container.querySelectorAll<HTMLElement>('[role="switch"]'));
    expect(switches).toHaveLength(2);
    expect(switches[0].getAttribute('aria-label')).toContain('kommentariyah');
    expect(switches[1].getAttribute('aria-label')).toContain('soobscheniy');
    expect(switches.map(el=>el.getAttribute('aria-checked'))).toEqual(['false','true']);
    switches[0].focus();expect(changeComments).not.toHaveBeenCalled();
    await act(async()=>switches[0].click());
    expect(changeComments).toHaveBeenCalledWith(true);expect(changeMessages).not.toHaveBeenCalled();
  });

});
