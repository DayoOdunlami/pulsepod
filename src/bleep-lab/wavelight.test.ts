import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { PodManager } from '../ble/PodManager';
import type { Layout } from '../measure';
import {
  analyseRun,
  buildSchedule,
  computePodFractions,
  computeRunsPerBeep,
  estimateVo2Max,
  formatPaceMinPerKm,
  isOfficialCourse,
  type WavelightConfig,
} from './protocol';
import { WavelightRunner } from './WavelightRunner';

const baseConfig = (overrides: Partial<WavelightConfig> = {}): WavelightConfig => ({
  protocol: 'msft',
  layout: 'both_ends',
  roomMetres: 20,
  podCount: 4,
  startLevel: 1,
  pacerStyle: 'rabbit',
  preBeepCue: false,
  soundEnabled: false,
  voiceEnabled: false,
  ...overrides,
});

describe('Wavelight Bleep sports-science math & spatial projection', () => {
  test('MSFT 20m matches published Léger table: 237 shuttles over 21 levels', () => {
    const steps = buildSchedule('msft', 20, 'both_ends');
    expect(steps.length).toBe(237);
    expect(steps[0]).toMatchObject({ level: 1, shuttle: 1, of: 7, kmh: 8.5, runsInBeep: 1, metres: 20 });
    expect(steps[0].durationMs).toBeCloseTo(8470.59, 0);
    expect(steps[6]).toMatchObject({ level: 1, shuttle: 7, of: 7 });
    expect(steps[7]).toMatchObject({ level: 2, shuttle: 1, of: 8, kmh: 9.0, durationMs: 8000 });
    expect(steps.at(-1)).toMatchObject({ level: 21, shuttle: 15, of: 15, kmh: 18.5 });
  });

  test('UK 15m standard preserves exact Léger running speeds on a 15m course', () => {
    const steps = buildSchedule('police15', 15, 'both_ends');
    expect(steps[0].kmh).toBe(8.5);
    expect(steps[0].durationMs).toBeCloseTo((15 / 8.5) * 3600, 1);
    expect(isOfficialCourse('police15', 15, 'both_ends')).toBe(true);
    expect(isOfficialCourse('msft', 15, 'both_ends')).toBe(false);
  });

  test('Yo-Yo IR1 matches Bangsbo cumulative distances and 10s recovery', () => {
    const steps = buildSchedule('yoyo_ir1', 20, 'both_ends');
    expect(steps[0]).toMatchObject({ level: 5, shuttle: 1, kmh: 10.0, metres: 40, cumMetres: 40, recoveryMs: 10000 });
    expect(steps[1]).toMatchObject({ level: 8, shuttle: 1, kmh: 11.5, metres: 40, cumMetres: 80, recoveryMs: 10000 });
    expect(steps[3]).toMatchObject({ level: 11, shuttle: 2, kmh: 13.0, cumMetres: 160 });
    expect(steps[6]).toMatchObject({ level: 12, shuttle: 3, kmh: 13.5, cumMetres: 280 });
    expect(steps[10]).toMatchObject({ level: 13, shuttle: 4, kmh: 14.0, cumMetres: 440 });
    expect(steps[18]).toMatchObject({ level: 14, shuttle: 8, kmh: 14.5, cumMetres: 760 });
    expect(steps.at(-1)).toMatchObject({ level: 23, shuttle: 8, kmh: 19.0, cumMetres: 3640 });
  });

  test('short rooms scale runsPerBeep cleanly and preserve even counts for single-end tapping', () => {
    expect(computeRunsPerBeep(20, 'msft', 'both_ends')).toBe(1);
    expect(computeRunsPerBeep(10, 'msft', 'both_ends')).toBe(2);
    expect(computeRunsPerBeep(5, 'msft', 'both_ends')).toBe(4);
    expect(computeRunsPerBeep(7, 'msft', 'both_ends')).toBe(3);
    expect(computeRunsPerBeep(7, 'msft', 'start_only')).toBe(2);
    expect(computeRunsPerBeep(12, 'msft', 'perimeter_loop')).toBe(1);
  });

  test('AR measured room projects non-uniformly spaced pacer pods to exact true fractions', () => {
    const room: Layout = {
      id: 'room-1',
      name: 'Garage',
      at: 1,
      pods: [
        { id: 'p1', slot: 1, x: 0, y: 0, z: 0, sureCm: 5 },
        { id: 'p2', slot: 2, x: 3, y: 0, z: 0, sureCm: 5 }, // 25% along 12m lane
        { id: 'p3', slot: 3, x: 9, y: 0, z: 0, sureCm: 5 }, // 75% along 12m lane
        { id: 'p4', slot: 4, x: 12, y: 0, z: 0, sureCm: 5 },
      ],
    };
    const geom = computePodFractions(['p1', 'p2', 'p3', 'p4'], 'both_ends', room);
    expect(geom.usedTruePositions).toBe(true);
    expect(geom.measuredDistanceM).toBe(12);
    expect(geom.fractions).toEqual([0, 0.25, 0.75, 1]);

    // Perimeter loop computes real polygon circumference
    const boxRoom: Layout = {
      id: 'room-2',
      name: 'Living room',
      at: 1,
      pods: [
        { id: 'p1', slot: 1, x: 0, y: 0, z: 0, sureCm: 5 },
        { id: 'p2', slot: 2, x: 5, y: 0, z: 0, sureCm: 5 },
        { id: 'p3', slot: 3, x: 5, y: 0, z: 4, sureCm: 5 },
        { id: 'p4', slot: 4, x: 0, y: 0, z: 4, sureCm: 5 },
      ],
    };
    const loopGeom = computePodFractions(['p1', 'p2', 'p3', 'p4'], 'perimeter_loop', boxRoom);
    expect(loopGeom.usedTruePositions).toBe(true);
    expect(loopGeom.measuredDistanceM).toBe(18);
    expect(loopGeom.fractions.map((f) => +f.toFixed(3))).toEqual([0, 0.278, 0.5, 0.778]);
  });

  test('VO2max and pace formatting match validated equations', () => {
    expect(estimateVo2Max('msft', 13.0, 1800, 20)).toBe(53.6);
    expect(estimateVo2Max('yoyo_ir1', 16.0, 1200, 20)).toBe(46.5);
    expect(estimateVo2Max('msft', 12.0, 0, 0)).toBeNull();
    expect(formatPaceMinPerKm(12.0)).toBe('5:00 /km');
  });
});

