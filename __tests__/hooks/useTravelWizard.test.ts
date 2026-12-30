import { renderHook, act, waitFor } from '@testing-library/react-native';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { mockAndroidBack } from '@/__tests__/helpers/androidBack';
import { useTravelWizard } from '@/hooks/useTravelWizard';

const mockRouter = {
  push: jest.fn(),
  replace: jest.fn(),
  back: jest.fn(),
  canGoBack: jest.fn(() => false),
};
let mockLocalSearchParams: Record<string, string | string[] | undefined> = {};
type MockPreventRemoveCallback = (options: { data: { action: unknown }; repeat: () => void }) => void;
const mockPreventRemove: { enabled: boolean; callback?: MockPreventRemoveCallback } = { enabled: false };

jest.mock('expo-router', () => {
  return {
    __esModule: true,
    useRouter: () => mockRouter,
    usePathname: () => '/travel/new',
    useFocusEffect: require('@/__tests__/helpers/androidBack').useMockFocusEffect,
    usePreventRemove: (enabled: boolean, callback?: MockPreventRemoveCallback) => {
      mockPreventRemove.enabled = enabled;
      mockPreventRemove.callback = callback;
      return jest.fn();
    },
    useLocalSearchParams: () => mockLocalSearchParams,
  };
});

jest.mock('@/utils/analytics', () => ({
  __esModule: true,
  trackWizardEvent: jest.fn(),
}));

jest.mock('react-native-toast-message', () => ({
  __esModule: true,
  default: { show: jest.fn() },
  show: jest.fn(),
}));

jest.mock('@/utils/beforeunloadGuard', () => ({
  __esModule: true,
  useBeforeUnload: jest.fn(),
  isUnloadAllowed: jest.fn(() => true),
}));

