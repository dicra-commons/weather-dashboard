import React from 'react';
import { CurrentWeather as CurrentWeatherType } from '../types';
import { IconMapper } from './IconMapper';
import { Wind, Droplets, Gauge, CloudRain } from 'lucide-react';
import { useI18n } from '../i18n';

interface Props {
  weather: CurrentWeatherType;
}

const show = (value: number | null, digits = 0) => (value == null ? '--' : value.toFixed(digits));

// One reading a row, label then value, at every width (three tiles side by side left a 320px phone 49px for icon and
// label). A value the station does not send is said in words: IMD has no pressure for about half its stations, and
// "--" read as a fault of the page. Under 360px the row's icon goes: the Malayalam and Tamil words for pressure need
// its place, and a longer word still breaks instead of leaving the card.
const Reading: React.FC<{ icon: React.ReactNode; label: string; note?: string; missing: boolean; children: React.ReactNode }> = ({ icon, label, note, missing, children }) => {
  const { t } = useI18n();
  return (
    <div title={note} className="bg-black/10 rounded-lg px-4 py-2.5 backdrop-blur-sm border border-white/5 flex items-center justify-between gap-3">
      <div className="flex items-center gap-2.5 text-goldenrod min-w-0">
        <span className="shrink-0 hidden min-[360px]:flex">{icon}</span>
        <span className="text-xs font-semibold uppercase min-w-0 break-words">{label}</span>
      </div>
      {missing ? (
        <span className="text-xs text-softclay/75 text-end max-w-[55%]">{t('current.notReported')}</span>
      ) : (
        <span className="text-lg lg:text-xl font-bold whitespace-nowrap">{children}</span>
      )}
    </div>
  );
};

const Unit: React.FC<{ children: React.ReactNode }> = ({ children }) => <span className="text-xs font-normal">{children}</span>;

export const CurrentWeather: React.FC<Props> = ({ weather }) => {
  const { t, tx } = useI18n();
  return (
    <div className="h-full flex flex-col bg-terracotta text-softclay rounded-2xl p-6 shadow-lg relative overflow-hidden group">
      {/* Decorative background element */}
      <div className="absolute -right-10 -top-10 w-40 h-40 bg-goldenrod/20 rounded-full blur-3xl group-hover:bg-goldenrod/30 transition-all duration-500"></div>

      {/* From 1024px the temperature and the readings share the card side by side and the readings take its whole
          height, next to the taller station card. Below that they stack. */}
      <div className="relative z-10 flex-1 flex flex-col">
        <h2 className="text-softclay/80 font-medium text-sm uppercase tracking-widest mb-3">{t('current.title')}</h2>
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] gap-6 lg:gap-8">
          <div className="flex lg:flex-col justify-between lg:justify-center items-start gap-4 lg:gap-5">
            <div className="lg:order-2 min-w-0">
              <div className="flex items-baseline gap-1">
                <span className="text-6xl lg:text-7xl font-bold tracking-tighter">{show(weather.temp)}</span>
                <span className="text-2xl font-light text-goldenrod">°C</span>
              </div>
              <p className="text-xl font-medium mt-1 flex items-center gap-2 break-words">
                <IconMapper iconName={weather.icon} className="w-6 h-6 lg:hidden" />
                {tx(weather.condition)}
              </p>
              {weather.feelsLike != null && <p className="text-sm text-softclay/70 mt-1 break-words">{t('current.feelsLike', { temp: show(weather.feelsLike, 1) })}</p>}
            </div>
            {/* the condition line carries the same icon on a phone, so the smallest phones leave this tile out */}
            <div className="bg-white/10 backdrop-blur-sm rounded-xl border border-white/10 hidden min-[360px]:flex items-center justify-center w-24 h-24 shrink-0">
              <IconMapper iconName={weather.icon} className="w-12 h-12 text-goldenrod" />
            </div>
          </div>

          <div className="grid grid-cols-1 auto-rows-fr gap-2">
            <Reading icon={<Droplets size={18} />} label={t('current.humidity')} missing={weather.humidity == null}>
              {show(weather.humidity)}<Unit>%</Unit>
            </Reading>
            <Reading icon={<Wind size={18} />} label={t('current.wind')} missing={weather.windSpeed == null}>
              {weather.windSpeed === 0 ? t('current.calm') : <>{show(weather.windSpeed, 1)} <Unit>km/h {weather.windDir}</Unit></>}
            </Reading>
            <Reading icon={<Gauge size={18} />} label={t('current.pressure')} missing={weather.pressure == null}>
              {show(weather.pressure, 1)} <Unit>hPa</Unit>
            </Reading>
            {/* IMD's rainfall day runs from 8:30 am to 8:30 am, so the total starts again then: said on hover, not in the label */}
            <Reading icon={<CloudRain size={18} />} label={t('current.rainToday')} note={t('current.rainNote')} missing={weather.rainToday == null}>
              {show(weather.rainToday, 1)} <Unit>mm</Unit>
            </Reading>
          </div>
        </div>
      </div>
    </div>
  );
};
