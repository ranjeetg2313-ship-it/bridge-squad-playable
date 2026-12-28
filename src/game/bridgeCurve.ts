import type { BridgeCurveProfile } from './types';

export const CURVE_BRIDGE_CENTER_X = 0.2;

export interface BridgeWorldTransform {
  x: number;
  y: number;
  z: number;
  headingRad: number;
  centerX: number;
}

function clamp01(value: number): number {
  return value <= 0 ? 0 : value >= 1 ? 1 : value;
}

/** Quintic Hermite step from 0 to 1 with zero first and second derivatives at endpoints. */
function smootherstep(t: number): number {
  const u = clamp01(t);
  return u * u * u * (u * (u * 6 - 15) + 10);
}

/**
 * Computes lateral world centerline offset (delta X) along longitudinal coordinate z.
 * Starts straight near z >= -14 for clean title framing, then winds smoothly through curves.
 */
export function getBridgeCenterOffsetX(z: number, profile: BridgeCurveProfile): number {
  const s = -z;
  if (s <= 14) return 0;
  const dist = s - 14;
  const ramp = smootherstep(dist / 28);

  switch (profile) {
    case 'ocean_s_bend':
      return ramp * (9.5 * Math.sin(dist * 0.045) + 2.6 * Math.sin(dist * 0.022));
    case 'canyon_sweep':
      return ramp * (11.5 * Math.sin(dist * 0.036) - 3.8 * (1 - Math.cos(dist * 0.024)));
    case 'left_hook_bend':
      return ramp * (-11.0 * Math.sin(dist * 0.042) + 3.2 * Math.sin(dist * 0.084));
    case 'serpentine':
      return ramp * (10.2 * Math.sin(dist * 0.052));
    case 'chicane_sprint':
      return ramp * 11.0 * Math.tanh(1.45 * Math.sin(dist * 0.04));
    case 'double_horseshoe':
      return ramp * (12.8 * Math.sin(dist * 0.028) + 2.4 * (1 - Math.cos(dist * 0.056)));
    case 'zigzag_slalom':
      return ramp * (8.4 * Math.sin(dist * 0.062) - 3.0 * Math.sin(dist * 0.031));
    case 'void_helix':
      return ramp * (10.2 * Math.sin(dist * 0.048) + 3.0 * Math.sin(dist * 0.082));
    case 'reverse_canyon':
      return ramp * (-10.5 * Math.sin(dist * 0.033) + 4.4 * (1 - Math.cos(dist * 0.025)));
    default:
      return 0;
  }
}

/** Computes Three.js Y-rotation angle (radians) aligning local -Z forward with the bridge tangent. */
export function getBridgeHeadingRad(z: number, profile: BridgeCurveProfile): number {
  const eps = 0.05;
  const cxFwd = getBridgeCenterOffsetX(z - eps, profile);
  const cxBack = getBridgeCenterOffsetX(z + eps, profile);
  const slope = (cxFwd - cxBack) / (2 * eps);
  return Math.atan2(-slope, 1);
}

/**
 * Projects bridge-local (localX, localY, localZ) coordinates onto the winding 3D ribbon
 * using the perpendicular XZ normal so bridge width stays constant around bends.
 */
export function sampleBridgeTransform(
  localX: number,
  localY: number,
  z: number,
  profile: BridgeCurveProfile,
  deckCenterX = CURVE_BRIDGE_CENTER_X
): BridgeWorldTransform {
  const eps = 0.05;
  const cx = getBridgeCenterOffsetX(z, profile);
  const cxFwd = getBridgeCenterOffsetX(z - eps, profile);
  const cxBack = getBridgeCenterOffsetX(z + eps, profile);
  const slope = (cxFwd - cxBack) / (2 * eps);
  const invLen = 1 / Math.sqrt(1 + slope * slope);
  const normalX = invLen;
  const normalZ = slope * invLen;
  const lateral = localX - deckCenterX;

  return {
    x: deckCenterX + cx + lateral * normalX,
    y: localY,
    z: z + lateral * normalZ,
    headingRad: Math.atan2(-slope, 1),
    centerX: deckCenterX + cx,
  };
}
