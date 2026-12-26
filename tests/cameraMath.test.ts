import { describe, expect, it } from 'vitest';
import { clampDpr, computeResponsiveCameraMetrics, sanitizeViewportSize } from '../src/game/cameraMath';

describe('Responsive camera and viewport math', () => {
  const VIEWPORTS: Array<{ name: string; width: number; height: number; expectPortrait: boolean }> = [
    { name: 'Small Portrait Mobile (iPhone SE 1st)', width: 320, height: 568, expectPortrait: true },
    { name: 'Standard Mobile Portrait (375x667)', width: 375, height: 667, expectPortrait: true },
    { name: 'Modern Mobile Portrait (390x844)', width: 390, height: 844, expectPortrait: true },
    { name: 'Tall Mobile Portrait (412x915)', width: 412, height: 915, expectPortrait: true },
    { name: 'Square Embed (500x500)', width: 500, height: 500, expectPortrait: false },
    { name: 'Tablet Portrait (768x1024)', width: 768, height: 1024, expectPortrait: true },
    { name: 'Tablet Landscape (1024x768)', width: 1024, height: 768, expectPortrait: false },
    { name: 'Mobile Landscape (844x390)', width: 844, height: 390, expectPortrait: false },
    { name: 'Desktop HD (1280x720)', width: 1280, height: 720, expectPortrait: false },
    { name: 'Ultrawide Desktop (2560x1080)', width: 2560, height: 1080, expectPortrait: false },
  ];

  it.each(VIEWPORTS)(
    'keeps all 4 bridge lanes comfortably inside horizontal frustum for $name',
    ({ width, height, expectPortrait }) => {
      const m = computeResponsiveCameraMetrics(width, height, 2);
      expect(m.width).toBe(width);
      expect(m.height).toBe(height);
      expect(m.isPortrait).toBe(expectPortrait);
      expect(m.fovDeg).toBeGreaterThanOrEqual(42);
      expect(m.fovDeg).toBeLessThanOrEqual(78);

      // Verify full 10.2-unit bridge deck stays framed at squad depth
      const halfVfov = (m.fovDeg * Math.PI) / 360;
      const visibleWidthAtSquad = 2 * Math.tan(halfVfov) * m.aspect * m.cameraDistance;
      expect(visibleWidthAtSquad).toBeGreaterThanOrEqual(10.2);
    }
  );

  it('guards against zero-size WebView mounting and invalid DPR values', () => {
    expect(sanitizeViewportSize(0, 0)).toEqual({ width: 1, height: 1 });
    expect(sanitizeViewportSize(-100, Number.NaN)).toEqual({ width: 1, height: 1 });

    const zeroMetrics = computeResponsiveCameraMetrics(0, 0, 0);
    expect(Number.isFinite(zeroMetrics.aspect)).toBe(true);
    expect(Number.isFinite(zeroMetrics.fovDeg)).toBe(true);
    expect(Number.isFinite(zeroMetrics.cameraDistance)).toBe(true);

    expect(clampDpr(0)).toBe(1);
    expect(clampDpr(Number.NaN)).toBe(1);
    expect(clampDpr(3.5)).toBe(2);
  });
});
