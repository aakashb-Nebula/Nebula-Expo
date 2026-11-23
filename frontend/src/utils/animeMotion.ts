import { animate } from 'animejs';

/**
 * Nebula Official Color Palette Constants
 */
export const NEBULA_COLORS = {
  deepTeal: '#335A64',
  glacierTeal: '#BDD1CF',
  slateViolet: '#686779',
  deepPlum: '#3F1932',
  rustAmber: '#A63826',
  mist: '#C9C1BE',
  steel: '#9CA4A6',
  terracotta: '#C7A699',
  mulberry: '#592D58',
  crimson: '#7A232E',
  backgroundDark: '#0A0F14',
  cardDark: 'rgba(15, 23, 30, 0.85)',
  borderGlow: 'rgba(189, 209, 207, 0.25)',
};

/**
 * Camera Motion Profiles for Cinematic Scene Choreography
 * Simulates cinematic camera movements (slow push-in, environmental pull-back, lateral track, emergence zoom, ascending crane)
 * using GPU-friendly layered transforms and perspective.
 */
export interface CameraMotionProfile {
  initial: { opacity: number; scale?: number; x?: number; y?: number };
  animate: { opacity: number; scale?: number; x?: number; y?: number };
  exit: { opacity: number; scale?: number; x?: number; y?: number };
  transition: { duration: number; ease: any };
}

export const CINEMATIC_CAMERA_PROFILES: Record<string, CameraMotionProfile> = {
  // Scene A: Company World - Environmental establishing pull-back
  scene_world: {
    initial: { opacity: 0, scale: 1.025, y: 10 },
    animate: { opacity: 1, scale: 1.0, y: 0 },
    exit: { opacity: 0, scale: 0.985, y: -8 },
    transition: { duration: 0.55, ease: [0.22, 1, 0.36, 1] },
  },
  // Scene B: Challenge Emergence - Controlled cinematic push-in focusing on the bottleneck
  scene_challenge: {
    initial: { opacity: 0, scale: 0.98, y: 14 },
    animate: { opacity: 1, scale: 1.015, y: 0 },
    exit: { opacity: 0, scale: 1.03, y: -10 },
    transition: { duration: 0.5, ease: [0.25, 0.46, 0.45, 0.94] },
  },
  // Scene C: Friction & Complexity - Lateral parallax tracking showing compounding ripple
  scene_friction: {
    initial: { opacity: 0, scale: 1.0, x: 24 },
    animate: { opacity: 1, scale: 1.0, x: 0 },
    exit: { opacity: 0, scale: 0.98, x: -20 },
    transition: { duration: 0.45, ease: [0.16, 1, 0.3, 1] },
  },
  // Scene D: ECI Emergence - Dynamic center emergence with bloom zoom
  scene_eci_emergence: {
    initial: { opacity: 0, scale: 0.95, y: 16 },
    animate: { opacity: 1, scale: 1.0, y: 0 },
    exit: { opacity: 0, scale: 1.02, y: -12 },
    transition: { duration: 0.6, ease: [0.22, 1, 0.36, 1] },
  },
  // Scene E: ECI in Action - Diagnostic focal stability for responsive interaction
  scene_eci_action: {
    initial: { opacity: 0, scale: 0.985, y: 8 },
    animate: { opacity: 1, scale: 1.0, y: 0 },
    exit: { opacity: 0, scale: 0.985, y: -8 },
    transition: { duration: 0.4, ease: 'easeOut' },
  },
  // Scene F: 7-Phase Transformation Ladder - Ascending crane shot climbing the phases
  scene_phase_ladder: {
    initial: { opacity: 0, scale: 0.99, y: 26 },
    animate: { opacity: 1, scale: 1.0, y: 0 },
    exit: { opacity: 0, scale: 1.01, y: -18 },
    transition: { duration: 0.55, ease: [0.22, 1, 0.36, 1] },
  },
  // Scene G: Transformed Future State - Expansive, wide, harmonious holographic reveal
  scene_future_state: {
    initial: { opacity: 0, scale: 1.035, y: 12 },
    animate: { opacity: 1, scale: 1.0, y: 0 },
    exit: { opacity: 0, scale: 0.97, y: -14 },
    transition: { duration: 0.7, ease: [0.16, 1, 0.3, 1] },
  },
  // Deep-dive Blueprint & Upskill
  scene_solution_deep_dive: {
    initial: { opacity: 0, scale: 0.99, y: 14 },
    animate: { opacity: 1, scale: 1.0, y: 0 },
    exit: { opacity: 0, scale: 0.99, y: -10 },
    transition: { duration: 0.45, ease: 'easeOut' },
  },
  scene_upskill_journey: {
    initial: { opacity: 0, scale: 0.99, x: 20 },
    animate: { opacity: 1, scale: 1.0, x: 0 },
    exit: { opacity: 0, scale: 0.99, x: -16 },
    transition: { duration: 0.45, ease: 'easeOut' },
  },
  default: {
    initial: { opacity: 0, scale: 0.99, y: 12 },
    animate: { opacity: 1, scale: 1.0, y: 0 },
    exit: { opacity: 0, scale: 0.99, y: -12 },
    transition: { duration: 0.4, ease: 'easeOut' },
  },
};

