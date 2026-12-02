import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { getLocales } from 'expo-localization';

import en from './en.json';
import te from './te.json';
import hi from './hi.json';

export const SUPPORTED_LANGUAGES = ['en', 'te', 'hi'];

export function detectDeviceLanguage() {
  const code = getLocales()?.[0]?.languageCode;
  return SUPPORTED_LANGUAGES.includes(code) ? code : 'en';
}

if (!i18n.isInitialized) {
  // eslint-disable-next-line import/no-named-as-default-member -- i18next's documented init API
  i18n.use(initReactI18next).init({
    resources: { en: { translation: en }, te: { translation: te }, hi: { translation: hi } },
    lng: 'en',
    fallbackLng: 'en',
    supportedLngs: SUPPORTED_LANGUAGES,
    interpolation: { escapeValue: false }, // React already escapes output
    returnNull: false,
  });
}

export default i18n;
