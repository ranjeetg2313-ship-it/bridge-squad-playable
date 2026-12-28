import { describe, expect, it } from 'vitest';
import {
  CURVE_BRIDGE_CENTER_X,
  getBridgeCenterOffsetX,
  getBridgeHeadingRad,
  sampleBridgeTransform,
} from '../src/game/bridgeCurve';
import { BRIDGE_MAX_X, BRIDGE_MIN_X, CURVE_ROTATION } from '../src/game/levels';

describe('bridgeCurve', () => {
  it('starts straight near spawn so the opening lane frames cleanly', () => {
    for (const profile of CURVE_ROTATION) {
      expect(getBridgeCenterOffsetX(0, profile)).toBe(0);
      expect(getBridgeCenterOffsetX(-10, profile)).toBe(0);
      expect(getBridgeHeadingRad(0, profile)).toBeCloseTo(0, 6);
    }
  });

  it('produces 9 non-identical sweeping curve geometries with constant perpendicular width', () => {
    const expectedWidth = BRIDGE_MAX_X - BRIDGE_MIN_X;
    const signatures: number[][] = [];

    for (const profile of CURVE_ROTATION) {
      let maxAbsOffset = 0;
      let minSigned = 0;
      let maxSigned = 0;
      const samples: number[] = [];

      for (let z = -20; z >= -360; z -= 4) {
        const offset = getBridgeCenterOffsetX(z, profile);
        samples.push(offset);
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

      // Every curve profile bends boldly in both directions
      expect(maxAbsOffset).toBeGreaterThan(7.5);
      expect(maxSigned - minSigned).toBeGreaterThan(14);
      signatures.push(samples);
    }

    // Confirm no two bridge curve profiles produce identical trajectories
    expect(signatures.length).toBe(9);
    for (let i = 0; i < signatures.length; i++) {
      for (let j = i + 1; j < signatures.length; j++) {
        const a = signatures[i]!;
        const b = signatures[j]!;
        const rmsDiff = Math.sqrt(
          a.reduce((acc, v, k) => acc + (v - (b[k] ?? 0)) ** 2, 0) / Math.max(1, a.length)
        );
        expect(rmsDiff).toBeGreaterThan(2.0);
      }
    }
  });
});