export const REDUCED_MOTION_CAMERA_PROFILE: CameraMotionProfile = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: { opacity: 0 },
  transition: { duration: 0.25, ease: 'linear' },
};

/**
 * Returns the cinematic camera profile for the active scene.
 */
export function getCinematicSceneCamera(stageKey: string, prefersReducedMotion = false): CameraMotionProfile {
  if (prefersReducedMotion) {
    return REDUCED_MOTION_CAMERA_PROFILE;
  }
  return CINEMATIC_CAMERA_PROFILES[stageKey] || CINEMATIC_CAMERA_PROFILES.default;
}

/**
 * Ambient background bloom configurations corresponding to scene mood
 */
export interface AmbientBloomConfig {
  topColor: string;
  bottomColor: string;
  topSize: string;
  bottomSize: string;
}

export const STAGE_BLOOM_PROFILES: Record<string, AmbientBloomConfig> = {
  scene_world: {
    topColor: 'rgba(51, 90, 100, 0.16)', // teal
    bottomColor: 'rgba(63, 25, 50, 0.18)', // plum
    topSize: '420px',
    bottomSize: '380px',
  },
  scene_challenge: {
    topColor: 'rgba(226, 88, 34, 0.18)', // warning amber
    bottomColor: 'rgba(28, 18, 12, 0.25)', // charcoal
    topSize: '460px',
    bottomSize: '360px',
  },
  scene_friction: {
    topColor: 'rgba(166, 56, 38, 0.20)', // rust
    bottomColor: 'rgba(38, 20, 24, 0.25)',
    topSize: '440px',
    bottomSize: '400px',
  },
  scene_eci_emergence: {
    topColor: 'rgba(72, 202, 228, 0.24)', // electric cyan
    bottomColor: 'rgba(51, 90, 100, 0.22)',
    topSize: '480px',
    bottomSize: '440px',
  },
  scene_eci_action: {
    topColor: 'rgba(72, 202, 228, 0.20)',
    bottomColor: 'rgba(16, 185, 129, 0.18)', // emerald
    topSize: '450px',
    bottomSize: '420px',
  },
  scene_phase_ladder: {
    topColor: 'rgba(51, 90, 100, 0.20)',
    bottomColor: 'rgba(16, 185, 129, 0.20)',
    topSize: '460px',
    bottomSize: '420px',
  },
  scene_future_state: {
    topColor: 'rgba(189, 209, 207, 0.22)', // celestial glacier
    bottomColor: 'rgba(63, 25, 50, 0.22)', // deep plum
    topSize: '520px',
    bottomSize: '460px',
  },
  default: {
    topColor: 'rgba(51, 90, 100, 0.15)',
    bottomColor: 'rgba(63, 25, 50, 0.15)',
    topSize: '420px',
    bottomSize: '380px',
  },
};

export function getStageBloomConfig(stageKey: string): AmbientBloomConfig {
  return STAGE_BLOOM_PROFILES[stageKey] || STAGE_BLOOM_PROFILES.default;
}

/**
 * Staggered text reveal using Anime.js
 */
export function animateTextReveal(target: HTMLElement | string, options?: { delay?: number; duration?: number }) {
  if (!target) return null;
  const delay = options?.delay ?? 100;
  const duration = options?.duration ?? 800;

  return animate(target, {
    opacity: [0, 1],
    translateY: [18, 0],
    duration,
    delay,
    ease: 'outQuad',
  });
}

/**
 * Staggered reveal for cards, phase badges, and architecture nodes
 */
export function animateStaggerCards(targets: HTMLElement[] | NodeListOf<Element> | string, baseDelay = 150) {
  if (!targets) return null;
  return animate(targets, {
    opacity: [0, 1],
    translateY: [24, 0],
    scale: [0.96, 1],
    delay: (_el, i) => baseDelay + (i ?? 0) * 120,
    duration: 700,
    ease: 'outQuad',
  });
}

/**
 * Continuous scanning laser line for Camera Recognition HUD
 */
