import type { PodColorId } from './protocol';

export type HeatBand = 'freezing' | 'cold' | 'warm' | 'hot' | 'burning';
export type HeatTrend = 'warmer' | 'colder' | 'steady';

export interface HeatReading {
  rawDbm: number;
  filteredDbm: number;
  proximityPct: number;
  band: HeatBand;
  label: string;
  colorHex: string;
  podColorId: PodColorId;
  pingIntervalMs: number;
  trend: HeatTrend;
}

/**
 * 1D Scalar Kalman filter tuned for BLE RSSI smoothing (suppresses ±6 dBm
 * multipath spikes while tracking real walking movement within ~1 second).
 */
export class RssiKalmanFilter {
  private readonly q: number;
  private readonly r: number;
  private estimate: number | null = null;
  private errorCov = 1.0;

  constructor(processNoiseQ = 0.45, measurementNoiseR = 3.5) {
    this.q = processNoiseQ;
    this.r = measurementNoiseR;
  }

  reset(): void {
    this.estimate = null;
    this.errorCov = 1.0;
  }

  update(measurement: number): number {
    if (this.estimate === null) {
      this.estimate = measurement;
      this.errorCov = 1.0;
      return this.estimate;
    }
    const predCov = this.errorCov + this.q;
    const gain = predCov / (predCov + this.r);
    this.estimate = this.estimate + gain * (measurement - this.estimate);
    this.errorCov = (1 - gain) * predCov;
    return this.estimate;
  }

  current(): number | null {
    return this.estimate;
  }
}

/**
 * Maps a filtered BLE RSSI in dBm to a 0–100 proximity score.
 * -92 dBm (far edge of indoor room/garden) -> 0%
 * -42 dBm (phone right next to the pod) -> 100%
 */
export function rssiToProximityPct(filteredDbm: number, minDbm = -92, maxDbm = -42): number {
  const ratio = (filteredDbm - minDbm) / (maxDbm - minDbm);
  return Math.round(Math.max(0, Math.min(100, ratio * 100)));
}

export function proximityToHeat(proximityPct: number): {
  band: HeatBand;
  label: string;
  colorHex: string;
  podColorId: PodColorId;
  pingIntervalMs: number;
} {
  if (proximityPct >= 84) {
    return {
      band: 'burning',
      label: 'BURNING',
      colorHex: '#ef4444',
      podColorId: 'red',
      pingIntervalMs: 220,
    };
  }
  if (proximityPct >= 66) {
    return {
      band: 'hot',
      label: 'HOT',
      colorHex: '#f97316',
      podColorId: 'amber',
      pingIntervalMs: 390,
    };
  }
  if (proximityPct >= 44) {
    return {
      band: 'warm',
      label: 'WARM',
      colorHex: '#facc15',
      podColorId: 'green',
      pingIntervalMs: 620,
    };
  }
  if (proximityPct >= 22) {
    return {
      band: 'cold',
      label: 'COLD',
      colorHex: '#22d3ee',
      podColorId: 'cyan',
      pingIntervalMs: 920,
    };
  }
  return {
    band: 'freezing',
    label: 'FREEZING',
    colorHex: '#3b82f6',
    podColorId: 'blue',
    pingIntervalMs: 1250,
  };
}

/**
 * Tracks filtered RSSI + trend direction ("GETTING WARMER" / "GETTING COLDER")
 * for a single target pod.
 */
export class PodProximityTracker {
  private readonly filter = new RssiKalmanFilter();
  private history: number[] = [];

  reset(): void {
    this.filter.reset();
    this.history = [];
  }

  push(rawDbm: number): HeatReading {
    const filteredDbm = this.filter.update(rawDbm);
    this.history.push(filteredDbm);
    if (this.history.length > 8) this.history.shift();

    let trend: HeatTrend = 'steady';
    if (this.history.length >= 4) {
      const older = this.history[0];
      const delta = filteredDbm - older;
      if (delta >= 1.6) trend = 'warmer';
      else if (delta <= -1.6) trend = 'colder';
    }

    const proximityPct = rssiToProximityPct(filteredDbm);
    const meta = proximityToHeat(proximityPct);

    return {
      rawDbm,
      filteredDbm: Math.round(filteredDbm * 10) / 10,
      proximityPct,
      ...meta,
      trend,
    };
  }
}