describe('useTravelWizard step persistence', () => {
  const stepKey = 'metravel_travel_wizard_step_test';

  const setPlatformOs = (os: string) => {
    Object.defineProperty(Platform, 'OS', {
      value: os,
      configurable: true,
    });
  };

  let originalPlatformOs: string;
  let originalEnvFlag: string | undefined;

  beforeEach(async () => {
    jest.clearAllMocks();
    mockLocalSearchParams = {};
    mockRouter.canGoBack.mockReturnValue(false);
    originalPlatformOs = Platform.OS;
    originalEnvFlag = process.env.JEST_ENABLE_WIZARD_PERSISTENCE;
    process.env.JEST_ENABLE_WIZARD_PERSISTENCE = '1';
    setPlatformOs('ios');
    await AsyncStorage.clear();
  });

  afterEach(() => {
    setPlatformOs(originalPlatformOs);
    if (originalEnvFlag === undefined) {
      delete process.env.JEST_ENABLE_WIZARD_PERSISTENCE;
    } else {
      process.env.JEST_ENABLE_WIZARD_PERSISTENCE = originalEnvFlag;
    }
  });

  it('handles Android Back only on the visible wizard, preserving step and exit behavior', async () => {
    setPlatformOs('android');
    const back = mockAndroidBack();
    try {
      const { result } = await renderHook(() => useTravelWizard({
        totalSteps: 6, hasUnsavedChanges: false, canSave: true, onSave: jest.fn(),
      }));
      await act(() => { result.current.handleNext(); });
      expect(result.current.currentStep).toBe(2);

      await back.focus(false);
      expect(await back.press()).toBe(false);
      expect(result.current.currentStep).toBe(2);
      expect(mockRouter.replace).not.toHaveBeenCalled();

      await back.focus(true);
      expect(await back.press()).toBe(true);
      expect(result.current.currentStep).toBe(1);
      expect(await back.press()).toBe(true);
      expect(mockRouter.replace).toHaveBeenCalledWith('/metravel');
    } finally {
      back.restore();
    }
  });

  it('asks before leaving a dirty wizard by Android Back and notifies the owner only once', async () => {
    setPlatformOs('android');
    const onLeave = jest.fn();
    const back = mockAndroidBack();
    try {
      const { result } = await renderHook(() => useTravelWizard({
        hasUnsavedChanges: true, canSave: true, onSave: jest.fn(), onLeave,
      }));
      expect(await back.press()).toBe(true);
      expect(result.current.exitPrompt).not.toBeNull();
      expect(mockRouter.replace).not.toHaveBeenCalled();
      expect(onLeave).not.toHaveBeenCalled();
      await act(() => result.current.handleExitDiscard());
      const repeat = jest.fn();
      await act(() => mockPreventRemove.callback?.({ data: { action: {} }, repeat }));
      expect(repeat).toHaveBeenCalledTimes(1);
      expect(onLeave).toHaveBeenCalledTimes(1);
      expect(onLeave).toHaveBeenCalledWith('discard');
      expect(mockRouter.replace).toHaveBeenCalledWith('/metravel');
    } finally {
      back.restore();
    }
  });

  // Контракт save ≠ moderate (docs/TRAVEL_SAVE_MODERATION_CONTRACT.md):
  // переход между шагами НИКОГДА не блокируется валидацией полноты — обязательные
  // поля проверяются ровно один раз, при явной отправке на модерацию.
  it('advances to the next step even when required fields are empty (free navigation)', async () => {
    const emptyFormData = { name: '', description: '' } as any;
    const { result } = await renderHook(() =>
      useTravelWizard({
        totalSteps: 6,
        hasUnsavedChanges: false,
        canSave: true,
        onSave: jest.fn(async () => ({ publish: false, moderation: false })),
        getFormData: () => emptyFormData,
      }),
    );

    await waitFor(() => {
      expect(result.current.currentStep).toBe(1);
    });

    await act(() => {
      result.current.handleNext();
    });

    expect(result.current.currentStep).toBe(2);
    expect(result.current.step1SubmitErrors).toEqual([]);
  });

  it('restores currentStep from persisted JSON payload', async () => {
    await AsyncStorage.setItem(
      stepKey,
      JSON.stringify({ step: 4, timestamp: Date.now(), schemaVersion: 1 }),
    );

    const { result } = await renderHook(() =>
      useTravelWizard({
        totalSteps: 6,
        hasUnsavedChanges: false,
        canSave: true,
        onSave: jest.fn(async () => ({ publish: false, moderation: false })),
        stepStorageKey: stepKey,
        stepStorageTtlMs: 7 * 24 * 60 * 60 * 1000,
      }),
    );

    await waitFor(() => {
      expect(result.current.currentStep).toBe(4);
    });
  });

  it('does not restore expired step (TTL) and clears storage item', async () => {
    const ttlMs = 1000;
    await AsyncStorage.setItem(
      stepKey,
      JSON.stringify({ step: 5, timestamp: Date.now() - ttlMs - 1, schemaVersion: 1 }),
    );

    const { result } = await renderHook(() =>
      useTravelWizard({
        totalSteps: 6,
        hasUnsavedChanges: false,
        canSave: true,
        onSave: jest.fn(async () => ({ publish: false, moderation: false })),
        stepStorageKey: stepKey,
        stepStorageTtlMs: ttlMs,
      }),
    );

    await waitFor(() => {
      expect(result.current.currentStep).toBe(1);
    });

    expect(AsyncStorage.removeItem).toHaveBeenCalledWith(stepKey);
  });

  it('falls back to step 1 and clears storage when schemaVersion is missing/incompatible', async () => {
    await AsyncStorage.setItem(
      stepKey,
      JSON.stringify({ step: 5, timestamp: Date.now(), schemaVersion: 0 }),
    );

    const { result } = await renderHook(() =>
      useTravelWizard({
        totalSteps: 6,
        hasUnsavedChanges: false,
        canSave: true,
        onSave: jest.fn(async () => ({ publish: false, moderation: false })),
        stepStorageKey: stepKey,
      }),
    );

    await waitFor(() => {
      expect(result.current.currentStep).toBe(1);
    });

    expect(AsyncStorage.removeItem).toHaveBeenCalledWith(stepKey);
  });

  it('restores step from legacy numeric string payload (backward compatibility)', async () => {
    await AsyncStorage.setItem(stepKey, '3');

    const { result } = await renderHook(() =>
      useTravelWizard({
        totalSteps: 6,
        hasUnsavedChanges: false,
        canSave: true,
        onSave: jest.fn(async () => ({ publish: false, moderation: false })),
        stepStorageKey: stepKey,
      }),
    );

    await waitFor(() => {
      expect(result.current.currentStep).toBe(3);
    });
  });

  it('clears persisted step on finish only when save result indicates publish/moderation', async () => {
    await AsyncStorage.setItem(
      stepKey,
      JSON.stringify({ step: 6, timestamp: Date.now(), schemaVersion: 1 }),
    );

    const onSave = jest.fn(async () => ({ publish: true, moderation: false }));

    const { result } = await renderHook(() =>
      useTravelWizard({
        totalSteps: 6,
        hasUnsavedChanges: false,
        canSave: true,
        onSave,
        stepStorageKey: stepKey,
      }),
    );

    await act(async () => {
      await result.current.handleFinishWizard();
    });

    expect(onSave).toHaveBeenCalled();
    expect(AsyncStorage.removeItem).toHaveBeenCalledWith(stepKey);
  });

  it('does not clear persisted step on finish when save result is draft', async () => {
    await AsyncStorage.setItem(
      stepKey,
      JSON.stringify({ step: 6, timestamp: Date.now(), schemaVersion: 1 }),
    );

    const onSave = jest.fn(async () => ({ publish: false, moderation: false }));

    const { result } = await renderHook(() =>
      useTravelWizard({
        totalSteps: 6,
        hasUnsavedChanges: false,
        canSave: true,
        onSave,
        stepStorageKey: stepKey,
      }),
    );

    await act(async () => {
      await result.current.handleFinishWizard();
    });

    expect(onSave).toHaveBeenCalled();
    expect(AsyncStorage.removeItem).not.toHaveBeenCalledWith(stepKey);
  });
});

