import React, { Component, ErrorInfo, ReactNode } from 'react';
import { View, Text, StyleSheet, Platform, Pressable } from 'react-native';
import { DESIGN_TOKENS, NATIVE_SHADOW_COLOR } from '@/constants/designSystem';
import { ThemeContext, getThemedColors, type ThemedColors } from '@/hooks/useTheme';
import { translate as i18nT } from '@/i18n'
import { useLocaleRevision } from '@/i18n/useLocaleRevision'


// expo-router LoaderClient wraps every failed loader fetch with this message; the raw English
// route path is not a visitor-facing explanation (#2822).
const EXPO_LOADER_ERROR_PREFIX = 'Failed to load loader data for route:';

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
  onError?: (error: Error, errorInfo: ErrorInfo) => void;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

type ErrorActionButtonProps = {
  label: string;
  onPress: () => void;
  accessibilityLabel: string;
  styles: ReturnType<typeof getStyles>;
  primary?: boolean;
}

function ErrorActionButton({
  label,
  onPress,
  accessibilityLabel,
  styles,
  primary = false,
}: ErrorActionButtonProps) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed, hovered }) => [
        styles.button,
        primary ? styles.primaryButton : styles.secondaryButton,
        hovered && (primary ? styles.primaryButtonHovered : styles.secondaryButtonHovered),
        pressed && styles.buttonPressed,
      ]}
    >
      <Text style={[styles.buttonLabel, primary ? styles.primaryButtonLabel : styles.secondaryButtonLabel]}>
        {label}
      </Text>
    </Pressable>
  )
}

class ErrorBoundaryInstance extends Component<Props & { localeRevision?: string }, State> {
  static contextType = ThemeContext;
  override context: React.ContextType<typeof ThemeContext> | null = null;
  private _leafletAutoRetryCount = 0;

  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      error,
    };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    const { logError } = require('@/utils/logger');
    logError(error, {
      componentStack: errorInfo.componentStack,
      errorBoundary: true,
    });
    this.props.onError?.(error, errorInfo);

    const msg = String(error?.message ?? '');
    if (
      msg.includes('reused by another instance') &&
      this._leafletAutoRetryCount < 2 &&
      typeof document !== 'undefined'
    ) {
      this._leafletAutoRetryCount += 1;
      try {
        const containers = document.querySelectorAll('[id^="metravel-leaflet-map"]');
        containers.forEach((el: any) => {
          try { delete el._leaflet_map; } catch { /* noop */ }
          try { delete el._leaflet_id; } catch { /* noop */ }
          try { if (typeof el.innerHTML === 'string') el.innerHTML = ''; } catch { /* noop */ }
        });
      } catch { /* noop */ }
      this.handleReset();
    }
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null });
  };

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }

      return <ErrorFallbackView error={this.state.error} onRetry={this.handleReset} isDark={this.context?.isDark ?? false} />;
    }

    return this.props.children;
  }
}

export function isExpoLoaderError(error: unknown): boolean {
  return String((error as Error | null)?.message ?? '').startsWith(EXPO_LOADER_ERROR_PREFIX);
}

/** The error screen shared by the app boundary and the loader screen boundary. */
export function ErrorFallbackView({ error, onRetry, isDark }: { error: Error | null; onRetry: () => void; isDark: boolean }) {
  const styles = getStyles(getThemedColors(isDark));
  return (
    <View style={styles.container}>
      <View style={styles.content}>
        <Text style={styles.title}>{i18nT('errors:components.ui.ErrorBoundary.chto_to_poshlo_ne_tak_aef679ab')}</Text>
        <Text style={styles.message}>
          {isExpoLoaderError(error)
            ? i18nT('errorsStatic:loader.pageLoadFailed')
            : error?.message || i18nT('errorsStatic:unexpectedError')}
        </Text>
        <ErrorActionButton
          label={i18nT('errors:components.ui.ErrorBoundary.poprobovat_snova_8836dde0')}
          onPress={onRetry}
          accessibilityLabel={i18nT('errors:components.ui.ErrorBoundary.poprobovat_snova_8836dde0')}
          styles={styles}
          primary
        />
      </View>
    </View>
  );
}

const getStyles = (colors: ThemedColors) => StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
    backgroundColor: colors.background,
  },
  content: {
    maxWidth: 400,
    width: '100%',
    alignItems: 'center',
  },
  title: {
    fontSize: 24,
    fontWeight: '600',
    color: colors.text,
    marginBottom: 12,
    textAlign: 'center',
  },
  message: {
    fontSize: 16,
    color: colors.textMuted,
    marginBottom: 24,
    textAlign: 'center',
    lineHeight: 24,
  },
  button: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: DESIGN_TOKENS.radii.md,
    marginBottom: 12,
    minWidth: 200,
    minHeight: 44,
  },
  buttonPressed: {
    opacity: 0.92,
  },
  primaryButton: {
    backgroundColor: colors.primary,
    shadowColor: NATIVE_SHADOW_COLOR,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 2,
    ...Platform.select({
      web: {
        cursor: 'pointer',
        transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
        boxShadow: colors.boxShadows.light,
      },
    }),
  },
  // Наведение мыши — состояние `hovered` у Pressable (`ErrorActionButton`): ключ-псевдокласс
  // в StyleSheet react-native-web компилирует в битое правило (#2036).
  primaryButtonHovered: {
    backgroundColor: colors.primaryDark,
    transform: [{ translateY: -1 }],
    ...Platform.select({ web: { boxShadow: colors.boxShadows.medium } }),
  },
  secondaryButton: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: colors.border,
    ...Platform.select({
      web: {
        cursor: 'pointer',
        transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
      },
    }),
  },
  secondaryButtonHovered: {
    backgroundColor: colors.primarySoft,
  },
  buttonLabel: {
    fontSize: 16,
    fontWeight: '600',
  },
  primaryButtonLabel: {
    color: colors.textOnPrimary,
  },
  secondaryButtonLabel: {
    color: colors.text,
  },
});

// Prop updates preserve the error/retry state and ThemeContext of this instance.
const ErrorBoundary = React.forwardRef<ErrorBoundaryInstance, Props>(function ErrorBoundary(props, ref) {
  const localeRevision = useLocaleRevision();
  return <ErrorBoundaryInstance {...props} ref={ref} localeRevision={localeRevision} />;
});
export default ErrorBoundary;