export function startLaserSweep(element: HTMLElement | null) {
  if (!element) return { stop: () => {} };

  const anim = animate(element, {
    top: ['5%', '95%'],
    opacity: [0.8, 1, 0.8],
    duration: 2200,
    ease: 'inOutQuad',
    alternate: true,
    loop: true,
  });

  return {
    stop: () => {
      try {
        anim.pause();
      } catch {
        // ignore
      }
    },
  };
}

/**
 * Reticle pulse animation for camera frame corners
 */
export function pulseReticle(elements: HTMLElement[] | NodeListOf<Element> | string) {
  if (!elements) return null;
  return animate(elements, {
    scale: [1, 1.05, 1],
    opacity: [0.7, 1, 0.7],
    duration: 1800,
    ease: 'inOutQuad',
    loop: true,
  });
}

/**
 * Pipeline data packet stream animation
 */
export function animatePipelineStream(dots: HTMLElement[] | NodeListOf<Element> | string) {
  if (!dots) return null;
  return animate(dots, {
    translateX: ['0%', '100%'],
    opacity: [0, 1, 1, 0],
    duration: 1600,
    delay: (_el, i) => (i ?? 0) * 350,
    ease: 'linear',
    loop: true,
  });
}

/**
 * Ambient Nebula Particle & Celestial Constellation Canvas
 * Renders glowing drifting dust particles and subtle connecting strands
 * strictly adhering to the official Nebula palette.
 */
export function initAmbientCanvas(canvas: HTMLCanvasElement | null, customColors?: string[]): () => void {
  if (!canvas) return () => {};

  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};

  let animationFrameId: number;
  let isRunning = true;

  const resize = () => {
    if (!canvas) return;
    canvas.width = canvas.parentElement?.clientWidth || window.innerWidth;
    canvas.height = canvas.parentElement?.clientHeight || window.innerHeight;
  };

  resize();
  window.addEventListener('resize', resize);

  const colors = customColors && customColors.length > 0 ? customColors : [
    'rgba(51, 90, 100, 0.55)',   // deep teal
    'rgba(189, 209, 207, 0.65)', // glacier teal
    'rgba(104, 103, 121, 0.45)', // slate violet
    'rgba(166, 56, 38, 0.45)',   // rust amber
    'rgba(63, 25, 50, 0.50)',    // deep plum
  ];

  interface Particle {
    x: number;
    y: number;
    radius: number;
    vx: number;
    vy: number;
    color: string;
    pulseSpeed: number;
    alpha: number;
    targetAlpha: number;
  }

  const particleCount = Math.min(45, Math.floor((canvas.width * canvas.height) / 25000));
  const particles: Particle[] = [];

  for (let i = 0; i < particleCount; i++) {
    particles.push({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      radius: Math.random() * 2.2 + 0.8,
      vx: (Math.random() - 0.5) * 0.35,
      vy: (Math.random() - 0.5) * 0.35,
      color: colors[i % colors.length],
      pulseSpeed: 0.015 + Math.random() * 0.02,
      alpha: 0.2 + Math.random() * 0.6,
      targetAlpha: 0.2 + Math.random() * 0.6,
    });
  }

  const draw = () => {
    if (!isRunning || !ctx || !canvas) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Update & draw particles
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      p.x += p.vx;
      p.y += p.vy;

      if (p.x < -10) p.x = canvas.width + 10;
      if (p.x > canvas.width + 10) p.x = -10;
      if (p.y < -10) p.y = canvas.height + 10;
      if (p.y > canvas.height + 10) p.y = -10;

      // Subtle breathing glow
      p.alpha += (p.targetAlpha - p.alpha) * p.pulseSpeed;
      if (Math.abs(p.targetAlpha - p.alpha) < 0.02) {
        p.targetAlpha = 0.2 + Math.random() * 0.7;
      }

      ctx.save();
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fillStyle = p.color;
      ctx.shadowBlur = 12;
      ctx.shadowColor = p.color;
      ctx.globalAlpha = p.alpha;
      ctx.fill();
      ctx.restore();

      // Draw faint constellation links between nearby particles
      for (let j = i + 1; j < particles.length; j++) {
        const p2 = particles[j];
        const dx = p.x - p2.x;
        const dy = p.y - p2.y;
        const dist = Math.sqrt(dx * dx + dy * dy);

        if (dist < 110) {
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.strokeStyle = '#BDD1CF';
          ctx.globalAlpha = (1 - dist / 110) * 0.12;
          ctx.lineWidth = 0.8;
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    animationFrameId = requestAnimationFrame(draw);
  };

  draw();

  return () => {
    isRunning = false;
    window.removeEventListener('resize', resize);
    if (animationFrameId) {
      cancelAnimationFrame(animationFrameId);
    }
  };
}