describe('useTravelWizard beforeunload guard (web)', () => {
  const setPlatformOs = (os: string) => {
    Object.defineProperty(Platform, 'OS', {
      value: os,
      configurable: true,
    });
  };

  let originalPlatformOs: string;

  beforeEach(() => {
    jest.clearAllMocks();
    mockLocalSearchParams = {};
    mockRouter.canGoBack.mockReturnValue(false);
    originalPlatformOs = Platform.OS;
    setPlatformOs('web');
  });

  afterEach(() => {
    setPlatformOs(originalPlatformOs);
  });

  it('does not pass a hardware action or activate native remove protection on web', async () => {
    const handler = jest.spyOn(require('@/hooks/useAndroidBackHandler'), 'useAndroidBackHandler');
    try {
      const { result } = await renderHook(() => useTravelWizard({
        hasUnsavedChanges: true, canSave: true, onSave: jest.fn(),
      }));
      expect(handler).toHaveBeenCalledWith(undefined, undefined);
      expect(mockPreventRemove.enabled).toBe(false);
      const repeat = jest.fn();
      await act(() => mockPreventRemove.callback?.({ data: { action: {} }, repeat }));
      expect(repeat).not.toHaveBeenCalled();
      expect(result.current.exitPrompt).toBeNull();
    } finally {
      handler.mockRestore();
    }
  });

  it('enables beforeunload on web when hasUnsavedChanges=true', async () => {
    const { useBeforeUnload } = require('@/utils/beforeunloadGuard');

    await renderHook(() =>
      useTravelWizard({
        totalSteps: 6,
        hasUnsavedChanges: true,
        canSave: true,
        onSave: jest.fn(async () => ({ publish: false, moderation: false })),
      }),
    );

    expect(useBeforeUnload).toHaveBeenCalledWith(
      expect.any(Function),
      true
    );
  });

  it('keeps beforeunload disabled on web when hasUnsavedChanges=false', async () => {
    const { useBeforeUnload } = require('@/utils/beforeunloadGuard');

    await renderHook(() =>
      useTravelWizard({
        totalSteps: 6,
        hasUnsavedChanges: false,
        canSave: true,
        onSave: jest.fn(async () => ({ publish: false, moderation: false })),
      }),
    );

    expect(useBeforeUnload).toHaveBeenCalledWith(
      expect.any(Function),
      false
    );
  });
});

