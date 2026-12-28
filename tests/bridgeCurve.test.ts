import { describe, expect, it } from 'vitest';
import {
  CURVE_BRIDGE_CENTER_X,
  getBridgeCenterOffsetX,
  getBridgeHeadingRad,
  sampleBridgeTransform,
} from '../src/game/bridgeCurve';
import { BRIDGE_MAX_X, BRIDGE_MIN_X } from '../src/game/levels';
import type { BridgeCurveProfile } from '../src/game/types';

const PROFILES: BridgeCurveProfile[] = [
  'ocean_s_bend',
  'canyon_sweep',
  'serpentine',
  'chicane_sprint',
  'void_helix',
];

describe('bridgeCurve', () => {
  it('starts straight near spawn so the opening lane frames cleanly', () => {
    for (const profile of PROFILES) {
      expect(getBridgeCenterOffsetX(0, profile)).toBe(0);
      expect(getBridgeCenterOffsetX(-10, profile)).toBe(0);
      expect(getBridgeHeadingRad(0, profile)).toBeCloseTo(0, 6);
    }
  });

  it('produces sweeping multi-bend curves with constant perpendicular width across all profiles', () => {
    const expectedWidth = BRIDGE_MAX_X - BRIDGE_MIN_X;

    for (const profile of PROFILES) {
      let maxAbsOffset = 0;
      let minSigned = 0;
      let maxSigned = 0;

      for (let z = -20; z >= -360; z -= 4) {
        const offset = getBridgeCenterOffsetX(z, profile);
        maxAbsOffset = Math.max(maxAbsOffset, Math.abs(offset));
        minSigned = Math.min(minSigned, offset);
        maxSigned = Math.max(maxSigned, offset);

        const leftEdge = sampleBridgeTransform(BRIDGE_MIN_X, 0, z, profile);
        const rightEdge = sampleBridgeTransform(BRIDGE_MAX_X, 0, z, profile);
        const width = Math.hypot(rightEdge.x - leftEdge.x, rightEdge.z - leftEdge.z);
        expect(width).toBeCloseTo(expectedWidth, 5);

        const center = sampleBridgeTransform(CURVE_BRIDGE_CENTER_X, 1.5, z, profile);
        expect(center.y).toBe(1.5);
      }

      // Every profile must curve markedly wider than half a bridge width and bend both ways
      expect(maxAbsOffset).toBeGreaterThan(7.5);
      expect(maxSigned - minSigned).toBeGreaterThan(14);
    }
  });
});
