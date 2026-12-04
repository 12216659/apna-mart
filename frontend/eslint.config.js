// Flat ESLint config: Expo defaults + the architecture's one-direction layer rules (docs/ARCHITECTURE.md §1).
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

const noFetch = {
  selector: "CallExpression[callee.name='fetch']",
  message: 'Use a service in src/services (which uses apiClient), never fetch directly.',
};

module.exports = defineConfig([
  expoConfig,
  { ignores: ['dist/*', 'web-build/*', '.expo/*', 'node_modules/*'] },
  {
    files: ['jest.setup.js', 'src/**/__tests__/**'],
    languageOptions: { globals: { jest: 'readonly', describe: 'readonly', it: 'readonly', expect: 'readonly', beforeEach: 'readonly', beforeAll: 'readonly', afterEach: 'readonly', afterAll: 'readonly', require: 'readonly', global: 'readonly' } },
  },
  {
    files: ['src/screens/**', 'src/components/**', 'src/navigation/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['**/services/apiClient', 'axios'], message: 'UI must not call the API client. Go through a hook/context → service.' },
          ],
        },
      ],
      'no-restricted-syntax': ['error', noFetch],
    },
  },
  {
    files: ['src/components/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['**/services/*', 'axios'], message: 'Shared components are presentational: no services. Receive data via props.' },
            { group: ['**/screens/*'], message: 'Components must not import screens.' },
          ],
        },
      ],
    },
  },
  {
    files: ['src/services/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['**/screens/*', '**/components/*', '**/context/*', '**/hooks/*', '**/navigation/*'], message: 'Services are the lower layer: they must not import UI, hooks or context.' },
          ],
        },
      ],
    },
  },
  {
    files: ['src/**'],
    // apiClient talks to our backend; geocoder talks to the configured external geocoding provider.
    ignores: ['src/services/apiClient.js', 'src/services/geocoder.js', 'src/**/__tests__/**'],
    rules: { 'no-restricted-syntax': ['error', noFetch] },
  },
]);
