import { averageSightings } from './geometry';
import type { CameraPeak, Sighting, Vec3 } from './types';

/**
 * Asymmetric flash cadence (alternating ON / OFF durations in ms).
 * Asymmetric pulses reject 50/60 Hz mains flicker, TVs, and steady lamps cleanly,
 * while staying fast enough (~1.22 s cycle) to lock a pod in under 2 seconds.
 */
export const FLASH_STEPS_MS: readonly number[] = [200, 150, 300, 150, 200, 220];
export const FLASH_CYCLE_MS = FLASH_STEPS_MS.reduce((a, b) => a + b, 0);

/** Returns true when the commanded flash pattern is ON at `elapsedMs` since flash start. */
export function flashStateAt(elapsedMs: number): boolean {
  if (elapsedMs < 0) return false;
  const mod = elapsedMs % FLASH_CYCLE_MS;
  let acc = 0;
  for (let i = 0; i < FLASH_STEPS_MS.length; i++) {
    acc += FLASH_STEPS_MS[i];
    if (mod < acc) return i % 2 === 0;
  }
  return false;
}

export interface CommandEvent {
  tMs: number;
  on: boolean;
}

/** Looks up the commanded flash state at `tMs` from recorded JS command transitions. */
export function commandedStateAt(history: readonly CommandEvent[], tMs: number): boolean {
  if (history.length === 0) return false;
  let state = false;
  for (let i = 0; i < history.length; i++) {
    if (history[i].tMs <= tMs) state = history[i].on;
    else break;
  }
  return state;
}

interface CandidateSample {
  tMs: number;
  signal: number;
  chroma: number;
}

interface CandidateCluster {
  id: number;
  anchor: Vec3;
  lastU: number;
  lastV: number;
  sightings: Sighting[];
  samples: CandidateSample[];
  lastSeenMs: number;
  onHits: number;
  offHits: number;
}

export interface LockedPodMatch {
  x: number;
  y: number;
  z: number;
  sureCm: number;
  correlation: number;
  lagMs: number;
  sightingCount: number;
  lastU: number;
  lastV: number;
}

/**
 * Computes lag-tolerant normalized cross-correlation (NCC) between a candidate cluster's
 * observed brightness/chroma signal and the commanded BLE flash timeline.
 * Slides lag across [0..maxLagMs] to absorb uneven Android Bluetooth write latency.
 */
export function correlateWithBleLag(
  samples: readonly CandidateSample[],
  commands: readonly CommandEvent[],
  maxLagMs = 360,
  stepMs = 20
): { ncc: number; lagMs: number; contrast: number; onCount: number; offCount: number } {
  if (samples.length < 6 || commands.length < 2) {
    return { ncc: 0, lagMs: 0, contrast: 0, onCount: 0, offCount: 0 };
  }

  let bestNcc = -1;
  let bestLag = 0;
  let bestContrast = 0;
  let bestOn = 0;
  let bestOff = 0;

  const ys = samples.map((s) => s.signal);
  const meanY = ys.reduce((a, b) => a + b, 0) / ys.length;
  let varY = 0;
  for (const y of ys) varY += (y - meanY) * (y - meanY);
  if (varY < 1e-4) {
    // Constant light source (lamp / window / ceiling light) -> zero correlation
    return { ncc: 0, lagMs: 0, contrast: 0, onCount: 0, offCount: 0 };
  }

  for (let lag = 0; lag <= maxLagMs; lag += stepMs) {
    let meanX = 0;
    let onSum = 0;
    let offSum = 0;
    let onN = 0;
    let offN = 0;

    const xs = new Array<number>(samples.length);
    for (let i = 0; i < samples.length; i++) {
      const on = commandedStateAt(commands, samples[i].tMs - lag);
      const x = on ? 1 : 0;
      xs[i] = x;
      meanX += x;
      if (on) {
        onSum += ys[i];
        onN++;
      } else {
        offSum += ys[i];
        offN++;
      }
    }

    if (onN < 2 || offN < 2) continue;
    meanX /= samples.length;

    let cov = 0;
    let varX = 0;
    for (let i = 0; i < samples.length; i++) {
      const dx = xs[i] - meanX;
      const dy = ys[i] - meanY;
      cov += dx * dy;
      varX += dx * dx;
    }

    if (varX < 1e-4) continue;
    const ncc = cov / Math.sqrt(varX * varY);
    const contrast = onSum / onN - offSum / offN;

    if (ncc > bestNcc) {
      bestNcc = ncc;
      bestLag = lag;
      bestContrast = contrast;
      bestOn = onN;
      bestOff = offN;
    }
  }

  return {
    ncc: Math.max(0, bestNcc),
    lagMs: bestLag,
    contrast: bestContrast,
    onCount: bestOn,
    offCount: bestOff,
  };
}

