import { describe, expect, it } from 'vitest';
import { getDrillWorld, MODE_LABELS, PRESET_DRILLS } from './drills';

describe('drills domain & Train/Play worlds', () => {
  it('classifies every preset drill cleanly into train or play world', () => {
    const trainDrills = PRESET_DRILLS.filter((d) => getDrillWorld(d) === 'train');
    const playDrills = PRESET_DRILLS.filter((d) => getDrillWorld(d) === 'play');

    expect(trainDrills.length).toBeGreaterThanOrEqual(5);
    expect(playDrills.length).toBeGreaterThanOrEqual(6);
    expect(playDrills.some((d) => d.mode === 'quiz_buzzer')).toBe(true);
    expect(playDrills.some((d) => d.mode === 'hot_potato')).toBe(true);
    expect(playDrills.some((d) => d.mode === 'tug_of_war')).toBe(true);
  });

  it('provides labels and valid pod requirements for every mode', () => {
    for (const drill of PRESET_DRILLS) {
      expect(MODE_LABELS[drill.mode]).toBeDefined();
      expect(MODE_LABELS[drill.mode].label.length).toBeGreaterThan(0);
      expect(drill.minPods).toBeGreaterThanOrEqual(1);
      expect(drill.targetColors.length).toBeGreaterThanOrEqual(1);
    }
  });
});
