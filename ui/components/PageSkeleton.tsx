import React from 'react';

// Grey placeholders in the shape of the cards while the first answer loads (the shimmer is `.skeleton` in index.html).
// A default rounded-md only when no rounding is given: with the Tailwind CDN, rounded-md can win over rounded-full.
const Bone: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div className={`skeleton ${/\brounded/.test(className) ? '' : 'rounded-md '}${className}`} />
);

export const PageSkeleton: React.FC = () => (
  <div aria-hidden="true" className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
    {/* station */}
    <div className="col-span-1 bg-softclay/50 border border-olive/20 rounded-2xl p-6 space-y-6">
      <Bone className="h-4 w-28" />
      <div className="flex items-start gap-4">
        <Bone className="h-14 w-14 shrink-0 rounded-full" />
        <div className="flex-1 space-y-3">
          <Bone className="h-6 w-3/4" />
          <Bone className="h-4 w-1/2" />
          <Bone className="h-4 w-2/3" />
        </div>
      </div>
      <Bone className="h-16 w-full rounded-xl" />
      <Bone className="h-3 w-5/6" />
      <Bone className="h-3 w-1/3" />
    </div>

    {/* current weather: the temperature, then four readings (side by side from 1024px, like the card) */}
    <div className="col-span-1 lg:col-span-2 bg-terracotta/10 border border-terracotta/20 rounded-2xl p-6 space-y-6">
      <Bone className="h-4 w-36" />
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] gap-6 lg:gap-8">
        <div className="flex lg:flex-col-reverse items-start justify-between lg:justify-end gap-4">
          <div className="space-y-3">
            <Bone className="h-16 w-32" />
            <Bone className="h-6 w-40" />
            <Bone className="h-4 w-28" />
          </div>
          <Bone className="h-24 w-24 shrink-0 rounded-2xl" />
        </div>
        <div className="grid gap-2">
          {Array.from({ length: 4 }, (_, i) => (
            <Bone key={i} className="h-12 lg:h-16 rounded-lg" />
          ))}
        </div>
      </div>
    </div>

    {/* map */}
    <div className="col-span-1 md:col-span-2 lg:col-span-3 bg-bonewhite border border-ashgray rounded-2xl p-4 space-y-3">
      <Bone className="h-4 w-24" />
      <Bone className="h-72 sm:h-96 w-full rounded-xl" />
    </div>

    {/* seven-day forecast */}
    <div className="col-span-1 md:col-span-2 lg:col-span-3 bg-bonewhite border border-ashgray rounded-2xl p-6 space-y-5">
      <Bone className="h-5 w-40" />
      <div className="flex gap-4 overflow-hidden">
        {Array.from({ length: 7 }, (_, i) => (
          <Bone key={i} className="h-44 flex-1 min-w-[140px] rounded-xl" />
        ))}
      </div>
    </div>
  </div>
);
