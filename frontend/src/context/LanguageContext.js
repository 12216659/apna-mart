import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import i18n, { SUPPORTED_LANGUAGES, detectDeviceLanguage } from '../i18n';
import { STORAGE_KEYS } from '../config/constants';
import * as storage from '../services/storageService';
import { setRequestLanguage } from '../services/apiClient';

const LanguageContext = createContext(null);

export function LanguageProvider({ children }) {
  const [lang, setLang] = useState('en');
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      const saved = await storage.getJSON(STORAGE_KEYS.LANGUAGE);
      const initial = SUPPORTED_LANGUAGES.includes(saved) ? saved : detectDeviceLanguage();
      await i18n.changeLanguage(initial);
      setRequestLanguage(initial);
      if (alive) {
        setLang(initial);
        setReady(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const changeLanguage = useCallback(async (next) => {
    if (!SUPPORTED_LANGUAGES.includes(next)) return;
    await i18n.changeLanguage(next);
    setRequestLanguage(next);
    setLang(next);
    await storage.setJSON(STORAGE_KEYS.LANGUAGE, next);
  }, []);

  const value = useMemo(() => ({ lang, ready, changeLanguage }), [lang, ready, changeLanguage]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguage must be used inside LanguageProvider');
  return ctx;
}
