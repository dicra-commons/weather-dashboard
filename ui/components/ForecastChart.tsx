import React, { useState } from 'react';
import { ResponsiveContainer, ComposedChart, Area, Line, LabelList, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts';
import { TrendingUp, TriangleAlert } from 'lucide-react';
import { DistrictOutlook, ForecastDay, ForecastSource } from '../types';
import { LEVELS } from './AlertsPanel';
import { Key, useI18n } from '../i18n';

interface Props {
  daily: ForecastDay[];
  source: ForecastSource | null;
  district: DistrictOutlook | null;
}

// What IMD's documented APIs say of the days to come, and no more: the city forecast's maximum and minimum of each day
// (two lines; a day IMD sent only words for keeps its place and leaves a gap), and for the district how widely rain is
// expected on each of five days and what IMD warns of. IMD forecasts nothing by the hour, and no humidity, wind or
// rain amount.
const MAX = '#C47053', MIN = '#708A92';
const AXIS = { fontSize: 12, tickLine: false, axisLine: false, tick: { fill: '#6B705C' } };

// IMD writes its names in capitals: "SOUTH GARO HILLS" reads better as "South Garo Hills"
const proper = (name: string) => name.toLowerCase().replace(/(^|[\s-])\S/g, (letter) => letter.toUpperCase());

export const ForecastChart: React.FC<Props> = ({ daily, source, district }) => {
  const { t, tx, date } = useI18n();
  const [width, setWidth] = useState(0); // of the plot, once it is on the page
  const [picked, setPicked] = useState<'temp' | 'rain'>('temp');
  // two days with a number make a line; fewer, and the forecast cards above say all there is
  const lines = daily.filter((day) => day.maxTemp != null || day.minTemp != null).length > 1;
  if (!lines && !district) return null;
  const rain = !!district && (picked === 'rain' || !lines);
  const place = district ? proper(tx(district.name)) : '';
  const warned = (district?.days ?? []).filter((day) => day.events?.length);
  // "no warning" is said only when IMD said so of every day shown: a day it left empty is not a clear day
  const allKnown = !!district && district.days.every((day) => day.events);

  const when = (iso: string) => new Date(`${iso}T00:00:00`);
  const rows = daily.map((day) => ({
    date: day.date,
    full: date(when(day.date), { weekday: 'long', day: true, month: true }),
    max: day.maxTemp,
    min: day.minTemp,
    band: day.maxTemp != null && day.minTemp != null ? [day.minTemp, day.maxTemp] : null,
    condition: tx(day.condition),
  }));
  const degrees = (value: number | null) => (value == null ? '--' : `${value.toFixed(1)} °C`);
  // Every day is named under the chart, in order, at any width. Where a phone or a language's long weekday names leave
  // no room for the weekday, the day of the month stands in for it; with room to spare both are written.
  const room = (width - 48 - 8 - 28) / Math.max(1, rows.length - 1);
  const longest = Math.max(...rows.map((row) => date(when(row.date), { weekday: 'short' }).length));
  const dayName = (iso: string) =>
    width && room < longest * 8 ? String(when(iso).getDate()) : date(when(iso), { weekday: 'short', day: width > 0 && room >= (longest + 3) * 8 });
  const whole = (value: unknown) => (value == null ? '' : `${Math.round(Number(value))}°`); // as the forecast cards write it

  return (
    <div className="bg-white/40 border border-white/20 backdrop-blur-sm rounded-2xl p-6 shadow-sm col-span-1 md:col-span-2 lg:col-span-3">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 mb-5">
        <div className="min-w-0">
          <h2 className="font-bold text-lg text-charcoal flex items-center gap-2">
            <TrendingUp size={18} className="text-olive" /> {t('chart.title')}
          </h2>
          <p className="text-xs text-slate mt-1">
            {rain && district ? t('chart.rainSubtitle', { district: place, issued: date(when(district.issued), { day: true, month: true }) }) : t('chart.subtitle', { city: tx(source?.city ?? '') })}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {/* the legend first: it comes and goes with the view, and the two buttons must stay where the pointer is */}
          {!rain && (
            <div className="flex items-center gap-3">
              {[['chart.max', MAX], ['chart.min', MIN]].map(([key, color]) => (
                <span key={key} className="flex items-center gap-1.5 text-xs font-semibold text-charcoal">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: color }} /> {t(key as Key)}
                </span>
              ))}
            </div>
          )}
          {lines && district && (
            <div className="flex gap-2">
              {(['temp', 'rain'] as const).map((key) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={rain === (key === 'rain')}
                  onClick={() => setPicked(key)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                    rain === (key === 'rain') ? 'bg-olive border-olive text-white' : 'bg-white/60 border-ashgray text-charcoal hover:border-olive/60 hover:text-olive'
                  }`}
                >
                  {t(key === 'rain' ? 'chart.rain' : 'chart.temperature')}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {rain && district ? (
        // One row a day, at any width: the day, IMD's word for how widely it rains, the share of stations behind the
        // word, and a bar as long as that share. Page text, so a long word wraps and a screen reader reads it as it stands.
        <ol className="min-h-[280px] flex flex-col justify-between gap-3">
          {district.days.map((day) => (
            <li key={day.date} className="grid grid-cols-[5rem_minmax(0,1fr)] gap-x-3 items-center">
              <span className="flex items-center gap-1 text-xs text-slate">
                {date(when(day.date), { weekday: 'short', day: true })}
                {day.events?.length ? <TriangleAlert size={12} className="text-[#B4541A] shrink-0" aria-hidden="true" /> : null}
              </span>
              <span className="min-w-0">
                <span className="flex flex-wrap items-baseline gap-x-2 leading-tight">
                  {/* dir auto: the words are English until translated, and on a right to left page "51 to 75%" must not turn round */}
                  <span className="text-xs font-semibold text-charcoal" dir="auto">{tx(day.spread)}</span>
                  <span className="text-[11px] text-slate" dir="auto">
                    {day.share ? t('chart.rainShare', { from: day.share - 24, to: day.share }) : day.share === 0 ? t('chart.noRain') : ''}
                  </span>
                </span>
                <span className="block h-2.5 mt-1.5 rounded-full bg-slate/10 overflow-hidden" aria-hidden="true">
                  <span className="block h-full rounded-full" style={{ width: `${day.share ?? 0}%`, backgroundColor: MIN }} />
                </span>
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <>
      {/* the chart is a picture to a screen reader: the same numbers follow as a table only it reads */}
      <div className="h-[280px] w-full" dir="ltr" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%" onResize={(w) => setWidth(w)}>
          <ComposedChart data={rows} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e5e5e5" vertical={false} />
            <XAxis dataKey="date" {...AXIS} interval={0} padding={{ left: 14, right: 14 }} tickFormatter={dayName} />
            {/* room above the highest and below the lowest day for the numbers written on the lines */}
            <YAxis {...AXIS} width={48} domain={[(low: number) => Math.floor(low - 3), (high: number) => Math.ceil(high + 3)]} tickFormatter={(value: number) => `${value}°`} />
            <Tooltip
              contentStyle={{ backgroundColor: '#EDEDE9', border: '1px solid #DAD7CD', borderRadius: '8px', color: '#2A2A2A', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}
              itemStyle={{ color: '#2A2A2A' }}
              labelStyle={{ color: '#6B705C', fontWeight: 'bold' }}
              labelFormatter={(_, items) => {
                const row = items?.[0]?.payload;
                return row ? <>{row.full}<br /><span className="font-normal">{row.condition}</span></> : '';
              }}
              formatter={(value, name) => [degrees(Number(value)), name]}
            />
            <Area type="monotone" dataKey="band" stroke="none" fill={MAX} fillOpacity={0.1} tooltipType="none" activeDot={false} />
            <Line type="monotone" dataKey="max" name={t('chart.max')} stroke={MAX} strokeWidth={2} dot={{ r: 3.5, strokeWidth: 0, fill: MAX }} activeDot={{ r: 5 }}>
              <LabelList dataKey="max" position="top" offset={10} fontSize={12} fontWeight={700} fill="#2A2A2A" formatter={whole} />
            </Line>
            <Line type="monotone" dataKey="min" name={t('chart.min')} stroke={MIN} strokeWidth={2} dot={{ r: 3.5, strokeWidth: 0, fill: MIN }} activeDot={{ r: 5 }}>
              <LabelList dataKey="min" position="bottom" offset={10} fontSize={12} fill="#6B705C" formatter={whole} />
            </Line>
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      {/* a table takes the width of its words whatever its class says: the 1px box around it is what hides it */}
      <div className="sr-only">
        <table>
          <caption>{t('chart.title')}</caption>
          <tbody>
            {rows.map((row) => (
              <tr key={row.date}>
                <th scope="row">{row.full}</th>
                <td>{`${t('chart.max')} ${degrees(row.max)}`}</td>
                <td>{`${t('chart.min')} ${degrees(row.min)}`}</td>
                <td>{row.condition}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
        </>
      )}

      {/* IMD's warnings for the district's days, under either view. With none, that is said: it is a forecast too. */}
      {district && (warned.length > 0 || allKnown) && (
        <div className="mt-4 pt-3 border-t border-ashgray/60 text-xs text-slate">
          {warned.length === 0 ? (
            t('chart.noWarnings', { district: place })
          ) : (
            <>
              <p className="font-semibold text-charcoal mb-1.5">{t('chart.warnings', { district: place })}</p>
              <ul className="flex flex-wrap gap-x-5 gap-y-1.5">
                {warned.map((day) => (
                  <li key={day.date} className="flex items-start gap-1.5">
                    <span className={`w-2.5 h-2.5 mt-[3px] rounded-full shrink-0 ${LEVELS[day.color ?? 'yellow'].dot}`} />
                    <span className="text-charcoal whitespace-nowrap">{date(when(day.date), { weekday: 'short', day: true, month: true })}:</span>
                    {/* one run of text: a phone wraps it as a sentence, where two flex items were squeezed into two
                        narrow columns. dir auto and bdi: on a right to left page English words keep their brackets. */}
                    <span className="min-w-0" dir="auto">
                      {(day.events ?? []).map((event) => tx(event)).join(', ')}{' '}
                      {/* the colour in words too: a dot alone tells a screen reader, or a colour blind reader, nothing */}
                      <bdi>({t(`alerts.level.${day.color ?? 'yellow'}` as Key)})</bdi>
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  );
};
