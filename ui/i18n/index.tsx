import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import en from './locales/en.json';
import { LANGUAGES, LangCode } from './languages';

export type Key = keyof typeof en.ui;
/** whether the page has its own text under this key: an alert's kind arrives as data */
export const isKey = (key: string): key is Key => key in en.ui;
type Dict = { ui?: Partial<Record<Key, string>>; phrases?: Record<string, string> };
type Vars = Record<string, string | number>;
type DateParts = { weekday?: 'short' | 'long'; day?: boolean; month?: boolean; year?: boolean; time?: boolean };

// Each language file is its own chunk, fetched only when that language is picked.
const files = import.meta.glob<{ default: Dict }>(['./locales/*.json', '!./locales/en.json']);
const STORE = 'dicra-weather-language';

const fill = (text: string, vars?: Vars) =>
  vars ? text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : text;

// The visitor's earlier choice, else the browser's language when it is one of ours, else English.
const firstLanguage = (): LangCode => {
  try {
    const saved = localStorage.getItem(STORE);
    if (LANGUAGES.some((l) => l.code === saved)) return saved as LangCode;
  } catch {
    // storage blocked: fall through
  }
  for (const tag of navigator.languages ?? []) {
    const hit = LANGUAGES.find((l) => l.code === tag.toLowerCase().split('-')[0]);
    if (hit) return hit.code;
  }
  return 'en';
};

// Browsers have date words for only some Indian languages (Punjabi, Nepali and Konkani come out as "M12 2, Wed",
// Odia, Santali, Manipuri and others fall back to English). English uses the browser; the other languages use the
// weekday and month names in their file, day before month, with 24-hour time as IMD's bulletins write it.
const pad = (n: number) => String(n).padStart(2, '0');
const formatDate = (d: Date, parts: DateParts, dict: Dict | null, rtl: boolean): string => {
  const names = (key: Key) => (dict?.ui?.[key] ?? '').split(',');
  const short = names('date.weekdays'), long = names('date.weekdaysLong'), months = names('date.months');
  if (!dict || short.length !== 7 || long.length !== 7 || months.length !== 12) {
    return d.toLocaleString('en-IN', {
      ...(parts.weekday && { weekday: parts.weekday }),
      ...(parts.day && { day: 'numeric' }),
      ...(parts.month && { month: 'short' }),
      ...(parts.year && { year: 'numeric' }),
      ...(parts.time && { hour: '2-digit', minute: '2-digit' }),
    });
  }
  const dayMonth = [parts.day && String(d.getDate()), parts.month && months[d.getMonth()], parts.year && String(d.getFullYear())]
    .filter(Boolean).join(' ');
  const text = [parts.weekday && (parts.weekday === 'long' ? long : short)[d.getDay()], dayMonth].filter(Boolean).join(rtl ? '، ' : ', ');
  return parts.time ? `${text}${text ? ' ' : ''}${pad(d.getHours())}:${pad(d.getMinutes())}` : text;
};

const fonts = new Set<string>();
const loadFont = (family: string) => {
  if (!family || fonts.has(family)) return;
  fonts.add(family);
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?family=${family.replace(/ /g, '+')}:wght@400;700&display=swap`;
  document.head.appendChild(link);
};

type I18n = {
  lang: LangCode;
  setLang: (code: LangCode) => void;
  /** a date or time in the chosen language, with 0 to 9 digits to match the readings */
  date: (d: Date, parts: DateParts) => string;
  /** the page's own text */
  t: (key: Key, vars?: Vars) => string;
  /** text that arrives in English from IMD or Sachet: translated when the language has it, else as it came */
  tx: (text: string | null | undefined) => string;
  /** like t, with page elements (a bold place name) in the placeholders, wherever the language puts them */
  tn: (key: Key, nodes: Record<string, React.ReactNode>) => React.ReactNode;
};

const Context = createContext<I18n | null>(null);

export const I18nProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<LangCode>(firstLanguage);
  const [dict, setDict] = useState<Dict | null>(null);
  const meta = LANGUAGES.find((l) => l.code === lang) ?? LANGUAGES[0];

  useEffect(() => {
    let current = true;
    const root = document.documentElement;
    root.lang = lang;
    root.dir = meta.rtl ? 'rtl' : 'ltr';
    root.style.setProperty('--script-font', meta.font ? `"${meta.font}"` : 'sans-serif');
    loadFont(meta.font);
    const load = files[`./locales/${lang}.json`];
    if (lang === 'en' || !load) {
      setDict(null); // English, or no file for the language: never the previous language's words
    } else {
      load()
        .then((m) => current && setDict(m.default))
        .catch(() => current && setDict(null)); // offline: English
    }
    return () => {
      current = false;
    };
  }, [lang, meta.font, meta.rtl]);

  const setLang = useCallback((code: LangCode) => {
    setLangState(code);
    try {
      localStorage.setItem(STORE, code);
    } catch {
      // storage blocked: the choice lasts for this visit
    }
  }, []);

  const value = useMemo<I18n>(
    () => ({
      lang,
      setLang,
      date: (d, parts) => formatDate(d, parts, dict, meta.rtl),
      t: (key, vars) => fill(dict?.ui?.[key] ?? en.ui[key], vars),
      tx: (text) => (text ? dict?.phrases?.[text] ?? text : ''),
      tn: (key, nodes) =>
        (dict?.ui?.[key] ?? en.ui[key]).split(/(\{\w+\})/).map((part, i) => {
          const name = /^\{(\w+)\}$/.exec(part)?.[1];
          return <React.Fragment key={i}>{name && name in nodes ? nodes[name] : part}</React.Fragment>;
        }),
    }),
    [lang, setLang, meta.rtl, dict]
  );

  return <Context.Provider value={value}>{children}</Context.Provider>;
};

export const useI18n = (): I18n => {
  const ctx = useContext(Context);
  if (!ctx) throw new Error('useI18n outside I18nProvider');
  return ctx;
};
