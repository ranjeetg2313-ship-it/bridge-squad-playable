export interface ViewportMetrics {
  width: number;
  height: number;
  aspect: number;
  dpr: number;
  fovDeg: number;
  cameraDistance: number;
  cameraHeight: number;
  lookAheadZ: number;
  isCompactHeight: boolean;
  isPortrait: boolean;
}

const BRIDGE_VISUAL_WIDTH = 11.4;
const MIN_VERTICAL_FOV_DEG = 42;
const MAX_VERTICAL_FOV_DEG = 78;
const BASE_HORIZONTAL_FOV_RAD = (64 * Math.PI) / 180;

export function sanitizeViewportSize(rawWidth: number, rawHeight: number): { width: number; height: number } {
  const width = Number.isFinite(rawWidth) && rawWidth > 0 ? Math.max(1, Math.floor(rawWidth)) : 1;
  const height = Number.isFinite(rawHeight) && rawHeight > 0 ? Math.max(1, Math.floor(rawHeight)) : 1;
  return { width, height };
}

export function clampDpr(rawDpr: number): number {
  if (!Number.isFinite(rawDpr) || rawDpr <= 0) {
    return 1;
  }
  return Math.min(Math.max(rawDpr, 1), 2);
}

/**
 * Computes camera FOV and chase rig distances across arbitrary aspect ratios
 * (9:21 mobile portrait, 9:16 shorts, 1:1 square, 4:3 tablet, 16:9 desktop, 21:9 ultrawide)
 * so all 4 bridge lanes stay visible without clipping or tiny framing.
 */
export function computeResponsiveCameraMetrics(
  rawWidth: number,
  rawHeight: number,
  rawDpr = 1
): ViewportMetrics {
  const { width, height } = sanitizeViewportSize(rawWidth, rawHeight);
  const aspect = width / height;
  const dpr = clampDpr(rawDpr);
  const isPortrait = aspect < 0.95;
  const isCompactHeight = height <= 460 && width > height;

  // Target a comfortable horizontal FOV that fits the entire 11.4-unit bridge width
  // while gradually tightening distance on wide screens so the squad stays heroic.
  let desiredHfov = BASE_HORIZONTAL_FOV_RAD;
  if (aspect < 0.65) {
    desiredHfov = (56 * Math.PI) / 180;
  } else if (aspect > 1.55) {
    desiredHfov = (74 * Math.PI) / 180;
  }

  const tanHalfHfov = Math.tan(desiredHfov / 2);
  const rawVfovRad = 2 * Math.atan(tanHalfHfov / Math.max(aspect, 0.35));
  const rawVfovDeg = (rawVfovRad * 180) / Math.PI;
  const fovDeg = Math.min(MAX_VERTICAL_FOV_DEG, Math.max(MIN_VERTICAL_FOV_DEG, rawVfovDeg));

  const halfVfovRad = (fovDeg * Math.PI) / 360;
  const actualTanHalfHfov = Math.tan(halfVfovRad) * aspect;
  const requiredDistanceForWidth = (BRIDGE_VISUAL_WIDTH * 0.56) / Math.max(actualTanHalfHfov, 0.22);

  const cameraDistance = isPortrait
    ? Math.min(20.5, Math.max(13.5, requiredDistanceForWidth * 0.94))
    : Math.min(16.0, Math.max(11.6, requiredDistanceForWidth * 0.88));

  const cameraHeight = isPortrait ? cameraDistance * 0.72 : cameraDistance * 0.68;
  const lookAheadZ = isPortrait ? -11.5 : -10.0;

  return {
    width,
    height,
    aspect,
    dpr,
    fovDeg,
    cameraDistance,
    cameraHeight,
    lookAheadZ,
    isCompactHeight,
    isPortrait,
  };
}
