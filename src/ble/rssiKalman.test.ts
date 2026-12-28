import { describe, expect, it } from 'vitest';
import {
  PodProximityTracker,
  proximityToHeat,
  RssiKalmanFilter,
  rssiToProximityPct,
} from './rssiKalman';

describe('BLE RSSI Kalman filter & Hotter/Colder proximity', () => {
  it('smooths single-packet RSSI spikes while converging toward real movement', () => {
    const filter = new RssiKalmanFilter();
    expect(filter.update(-70)).toBe(-70);
    // One noisy -90 spike shouldn't yank the estimate all the way to -90
    const afterSpike = filter.update(-90);
    expect(afterSpike).toBeGreaterThan(-76);
    expect(afterSpike).toBeLessThan(-70);
  });

  it('maps dBm range cleanly to proximity percentage and heat bands', () => {
    expect(rssiToProximityPct(-95)).toBe(0);
    expect(rssiToProximityPct(-40)).toBe(100);
    expect(proximityToHeat(10).band).toBe('freezing');
    expect(proximityToHeat(35).band).toBe('cold');
    expect(proximityToHeat(55).band).toBe('warm');
    expect(proximityToHeat(75).band).toBe('hot');
    expect(proximityToHeat(92).band).toBe('burning');
  });

  it('detects warmer and colder movement trends', () => {
    const tracker = new PodProximityTracker();
    let reading = tracker.push(-82);
    for (const dbm of [-78, -73, -68, -62, -55]) {
      reading = tracker.push(dbm);
    }
    expect(reading.trend).toBe('warmer');
    expect(reading.proximityPct).toBeGreaterThan(50);

    for (const dbm of [-62, -70, -78, -84, -88]) {
      reading = tracker.push(dbm);
    }
    expect(reading.trend).toBe('colder');
  });
});
