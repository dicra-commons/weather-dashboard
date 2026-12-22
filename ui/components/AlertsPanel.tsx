import React, { useMemo, useState } from 'react';
import { AlertTriangle, Calendar, ChevronDown, ChevronRight, Clock, CloudFog, CloudLightning, CloudRain, MapPin, Snowflake } from 'lucide-react';
import { Alert } from '../types';
import { Modal } from './Modal';
import { Key, isKey, useI18n } from '../i18n';

interface Props {
  alerts: Alert[]; // every alert of the last 7 days, with its distance from the place
  place: string; // the place the page is for, "Ahmedabad"
}

// IMD's colour code, most serious first: the order of the list, and each level's edge, icon tile and chip.
// Yellow and orange are the signal colours themselves: the page's goldenrod and terracotta both read as orange.
// The words stay charcoal: coloured letters on a pale ground are too faint to read.
export const LEVELS = {
  red: { edge: 'border-s-danger', tile: 'bg-danger/10 text-danger', chip: 'bg-danger/10 border-danger/40', dot: 'bg-danger' },
  orange: { edge: 'border-s-[#E8792B]', tile: 'bg-[#E8792B]/15 text-[#B4541A]', chip: 'bg-[#E8792B]/15 border-[#E8792B]/60', dot: 'bg-[#E8792B]' },
  yellow: { edge: 'border-s-[#F2C200]', tile: 'bg-[#F2C200]/20 text-[#7A5C00]', chip: 'bg-[#F2C200]/20 border-[#D9AE00]', dot: 'bg-[#F2C200]' },
  green: { edge: 'border-s-success', tile: 'bg-success/10 text-success', chip: 'bg-success/10 border-success/40', dot: 'bg-success' },
};
const ORDER = Object.keys(LEVELS);
const ICONS: Record<string, typeof AlertTriangle> = { Thunderstorm: CloudLightning, Rain: CloudRain, Fog: CloudFog, Snow: Snowflake };
const FIRST = 6; // a longer list folds behind "Show all"

// Right to left text would show "23.08°N" as "N°23.08": each coordinate is isolated left to right, as on the station card.
const ltr = (text: string) => text.replace(/-?\d+(?:\.\d+)?°[NSEW]/g, (m) => `⁦${m}⁩`);
const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();
const pill = (on: boolean) =>
  `px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-olive/60 ${
    on ? 'bg-olive border-olive text-white' : 'bg-white/60 border-ashgray text-charcoal hover:border-olive/60 hover:text-olive'
  }`;
// A number after a name: kept apart so right to left text does not pull the brackets around a Latin place name.
const Count: React.FC<{ n: number }> = ({ n }) => <bdi>({n})</bdi>;

