import React, { useEffect, useRef, useState } from 'react';
import { Search, MapPin, LocateFixed, History, X, Languages } from 'lucide-react';
import dicraLogo from '../assets/images/nabard-dicra-undp.png';
import { Key, useI18n } from '../i18n';
import { LANGUAGES, LangCode } from '../i18n/languages';

// DiCRA's logo as on dicra.nabard.org and the other DiCRA dashboards: the NABARD, DiCRA and UNDP lockup, same file.

type HeaderProps = {
  onLocationSelected?: (lat: number, lon: number, label?: string) => void;
};

type Suggestion = {
  label: string;
  lat: number;
  lon: number;
};

// DiCRA's own place search (about 1.3 million Indian towns, villages and districts from OpenStreetMap, also used by
// the geospatial and livestock dashboards). Production calls it on its own site, the dev server through its proxy,
// pre-prod on the pre-prod API, which allows the pre-prod weather site.
const PLACE_API =
  import.meta.env.VITE_PLACE_API_URL ||
  (import.meta.env.DEV || import.meta.env.BASE_URL === "/weather/"
    ? "/api/v2/"
    : "https://api.dicra-pre-prod.dev2prod.co/api/v2/");

const findPlaces = async (q: string, signal?: AbortSignal): Promise<Suggestion[]> => {
  const res = await fetch(`${PLACE_API}place/search?q=${encodeURIComponent(q)}&limit=6&country_code=in`, { signal });
  if (!res.ok) throw new Error(`place search ${res.status}`);
  const json = await res.json();
  return ((Array.isArray(json) ? json : json?.data) ?? [])
    .map((p: any) => ({ label: String(p.display_name || "").replace(/, India$/, ""), lat: Number(p.lat), lon: Number(p.lon) }))
    .filter((p: Suggestion) => p.label && Number.isFinite(p.lat) && Number.isFinite(p.lon));
};

// A latitude and longitude typed into the search box: "9.9312, 76.2673", "9.9312 76.2673", "9.9312°N 76.2673°E",
// or longitude first when the letters or the numbers say so (India's latitudes and longitudes do not overlap).
// A place when it is a point in India (the box the lookup accepts), false while the text is still only numbers
// (half typed, or a point outside India), null for anything else, which is a place name for the place API.
const NUMBER = String.raw`[-+]?\d{1,3}(?:\.\d*)?`;
const POINT = new RegExp(String.raw`^(${NUMBER})\s*°?\s*([NSEW])?\s*[,;\s]\s*(${NUMBER})\s*°?\s*([NSEW])?$`, "i");
const coordsOf = (q: string): Suggestion | false | null => {
  if (!/^[-+]?\d{1,3}(?:[.,;\s°]|$)[-+\d.,;\s°NSEW]*$/i.test(q)) return null;
  const m = POINT.exec(q);
  if (!m) return false;
  let [lat, lon] = [Number(m[1]), Number(m[3])];
  if (/[EW]/i.test(m[2] ?? "") || /[NS]/i.test(m[4] ?? "") || (lat > 40 && lon <= 40)) [lat, lon] = [lon, lat];
  if (/[SW]/i.test(`${m[2] ?? ""}${m[4] ?? ""}`) || !(lat >= 5 && lat <= 40 && lon >= 65 && lon <= 100)) return false;
  // no comma in the name (the page shortens a place name at its first comma), and left to right in every language
  return { label: `\u2066${lat.toFixed(4)}°N ${lon.toFixed(4)}°E\u2069`, lat, lon };
};

// Recent searches, like YouTube's and Google's, kept in this browser only (localStorage), never sent anywhere.
// Each entry keeps the place's coordinates, so picking it goes straight there without asking the place API.
const RECENT_KEY = "dicra-weather-recent-places";
const RECENT_MAX = 8;
const isPlace = (p: any): p is Suggestion =>
  !!p && typeof p.label === "string" && p.label !== "" && Number.isFinite(p.lat) && Number.isFinite(p.lon);
const samePlace = (a: Suggestion, b: Suggestion) => a.label.toLowerCase() === b.label.toLowerCase();
const storageWorks = (() => {
  try {
    localStorage.setItem(`${RECENT_KEY}-test`, "1");
    localStorage.removeItem(`${RECENT_KEY}-test`);
    return true;
  } catch {
    return false; // storage blocked: the list lasts until the page is closed
  }
})();
const loadRecent = (): Suggestion[] => {
  if (!storageWorks) return [];
  try {
    const saved = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
    return Array.isArray(saved) ? saved.filter(isPlace).slice(0, RECENT_MAX) : [];
  } catch {
    return [];
  }
};
const saveRecent = (items: Suggestion[]) => {
  if (!storageWorks) return;
  try {
    if (items.length) localStorage.setItem(RECENT_KEY, JSON.stringify(items));
    else localStorage.removeItem(RECENT_KEY);
  } catch {
    // quota or storage blocked since load: keep the list in memory only
  }
};

