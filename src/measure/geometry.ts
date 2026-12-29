import type { SessionRecord } from '../domain/drills';
import type { HitSource, Layout, LayoutPod, Sighting, Vec3 } from './types';

const SOURCE_WEIGHT: Record<HitSource, number> = {
  depth: 1.0,
  plane: 0.9,
  manual: 0.75,
  point: 0.5,
  instant: 0.35,
};

/** 3D straight-line distance in metres between two measured pods. */
export function metres(a: LayoutPod, b: LayoutPod): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

/**
 * Straight-line distance between consecutive valid hits in a run, and average speed.
 * Returns null if any valid hit belongs to a pod missing from the layout, or if no layout pods exist.
 */
export function travelled(
  run: SessionRecord,
  layout: Layout
): { metres: number; perSecond: number } | null {
  if (!layout.pods.length) return null;

  const byId = new Map<string, LayoutPod>();
  for (const p of layout.pods) byId.set(p.id, p);

  const hits = run.hits.filter((h) => h.outcome === 'hit');
  if (hits.length === 0) return { metres: 0, perSecond: 0 };

  for (const h of hits) {
    if (!byId.has(h.podId)) return null;
  }

  if (hits.length < 2) return { metres: 0, perSecond: 0 };

  // Only within a round. Between rounds he is resting or working, not running from pod to pod.
  let totalMetres = 0;
  let ms = 0;
  for (let i = 1; i < hits.length; i++) {
    if (hits[i].round !== hits[i - 1].round) continue;
    totalMetres += metres(byId.get(hits[i - 1].podId)!, byId.get(hits[i].podId)!);
    ms += Math.max(0, hits[i].atElapsedMs - hits[i - 1].atElapsedMs);
  }
  return {
    metres: Math.round(totalMetres * 100) / 100,
    perSecond: ms > 0 ? Math.round((totalMetres / ms) * 100000) / 100 : 0,
  };
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Robustly averages multiple 3D sightings of a single pod:
 * 1. Computes coordinate-wise median.
 * 2. Drops outliers beyond max(0.22m, 2.5 * MAD) from the median.
 * 3. Returns weighted mean (depth > plane > manual > point > instant) plus honest uncertainty in cm.
 */
export function averageSightings(sightings: Sighting[]): {
  x: number;
  y: number;
  z: number;
  sureCm: number;
  inlierCount: number;
} | null {
  if (sightings.length === 0) return null;

  if (sightings.length === 1) {
    const s = sightings[0];
    const baseFloor = s.source === 'instant' ? 14 : s.source === 'point' ? 10 : 6;
    const sureCm = Math.max(baseFloor, Math.round(baseFloor + s.distM * 2.5));
    return { x: s.x, y: s.y, z: s.z, sureCm, inlierCount: 1 };
  }

  const mx = median(sightings.map((s) => s.x));
  const my = median(sightings.map((s) => s.y));
  const mz = median(sightings.map((s) => s.z));

  const dists = sightings.map((s) => Math.hypot(s.x - mx, s.y - my, s.z - mz));
  const mad = median(dists);
  const threshold = Math.max(0.22, mad * 2.5);

  let inliers = sightings.filter((_, i) => dists[i] <= threshold);
  if (inliers.length === 0) {
    // Keep the closest half if everything was noisy
    const indexed = sightings.map((s, i) => ({ s, d: dists[i] })).sort((a, b) => a.d - b.d);
    inliers = indexed.slice(0, Math.max(1, Math.ceil(indexed.length / 2))).map((e) => e.s);
  }

  let wx = 0;
  let wy = 0;
  let wz = 0;
  let wSum = 0;
  let avgDistM = 0;
  let hasDepthOrPlane = false;

  for (const s of inliers) {
    const w = SOURCE_WEIGHT[s.source] ?? 0.5;
    wx += s.x * w;
    wy += s.y * w;
    wz += s.z * w;
    wSum += w;
    avgDistM += s.distM * w;
    if (s.source === 'depth' || s.source === 'plane') hasDepthOrPlane = true;
  }

  const x = wx / wSum;
  const y = wy / wSum;
  const z = wz / wSum;
  const meanDist = avgDistM / wSum;

  let sqErr = 0;
  for (const s of inliers) {
    const d = Math.hypot(s.x - x, s.y - y, s.z - z);
    sqErr += d * d;
  }
  const rmsM = Math.sqrt(sqErr / inliers.length);
  const rmsCm = rmsM * 100;

  // Honest sensor uncertainty floor: ~1.5 cm per metre for depth/plane, higher for instant/point
  const sensorFloorCm = (hasDepthOrPlane ? 1.5 : 4.5) + meanDist * (hasDepthOrPlane ? 1.2 : 2.5);
  const sampleBonus = inliers.length >= 4 ? 0.85 : 1.0;
  const sureCm = Math.max(2, Math.round((rmsCm + sensorFloorCm) * sampleBonus));

  return {
    x: Math.round(x * 1000) / 1000,
    y: Math.round(y * 1000) / 1000,
    z: Math.round(z * 1000) / 1000,
    sureCm,
    inlierCount: inliers.length,
  };
}

/**
 * Converts ARCore world coordinates (Y-up) into the Lumo Layout coordinate frame:
 * - Pod 1 (or lowest-slot pod if Pod 1 dropped) is the origin (0, 0, 0).
 * - +x is to the right of the person who started.
 * - +y is up.
 * - +z is towards the person who started.
 *
 * `startYawRad` is the horizontal angle of the camera's forward look vector at sweep start
 * in ARCore world coordinates, where `yaw = atan2(forwardX, -forwardZ)` (0 = looking along -Z).
 */
export function buildLayout(params: {
  id: string;
  name: string;
  at: number;
  startYawRad: number;
  rawPods: Array<{ id: string; slot: number; x: number; y: number; z: number; sureCm: number }>;
}): Layout {
  const sorted = [...params.rawPods].sort((a, b) => a.slot - b.slot);
  if (sorted.length === 0) {
    return { id: params.id, name: params.name, at: params.at, pods: [] };
  }

  const origin = sorted.find((p) => p.slot === 1) ?? sorted[0];
  // Rotate world vectors by -startYawRad around Y so starter's forward (-Z) aligns with -Z
  // and starter's right aligns with +X.
  const cos = Math.cos(params.startYawRad);
  const sin = Math.sin(params.startYawRad);

  const pods: LayoutPod[] = sorted.map((p) => {
    const dx = p.x - origin.x;
    const dy = p.y - origin.y;
    const dz = p.z - origin.z;

    const rx = dx * cos + dz * sin;
    const rz = -dx * sin + dz * cos;

    return {
      id: p.id,
      slot: p.slot,
      x: Math.round(rx * 1000) / 1000,
      y: Math.round(dy * 1000) / 1000,
      z: Math.round(rz * 1000) / 1000,
      sureCm: p.sureCm,
    };
  });

  return {
    id: params.id,
    name: params.name,
    at: params.at,
    pods,
  };
}

/** Largest straight-line span across any two pods in the layout, in metres. */
export function layoutSpanMetres(layout: Layout): number {
  let max = 0;
  for (let i = 0; i < layout.pods.length; i++) {
    for (let j = i + 1; j < layout.pods.length; j++) {
      const d = metres(layout.pods[i], layout.pods[j]);
      if (d > max) max = d;
    }
  }
  return max;
}

/**
 * Formats a distance honestly without implying more precision than sureCm supports.
 */
export function formatMetresHonest(m: number, sureCm?: number): string {
  if (!Number.isFinite(m) || m < 0) return '0 m';
  if (sureCm != null && sureCm >= 15) {
    return `${(Math.round(m * 2) / 2).toFixed(1)} m`;
  }
  // Closer than a metre, a tenth of a metre is far too coarse.
  if (m < 0.995) return `${Math.round(m * 100)} cm`;
  if (m < 10) {
    return `${m.toFixed(1)} m`;
  }
  return `${Math.round(m)} m`;
}

/** The gap between two pods. */
export const gapText = (m: number) => (m < 0.995 ? `${Math.round(m * 100)} cm` : m < 10 ? `${m.toFixed(2)} m` : `${m.toFixed(1)} m`);

/**
 * Step 6 helper: maps saved Layout coordinates back into live ARCore world coordinates
 * given the live world position of Pod 1 and a room yaw angle (either starter yaw or Pod 1 -> Pod 2 bearing).
 */
export function layoutToWorld(
  pod: LayoutPod,
  originWorld: Vec3,
  roomYawRad: number
): Vec3 {
  const cos = Math.cos(roomYawRad);
  const sin = Math.sin(roomYawRad);
  return {
    x: originWorld.x + (pod.x * cos - pod.z * sin),
    y: originWorld.y + pod.y,
    z: originWorld.z + (pod.x * sin + pod.z * cos),
  };
}
