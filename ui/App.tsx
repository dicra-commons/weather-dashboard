import React, { useState, useEffect } from 'react';
import { MapPin } from 'lucide-react';
import { Header } from './components/Header';
import { WeatherStationInfo } from './components/WeatherStationInfo';
import { CurrentWeather } from './components/CurrentWeather';
import { Forecast } from './components/Forecast';
import { ForecastChart } from './components/ForecastChart';
import { AlertsPanel } from './components/AlertsPanel';
import { MapBlock } from './components/MapBlock';
import { PageSkeleton } from './components/PageSkeleton';
import { SiteFooter } from './components/SiteFooter';
import { useI18n } from './i18n';
import { WeatherData } from './types';
import { clearDataCache, fetchForecastByLocation, nextUpdate } from './api';

// The place last loaded, kept in this browser only: a reload opens on it, a first visit on the default place.
const LAST_KEY = 'dicra-weather-last-place';
type Spot = { lat: number; lon: number; label?: string };
const DEFAULT_PLACE: Spot = {
  lat: Number(import.meta.env.VITE_DEFAULT_LATITUDE ?? 23.07),
  lon: Number(import.meta.env.VITE_DEFAULT_LONGITUDE ?? 72.6167),
  label: import.meta.env.VITE_DEFAULT_LABEL ?? "Ahmedabad, Gujarat",
};
const lastPlace = (): Spot | null => {
  try {
    const p = JSON.parse(localStorage.getItem(LAST_KEY) || 'null');
    // the lookup's box: an entry outside it (edited by hand, or from another build) would open the page on an error
    const inIndia = !!p && Number.isFinite(p.lat) && Number.isFinite(p.lon) && p.lat >= 5 && p.lat <= 40 && p.lon >= 65 && p.lon <= 100;
    return inIndia ? { lat: p.lat, lon: p.lon, label: typeof p.label === 'string' && p.label ? p.label : undefined } : null;
  } catch {
    return null; // storage blocked or not JSON: the default place
  }
};

const App: React.FC = () => {
  const { t, tn } = useI18n();
  const [data, setData] = useState<WeatherData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [location, setLocation] = useState<Spot>(() => lastPlace() ?? DEFAULT_PLACE);
  // The place the data on screen belongs to; it follows `location` once that place's answer is in.
  const [shown, setShown] = useState(location);
  const [refreshes, setRefreshes] = useState(0); // bumped when new readings are due

  // No auto-geolocation on load; defaults stay until user clicks "use my location"

  // First load and every new place. The page stays on screen while a new place loads, so a late answer for an
  // older place is dropped instead of replacing a newer one.
  useEffect(() => {
    let current = true;
    setLoading(true);
    fetchForecastByLocation(location.lat, location.lon)
      .then((resp) => {
        if (!current) return;
        setData(resp);
        setShown(location);
        // Saved once its answer is in, so a place that fails to load is never the one a reload opens on. The default
        // place is not saved: a visitor who never chose a place follows the default if it changes.
        if (location !== DEFAULT_PLACE) {
          try {
            localStorage.setItem(LAST_KEY, JSON.stringify(location));
          } catch { /* storage blocked: the default place next time */ }
        }
      })
      .catch((err) => {
        console.error(err);
        if (current) setError("Unable to load weather data");
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [location, refreshes]);

  // The station card says when the next readings are due; at that time a page left open fetches them itself.
  const updateAt = data ? nextUpdate(data.updatedAt) : null;
  useEffect(() => {
    if (!updateAt) return;
    const timer = window.setTimeout(() => {
      clearDataCache();
      setRefreshes((n) => n + 1);
    }, Math.max(1000, updateAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [updateAt, refreshes]);

  // the name the cards measure from: the first part of the label, "Ahmedabad" of "Ahmedabad, Gujarat"
  const place = shown.label?.split(",")[0].trim() || t('place.yourLocation');

  if (error) {
    return (
      <div className="min-h-screen bg-bonewhite flex items-center justify-center">
        <div className="text-center text-charcoal">
          <p className="font-semibold text-lg">{t('page.error')}</p>
          <p className="text-sm text-gray-500">{t('page.errorHint')}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-bonewhite bg-noise font-sans text-charcoal pb-12">
      <Header
        onLocationSelected={(lat, lon, label) => {
          setLocation({ lat, lon, label });
        }}
      />
      
      <main className="max-w-7xl mx-auto px-4 sm:px-6">
        {/* The place the page is for: a searched place, the visitor's own location, or the default. */}
        <p className="flex items-start gap-2 mb-4 text-sm sm:text-base text-charcoal">
          <MapPin size={18} className="text-olive shrink-0 mt-0.5" />
          <span className="text-slate">
            {tn(loading ? 'place.loadingFor' : 'place.weatherFor', {
              place: <span className="font-semibold text-charcoal">{location.label ?? t('place.yourLocation')}</span>,
            })}
          </span>
        </p>
        {/* First load: placeholders in the shape of the cards. A new place later dims the cards instead. */}
        {!data ? (
          <PageSkeleton />
        ) : (
        <div
          aria-busy={loading}
          className={`grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 transition-opacity duration-200 ${loading ? "opacity-50" : ""}`}
        >
          {/* Station Info & Current Weather */}
          {data.station && data.current ? (
            <>
              <div className="col-span-1 h-full">
                <WeatherStationInfo
                  station={data.station}
                  from={place}
                  nextUpdate={updateAt}
                />
              </div>
              <div className="col-span-1 md:col-span-1 lg:col-span-2 h-full">
                <CurrentWeather weather={data.current} />
              </div>

              {/* Map */}
              <MapBlock station={data.station} origin={shown} />
            </>
          ) : (
            <div className="col-span-1 md:col-span-2 lg:col-span-3 bg-softclay/50 border border-olive/20 rounded-2xl p-6 text-charcoal">
              {t('page.noReadings')}
            </div>
          )}

          {/* Forecast */}
          <Forecast daily={data.daily} source={data.forecastSource} />

          {/* The days to come as a chart: temperature from the city forecast, rain and warnings from the district's */}
          <ForecastChart daily={data.daily} source={data.forecastSource} district={data.district} />

          {/* Alerts: near the place first, the card's own switch shows all of India */}
          <AlertsPanel alerts={data.alerts} place={place} />

        </div>
        )}
      </main>
      <SiteFooter />
    </div>
  );
};

export default App;