export const Header: React.FC<HeaderProps> = ({ onLocationSelected }) => {
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [locating, setLocating] = useState(false);
  // a message under the search box, kept as a key so it follows a change of language
  const [notice, setNotice] = useState<{ key: Key; vars?: Record<string, string> } | null>(null);
  const { t, lang, setLang } = useI18n();
  const [recent, setRecent] = useState<Suggestion[]>(loadRecent);
  const [open, setOpen] = useState(false); // the search box is in use: show recent searches
  const formRef = useRef<HTMLFormElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  // A tap or click outside the search closes its results. pointerdown, because iOS Safari sends no
  // mouse events for taps on parts of the page that are not clickable.
  useEffect(() => {
    const close = (e: PointerEvent) => {
      if (formRef.current && !formRef.current.contains(e.target as Node)) {
        setSuggestions([]);
        setNotice(null);
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, []);

  // Every change starts from what is stored now, so another tab's "Clear all" is not undone by this one.
  const editRecent = (change: (items: Suggestion[]) => Suggestion[]) => {
    const next = change(storageWorks ? loadRecent() : recent).slice(0, RECENT_MAX);
    saveRecent(next);
    setRecent(next);
  };
  const removeRecent = (place: Suggestion) => {
    editRecent((items) => items.filter((r) => !samePlace(r, place)));
    inputRef.current?.focus({ preventScroll: true }); // the removed row's button is gone, keep focus in the search
  };

  const choose = (s: Suggestion) => {
    editRecent((items) => [s, ...items.filter((r) => !samePlace(r, s))]);
    setSuggestions([]);
    setNotice(null);
    setQuery("");
    setOpen(false);
    onLocationSelected?.(s.lat, s.lon, s.label);
  };

  // Suggestions while typing, from 3 characters (the API refuses fewer): 300 ms after the last key, and a newer
  // key cancels the older request so a slow answer never replaces a newer one.
  useEffect(() => {
    const q = query.trim();
    setNotice(null);
    const point = coordsOf(q);
    if (point !== null || q.length < 3) {
      setSuggestions(point ? [point] : []); // coordinates are offered as they stand, without asking the place API
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const found = await findPlaces(q, controller.signal);
        setSuggestions(found);
        if (!found.length) setNotice({ key: 'search.notFound', vars: { query: q } });
      } catch (err) {
        if ((err as Error).name !== "AbortError") setNotice({ key: 'search.unavailable' });
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 300);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  // Enter, the phone keyboard's search key or the magnifier goes to the best match for what is typed now.
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    const point = coordsOf(q);
    if (point === false) return setNotice({ key: 'search.notFound', vars: { query: q } });
    if (!point && q.length < 3) return;
    inputRef.current?.blur(); // closes the phone keyboard
    if (point) return choose(point);
    try {
      const [best] = await findPlaces(q);
      if (best) choose(best);
      else setNotice({ key: 'search.notFound', vars: { query: q } });
    } catch {
      setNotice({ key: 'search.unavailable' });
    }
  };

  const locate = () => {
    if (!navigator.geolocation) {
      setNotice({ key: 'location.unsupported' });
      return;
    }
    setLocating(true);
    setNotice({ key: 'location.finding' });
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        setNotice(null);
        onLocationSelected?.(pos.coords.latitude, pos.coords.longitude); // no name: the page says "your location"
      },
      (err) => {
        setLocating(false);
        setNotice({ key: err.code === err.PERMISSION_DENIED ? 'location.blocked' : 'location.failed' });
      },
      // A network fix is close enough to pick the nearest station. Waiting for GPS often runs past the timeout indoors.
      { enableHighAccuracy: false, timeout: 15000 }
    );
  };

  // With an empty box, all recent searches. While typing, the recent ones that contain the text (at most 3) above
  // the place API's suggestions, without repeating a place.
  const typed = query.trim().toLowerCase();
  const recentShown = !open ? [] : typed ? recent.filter((r) => r.label.toLowerCase().includes(typed)).slice(0, 3) : recent;
  const fresh = suggestions.filter((s) => !recentShown.some((r) => samePlace(r, s)));

  return (
    <header className="sticky top-0 z-50 bg-bonewhite/80 backdrop-blur-md border-b border-olive/10 px-6 py-4 mb-6">
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-y-3">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <h1 className="m-0 shrink-0">
            {/* 1024 by 271, the logo's own proportions */}
            <img src={dicraLogo} alt={`NABARD, ${t('header.logoLabel')}, UNDP`} className="block h-10 w-[151px] sm:h-12 sm:w-[181px]" />
          </h1>
          <p className="ps-3 border-s border-ashgray/60 text-[10px] leading-snug text-slate uppercase tracking-widest font-semibold">
            <span className="hidden sm:inline">{t('header.portalLine1')}<br />{t('header.portalLine2')}</span>
            <span className="sm:hidden">{t('header.portalShort')}</span>
          </p>
        </div>

        {/* On phones the search takes its own full-width row under the logo. */}
        <form
          role="search"
          onSubmit={submit}
          ref={formRef}
          className="order-last w-full flex md:order-none md:w-auto md:flex-1 md:max-w-md md:mx-8"
        >
          <div className="relative w-full">
            <button
              type="submit"
              aria-label={t('search.submit')}
              className="absolute start-1 top-1/2 -translate-y-1/2 p-2 text-slate hover:text-olive"
            >
              <Search size={16} />
            </button>
            {/* 16px text on phones: iPhones zoom the page into any smaller input when it is tapped. The placeholder alone
                may be 15px (it does not count for the zoom), so the longer languages fit a 320px phone. */}
            <input
              ref={inputRef}
              type="text"
              enterKeyHint="search"
              autoComplete="off"
              aria-label={t('search.label')}
              placeholder={t('search.placeholder')}
              className="w-full ps-10 pe-4 py-2 bg-white/50 border border-ashgray rounded-full text-base md:text-sm text-ellipsis max-md:placeholder:text-[15px] focus:outline-none focus:ring-2 focus:ring-olive/20 transition-all placeholder:text-slate"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onFocus={() => {
                setOpen(true);
                if (storageWorks) setRecent(loadRecent()); // another tab may have changed the list
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setOpen(false);
                  setSuggestions([]);
                  setNotice(null);
                }
              }}
            />
            {loading && (
              <div className="absolute end-3 top-1/2 -translate-y-1/2 text-xs text-slate">
                ...
              </div>
            )}
            {/* Results under the box: recent searches and suggestions, then a notice (the live region stays in place). */}
            <div className="absolute mt-1 w-full z-20 space-y-1">
              {(recentShown.length > 0 || fresh.length > 0) && (
                <div className="bg-white border border-ashgray rounded-xl shadow-lg overflow-hidden">
                  {recentShown.length > 0 && !typed && (
                    <div className="flex items-center justify-between ps-3 pe-2 pt-2 pb-1">
                      <span className="text-[11px] uppercase tracking-wider font-semibold text-slate">{t('search.recent')}</span>
                      <button
                        type="button"
                        className="px-2 py-1 rounded-md text-xs font-semibold text-terracotta hover:bg-terracotta/10"
                        onClick={() => editRecent(() => [])}
                      >
                        {t('search.clearAll')}
                      </button>
                    </div>
                  )}
                  {recentShown.map((r) => (
                    <div key={`recent-${r.label}`} className="flex items-center hover:bg-olive/10">
                      <button
                        type="button"
                        className="flex-1 min-w-0 text-start ps-3 pe-1 py-2 flex items-center gap-2 text-sm text-charcoal"
                        onClick={() => choose(r)}
                      >
                        <History size={14} className="text-slate shrink-0" />
                        <span className="truncate">{r.label}</span>
                      </button>
                      <button
                        type="button"
                        aria-label={t('search.remove', { place: r.label })}
                        title={t('search.removeShort')}
                        className="shrink-0 p-2 me-1 rounded-full text-slate hover:text-charcoal hover:bg-ashgray/50"
                        onClick={() => removeRecent(r)}
                      >
                        <X size={14} />
                      </button>
                    </div>
                  ))}
                  {fresh.map((s, idx) => (
                    <button
                      type="button"
                      key={`${s.label}-${idx}`}
                      className="w-full text-start px-3 py-2 hover:bg-olive/10 flex items-center gap-2 text-sm text-charcoal"
                      onClick={() => choose(s)}
                    >
                      <MapPin size={14} className="text-olive shrink-0" />
                      <span className="truncate">{s.label}</span>
                    </button>
                  ))}
                </div>
              )}
              <p
                aria-live="polite"
                className={
                  notice
                    ? "bg-white border border-ashgray rounded-xl shadow-lg px-3 py-2 text-sm text-charcoal"
                    : "sr-only"
                }
              >
                {notice ? t(notice.key, notice.vars) : ''}
              </p>
            </div>
          </div>
        </form>

        <div className="flex items-center gap-2 sm:gap-3">
          {/* The language menu is the device's own list (easiest on phones), under a globe button. */}
          <div className="relative rounded-full focus-within:ring-2 focus-within:ring-olive/30">
            <span className="inline-flex items-center justify-center gap-1.5 h-10 min-w-10 px-2.5 rounded-full border border-ashgray text-charcoal">
              <Languages size={18} />
              <span className="hidden sm:inline text-sm">{LANGUAGES.find((l) => l.code === lang)?.name}</span>
            </span>
            <select
              aria-label={t('header.language')}
              title={t('header.language')}
              value={lang}
              onChange={(e) => setLang(e.target.value as LangCode)}
              className="absolute inset-0 w-full opacity-0 cursor-pointer"
            >
              {LANGUAGES.map((l) => (
                <option key={l.code} value={l.code} lang={l.code}>
                  {l.name}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            aria-label={t('location.use')}
            title={t('location.use')}
            disabled={locating}
            className="inline-flex items-center justify-center w-10 h-10 rounded-full border border-ashgray hover:border-olive/70 hover:text-olive transition-colors"
            onClick={locate}
          >
            <LocateFixed className={locating ? 'animate-pulse' : ''} size={18} />
          </button>
        </div>
      </div>
    </header>
  );
};
