import React, { createContext, useContext, useEffect, useState } from 'react';
import { translations, type TranslationKey } from './translations';

export type Language = keyof typeof translations;
export type Translate = (key: string, values?: Record<string, string | number>, fallback?: string) => string;

const defaultLanguage: Language = 'zh-CN';
const languageStorageKey = 'taskflow.language';

function preferredLanguage(): Language {
  try {
    const value = localStorage.getItem(languageStorageKey);
    if (value && Object.hasOwn(translations, value)) return value as Language;
  } catch {
    // The app can use the default when browser storage is unavailable.
  }
  return defaultLanguage;
}

const LanguageContext = createContext<{
  language: Language;
  setLanguage: (language: Language) => void;
  t: Translate;
}>({
  language: defaultLanguage,
  setLanguage: () => {},
  t: (key, _values, fallback = key) => fallback,
});

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguage] = useState(preferredLanguage);

  useEffect(() => {
    document.documentElement.lang = language;
    try {
      localStorage.setItem(languageStorageKey, language);
    } catch {
      // Language still applies to the current session when storage is restricted.
    }
  }, [language]);

  const t: Translate = (key, values, fallback = key) => {
    const messages = translations[language];
    const template = Object.hasOwn(messages, key) ? messages[key as TranslationKey] : fallback;
    return values ? template.replace(/\{(\w+)\}/g, (match, name) => String(values[name] ?? match)) : template;
  };

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t }}>
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = () => useContext(LanguageContext);
