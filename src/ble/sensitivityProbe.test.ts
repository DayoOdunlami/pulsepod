import { describe, expect, it } from 'vitest';
import { parseTapPacket } from './protocol';
import { analyzeSensitivityProbe, type ProbeSample } from './sensitivityProbe';

function sample(stage: 'soft' | 'hard', index: number, b5: number, b6: number, b7: number): ProbeSample {
  const raw = new Uint8Array([0x21, 0x20, 0x01, 0x00, 0x00, b5, b6, b7]);
  return {
    stage,
    index,
    packet: parseTapPacket(raw),
    at: index * 500,
  };
}

describe('Auto Tap Sensitivity Probe analyzer', () => {
  it('detects force signal when a trailing byte cleanly separates soft vs hard strikes', () => {
    const samples: ProbeSample[] = [
      sample('soft', 1, 18, 0, 0),
      sample('soft', 2, 22, 0, 0),
      sample('soft', 3, 25, 0, 0),
      sample('hard', 1, 110, 0, 0),
      sample('hard', 2, 134, 0, 0),
      sample('hard', 3, 128, 0, 0),
    ];
    const result = analyzeSensitivityProbe(samples);
    expect(result.verdict).toBe('force_detected');
    expect(result.bestChannel?.label).toBe('Byte 5');
  });

  it('reports fixed firmware sensitivity when trailing bytes stay constant', () => {
    const samples: ProbeSample[] = [
      sample('soft', 1, 0, 0, 0),
      sample('soft', 2, 0, 0, 0),
      sample('soft', 3, 0, 0, 0),
      sample('hard', 1, 0, 0, 0),
      sample('hard', 2, 0, 0, 0),
      sample('hard', 3, 0, 0, 0),
    ];
    const result = analyzeSensitivityProbe(samples);
    expect(result.verdict).toBe('constant_or_absent');
  });

  it('reports varies_unclear when soft and hard values overlap', () => {
    const samples: ProbeSample[] = [
      sample('soft', 1, 40, 0, 0),
      sample('soft', 2, 80, 0, 0),
      sample('soft', 3, 60, 0, 0),
      sample('hard', 1, 55, 0, 0),
      sample('hard', 2, 70, 0, 0),
      sample('hard', 3, 45, 0, 0),
    ];
    const result = analyzeSensitivityProbe(samples);
    expect(result.verdict).toBe('varies_unclear');
  });
});