/**
 * Motion-compensated 3D candidate tracker & temporal pattern matcher.
 * Clusters bright camera peaks in ARCore 3D world space (so walking and panning the phone
 * does not break correlation), feeds zero samples on frames where a cluster goes dark,
 * and locks onto the single cluster blinking in step with our BLE flash commands.
 */
export class PodFlashMatcher {
  private readonly clusterRadiusM: number;
  private readonly windowMs: number;
  private clusters: CandidateCluster[] = [];
  private commands: CommandEvent[] = [];
  private nextId = 1;

  constructor(clusterRadiusM = 0.28, windowMs = 2600) {
    this.clusterRadiusM = clusterRadiusM;
    this.windowMs = windowMs;
  }

  reset(): void {
    this.clusters = [];
    this.commands = [];
    this.nextId = 1;
  }

  recordCommand(tMs: number, on: boolean): void {
    this.commands.push({ tMs, on });
    const cutoff = tMs - this.windowMs - 500;
    while (this.commands.length > 4 && this.commands[1].tMs < cutoff) {
      this.commands.shift();
    }
  }

  /**
   * Ingest one camera frame's bright peaks.
   * Returns a locked 3D pod match as soon as confidence criteria pass, or null while searching.
   */
  ingestFrame(tMs: number, peaks: readonly CameraPeak[]): LockedPodMatch | null {
    const matchedIds = new Set<number>();

    for (const peak of peaks) {
      if (!peak.world || peak.source === 'instant') continue; // a guessed distance is not a sighting
      const signal = (peak.luma / 255) * (0.35 + 0.65 * Math.max(0, Math.min(1, peak.chroma)));

      // Find nearest existing 3D world cluster
      let best: CandidateCluster | null = null;
      let bestDist = this.clusterRadiusM;
      for (const c of this.clusters) {
        if (matchedIds.has(c.id)) continue;
        const d = Math.hypot(
          peak.world.x - c.anchor.x,
          peak.world.y - c.anchor.y,
          peak.world.z - c.anchor.z
        );
        if (d < bestDist) {
          bestDist = d;
          best = c;
        }
      }

      if (!best) {
        best = {
          id: this.nextId++,
          anchor: { ...peak.world },
          lastU: peak.u,
          lastV: peak.v,
          sightings: [],
          samples: [],
          lastSeenMs: tMs,
          onHits: 0,
          offHits: 0,
        };
        this.clusters.push(best);
      }

      matchedIds.add(best.id);
      best.lastSeenMs = tMs;
      best.lastU = peak.u;
      best.lastV = peak.v;
      best.samples.push({ tMs, signal, chroma: peak.chroma });
      best.sightings.push({
        x: peak.world.x,
        y: peak.world.y,
        z: peak.world.z,
        source: peak.source ?? 'plane',
        distM: peak.distM ?? 2.0,
        tMs,
      });

      // Keep anchor softly updated to median/recent mean
      const n = Math.min(best.sightings.length, 6);
      let ax = 0, ay = 0, az = 0;
      for (let i = best.sightings.length - n; i < best.sightings.length; i++) {
        ax += best.sightings[i].x;
        ay += best.sightings[i].y;
        az += best.sightings[i].z;
      }
      best.anchor = { x: ax / n, y: ay / n, z: az / n };
    }

    // Crucial: any cluster NOT seen as bright in this frame gets a 0 (dark) sample!
    // That is how an ON-OFF flashing pod builds high positive correlation while static lamps stay flat.
    const cutoff = tMs - this.windowMs;
    for (const c of this.clusters) {
      if (!matchedIds.has(c.id)) {
        c.samples.push({ tMs, signal: 0, chroma: 0 });
      }
      while (c.samples.length > 0 && c.samples[0].tMs < cutoff) {
        c.samples.shift();
      }
    }

    // Prune stale clusters that haven't produced any bright peak in the window
    this.clusters = this.clusters.filter((c) => tMs - c.lastSeenMs <= this.windowMs);

    return this.evaluateLock();
  }