// One alert. Closed it says what, how serious, where and until when. Opened it adds what to expect, the full period
// and the exact spot. A native details element: it opens by click, Enter or Space with no script.
const AlertCard: React.FC<{ alert: Alert; past?: boolean }> = ({ alert, past }) => {
  const { t, tx, date } = useI18n();
  const look = LEVELS[alert.level];
  const Icon = ICONS[alert.category ?? ''] ?? AlertTriangle;
  const kind = `alerts.cat.${alert.category}`;
  const start = new Date(alert.start), end = new Date(alert.end);
  // the time alone when the day is plain from the context, else day and month with it
  const clock = (d: Date, context: Date) => date(d, sameDay(d, context) ? { time: true } : { day: true, month: true, time: true });
  const full = (d: Date) => date(d, { weekday: 'short', day: true, month: true, time: true });
  const km = alert.distanceKm;

  return (
    <li>
      <details className={`group rounded-xl border border-ashgray/70 border-s-4 ${look.edge} bg-white/70 shadow-sm open:shadow-md transition-shadow motion-reduce:transition-none`}>
        <summary className="flex items-start gap-3 p-3 rounded-xl cursor-pointer list-none [&::-webkit-details-marker]:hidden focus-visible:outline focus-visible:outline-2 focus-visible:outline-olive/60">
          <span className={`shrink-0 p-2 rounded-lg ${look.tile}`} aria-hidden="true">
            <Icon size={18} />
          </span>
          <span className="min-w-0 flex-1 block">
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="font-bold text-sm text-charcoal">{isKey(kind) ? t(kind) : tx(alert.category) || t('alerts.cat.Others')}</span>
              <span className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold text-charcoal ${look.chip}`}>
                <span className={`w-2 h-2 rounded-full ring-1 ring-charcoal/15 ${look.dot}`} aria-hidden="true" />
                {t(`alerts.level.${alert.level}` as Key)}
              </span>
            </span>
            <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-charcoal/75">
              <MapPin size={13} className="text-olive" aria-hidden="true" />
              <span className="font-semibold text-charcoal [overflow-wrap:anywhere]">{alert.area}</span>
              {km != null && <span>{t('alerts.away', { km: km < 100 ? km.toFixed(1) : km.toFixed(0) })}</span>}
            </span>
            <span className="mt-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-charcoal/75">
              <span className="flex items-center gap-2">
                <Clock size={13} className="text-olive" aria-hidden="true" />
                {past
                  ? t('alerts.range', { from: date(start, { time: true }), to: clock(end, start) })
                  : start.getTime() > Date.now() // issued ahead: it has not begun
                    ? t('alerts.range', { from: clock(start, new Date()), to: clock(end, start) })
                    : t('alerts.until', { time: clock(end, new Date()) })}
              </span>
              <span className="flex items-center gap-1 font-semibold text-olive group-hover:text-charcoal">
                {t('alerts.details')}
                <ChevronDown size={14} className="transition-transform motion-reduce:transition-none group-open:rotate-180" aria-hidden="true" />
              </span>
            </span>
          </span>
        </summary>
        <dl className="mx-3 py-3 border-t border-ashgray/60 grid grid-cols-1 sm:grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 sm:gap-y-2 text-xs text-charcoal">
          {alert.events.length > 0 && (
            <>
              <dt className="font-semibold text-charcoal/70">{t('alerts.expect')}</dt>
              <dd className="mb-1 sm:mb-0">
                <ul className="list-disc ps-4 space-y-0.5">
                  {alert.events.map((event) => <li key={event}>{tx(event)}</li>)}
                </ul>
              </dd>
            </>
          )}
          <dt className="font-semibold text-charcoal/70">{t('alerts.valid')}</dt>
          <dd className="mb-1 sm:mb-0">{t('alerts.range', { from: full(start), to: full(end) })}</dd>
          <dt className="font-semibold text-charcoal/70">{t('alerts.area')}</dt>
          <dd>
            {alert.area}
            {alert.lat != null && alert.lon != null && (
              <span className="block text-charcoal/70">{ltr(t('station.coords', { lat: alert.lat.toFixed(2), lon: alert.lon.toFixed(2) }))}</span>
            )}
          </dd>
        </dl>
      </details>
    </li>
  );
};

export const AlertsPanel: React.FC<Props> = ({ alerts, place }) => {
  const { t, date } = useI18n();
  const [near, setNear] = useState(true); // the alerts near the place first, all of India one press away
  const [radius, setRadius] = useState(50);
  const [showAll, setShowAll] = useState(false);
  const [pastOpen, setPastOpen] = useState(false);

  // In force: in Sachet's list and not over. The most serious first, then the nearest, then the newest. Over: the newest first.
  const { active, past, nearCount, indiaCount } = useMemo(() => {
    const now = Date.now();
    const within = (a: Alert) => a.distanceKm != null && a.distanceKm <= radius;
    const inScope = (a: Alert) => !near || within(a);
    // One alert a place: Sachet puts a newer alert in place of the earlier one, and the newer one is then in force.
    const newest = new Map<string, Alert>();
    for (const a of alerts) {
      if (!a.listed || !(Date.parse(a.end) >= now)) continue;
      const spot = `${a.area}|${a.lat}|${a.lon}`;
      if (!((newest.get(spot)?.start ?? '') >= a.start)) newest.set(spot, a);
    }
    const live = [...newest.values()]
      .sort((a, b) =>
        ORDER.indexOf(a.level) - ORDER.indexOf(b.level) ||
        (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity) ||
        Date.parse(b.start) - Date.parse(a.start));
    return {
      active: live.filter(inScope),
      past: alerts.filter((a) => !(Date.parse(a.end) >= now) && inScope(a)).sort((a, b) => Date.parse(b.start) - Date.parse(a.start)),
      nearCount: live.filter(within).length,
      indiaCount: live.length,
    };
  }, [alerts, near, radius]);

  const scope = near ? t('alerts.withinOf', { km: radius, place }) : t('alerts.allIndia');
  const within = t('alerts.within', { km: radius });
  // the past alerts under the day they began, worked out only while the list is open
  const days = () => {
    const groups: { day: string; items: Alert[] }[] = [];
    for (const alert of past) {
      const day = date(new Date(alert.start), { weekday: 'long', day: true, month: true, year: true });
      if (groups.at(-1)?.day === day) groups.at(-1)!.items.push(alert);
      else groups.push({ day, items: [alert] });
    }
    return groups;
  };

  return (
    <div className="col-span-1 md:col-span-2 lg:col-span-3 bg-white/40 rounded-2xl border border-white/20 shadow-sm backdrop-blur-sm p-4 sm:p-6">
      <h2 className="text-charcoal font-bold text-lg flex items-center gap-2">
        <AlertTriangle className="text-danger" size={20} aria-hidden="true" />
        {t('alerts.title')}
        <span className="rounded-full bg-olive/15 px-2 py-0.5 text-xs font-bold text-charcoal">{active.length}</span>
      </h2>
      <p className="text-xs text-slate mt-1">{t('alerts.source')}</p>

      <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-3">
        <div role="group" aria-label={t('alerts.area')} className="flex flex-wrap gap-2">
          <button type="button" aria-pressed={near} onClick={() => setNear(true)} className={pill(near)}>
            {t('alerts.near', { place })} <Count n={nearCount} />
          </button>
          <button type="button" aria-pressed={!near} onClick={() => setNear(false)} className={pill(!near)}>
            {t('alerts.allIndia')} <Count n={indiaCount} />
          </button>
        </div>
        {/* the list follows the slider as it moves, by mouse, touch or arrow keys */}
        {near && (
          <label className="flex items-center gap-3 min-w-0 text-xs font-semibold text-charcoal">
            <input
              type="range"
              min={5}
              max={200}
              step={5}
              value={radius}
              onChange={(e) => setRadius(Number(e.target.value))}
              aria-valuetext={within}
              className="accent-olive w-36 sm:w-44 min-w-0"
            />
            <span className="whitespace-nowrap">{within}</span>
          </label>
        )}
      </div>

      {active.length === 0 ? (
        <div className="py-8 text-center">
          <p className="text-sm font-medium text-charcoal/80">{t('alerts.none')}</p>
          <p className="text-xs text-slate mt-1">{scope}</p>
        </div>
      ) : (
        // no scroll box of its own: a box that scrolls inside the page traps the finger on a phone
        <ul className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-3 items-start">
          {(showAll ? active : active.slice(0, FIRST)).map((alert) => <AlertCard key={alert.id} alert={alert} />)}
        </ul>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        {active.length > FIRST && (
          <button type="button" aria-expanded={showAll} onClick={() => setShowAll(!showAll)} className={pill(false)}>
            {showAll ? t('alerts.showFewer') : t('alerts.showAll', { count: active.length })}
          </button>
        )}
        <button type="button" onClick={() => setPastOpen(true)} className={`ms-auto inline-flex items-center gap-1 ${pill(false)}`}>
          {t('alerts.history')} <Count n={past.length} />
          <ChevronRight size={14} className="rtl:rotate-180" aria-hidden="true" />
        </button>
      </div>

      <Modal isOpen={pastOpen} onClose={() => setPastOpen(false)} title={t('alerts.history')}>
        <p className="text-xs text-charcoal/70 mb-4">{scope}</p>
        {pastOpen && past.length === 0 && <p className="py-6 text-center text-sm font-medium text-charcoal/80">{t('alerts.historyNone')}</p>}
        {pastOpen && days().map(({ day, items }) => (
          <section key={day} className="mb-5 last:mb-0">
            <h3 className="mb-2 flex items-center gap-2 text-sm font-bold text-charcoal">
              <Calendar size={14} className="text-olive" aria-hidden="true" />
              {day}
              <span className="rounded-full bg-olive/15 px-2 py-0.5 text-xs">{items.length}</span>
            </h3>
            <ul className="grid grid-cols-1 gap-2">
              {items.map((alert) => <AlertCard key={alert.id} alert={alert} past />)}
            </ul>
          </section>
        ))}
      </Modal>
    </div>
  );
};
