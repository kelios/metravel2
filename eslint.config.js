// Keep the accepted rule policy versioned separately from the ESLint engine (#2733).
const js = require("@eslint/js");
const prettier = require("eslint-config-prettier");
const globals = require("globals");
const tsParser = require("@typescript-eslint/parser");
const tsPlugin = require("@typescript-eslint/eslint-plugin");
const reactHooks = require("eslint-plugin-react-hooks");

const linkingOpenUrlRule = {
  selector:
    "CallExpression[callee.type='MemberExpression'][callee.object.name='Linking'][callee.property.name='openURL']",
  message: "Use '@/utils/externalLinks.openExternalUrl' instead of direct Linking.openURL.",
};

const jsonLdHelmetScriptRule = {
  selector:
    "JSXOpeningElement[name.name='script'] > JSXAttribute[name.name='dangerouslySetInnerHTML']",
  message:
    "expo-router/head Helmet drops script tags that use dangerouslySetInnerHTML. Pass stringifyJsonLd(data) as a string child via jsonLdScript() (SEO-JSONLD-HEAD-DROP-001).",
};

// #3586: react-native-web переводит accessibilityRole="search" в role="search" —
// ARIA-ориентир (landmark), и поле ввода читается контейнером. Роль поля поиска
// даёт единый хелпер: web → searchbox, native → search.
const searchLandmarkRoleRule = {
  selector:
    "JSXAttribute[name.name='accessibilityRole'][value.value='search']",
  message:
    "accessibilityRole=\"search\" becomes the role=\"search\" landmark on web. Spread searchInputAccessibilityProps() from '@/utils/webProps' on search inputs (#3586).",
};

const appRestrictedSyntax = ["error", linkingOpenUrlRule, jsonLdHelmetScriptRule, searchLandmarkRoleRule];

// #4274: экраны игр общие для сайта и приложений. Веб-API и DOM-теги живут в
// платформенных парах вне `components/games` (`utils/viewFocus.*`,
// `utils/games/gameFileAction.*`, `utils/games/legacyGameProgress.*`), хранение —
// в `stores/gameProgressStore.ts`.
const gamesWebApiMessage =
  "components/games is shared with the apps (#4274): use a platform pair in utils/ (viewFocus, games/gameFileAction) or stores/gameProgressStore instead of browser globals.";
const gamesDomTagRule = {
  selector: "JSXOpeningElement[name.name=/^(a|details|summary)$/]",
  message:
    "components/games is shared with the apps (#4274): no DOM tags. Use a Pressable with aria-expanded for disclosure and a Pressable with href/hrefAttrs (or LinkPressable) for links.",
};
const gamesRestrictedGlobals = ["error",
  ...["window", "document", "localStorage", "sessionStorage"].map((name) => ({ name, message: gamesWebApiMessage })),
];

const baseIgnores = [
  "node_modules/",
  // Вендоренные сторонние пакеты (vendor/<pkg>/VENDORED.md) — чужой код в
  // исходном виде, как node_modules; линтуются у себя в апстриме (#2077).
  "vendor/",
  ".tmp/",
  ".tmp/**",
  ".expo/",
  ".expo-shared/",
  ".prod-build-tmp/",
  "dist/",
  "dist-stub/",
  "dist-web-analyze/",
  "dist-web-analyze-sm/",
  "dist-*-diag/",
  "dist-*-diag/**",
  "web-build/",
  "coverage/",
  "coverage-*/",
  "coverage-*/**",
  ".nyc_output/",
  "tmp/",
  "output/",
  "**/__pycache__/**",
  "**/*.pyc",
  ".claude/",
  ".claude/**",
  // Префиксный паттерн, а не директорийный: одиночный `.codex-temp-probe.js`
  // в корне назван по этой конвенции, но лежит рядом с каталогом (#1846).
  // `**/` обязателен: в `.gitignore` эти паттерны без ведущего слэша, поэтому
  // git игнорирует scratch на ЛЮБОЙ глубине. Паттерн без `**/` во flat-config
  // привязан к корню — вложенный `components/.codex-temp-probe.js` был бы
  // невидим git'у и линтовался бы, снова давая красный гейт при чистом
  // `git status` (#1846, тот же класс уровнем ниже).
  "**/.codex-temp*",
  "**/.codex-temp*/**",
  "**/.codex-debug*",
  "**/.codex-debug*/**",
  // Корневые одноразовые пробники сессий: `<имя>.tmp.<ext>` (#1846).
  "*.tmp.*",
  // Рабочие каталоги аудитов и временных прогонов (все перечислены в .gitignore)
  ".quest-audit/",
  ".quest-audit/**",
  ".quest-snapshots/",
  ".quest-snapshots/**",
  ".chk-web/",
  ".chk-web/**",
  ".chk-android/",
  ".chk-android/**",
  ".chk-e2e/",
  ".chk-e2e/**",
  ".tmp-article/",
  ".tmp-article/**",
  ".tmp-pdf-preview/",
  ".tmp-pdf-preview/**",
  ".debug-shots/",
  ".debug-shots/**",
  ".backup/",
  ".backup/**",
  "backup/",
  "backup/**",
  "dump/",
  "dump/**",
  "undefined/",
  "undefined/**",
  "travel-drafts/",
  "travel-drafts/**",
  "artifacts/",
  "artifacts/**",
  "lighthouse-reports/",
  "lighthouse-reports/**",
  "scripts/.workflows/",
  "scripts/.workflows/**",
  "scripts/.seo-*/",
  "scripts/.seo-*/**",
  "scripts/.fix-*/",
  "scripts/.fix-*/**",
  "scripts/.tmp-*",
  "scripts/.tmp-*/**",
  "scripts/.recover-ssg/",
  "scripts/.recover-ssg/**",
  "scripts/.migrate-description-images/",
  "scripts/.migrate-description-images/**",
  "scripts/.quest-review/",
  "scripts/.quest-review/**",
  "scripts/.index-cache/",
  "scripts/.index-cache/**",
  "playwright-report/",
  "playwright-report/**",
  "**/playwright-report/**",
  ".playwright-report-extracted/",
  ".playwright-report-extracted/**",
  ".playwright-mcp/",
  ".playwright-mcp/**",
  ".playwright-cli/",
  ".playwright-cli/**",
  "playwright-screenshots/",
  "playwright-screenshots/**",
  "test-results/",
  "e2e/.auth/",
  "e2e/.auth/**",
  "e2e/_flicker-shots/",
  "e2e/_flicker-shots/**",
  "e2e/__screenshots__/",
  "e2e/__screenshots__/**",
  // Нативные и bundler-артефакты сборки
  "android/",
  "android/**",
  ".gradle/",
  ".gradle/**",
  ".next/",
  ".swc/",
  ".turbo/",
  ".parcel-cache/",
  ".cache/",
  "jest-results.json",
  "jest-full.log",
  // Одноразовые диагностические скрипты в корне (напр. __map_diag*.mjs, _tmp-*.mjs).
  // Расширения перечислены ровно так же, как в `.gitignore`: асимметрия двух
  // контуров и есть дефект #1466 — git такой файл не пустит в коммит, а eslint
  // прочитает его локально и покрасит общий гейт (#1846).
  "__*.js",
  "__*.cjs",
  "__*.mjs",
  "__*.ts",
  "__*.tsx",
  "_tmp-*",
  "app/+html.tsx"
];

