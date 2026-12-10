/**
 * Which robot holds which screen (eight screens):
 *   Screen 1      Phase 0 (in step with the laptop)        no robot
 *   Screen 2      the steady robot M1: never comes down, only the ball game or the effica / nebula text
 *   Screens 3-7   Phases 1-5 on robots M2-M6 (each comes down to its cabin for the visitor)
 *   Screen 8      Phase 6 and the contact form             no robot
 * Kept in step with backend/app/services/tunnel_link.py (robot_of).
 */
export const STEADY_ROBOT = 'M1';

/** the robot that brings phase k's monitor down, or null when that phase has no robot (Phase 0, Phase 6) */
export function robotOfPhase(k: number | null | undefined): string | null {
  return typeof k === 'number' && k >= 1 && k <= 5 ? `M${k + 1}` : null;
}

/**
 * Five-robot sequence only: a phase on a TV without a robot that the robot brain plays in step with the robots
 * (Phase 6 on TV 2 plays together with Robo 3's Phase 3). Kept in step with settings.json "sequence.tvPhases".
 */
export function sequenceTvOfPhase(k: number | null | undefined): string | null {
  return k === 6 ? 'P6' : null;
}

/** the screen number (1-8) a phase plays on: Phase 0 = Screen 1, Phase k = Screen k + 2 */
export function screenOfPhase(k: number): number {
  return k === 0 ? 1 : k + 2;
}
