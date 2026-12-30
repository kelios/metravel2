const path = require('node:path');
const { artifactDirectories, pathPattern } = require('./scripts/lib/artifactDirectories');
const expoPreset = require('jest-expo/jest-preset');

const { setupFiles = [], setupFilesAfterEnv = [], moduleNameMapper = {} } = expoPreset;

const rootPattern = pathPattern(__dirname.split(path.sep).join('/'));
const ignoredDirectoryPatterns = [...artifactDirectories, '.claude'].map((dir) =>
  `^${rootPattern}/${pathPattern(dir)}(?:/|$)`,
);

const allowListedModules =
  '((jest-)?react-native|@react-native(-community)?|@react-navigation/.*|react-navigation|expo(nent)?|expo-.*|@expo(nent)?/.*|@expo-google-fonts/.*|expo-modules-core|expo-router|standard-navigation|unimodules|@unimodules/.*|sentry-expo|native-base|@sentry/.*|@gorhom/.*|escape-string-regexp|react-native-toast-message|react-native-responsive-screen|react-native-reanimated|yaml|sanitize-html|@native-html/transient-render-engine(?:/|$)|htmlparser2|domutils|dom-serializer|domhandler|domelementtype|entities|css-select|css-what|nth-check|boolbase|parse5|plist)';

/** @type {import('jest').Config} */
module.exports = {
  ...expoPreset,
  // Complete related runs retain the full test selection; recycle an oversized idle worker.
  ...(process.env.MT_RELATED_FORBID_FOCUS === '1' ? { workerIdleMemoryLimit: 1024 * 1024 * 1024 } : {}),
  // Prune ignored directories during discovery instead of filtering find output.
  haste: { ...expoPreset.haste, forceNodeFilesystemAPI: true },
  testEnvironment: 'jsdom',
  // reanimated 4.7 / worklets 0.13 требуют свой резолвер (web-варианты модулей под Jest);
  // scripts/jest-resolver.js цепляет его к резолверу RN-пресета.
  resolver: '<rootDir>/scripts/jest-resolver.js',
  globalSetup: '<rootDir>/scripts/jest-quality-gate-setup.js',
  globalTeardown: '<rootDir>/scripts/jest-quality-gate-teardown.js',
  setupFiles: ['<rootDir>/jest.expo-globals.js', ...setupFiles],
  setupFilesAfterEnv: ['<rootDir>/__tests__/setup.ts', ...setupFilesAfterEnv],
  testMatch: ['**/__tests__/**/*.test.tsx', '**/__tests__/**/*.test.ts'],
  // Пресет трансформирует только `.[jt]sx?`, поэтому ESM-модули проекта с расширением `.mjs`
  // (например `scripts/lib/boardTaskContract.mjs`, общий для аудита борда и PreToolUse-гейта)
  // не грузились в тестах: `SyntaxError: Unexpected token 'export'`. Переиспользуем те же
  // опции babel-jest, что и пресет, чтобы поведение трансформации не разошлось.
  transform: {
    ...expoPreset.transform,
    '\\.mjs$': expoPreset.transform['\\.[jt]sx?$'],
  },
  moduleNameMapper: {
    ...moduleNameMapper,
    '^@/(.*)$': '<rootDir>/$1',
    // expo-router 58 экспортирует только `./build/*`; vendor-копия react-helmet-async, которую
    // читают SSR-тесты заголовков, доступна лишь абсолютным путём.
    '^expo-router/vendor/(.*)$': '<rootDir>/node_modules/expo-router/vendor/$1',
    '^expo-modules-core(/.*)?$': '<rootDir>/__mocks__/expo-modules-core.js',
    '\\.(svg|png|jpe?g|gif|webp)$': '<rootDir>/__mocks__/fileMock.js',
    '\\.(css|less|scss|sass)$': '<rootDir>/__mocks__/styleMock.js',
  },
  modulePathIgnorePatterns: ignoredDirectoryPatterns,
  testPathIgnorePatterns: ignoredDirectoryPatterns,
  watchPathIgnorePatterns: ignoredDirectoryPatterns,
  coveragePathIgnorePatterns: [
    '/node_modules/',
  ],
  transformIgnorePatterns: [
    `node_modules/(?!${allowListedModules})`,
    '/node_modules/react-native-reanimated/plugin/',
  ],
};