module.exports = [
  { ignores: baseIgnores },
  js.configs.recommended,
  prettier,
  {
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "module",
      parserOptions: {
        ecmaFeatures: {
          jsx: true
        }
      },
      globals: {
        ...globals.browser
      }
    },
    plugins: {
      "react-hooks": reactHooks
    },
    rules: {
      "no-unused-vars": "warn",
      "no-console": ["warn", { allow: ["warn", "error", "info"] }],
      "no-restricted-syntax": appRestrictedSyntax,
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn"
    }
  },
  {
    files: ["**/*.ts", "**/*.tsx"],
    languageOptions: {
      parser: tsParser,
      ecmaVersion: 2022,
      sourceType: "module",
      parserOptions: {
        ecmaFeatures: {
          jsx: true
        }
      },
      globals: {
        ...globals.browser
      }
    },
    plugins: {
      "@typescript-eslint": tsPlugin
    },
    rules: {
      "no-undef": "off",
      "no-console": ["warn", { allow: ["warn", "error", "info"] }],
      "no-restricted-syntax": appRestrictedSyntax,
      "no-unused-vars": "off",
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_"
        }
      ],
      "@typescript-eslint/ban-ts-comment": [
        "warn",
        {
          "ts-ignore": "allow-with-description",
          "ts-expect-error": "allow-with-description",
          "ts-nocheck": true,
          minimumDescriptionLength: 10
        }
      ]
    }
  },
  // B1: Prevent new `any` in core modules (api, hooks, stores)
  {
    files: ["api/**/*.ts", "hooks/**/*.ts", "stores/**/*.ts"],
    rules: {
      "@typescript-eslint/no-explicit-any": [
        "warn",
        {
          fixToUnknown: true
        }
      ]
    }
  },
  {
    files: ["utils/externalLinks.ts"],
    rules: {
      "no-restricted-syntax": "off"
    }
  },
  {
    files: ["components/games/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-globals": gamesRestrictedGlobals,
      "no-restricted-syntax": [...appRestrictedSyntax, gamesDomTagRule]
    }
  },
  {
    files: ["__mocks__/**/*.js"],
    languageOptions: {
      globals: {
        ...globals.node,
        ...globals.browser
      }
    },
    rules: {
      "no-redeclare": "off"
    }
  },
  {
    files: [
      "scripts/**/*.{js,ts,mjs,cjs}",
      "tools/ios-device-uitests/run.js",
      ".grok/**/*.{js,mjs,cjs}",
      // Хуки адаптера Codex — зеркало `.claude/hooks`: Node-скрипты гейтов борда,
      // линтуются как адаптер `.grok`, а не прячутся в `baseIgnores` (#3281).
      ".codex/hooks/**/*.{js,mjs,cjs}",
      "*.config.{js,ts,mjs,cjs}",
      ".*rc.{js,cjs,mjs,ts}",
      "babel.config.*",
      "metro.config.*"
    ],
    languageOptions: {
      globals: {
        ...globals.node
      }
    },
    rules: {
      "no-console": "off"
    }
  },
  {
    files: ["entry.js", "metro-stubs/**/*.js"],
    languageOptions: {
      globals: {
        ...globals.node
      }
    }
  },
  {
    files: ["utils/runtimeConfigContract.js"],
    languageOptions: {
      globals: {
        ...globals.node
      }
    }
  },
  {
    files: [
      "**/__tests__/**/*.{js,jsx,ts,tsx}",
      "**/?(*.)+(spec|test).{js,jsx,ts,tsx}",
      "tests/**/*.{js,jsx,ts,tsx}",
      "e2e/**/*.{js,ts}"
    ],
    languageOptions: {
      globals: {
        ...globals.jest,
        ...globals.node,
        ...globals.browser
      }
    },
    rules: {
      "no-console": "off"
    }
  }
];
