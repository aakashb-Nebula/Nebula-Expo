/**
 * Camera Math & Cinematic Easing Utilities for ECI Showreel Engine.
 * Provides deterministic time progression, camera perspective transforms, and smooth interpolation.
 */

export const E = {
  linear: (t: number) => t,
  outQuad: (t: number) => t * (2 - t),
  inQuad: (t: number) => t * t,
  ioQuad: (t: number) => (t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t),
  outCubic: (t: number) => --t * t * t + 1,
  inCubic: (t: number) => t * t * t,
  ioCubic: (t: number) => (t < 0.5 ? 4 * t * t * t : (t - 1) * (2 * t - 2) * (2 * t - 2) + 1),
  outExpo: (t: number) => (t === 1 ? 1 : 1 - Math.pow(2, -10 * t)),
  inExpo: (t: number) => (t === 0 ? 0 : Math.pow(2, 10 * (t - 1))),
  ioExpo: (t: number) => {
    if (t === 0) return 0;
    if (t === 1) return 1;
    if ((t /= 0.5) < 1) return 0.5 * Math.pow(2, 10 * (t - 1));
    return 0.5 * (-Math.pow(2, -10 * --t) + 2);
  },
  outBack: (t: number, s = 1.70158) => {
    return (t = t - 1) * t * ((s + 1) * t + s) + 1;
  },
};

/**
 * Normalizes progress between [a, b] to 0..1 clamp
 */
export function prog(t: number, a: number, b: number): number {
  if (t <= a) return 0;
  if (t >= b) return 1;
  return (t - a) / (b - a);
}

/**
 * Eased tween between start and start+dur
 */
export function tw(
  t: number,
  start: number,
  dur: number,
  ease: (n: number) => number = E.outCubic
): number {
  return ease(prog(t, start, start + dur));
}

/**
 * Attack / Sustain / Decay envelope
 */
export function env(
  t: number,
  inTime: number,
  outTime: number,
  din: number = 0.5,
  dout: number = 0.5
): number {
  if (t < inTime) return 0;
  if (t < inTime + din) return E.outQuad((t - inTime) / din);
  if (t < outTime - dout) return 1;
  if (t < outTime) return 1 - E.inQuad((t - (outTime - dout)) / dout);
  return 0;
}

export type CameraPreset =
  | 'gentle_push'
  | 'focus_left'
  | 'focus_right'
  | 'high_angle_inspect'
  | 'wide_reveal'
  | 'isometric_tilt'
  | 'macro_zoom';

/**
 * Returns dynamic CSS 3D transform strings based on scene progress (0..1)
 */
export function getCameraTransform(progress: number, preset: CameraPreset = 'gentle_push'): {
  transform: string;
  transformOrigin: string;
} {
  const p = Math.max(0, Math.min(1, progress));

  switch (preset) {
    case 'gentle_push': {
      // Subtle 1.0 -> 1.05 slow dolly-in
      const scale = 1.0 + p * 0.045;
      const rotateX = 1.5 - p * 1.5;
      return {
        transform: `perspective(1200px) rotateX(${rotateX.toFixed(2)}deg) scale(${scale.toFixed(4)})`,
        transformOrigin: 'center center',
      };
    }
    case 'focus_left': {
      // Tilts and glides slightly towards top-left (e.g. sidebar or document header)
      const scale = 1.01 + p * 0.05;
      const rotateY = 2.0 - p * 1.2;
      const translateX = -p * 18;
      return {
        transform: `perspective(1200px) rotateY(${rotateY.toFixed(2)}deg) translateX(${translateX.toFixed(1)}px) scale(${scale.toFixed(4)})`,
        transformOrigin: '25% center',
      };
    }
    case 'focus_right': {
      // Focuses onto right inspection panel or chat thread
      const scale = 1.02 + p * 0.06;
      const rotateY = -2.5 + p * 1.5;
      const translateX = (1 - p) * 12;
      return {
        transform: `perspective(1200px) rotateY(${rotateY.toFixed(2)}deg) translateX(${translateX.toFixed(1)}px) scale(${scale.toFixed(4)})`,
        transformOrigin: '75% center',
      };
    }
    case 'high_angle_inspect': {
      // Pitched down slightly, inspecting a technical CAD or data matrix
      const scale = 1.02 + p * 0.04;
      const rotateX = 4.0 - p * 2.5;
      return {
        transform: `perspective(1000px) rotateX(${rotateX.toFixed(2)}deg) scale(${scale.toFixed(4)})`,
        transformOrigin: 'center 40%',
      };
    }
    case 'isometric_tilt': {
      // Enterprise product 3D isometric angle
      const scale = 0.98 + p * 0.04;
      const rotateX = 6.0 - p * 2.0;
      const rotateY = -4.0 + p * 1.5;
      return {
        transform: `perspective(1400px) rotateX(${rotateX.toFixed(2)}deg) rotateY(${rotateY.toFixed(2)}deg) scale(${scale.toFixed(4)})`,
        transformOrigin: 'center center',
      };
    }
    case 'macro_zoom': {
      // Close up on a specific approval stamp or defect tag
      const scale = 1.04 + p * 0.07;
      return {
        transform: `perspective(900px) scale(${scale.toFixed(4)})`,
        transformOrigin: 'center center',
      };
    }
    case 'wide_reveal':
    default: {
      // Starts close, draws back to reveal full breadth
      const scale = 1.05 - p * 0.05;
      const rotateX = -1.5 + p * 1.5;
      return {
        transform: `perspective(1200px) rotateX(${rotateX.toFixed(2)}deg) scale(${scale.toFixed(4)})`,
        transformOrigin: 'center center',
      };
    }
  }
}