describe('useTravelWizard origin-aware exit', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockLocalSearchParams = {};
    mockRouter.canGoBack.mockReturnValue(false);
    mockPreventRemove.enabled = false;
    mockPreventRemove.callback = undefined;
  });

  it('blocks native removal with unsaved changes and asks before leaving', async () => {
    const { result } = await renderHook(() =>
      useTravelWizard({
        totalSteps: 6,
        hasUnsavedChanges: true,
        canSave: true,
        onSave: jest.fn(async () => ({ publish: false, moderation: false })),
      }),
    );

    expect(Platform.OS).not.toBe('web');
    expect(mockPreventRemove.enabled).toBe(true);
    const repeat = jest.fn();
    await act(() => {
      mockPreventRemove.callback?.({ data: { action: { type: 'GO_BACK' } }, repeat });
    });

    expect(repeat).not.toHaveBeenCalled();
    expect(result.current.exitPrompt).not.toBeNull();

    await act(() => {
      result.current.handleExitDiscard();
    });

    expect(repeat).toHaveBeenCalledTimes(1);
  });

  it('repeats the removal blocked while a confirmed exit is navigating away', async () => {
    mockLocalSearchParams = { returnTo: '/search' };
    const onLeave = jest.fn();
    const { result } = await renderHook(() =>
      useTravelWizard({
        totalSteps: 6,
        hasUnsavedChanges: true,
        canSave: true,
        onSave: jest.fn(async () => ({ publish: false, moderation: false })),
        onLeave,
      }),
    );

    await act(() => {
      result.current.handleExit();
    });
    expect(onLeave).not.toHaveBeenCalled();
    await act(() => {
      result.current.handleExitDiscard();
    });
    expect(mockRouter.replace).toHaveBeenCalledWith('/search');
    expect(onLeave).toHaveBeenCalledTimes(1);
    expect(onLeave).toHaveBeenCalledWith('discard');
    expect(onLeave.mock.invocationCallOrder[0]).toBeLessThan(mockRouter.replace.mock.invocationCallOrder[0]);

    // Prop hasUnsavedChanges is still true, so the router blocks the replace it just got.
    const repeat = jest.fn();
    await act(() => {
      mockPreventRemove.callback?.({ data: { action: { type: 'REPLACE' } }, repeat });
    });

    expect(repeat).toHaveBeenCalledTimes(1);
  });

  it('replaces to returnTo when leaving the first wizard step', async () => {
    mockLocalSearchParams = { returnTo: '/search' };

    const { result } = await renderHook(() =>
      useTravelWizard({
        totalSteps: 6,
        hasUnsavedChanges: false,
        canSave: true,
        onSave: jest.fn(async () => ({ publish: false, moderation: false })),
      }),
    );

    await act(() => {
      result.current.handleExit();
    });

    expect(mockRouter.replace).toHaveBeenCalledWith('/search');
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  it('tells the owner how the explicit exit ended: nothing to lose, or saved (#3400)', async () => {
    mockLocalSearchParams = { returnTo: '/search' };
    const onLeave = jest.fn();
    const clean = await renderHook(() =>
      useTravelWizard({
        totalSteps: 6,
        hasUnsavedChanges: false,
        canSave: true,
        onSave: jest.fn(async () => ({ publish: false, moderation: false })),
        onLeave,
      }),
    );

    await act(() => clean.result.current.handleExit());
    expect(clean.result.current.exitPrompt).toBeNull();
    expect(onLeave).toHaveBeenCalledWith('clean');

    onLeave.mockClear();
    mockRouter.replace.mockClear();
    const saved = await renderHook(() =>
      useTravelWizard({
        totalSteps: 6,
        hasUnsavedChanges: true,
        canSave: true,
        onSave: jest.fn(async () => ({ publish: false, moderation: false })),
        onLeave,
      }),
    );

    await act(() => saved.result.current.handleExit());
    await act(async () => saved.result.current.handleExitSaveAndLeave());
    expect(onLeave).toHaveBeenCalledTimes(1);
    expect(onLeave).toHaveBeenCalledWith('saved');
    expect(onLeave.mock.invocationCallOrder[0]).toBeLessThan(mockRouter.replace.mock.invocationCallOrder[0]);
  });

  it('keeps the editor and pending resources when the save was declined', async () => {
    mockLocalSearchParams = { returnTo: '/search' };
    const onLeave = jest.fn();
    const { result } = await renderHook(() =>
      useTravelWizard({
        totalSteps: 6,
        hasUnsavedChanges: true,
        canSave: true,
        onSave: jest.fn().mockResolvedValue(null),
        onLeave,
      }),
    );

    await act(() => result.current.handleExit());
    await act(async () => result.current.handleExitSaveAndLeave());
    expect(result.current.exitPrompt).not.toBeNull();
    expect(result.current.isExitSaving).toBe(false);
    expect(onLeave).not.toHaveBeenCalled();
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it('uses legacy from param as the return target', async () => {
    mockLocalSearchParams = { from: ['/map'] };

    const { result } = await renderHook(() =>
      useTravelWizard({
        totalSteps: 6,
        hasUnsavedChanges: false,
        canSave: true,
        onSave: jest.fn(async () => ({ publish: false, moderation: false })),
      }),
    );

    await act(() => {
      result.current.handleExit();
    });

    expect(mockRouter.replace).toHaveBeenCalledWith('/map');
  });

  it('falls back to router history when origin is invalid', async () => {
    mockLocalSearchParams = { returnTo: 'https://example.com/search' };
    mockRouter.canGoBack.mockReturnValue(true);

    const { result } = await renderHook(() =>
      useTravelWizard({
        totalSteps: 6,
        hasUnsavedChanges: false,
        canSave: true,
        onSave: jest.fn(async () => ({ publish: false, moderation: false })),
      }),
    );

    await act(() => {
      result.current.handleExit();
    });

    expect(mockRouter.back).toHaveBeenCalled();
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });
});
