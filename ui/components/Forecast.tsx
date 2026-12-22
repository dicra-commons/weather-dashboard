import React from 'react';
import { ForecastDay, ForecastSource } from '../types';
import { IconMapper } from './IconMapper';
import { Calendar } from 'lucide-react';
import { useI18n } from '../i18n';

interface Props {
  daily: ForecastDay[];
  source: ForecastSource | null;
}

const temp = (value: number | null) => (value == null ? '--' : `${Math.round(value)}°`);

export const Forecast: React.FC<Props> = ({ daily, source }) => {
  const { t, tx, date } = useI18n();
  // weekday and day of month in the chosen language (the old MM/DD read as a different date in India)
  const when = (iso: string, parts: Parameters<typeof date>[1]) => date(new Date(`${iso}T00:00:00`), parts);
  return (
    <div className="bg-bonewhite border border-ashgray rounded-2xl p-6 shadow-sm col-span-1 md:col-span-2 lg:col-span-3">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-6">
        <h2 className="text-charcoal font-bold text-lg flex items-center gap-2">
          {/* IMD's issue of the day arrives during the morning: until then yesterday's has six days left. And IMD sends
              some cities' seventh day later in the day (105 of 1,274 cities had none at 11:55 am on 3 Dec 2026). */}
          <Calendar size={18} className="text-olive" /> {t('forecast.title', { days: daily.length || 7 })}
        </h2>
        {source && (
          <p className="text-xs text-slate">
            {t('forecast.source', { city: tx(source.city), km: source.distanceKm.toFixed(0), date: when(source.issued, { day: true, month: true }) })}
          </p>
        )}
      </div>

      {daily.length === 0 ? (
        <p className="text-sm text-slate">{t('forecast.none')}</p>
      ) : (
        <div className="overflow-x-auto pb-2 custom-scrollbar">
          {/* the days share the row, so it ends where the heading's line ends: at a fixed width seven days stopped
              102 px short of the right edge and six days 262 px. Under 140 px a day the row scrolls, as on a phone. */}
          <div className="flex gap-4">
            {daily.map((day) => (
              <div key={day.date} className="flex flex-col items-center justify-between bg-white/50 border border-slate/10 p-4 rounded-xl flex-1 min-w-[140px] hover:border-goldenrod/50 transition-colors">
                <span className="text-slate text-sm font-medium">{when(day.date, { weekday: 'short' })}</span>
                <span className="text-charcoal text-xs mb-2">{when(day.date, { day: true, month: true })}</span>
                <IconMapper iconName={day.icon} className="w-8 h-8 text-dustblue my-2" />
                <div className="flex gap-2 text-sm">
                  <span className="font-bold text-charcoal">{temp(day.maxTemp)}</span>
                  <span className="text-slate">{temp(day.minTemp)}</span>
                </div>
                <span className="text-[11px] text-slate mt-2 text-center leading-snug">{tx(day.condition)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
