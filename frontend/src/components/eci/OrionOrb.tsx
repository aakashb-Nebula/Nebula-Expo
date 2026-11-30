/**
 * ORION reactor orb — a port of the official ECI `frontend/src/orion/ReactorOrb.tsx`.
 * Same geometry (dashed outer ring, 36-tick ring, counter-rotating arc, breathing core,
 * 12 o'clock marker) and ORION palette; animation tempo changes with state.
 */
import React from 'react';

export type OrbState = 'idle' | 'listening' | 'thinking' | 'speaking';

const SIZE = 170;
const C = SIZE / 2;
const CYAN = '#8fc9de';

const TEMPO: Record<OrbState, { spin: number; rev: number; breathe: number }> = {
  idle: { spin: 24, rev: 18, breathe: 4.2 },
  listening: { spin: 16, rev: 12, breathe: 1.6 },
  thinking: { spin: 10, rev: 3.2, breathe: 2.4 },
  speaking: { spin: 14, rev: 9, breathe: 0.9 },
};

export const OrionOrb: React.FC<{ state?: OrbState; size?: number; className?: string }> = ({
  state = 'idle',
  size = 170,
  className = '',
}) => {
  const t = TEMPO[state];
  const ticks = Array.from({ length: 36 }, (_, i) => {
    const a = (i * 10 * Math.PI) / 180;
    const long = i % 3 === 0;
    const outer = C - 12;
    const inner = outer - (long ? 10 : 5);
    return { i, long, x1: C + outer * Math.cos(a), y1: C + outer * Math.sin(a), x2: C + inner * Math.cos(a), y2: C + inner * Math.sin(a) };
  });
  return (
    <div className={className} style={{ width: size, height: size }} role="img" aria-label={`Orion ${state}`}>
      <style>{`
        @keyframes orion-spin { to { transform: rotate(360deg); } }
        @keyframes orion-breathe { 0%,100% { opacity: .55; transform: scale(.94); } 50% { opacity: 1; transform: scale(1.04); } }
      `}</style>
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} width={size} height={size} style={{ overflow: 'visible', filter: 'drop-shadow(0 0 12px rgba(143,201,222,.45))' }}>
        <defs>
          <radialGradient id="orion-core" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="rgb(220,250,255)" />
            <stop offset="45%" stopColor={CYAN} />
            <stop offset="100%" stopColor="rgba(0,231,255,0.05)" />
          </radialGradient>
        </defs>
        <g style={{ transformOrigin: `${C}px ${C}px`, animation: `orion-spin ${t.spin}s linear infinite` }}>
          <circle cx={C} cy={C} r={C - 6} fill="none" stroke={CYAN} strokeOpacity={0.55} strokeWidth={1.4} strokeDasharray="10 14" />
          <circle cx={C} cy={6.5} r={2.8} fill="#e0603f" />
        </g>
        {ticks.map((k) => (
          <line key={k.i} x1={k.x1} y1={k.y1} x2={k.x2} y2={k.y2} stroke={CYAN} strokeOpacity={k.long ? 0.8 : 0.35} strokeWidth={k.long ? 1.6 : 1} />
        ))}
        <g style={{ transformOrigin: `${C}px ${C}px`, animation: `orion-spin ${t.rev}s linear infinite reverse` }}>
          <circle cx={C} cy={C} r={C - 30} fill="none" stroke="#7a68c9" strokeWidth={3} strokeLinecap="round" strokeDasharray="120 240" transform={`rotate(-30 ${C} ${C})`} />
        </g>
        <g style={{ transformOrigin: `${C}px ${C}px`, animation: `orion-breathe ${t.breathe}s ease-in-out infinite` }}>
          <circle cx={C} cy={C} r={C - 44} fill="url(#orion-core)" opacity={0.35} />
          <circle cx={C} cy={C} r={C - 58} fill="url(#orion-core)" />
        </g>
      </svg>
    </div>
  );
};

/** The ECI mascot robot, pre-rendered from the official RobotExpressive.glb. Hidden if a pose is missing. */
export const EciMascot: React.FC<{ pose?: string; className?: string; alt?: string }> = ({
  pose = 'wave',
  className = '',
  alt = 'ECI mascot',
}) => {
  const [ok, setOk] = React.useState(true);
  if (!ok) return null;
  return <img src={`/eci/mascot/${pose}.png`} alt={alt} className={className} onError={() => setOk(false)} draggable={false} />;
};