  /** Evaluates all active 3D clusters and returns a match only when one clearly beats noise & reflections. */
  private evaluateLock(): LockedPodMatch | null {
    type Scored = {
      cluster: CandidateCluster;
      ncc: number;
      lagMs: number;
      contrast: number;
      score: number;
      avg: NonNullable<ReturnType<typeof averageSightings>>;
    };

    const scored: Scored[] = [];
    for (const c of this.clusters) {
      if (c.sightings.length < 3 || c.samples.length < 8) continue;

      // Judge it over more than one whole pattern, with enough switching on and off. Anything shorter
      // also matches a steady light that happens to pass through the picture.
      if (c.samples[c.samples.length - 1].tMs - c.samples[0].tMs < FLASH_CYCLE_MS * 1.5) continue;
      let switches = 0;
      for (let i = 1; i < c.samples.length; i++) if (c.samples[i].signal > 0.12 !== c.samples[i - 1].signal > 0.12) switches++;
      if (switches < 6) continue;

      const corr = correlateWithBleLag(c.samples, this.commands);
      if (corr.ncc < 0.78 || corr.contrast < 0.22 || corr.onCount < 3 || corr.offCount < 3) {
        continue;
      }

      const avg = averageSightings(c.sightings);
      if (!avg) continue;

      // Average chroma on bright samples helps reject dim mirror reflections / white wall bounce
      const bright = c.samples.filter((s) => s.signal > 0.15);
      const meanChroma =
        bright.length > 0 ? bright.reduce((a, b) => a + b.chroma, 0) / bright.length : 0;
      if (meanChroma < 0.25) continue;

      // Real pod has tight 3D convergence + high chroma + high correlation;
      // mirror reflection has weaker chroma, higher parallax spread, and/or weaker signal.
      const spreadPenalty = 1 / (1 + avg.sureCm / 15);
      const score = corr.ncc * corr.contrast * (0.4 + 0.6 * meanChroma) * spreadPenalty;

      scored.push({
        cluster: c,
        ncc: corr.ncc,
        lagMs: corr.lagMs,
        contrast: corr.contrast,
        score,
        avg,
      });
    }

    if (scored.length === 0) return null;
    scored.sort((a, b) => b.score - a.score);

    const winner = scored[0];
    // Require clear separation if a second flashing cluster (e.g. strong mirror reflection) is also visible
    if (scored.length > 1) {
      const runner = scored[1];
      const sep = Math.hypot(
        winner.avg.x - runner.avg.x,
        winner.avg.y - runner.avg.y,
        winner.avg.z - runner.avg.z
      );
      // If two distinct 3D spots are nearly tied in score, wait for more frames/parallax before locking!
      if (sep > 0.4 && winner.score < runner.score * 1.28) {
        return null;
      }
    }

    return {
      x: winner.avg.x,
      y: winner.avg.y,
      z: winner.avg.z,
      sureCm: winner.avg.sureCm,
      correlation: Math.round(winner.ncc * 100) / 100,
      lagMs: winner.lagMs,
      sightingCount: winner.avg.inlierCount,
      lastU: winner.cluster.lastU,
      lastV: winner.cluster.lastV,
    };
  }
}
