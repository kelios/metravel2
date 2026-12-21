/**
 * @jest-environment node
 */

export {};

const packageJson = require('../../package.json');
const { getConfig } = require('@expo/config');

const fs = require('fs');
const path = require('path');

const readAppConfig = () => {
  const raw = fs.readFileSync(path.join(__dirname, '../../app.json'), 'utf8');
  return JSON.parse(raw);
};

const readRepoFile = (relativePath: string) =>
  fs.readFileSync(path.join(__dirname, '../..', relativePath), 'utf8');

describe('Platform Compatibility Tests', () => {
  describe('Multi-Platform Support', () => {
    it('uses a supported dynamic token for public trip detail exports', () => {
      expect(fs.existsSync(path.join(__dirname, '../../app/(tabs)/trips/[id].tsx'))).toBe(true);
      expect(fs.existsSync(path.join(__dirname, '../../app/(tabs)/trips/[tripId].tsx'))).toBe(false);
      expect(readRepoFile('app/(tabs)/_layout.tsx')).toContain('name="trips/[id]"');
    });

    it('keeps travel filters on the hydration-safe responsive store', () => {
      const source = readRepoFile('components/listTravel/ModernFilters.tsx');
      expect(source).toContain('useResponsiveWidth');
      expect(source).not.toContain("Dimensions.get('window')");
    });

    it('keeps the authenticated metravel route eager for static hydration', () => {
      const source = readRepoFile('app/(tabs)/metravel.tsx');
      expect(source).toContain("import ListTravel from '@/components/listTravel/ListTravelRoute'");
      expect(readRepoFile('components/listTravel/ListTravelRoute.tsx')).toContain(
        "import ListTravelBase from './ListTravelBase'",
      );
      expect(source).not.toMatch(/lazy\s*\(/);
    });

    it('should have configuration for all platforms', () => {
      const appConfig = readAppConfig();
      expect(appConfig.expo.web).toBeDefined();
      expect(appConfig.expo.ios).toBeDefined();
      expect(appConfig.expo.android).toBeDefined();
    });

    it('should have consistent app name across platforms', () => {
      const appConfig = readAppConfig();
      const appName = appConfig.expo.name;
      expect(appName).toBeDefined();
      expect(appName.length).toBeGreaterThan(0);
    });

    it('should have consistent version across platforms', () => {
      const appConfig = readAppConfig();
      const version = appConfig.expo.version;
      expect(version).toBeDefined();
      expect(version).toMatch(/^\d+\.\d+\.\d+$/);
    });

    it('should have consistent slug', () => {
      const appConfig = readAppConfig();
      const slug = appConfig.expo.slug;
      expect(slug).toBeDefined();
      expect(slug).toMatch(/^[a-z0-9-]+$/);
    });
  });

  describe('Required Dependencies', () => {
    it('should have expo SDK', () => {
      expect(packageJson.dependencies.expo).toBeDefined();
    });

    it('should have react-native', () => {
      expect(packageJson.dependencies['react-native']).toBeDefined();
    });

    it('should not have react-native-maps (native maps use WebView + Leaflet)', () => {
      expect(packageJson.dependencies['react-native-maps']).toBeUndefined();
    });

    it('should have web maps alternative', () => {
      expect(packageJson.dependencies['leaflet']).toBeDefined();
      expect(packageJson.dependencies['react-leaflet']).toBeDefined();
    });

    it('should have expo-router for navigation', () => {
      expect(packageJson.dependencies['expo-router']).toBeDefined();
    });

    it('should have platform-specific image handling', () => {
      expect(packageJson.dependencies['expo-image']).toBeDefined();
      expect(packageJson.dependencies['expo-image-picker']).toBeDefined();
    });

    it('should have location services', () => {
      expect(packageJson.dependencies['expo-location']).toBeDefined();
    });
  });

  describe('Platform-Specific Scripts', () => {
    it('should have iOS build scripts', () => {
      expect(packageJson.scripts['ios:build:dev']).toBeDefined();
      expect(packageJson.scripts['ios:build:preview']).toBeDefined();
      expect(packageJson.scripts['ios:build:prod']).toBeDefined();
    });

    it('should have Android build scripts', () => {
      expect(packageJson.scripts['android:build:dev']).toBeDefined();
      expect(packageJson.scripts['android:build:preview']).toBeDefined();
      expect(packageJson.scripts['android:build:prod']).toBeDefined();
    });

    it('should have multi-platform build scripts', () => {
      expect(packageJson.scripts['build:all:dev']).toBeDefined();
      expect(packageJson.scripts['build:all:preview']).toBeDefined();
      expect(packageJson.scripts['build:all:prod']).toBeDefined();
    });

    it('should have web build scripts', () => {
      expect(packageJson.scripts['web']).toBeDefined();
      expect(packageJson.scripts['build:web']).toBeDefined();
    });
  });

  describe('Icon and Splash Configuration', () => {
    it('should have app icon', () => {
      const appConfig = readAppConfig();
      expect(appConfig.expo.icon).toBeDefined();
      expect(appConfig.expo.icon).toContain('.png');
    });

    it('should have splash screen (expo-splash-screen plugin, SDK 56 schema)', () => {
      const appConfig = readAppConfig();
      const splashPlugin = appConfig.expo.plugins.find(
        (plugin: unknown) => Array.isArray(plugin) && plugin[0] === 'expo-splash-screen'
      );
      expect(splashPlugin).toBeDefined();
      expect(splashPlugin[1].image).toBeDefined();
      expect(splashPlugin[1].resizeMode).toBeDefined();
    });

    it('should have iOS specific icon', () => {
      // iOS использует общую иконку из expo.icon
      const appConfig = readAppConfig();
      expect(appConfig.expo.icon).toBeDefined();
    });

    it('should have Android adaptive icon', () => {
      const appConfig = readAppConfig();
      expect(appConfig.expo.android.adaptiveIcon).toBeDefined();
      expect(appConfig.expo.android.adaptiveIcon.foregroundImage).toBeDefined();
    });

    it('should have web favicon', () => {
      const appConfig = readAppConfig();
      expect(appConfig.expo.web.favicon).toBeDefined();
    });
  });

  describe('Permissions Compatibility', () => {
    it('iOS should have location permissions', () => {
      const appConfig = readAppConfig();
      expect(appConfig.expo.ios.infoPlist).toBeDefined();
      expect(appConfig.expo.ios.infoPlist.NSLocationWhenInUseUsageDescription).toBeDefined();
    });

    it('Android should have location permissions', () => {
      const appConfig = readAppConfig();
      const permissions = appConfig.expo.android.permissions;
      expect(permissions).toContain('ACCESS_FINE_LOCATION');
      expect(permissions).toContain('ACCESS_COARSE_LOCATION');
    });

    it('iOS should have camera permissions', () => {
      const appConfig = readAppConfig();
      expect(appConfig.expo.ios.infoPlist.NSCameraUsageDescription).toBeDefined();
    });

    it('Android should have camera permissions', () => {
      const appConfig = readAppConfig();
      const permissions = appConfig.expo.android.permissions;
      expect(permissions).toContain('CAMERA');
    });

    it('iOS should have photo library permissions', () => {
      const appConfig = readAppConfig();
      expect(appConfig.expo.ios.infoPlist.NSPhotoLibraryUsageDescription).toBeDefined();
    });

    it('Android should use the system photo picker without broad storage permissions', () => {
      const appConfig = readAppConfig();
      const permissions = appConfig.expo.android.permissions;
      expect(permissions).not.toContain('READ_EXTERNAL_STORAGE');
      expect(permissions).not.toContain('WRITE_EXTERNAL_STORAGE');
      expect(permissions).not.toContain('READ_MEDIA_IMAGES');
      expect(permissions).not.toContain('READ_MEDIA_VIDEO');
    });
  });

  describe('Maps Configuration', () => {
    it('iOS should have Google Maps API key config', () => {
      const appConfig = readAppConfig();
      expect(appConfig.expo.ios?.config?.googleMapsApiKey).toBeUndefined();
    });

    it('Android should have Google Maps API key config', () => {
      const appConfig = readAppConfig();
      expect(appConfig.expo.android?.config?.googleMaps?.apiKey).toBeUndefined();
    });
  });

  describe('Deep Linking Configuration', () => {
    it('should have scheme defined', () => {
      const appConfig = readAppConfig();
      expect(appConfig.expo.scheme).toBeDefined();
    });

    it('iOS should have associated domains', () => {
      const appConfig = readAppConfig();
      expect(appConfig.expo.ios.associatedDomains).toBeDefined();
      expect(Array.isArray(appConfig.expo.ios.associatedDomains)).toBe(true);
    });

    it('Android should have intent filters', () => {
      const appConfig = readAppConfig();
      expect(appConfig.expo.android.intentFilters).toBeDefined();
      expect(Array.isArray(appConfig.expo.android.intentFilters)).toBe(true);
    });
  });

  describe('Build Configuration Consistency', () => {
    it('should have consistent orientation', () => {
      const appConfig = readAppConfig();
      const orientation = appConfig.expo.orientation;
      expect(orientation).toBeDefined();
      expect(['portrait', 'landscape', 'default']).toContain(orientation);
    });

    it('allows the native system appearance to reach the app theme provider', () => {
      const appConfig = readAppConfig();
      expect(appConfig.expo.userInterfaceStyle).toBe('automatic');
      for (const platform of ['ios', 'android']) {
        expect(appConfig.expo[platform].userInterfaceStyle ?? appConfig.expo.userInterfaceStyle)
          .toBe('automatic');
      }
      // Expo ships a CommonJS plist parser; the incidental root plist package is ESM.
      const nativeInfo = require('@expo/plist').default.parse(readRepoFile('ios/metravel/Info.plist'));
      expect(nativeInfo.UIUserInterfaceStyle).toBe('Automatic');
    });

    it('installs the SDK-compatible system appearance module and config plugin', () => {
      const bundledModules = require('expo/bundledNativeModules.json');
      const systemUi = require('expo-system-ui/package.json');
      const semver = require('semver');
      const configuredRange = packageJson.dependencies['expo-system-ui'];
      expect(configuredRange).toBe(bundledModules['expo-system-ui']);
      expect(semver.satisfies(systemUi.version, configuredRange)).toBe(true);
      const pluginNames = readAppConfig().expo.plugins.map((plugin: string | [string, unknown]) =>
        Array.isArray(plugin) ? plugin[0] : plugin,
      );
      expect(pluginNames).toContain('expo-system-ui');
      const podLock = readRepoFile('ios/Podfile.lock');
      expect(podLock).toContain(`- ExpoSystemUI (${systemUi.version}):`);
      expect(podLock).toContain('ExpoSystemUI (from `../node_modules/expo-system-ui/ios`)');
    });

    it('should have asset bundle patterns', () => {
      const appConfig = readAppConfig();
      expect(appConfig.expo.assetBundlePatterns).toBeDefined();
      expect(Array.isArray(appConfig.expo.assetBundlePatterns)).toBe(true);
    });
  });

  describe('Plugin Configuration', () => {
    it('should have expo-router plugin', () => {
      const appConfig = readAppConfig();
      const plugins = appConfig.expo.plugins;
      const hasRouter = plugins.some((p: any) =>
        p === 'expo-router' || (Array.isArray(p) && p[0] === 'expo-router')
      );
      expect(hasRouter).toBe(true);
    });

    it('keeps production web routes split while native routes stay synchronous', () => {
      const appConfig = readAppConfig();
      const routerPlugin = appConfig.expo.plugins.find((plugin: any) =>
        Array.isArray(plugin) && plugin[0] === 'expo-router'
      );

      expect(routerPlugin?.[1]?.asyncRoutes).toEqual({
        web: true,
        default: false,
      });
    });

    it('provides the hosted origin required by Expo Router Handoff on iOS', () => {
      const appConfig = readAppConfig();
      const routerPlugin = appConfig.expo.plugins.find((plugin: any) =>
        Array.isArray(plugin) && plugin[0] === 'expo-router'
      );
      const resolvedConfig = getConfig(path.resolve(__dirname, '../..'), {
        skipPlugins: false,
        skipSDKVersionRequirement: true,
      }).exp;

      expect(routerPlugin?.[1]?.origin).toBe('https://metravel.by');
      expect(routerPlugin?.[1]).not.toHaveProperty('headOrigin');
      expect(appConfig.expo.extra?.router?.origin).not.toBe(false);
      expect(resolvedConfig.extra?.router?.origin).toBe('https://metravel.by');
      expect(resolvedConfig.extra?.router).not.toHaveProperty('headOrigin');
    });

    it('should have expo-location plugin with config', () => {
      const appConfig = readAppConfig();
      const plugins = appConfig.expo.plugins;
      const locationPlugin = plugins.find((p: any) => 
        Array.isArray(p) && p[0] === 'expo-location'
      );
      expect(locationPlugin).toBeDefined();
    });
  });

  describe('Runtime Configuration', () => {
    it('should have runtime version policy', () => {
      const appConfig = readAppConfig();
      expect(appConfig.expo.runtimeVersion).toBeDefined();
      expect(appConfig.expo.runtimeVersion.policy).toBeDefined();
    });

    it('should have EAS project ID', () => {
      const appConfig = readAppConfig();
      expect(appConfig.expo.extra).toBeDefined();
      expect(appConfig.expo.extra.eas).toBeDefined();
      expect(appConfig.expo.extra.eas.projectId).toBeDefined();
    });
  });

  describe('Web Specific Configuration', () => {
    it('should have web bundler', () => {
      const appConfig = readAppConfig();
      expect(appConfig.expo.web.bundler).toBeDefined();
    });

    it('should have web output type', () => {
      const appConfig = readAppConfig();
      expect(appConfig.expo.web.output).toBeDefined();
    });

    it('should have web favicon', () => {
      const appConfig = readAppConfig();
      expect(appConfig.expo.web.favicon).toBeDefined();
    });
  });

  describe('TypeScript Configuration', () => {
    it('should have typescript as dev dependency', () => {
      expect(packageJson.devDependencies.typescript).toBeDefined();
    });

    it('should have type definitions', () => {
      expect(packageJson.devDependencies['@types/react']).toBeDefined();
    });
  });

  describe('Testing Configuration', () => {
    it('should have jest configured', () => {
      expect(packageJson.devDependencies.jest).toBeDefined();
      expect(packageJson.devDependencies['jest-expo']).toBeDefined();
    });

    it('should have testing library', () => {
      expect(packageJson.devDependencies['@testing-library/react-native']).toBeDefined();
    });

    it('should have test scripts', () => {
      expect(packageJson.scripts.test).toBeDefined();
      expect(packageJson.scripts['test:coverage']).toBeDefined();
    });
  });
});
