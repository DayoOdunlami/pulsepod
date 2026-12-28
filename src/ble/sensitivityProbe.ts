import type { ParsedTapPacket } from './protocol';

export interface ProbeSample {
  stage: 'soft' | 'hard';
  index: number;
  packet: ParsedTapPacket;
  at: number;
}

export interface ByteChannelSummary {
  label: string;
  softValues: number[];
  hardValues: number[];
  softAvg: number;
  hardAvg: number;
  separated: boolean;
  direction: 'higher_on_hard' | 'lower_on_hard' | 'overlap' | 'constant';
}

export type ProbeVerdictKind = 'force_detected' | 'varies_unclear' | 'constant_or_absent';

export interface SensitivityProbeResult {
  verdict: ProbeVerdictKind;
  headline: string;
  explanation: string;
  channels: ByteChannelSummary[];
  bestChannel: ByteChannelSummary | null;
}

function mean(nums: number[]): number {
  return nums.length > 0 ? Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 10) / 10 : 0;
}

function analyzeChannel(
  label: string,
  softValues: number[],
  hardValues: number[]
): ByteChannelSummary {
  const softAvg = mean(softValues);
  const hardAvg = mean(hardValues);
  const all = [...softValues, ...hardValues];
  const allSame = all.every((v) => v === all[0]);

  if (allSame) {
    return {
      label,
      softValues,
      hardValues,
      softAvg,
      hardAvg,
      separated: false,
      direction: 'constant',
    };
  }

  const softMax = Math.max(...softValues);
  const softMin = Math.min(...softValues);
  const hardMax = Math.max(...hardValues);
  const hardMin = Math.min(...hardValues);

  if (hardMin > softMax && hardAvg - softAvg >= 3) {
    return {
      label,
      softValues,
      hardValues,
      softAvg,
      hardAvg,
      separated: true,
      direction: 'higher_on_hard',
    };
  }

  if (softMin > hardMax && softAvg - hardAvg >= 3) {
    return {
      label,
      softValues,
      hardValues,
      softAvg,
      hardAvg,
      separated: true,
      direction: 'lower_on_hard',
    };
  }

  return {
    label,
    softValues,
    hardValues,
    softAvg,
    hardAvg,
    separated: false,
    direction: 'overlap',
  };
}

/**
 * Automatically compares 3 soft taps vs 3 hard strikes across trailing BLE bytes 5, 6, 7
 * (plus 16-bit pairs) to determine whether BlazePod hardware reports tap impact force.
 */
export function analyzeSensitivityProbe(samples: ProbeSample[]): SensitivityProbeResult {
  const soft = samples.filter((s) => s.stage === 'soft');
  const hard = samples.filter((s) => s.stage === 'hard');

  const maxTrailing = Math.min(
    ...samples.map((s) => s.packet.trailingBytes.length)
  );

  if (!Number.isFinite(maxTrailing) || maxTrailing <= 0 || soft.length === 0 || hard.length === 0) {
    return {
      verdict: 'constant_or_absent',
      headline: 'No trailing force bytes present',
      explanation:
        'Your pod sent fewer than 6 bytes per tap, so no impact-force field is exposed over BLE.',
      channels: [],
      bestChannel: null,
    };
  }

  const channels: ByteChannelSummary[] = [];
  for (let i = 0; i < maxTrailing; i++) {
    channels.push(
      analyzeChannel(
        `Byte ${5 + i}`,
        soft.map((s) => s.packet.trailingBytes[i]),
        hard.map((s) => s.packet.trailingBytes[i])
      )
    );
  }

  if (maxTrailing >= 2) {
    channels.push(
      analyzeChannel(
        'Bytes 5–6 (u16 LE)',
        soft.map((s) => s.packet.trailingBytes[0] | (s.packet.trailingBytes[1] << 8)),
        hard.map((s) => s.packet.trailingBytes[0] | (s.packet.trailingBytes[1] << 8))
      )
    );
  }

  if (maxTrailing >= 3) {
    channels.push(
      analyzeChannel(
        'Bytes 6–7 (u16 LE)',
        soft.map((s) => s.packet.trailingBytes[1] | (s.packet.trailingBytes[2] << 8)),
        hard.map((s) => s.packet.trailingBytes[1] | (s.packet.trailingBytes[2] << 8))
      )
    );
  }

  const separated = channels.filter((c) => c.separated);
  if (separated.length > 0) {
    // Prefer single byte over u16 if both separate cleanly, else largest relative delta
    const best = separated.sort(
      (a, b) => Math.abs(b.hardAvg - b.softAvg) - Math.abs(a.hardAvg - a.softAvg)
    )[0];
    return {
      verdict: 'force_detected',
      headline: `Impact difference detected in ${best.label}!`,
      explanation: `Soft avg ${best.softAvg} vs Hard avg ${best.hardAvg} with clean separation. That means we CAN build adjustable software tap sensitivity and a Strike Power mode!`,
      channels,
      bestChannel: best,
    };
  }

  const anyVarying = channels.some((c) => c.direction === 'overlap');
  if (anyVarying) {
    return {
      verdict: 'varies_unclear',
      headline: 'Trailing bytes changed, but soft and hard overlapped',
      explanation:
        'Bytes 5–7 varied between taps without a clean soft-vs-hard split (they may be a counter, signed axis, or noisy force reading). Copy the report below so we can inspect the exact pattern, or retry with a feather tap vs. a firm smack.',
      channels,
      bestChannel: null,
    };
  }

  return {
    verdict: 'constant_or_absent',
    headline: 'No force difference — sensitivity is fixed in pod firmware',
    explanation:
      'All trailing bytes stayed identical between soft taps and hard strikes. Your pods only report tap timing, not impact strength, so hardware sensitivity is fixed.',
    channels,
    bestChannel: null,
  };
}

export function formatProbeReport(
  podName: string,
  isVirtual: boolean,
  samples: ProbeSample[],
  result: SensitivityProbeResult
): string {
  const lines = [
    `PulsePod Touch Sensitivity Probe (${isVirtual ? 'SIMULATOR' : 'PHYSICAL BLAZEPOD'})`,
    `Pod: ${podName}`,
    `Verdict: ${result.verdict.toUpperCase()} — ${result.headline}`,
    '',
    'Captured Taps:',
    ...samples.map(
      (s) =>
        `  ${s.stage.toUpperCase()} #${s.index}: ${s.packet.rawHex} (mode=0x${s.packet.modeByte
          .toString(16)
          .padStart(2, '0')}, ms=${s.packet.reactionMs}, b5..7=[${s.packet.trailingBytes.join(', ')}])`
    ),
    '',
    'Channel Summary:',
    ...result.channels.map(
      (c) =>
        `  ${c.label}: soft=[${c.softValues.join(',')}] (avg ${c.softAvg}) | hard=[${c.hardValues.join(',')}] (avg ${c.hardAvg}) -> ${c.direction}`
    ),
  ];
  return lines.join('\n');
}