describe('WavelightRunner real-time simulation', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

  test('both_ends 4-pod lane: runs bidirectional Wavelight rabbit, holds when early, and finishes after 2 misses', async () => {
    const manager = new PodManager();
    manager.setVirtualPodCount(4);
    const runner = new WavelightRunner(manager);
    const pods = manager.getPods();

    await runner.prepare(baseConfig({ roomMetres: 20, podCount: 4 }), {
      athletes: [{ id: 'a1', name: 'Dayo' }],
      quickOrder: true,
      autoStart: true,
    });

    // Countdown 3..2..1 -> running
    await wait(3000);
    expect(runner.getState().phase).toBe('running');
    expect(runner.getState().step).toMatchObject({ level: 1, shuttle: 1 });

    // Halfway through shuttle 1 (8.47s), rabbit moves outbound > 0.35
    await wait(4000);
    expect(runner.getState().direction).toBe('out');
    expect(runner.getState().rabbitPos).toBeGreaterThan(0.35);

    // Tap Far pod (pod 4) early -> holding until beep
    manager.simulateTap(pods[3].id);
    await wait(50);
    expect(runner.getState().holding).toBe(true);
    expect(runner.getState().lastSpareMs).toBeGreaterThan(3000);

    // Advance past beep 1 + grace -> Shuttle 1 earned, Shuttle 2 starts returning home!
    await wait(5000);
    expect(runner.getState().made).toBe(1);
    expect(runner.getState().step).toMatchObject({ level: 1, shuttle: 2 });
    expect(runner.getState().direction).toBe('back');

    // Tap Start pod (pod 1) on return leg
    await wait(4000);
    manager.simulateTap(pods[0].id);
    await wait(5000);
    expect(runner.getState().made).toBe(2);

    // Now stand still for 2 consecutive beeps -> 1 strike warning, then finished
    await wait(9000);
    expect(runner.getState().strikes).toBe(1);
    await wait(9000);
    expect(runner.getState().phase).toBe('finished');
    const res = runner.getState().result!;
    expect(res.made).toBe(2);
    expect(res.level).toBe(1);
    expect(res.shuttle).toBe(2);
    expect(res.totalMetres).toBe(40);
    expect(res.vo2Max).toBeGreaterThan(20);
    expect(runner.getState().sessionRecord?.mode).toBe('bleep');

    const analysis = analyseRun(res);
    expect(analysis.byLevel.length).toBe(1);
  });

  test('Yo-Yo IR1 enters 10s calm blue recovery after a completed bout and advances to Level 8', async () => {
    const manager = new PodManager();
    manager.setVirtualPodCount(2);
    const runner = new WavelightRunner(manager);
    const pods = manager.getPods();

    await runner.prepare(
      baseConfig({ protocol: 'yoyo_ir1', layout: 'both_ends', roomMetres: 20, podCount: 2, startLevel: 5 }),
      { athletes: [{ id: 'a1', name: 'Dayo' }], quickOrder: true, autoStart: true }
    );

    await wait(3000);
    expect(runner.getState().phase).toBe('running');
    expect(runner.getState().step?.level).toBe(5);
    // 40m at 10 km/h = 14.4s (2 runs of 20m)
    await wait(6000);
    manager.simulateTap(pods[1].id);
    await wait(6000);
    manager.simulateTap(pods[0].id);
    expect(runner.getState().holding).toBe(true);

    // Finish bout 1 -> enters 10s active recovery
    await wait(3000);
    expect(runner.getState().phase).toBe('recovering');
    expect(runner.getState().made).toBe(1);
    expect(manager.getPods()[0].activeColorId).toBe('blue');

    // Wait out 10s recovery -> launches Level 8 (11.5 km/h)
    await wait(10200);
    expect(runner.getState().phase).toBe('running');
    expect(runner.getState().step?.level).toBe(8);
    runner.stop(false);
  });

  test('multi-runner Last One Standing eliminates players individually while survivor keeps running', async () => {
    const manager = new PodManager();
    manager.setVirtualPodCount(2);
    const runner = new WavelightRunner(manager);
    const pods = manager.getPods();

    await runner.prepare(
      baseConfig({ protocol: 'msft', layout: 'multi_runner', roomMetres: 10, podCount: 2 }),
      {
        athletes: [
          { id: 'p1', name: 'Dayo' },
          { id: 'p2', name: 'Maya' },
        ],
        quickOrder: true,
        autoStart: true,
      }
    );

    await wait(3000);
    expect(runner.getState().phase).toBe('running');
    expect(runner.getState().standings.length).toBe(2);

    // Shuttle 1: only Dayo (pod 0) taps; Maya misses -> Maya gets Strike 1
    await wait(5000);
    manager.simulateTap(pods[0].id);
    await wait(4000);
    expect(runner.getState().standings.find((s) => s.id === 'p1')?.strikes).toBe(0);
    expect(runner.getState().standings.find((s) => s.id === 'p2')?.strikes).toBe(1);

    // Shuttle 2: only Dayo taps again; Maya misses twice -> Maya is OUT, Dayo still running!
    await wait(5000);
    manager.simulateTap(pods[0].id);
    await wait(4000);
    expect(runner.getState().phase).toBe('running');
    expect(runner.getState().standings.find((s) => s.id === 'p2')?.out).toBe(true);
    expect(runner.getState().standings.find((s) => s.id === 'p1')?.out).toBe(false);

    // Stop early & keep score -> Dayo is #1!
    runner.stop(true);
    expect(runner.getState().phase).toBe('finished');
    expect(runner.getState().result?.standings?.[0].name).toBe('Dayo');
    expect(runner.getState().result?.standings?.[0].made).toBe(2);
    expect(runner.getState().result?.standings?.[1].made).toBe(0);
  });

  test('perimeter loop (4 pods) completes laps cleanly and rejects rapid double-taps', async () => {
    const manager = new PodManager();
    manager.setVirtualPodCount(4);
    const runner = new WavelightRunner(manager);
    const pods = manager.getPods();

    await runner.prepare(
      baseConfig({ layout: 'perimeter_loop', roomMetres: 18, podCount: 4 }),
      { athletes: [{ id: 'a1', name: 'Dayo' }], quickOrder: true, autoStart: true }
    );

    await wait(3000);
    expect(runner.getState().phase).toBe('running');
    expect(runner.getState().direction).toBe('loop');

    // Immediate accidental tap 200ms after start is ignored by refractory guard
    await wait(200);
    manager.simulateTap(pods[0].id);
    expect(runner.getState().holding).toBe(false);

    // Legitimate lap tap after 5.5s counts cleanly
    await wait(5300);
    manager.simulateTap(pods[0].id);
    expect(runner.getState().holding).toBe(true);
    runner.stop(false);
  });

  test('mid-run pod disconnect degrades gracefully without aborting the test', async () => {
    const manager = new PodManager();
    manager.setVirtualPodCount(2);
    const runner = new WavelightRunner(manager);
    const pods = manager.getPods();

    await runner.prepare(baseConfig({ layout: 'both_ends', roomMetres: 20, podCount: 2 }), {
      athletes: [{ id: 'a1', name: 'Dayo' }],
      quickOrder: true,
      autoStart: true,
    });

    await wait(3000);
    // Far pod drops mid-shuttle!
    await manager.disconnectPod(pods[1].id);
    await wait(100);
    expect(runner.getState().phase).toBe('running');
    // Surviving Start pod accepts the tap cleanly
    await wait(4500);
    manager.simulateTap(pods[0].id);
    expect(runner.getState().holding).toBe(true);
    runner.stop(false);
  });

  test('BLE diff cache never floods target pod with duplicate setColor writes while rabbit moves', async () => {
    const manager = new PodManager();
    manager.setVirtualPodCount(4);
    const runner = new WavelightRunner(manager);
    const pods = manager.getPods();
    const setColorSpy = vi.spyOn(manager, 'setColor');

    await runner.prepare(baseConfig({ layout: 'both_ends', roomMetres: 20, podCount: 4 }), {
      athletes: [{ id: 'a1', name: 'Dayo' }],
      quickOrder: true,
      autoStart: true,
    });

    await wait(3000);
    setColorSpy.mockClear();

    // Advance 6 seconds while rabbit moves from Pod 1 -> Pod 2 -> Pod 3 (before 1.5s urgency)
    await wait(6000);
    const targetWrites = setColorSpy.mock.calls.filter(([id]) => id === pods[3].id);
    // Target pod (Pod 4) was already lit green at shuttle start, so 0 redundant writes during the 6s sweep!
    expect(targetWrites.length).toBe(0);
    runner.stop(false);
  });

  test('wrong pod tap emits clear live feedback and Strike 1 self-heals phase on current end tap', async () => {
    const manager = new PodManager();
    manager.setVirtualPodCount(4);
    const runner = new WavelightRunner(manager);
    const pods = manager.getPods();

    await runner.prepare(baseConfig({ layout: 'both_ends', roomMetres: 20, podCount: 4 }), {
      athletes: [{ id: 'a1', name: 'Dayo' }],
      quickOrder: true,
      autoStart: true,
    });

    await wait(3000);
    // Shuttle 1 expects Far Pod (Pod 4). User accidentally taps middle Pod 2 -> clear feedback!
    await wait(1500);
    manager.simulateTap(pods[1].id);
    expect(runner.getState().lastTapFeedback).toMatchObject({
      podId: pods[1].id,
      ok: false,
    });
    expect(runner.getState().lastTapFeedback?.message).toContain('P4');

    // Miss Shuttle 1 completely -> Strike 1, now on Shuttle 2 heading back to Start (Pod 1)!
    await wait(7500);
    expect(runner.getState().strikes).toBe(1);
    expect(runner.getState().step).toMatchObject({ level: 1, shuttle: 2 });

    // User runs back and taps Start Pod (Pod 1) -> self-heals phase cleanly instead of staying stuck on Pod 4!
    await wait(3000);
    manager.simulateTap(pods[0].id);
    expect(runner.getState().holding).toBe(true);
    expect(runner.getState().lastTapFeedback?.ok).toBe(true);

    // Advance past Shuttle 2 beep -> Strike clears and runner stays alive!
    await wait(6000);
    expect(runner.getState().phase).toBe('running');
    expect(runner.getState().strikes).toBe(0);
    runner.stop(false);
  });
});
