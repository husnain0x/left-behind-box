/**
 * Élaris Hotels — Centralized Harmonic Oscillator Spring Motion System
 *
 * Models the damped harmonic oscillator:
 *   m * x'' + c * x' + k * x = 0
 *
 * All presets are near-critically or critically damped (damping ratio zeta ~ 0.89–1.00)
 * to deliver weight-aware, serene luxury transitions without exaggerated bounce.
 */

export const ELARIS_SPRINGS = {
  /** Crisp, tactile button press & hover microinteraction (zeta ≈ 0.896) */
  button: {
    type: "spring" as const,
    stiffness: 350,
    damping: 30,
    mass: 0.8,
  },
  /** Weight-aware room card & offer card hover/reveal (zeta ≈ 0.944) */
  card: {
    type: "spring" as const,
    stiffness: 220,
    damping: 28,
    mass: 1,
  },
  /** Serene modal, drawer & offer details entrance (zeta ≈ 0.969) */
  modal: {
    type: "spring" as const,
    stiffness: 180,
    damping: 26,
    mass: 1,
  },
  /** Critically damped large layout & shared-element transitions (zeta ≈ 1.00) */
  layout: {
    type: "spring" as const,
    stiffness: 120,
    damping: 24,
    mass: 1.2,
  },
  /** Guided booking step transition */
  step: {
    type: "spring" as const,
    stiffness: 240,
    damping: 30,
    mass: 0.95,
  },
} as const;

export const ELARIS_EASE_LUXURY: [number, number, number, number] = [0.22, 1, 0.36, 1];

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return true;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function isSaveDataEnabled(): boolean {
  if (typeof navigator === "undefined") return false;
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return Boolean(conn?.saveData);
}
