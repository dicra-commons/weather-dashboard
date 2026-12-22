import React from 'react';
import { WeatherStation } from '../types';
import { MapPin, Clock, Radio, RefreshCw } from 'lucide-react';
import { useI18n } from '../i18n';

interface Props {
  station: WeatherStation;
  from: string; // the place the distance is measured from
  nextUpdate: number | null; // when the page fetches the next hourly readings
}

// Right to left text would show "23.08°N" as "N°23.08": each coordinate is isolated left to right (LRI ... PDI).
const ltr = (text: string) => text.replace(/-?\d+(?:\.\d+)?°[NSEW]/g, (m) => `\u2066${m}\u2069`);

export const WeatherStationInfo: React.FC<Props> = ({ station, from, nextUpdate }) => {
  const { t, tx, date } = useI18n();
  // the reading's time in the chosen language, none for a missing, broken or future time
  const lastUpdated = (() => {
    const parsed = new Date(station.lastUpdated || '');
    if (isNaN(parsed.getTime()) || parsed > new Date()) return null;
    return date(parsed, { day: true, month: true, time: true });
  })();

  return (
    <div className="h-full flex flex-col bg-softclay/50 border border-olive/20 backdrop-blur-md rounded-2xl p-6 shadow-sm hover:shadow-md transition-all duration-300">
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-olive font-bold uppercase tracking-wider text-sm flex items-center gap-2">
          <Radio size={16} /> {t('station.title')}
        </h2>
      </div>
      
      <div className="flex-1 flex flex-col justify-center gap-6">
        <div className="flex items-start gap-4">
          {/* on phones the name gets the card's full width */}
          <div className="hidden sm:block mt-1 p-3 bg-terracotta/10 rounded-full text-terracotta shrink-0">
            <MapPin size={28} />
          </div>
          {/* min-w-0: a long station name wraps inside the card instead of widening it */}
          <div className="min-w-0">
            <h3
              className={`text-charcoal font-bold leading-tight mb-2 [overflow-wrap:anywhere] ${
                station.name.length > 15 ? 'text-lg sm:text-xl' : 'text-xl sm:text-2xl'
              }`}
            >
              {tx(station.name)}
            </h3>
            {(station.district || station.state) && (
              <p className="text-charcoal/80 font-medium text-sm mb-1">{[station.district, station.state].filter(Boolean).join(", ")}</p>
            )}
            <p className="text-slate font-medium text-sm">{ltr(t('station.coords', { lat: station.latitude, lon: station.longitude }))}</p>
          </div>
        </div>
        
        <div className="flex items-center gap-3 text-sm text-charcoal/80 bg-white/40 p-5 rounded-xl border border-olive/10">
           <span className="font-semibold text-dustblue uppercase text-xs tracking-wide shrink-0">{t('station.distance')}</span>
           <span className="h-4 w-px bg-slate/30"></span>
           <span className="font-medium">{t('station.kmFrom', { km: station.distanceKm?.toFixed(2) ?? '--', place: from })}</span>
        </div>
      </div>

      <p className="text-xs text-slate mt-6">{t('station.source')}</p>

      {(lastUpdated || nextUpdate) && (
        <div className="text-xs text-slate mt-3 pt-3 border-t border-olive/10 space-y-1.5">
          {lastUpdated && (
            <p className="flex items-center gap-2">
              <Clock size={14} className="shrink-0" />
              <span>{t('station.lastReading', { time: lastUpdated })}{station.stale && ` ${t('station.stale')}`}</span>
            </p>
          )}
          {nextUpdate && (
            <p className="flex items-center gap-2">
              <RefreshCw size={14} className="shrink-0" />
              <span>
                {t('station.nextUpdate', {
                  time: date(new Date(nextUpdate), { time: true }),
                })}
              </span>
            </p>
          )}
          {/* why the next update comes well after the last reading: IMD's own delay (measured 11 to 16 minutes) */}
          {nextUpdate && (
            <p className="ps-[22px] text-[11px] text-slate/80">{t('station.imdDelay')}</p>
          )}
        </div>
      )}
    </div>
  );
};
