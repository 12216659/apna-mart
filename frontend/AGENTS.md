This is the APNA MART Expo / React Native app (JavaScript). Read `../docs/ARCHITECTURE.md` before changing structure.

## Project rules (override the generic Expo template guidance)

- **Navigation is React Navigation**, not Expo Router (approved architecture). Navigators live in `src/navigation/`; `RootNavigator` mounts exactly one role navigator.
- **JavaScript**, not TypeScript.
- Layers: `screens → hooks/context → services → apiClient`. ESLint enforces it (`eslint.config.js`). Screens/components never call `fetch` or import `apiClient`.
- All user-facing strings go through i18n (`src/i18n/{en,te,hi}.json`; a test checks the three files have identical keys).
- Never compute prices, fees, stock, totals or eligibility in the app – display backend values.
- Tokens only via `storageService.setTokens` (SecureStore).
- Use tokens from `src/theme`; never raw hex in components.

## Expo version

SDK 58. Expo changes between SDKs – check `https://docs.expo.dev/versions/v58.0.0/` rather than memory.

## Commands

```bash
npx expo install <package>   # always, for SDK-compatible versions
npx expo start               # dev server (web: --web)
npm run lint                 # expo lint
npm test                     # jest
npm run qa                   # static QA checks (i18n parity/usage, no raw hex, no dup testID…)
npx expo-doctor
```

See `../docs/TESTING.md` for the full test strategy (Jest + QA checks + Maestro E2E, F12).

## Native builds

`ios/` and `android/` are generated (CNG) – never edit by hand. MapLibre (F3) needs a development build (`eas build --profile development`), not Expo Go.
