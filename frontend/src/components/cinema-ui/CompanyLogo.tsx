import React, { useState } from 'react';

/**
 * A company's audited logo (backend logo_policy) on a plate that keeps it legible: light logos (e.g. white
 * wordmarks) sit on a dark plate, dark logos on a light one. Aspect ratio is always preserved (object-contain);
 * nothing is cropped or stretched. With no verified logo, a neutral company-name treatment is shown instead.
 */
export const CompanyLogo: React.FC<{ src?: string | null; name: string; className?: string; height?: number }> = ({
  src,
  name,
  className = '',
  height = 64,
}) => {
  const [failed, setFailed] = useState(false);
  const [light, setLight] = useState<boolean | null>(null);

  if (!src || failed) {
    const initials = name
      .replace(/\b(private|pvt|limited|ltd|llp|inc)\b\.?/gi, '')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0])
      .join('')
      .toUpperCase();
    return (
      <div
        className={`inline-flex items-center gap-3 rounded-2xl border border-nebula-sage/20 bg-nebula-surface-800 px-4 ${className}`}
        style={{ height }}
        aria-label={`${name} (logo not verified)`}
        title="Logo not verified: company name shown instead"
        data-logo="name-treatment"
      >
        <span className="flex items-center justify-center rounded-xl bg-nebula-teal text-nebula-sage font-bold" style={{ width: height * 0.62, height: height * 0.62, fontSize: height * 0.26 }}>
          {initials || '·'}
        </span>
        <span className="font-semibold text-nebula-warmgrey max-w-[16rem] truncate" style={{ fontSize: Math.max(13, height * 0.24) }}>
          {name}
        </span>
      </div>
    );
  }

  return (
    <div
      className={`inline-flex items-center justify-center rounded-2xl px-4 ${light ? 'bg-nebula-surface-900 border border-nebula-sage/20' : 'bg-white'} ${className}`}
      style={{ height }}
      data-logo="verified"
    >
      <img
        src={src}
        alt={`${name} logo`}
        className="h-[78%] w-auto max-w-[16rem] object-contain"
        draggable={false}
        onError={() => setFailed(true)}
        onLoad={(e) => {
          // decide the plate from the logo's own pixels (same-origin logo route, so the canvas stays readable)
          try {
            const img = e.currentTarget;
            const c = document.createElement('canvas');
            c.width = 48;
            c.height = Math.max(1, Math.round((48 * img.naturalHeight) / Math.max(1, img.naturalWidth)));
            const ctx = c.getContext('2d');
            if (!ctx) return;
            ctx.drawImage(img, 0, 0, c.width, c.height);
            const d = ctx.getImageData(0, 0, c.width, c.height).data;
            let light = 0;
            let n = 0;
            let transparent = 0;
            for (let i = 0; i < d.length; i += 4) {
              if (d[i + 3] < 40) {
                transparent++;
                continue;
              }
              if (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2] > 222) light++;
              n++;
            }
            // A transparent logo with a visible share of near-white ink (e.g. a white wordmark beside a coloured
            // emblem) would lose that part on white, so it gets the dark plate; opaque logos carry their own ground.
            setLight(transparent > d.length / 4 / 5 && n > 0 && light / n > 0.2);
          } catch {
            setLight(false);
          }
        }}
      />
    </div>
  );
};
