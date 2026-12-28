import {
  computeAuthPayload,
  encodeColorCommand,
  OFF_COLOR_COMMAND,
  parseTapPacket,
  POD_COLORS,
  toHex,
  type PodColorId,
  type RGB,
} from './protocol';
import type {
  DiagnosticLogEntry,
  PodState,
  PodTapEvent,
  PodTransport,
  TransportCapabilities,
} from './types';

function makeId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Interactive Virtual BlazePod simulator.
 * Runs the real auth handshake & 8-byte tap packet encoding so the drill engine,
 * analytics, and diagnostics behave identically to physical pods.
 */
export class VirtualPodTransport implements PodTransport {
  readonly kind = 'virtual' as const;

  private pods = new Map<string, PodState>();
  private tapListeners = new Set<(event: PodTapEvent) => void>();
  private podsListeners = new Set<(pods: PodState[]) => void>();
  private logListeners = new Set<(entry: DiagnosticLogEntry) => void>();

  constructor(initialCount = 6) {
    this.setVirtualPodCount(initialCount);
  }

  getCapabilities(): TransportCapabilities {
    return {
      kind: 'virtual',
      supported: true,
      canReadAdvertisements: true,
      reason: 'Interactive virtual pods — tap on screen or press keys 1–9 to simulate hits.',
    };
  }

  getPods(): PodState[] {
    return Array.from(this.pods.values()).sort((a, b) => a.slot - b.slot);
  }

  setVirtualPodCount(count: number): void {
    const clamped = Math.max(1, Math.min(12, Math.round(count)));
    const current = this.getPods();

    // Remove excess pods
    for (let i = clamped; i < current.length; i++) {
      this.pods.delete(current[i].id);
    }

    // Add missing pods
    for (let slot = current.length + 1; slot <= clamped; slot++) {
      const id = `sim-pod-${slot}`;
      const fakeMfr = new Uint8Array([
        0x5a,
        slot & 0xff,
        0xde,
        0xad,
        0xbe,
        (0xe0 + slot) & 0xff,
      ]);
      const auth = computeAuthPayload(fakeMfr);
      this.pods.set(id, {
        id,
        slot,
        name: `Pod ${slot}`,
        connected: true,
        authenticated: true,
        battery: Math.max(48, 100 - slot * 4),
        rssi: -46 - slot * 2,
        activeColor: null,
        activeColorId: null,
        autoOffOnTap: true,
        litAtMs: null,
        lastTapAtMs: null,
        lastReactionMs: null,
        manufacturerHex: toHex(fakeMfr),
        authHex: toHex(auth),
        isVirtual: true,
      });
    }

    this.log('info', undefined, `Simulator ready with ${clamped} virtual pods`);
    this.emitPods();
  }

  async connectPod(): Promise<PodState> {
    const nextSlot = this.pods.size + 1;
    if (nextSlot > 12) {
      throw new Error('Maximum of 12 pods reached.');
    }
    this.setVirtualPodCount(nextSlot);
    const pod = this.pods.get(`sim-pod-${nextSlot}`)!;
    this.log('tx', pod.id, `Auth unlock sent (${pod.authHex})`, pod.authHex ?? undefined);
    return pod;
  }

  async disconnectPod(podId: string): Promise<void> {
    if (this.pods.delete(podId)) {
      // Re-index slots cleanly
      let idx = 1;
      for (const pod of this.getPods()) {
        pod.slot = idx++;
      }
      this.log('info', podId, 'Virtual pod disconnected');
      this.emitPods();
    }
  }

  async disconnectAll(): Promise<void> {
    this.pods.clear();
    this.log('info', undefined, 'All virtual pods disconnected');
    this.emitPods();
  }

  async setColor(
    podId: string,
    rgb: RGB,
    colorId: PodColorId | null,
    autoOffOnTap = true
  ): Promise<void> {
    const pod = this.pods.get(podId);
    if (!pod) return;
    const cmd = encodeColorCommand(rgb, autoOffOnTap);
    const isOff = rgb.r === 0 && rgb.g === 0 && rgb.b === 0;
    pod.activeColor = isOff ? null : rgb;
    pod.activeColorId = isOff ? null : colorId;
    pod.autoOffOnTap = autoOffOnTap;
    pod.litAtMs = isOff ? null : performance.now();
    this.log(
      'tx',
      podId,
      isOff ? 'LED off' : `LED ${colorId ?? 'custom'} (auto-off: ${autoOffOnTap ? 'on' : 'off'})`,
      toHex(cmd)
    );
    this.emitPods();
  }

  async turnOff(podId: string): Promise<void> {
    const pod = this.pods.get(podId);
    if (!pod) return;
    pod.activeColor = null;
    pod.activeColorId = null;
    pod.litAtMs = null;
    this.log('tx', podId, 'LED off', toHex(OFF_COLOR_COMMAND));
    this.emitPods();
  }

  async turnOffAll(): Promise<void> {
    for (const pod of this.pods.values()) {
      pod.activeColor = null;
      pod.activeColorId = null;
      pod.litAtMs = null;
    }
    this.log('tx', undefined, 'All virtual pods turned off', toHex(OFF_COLOR_COMMAND));
    this.emitPods();
  }

  async identifyPod(podId: string): Promise<void> {
    const pod = this.pods.get(podId);
    if (!pod) return;
    const prevColor = pod.activeColor;
    const prevId = pod.activeColorId;
    await this.setColor(podId, POD_COLORS.cyan.rgb, 'cyan', false);
    await new Promise((r) => setTimeout(r, 380));
    if (prevColor) {
      await this.setColor(podId, prevColor, prevId, pod.autoOffOnTap);
    } else {
      await this.turnOff(podId);
    }
  }

  async readRssi(podId: string): Promise<number | null> {
    const pod = this.pods.get(podId);
    if (!pod || !pod.connected) return null;
    const base = pod.rssi ?? -74;
    const jitter = (Math.random() - 0.5) * 3.6;
    return Math.round(Math.max(-98, Math.min(-36, base + jitter)));
  }

  setVirtualPodRssi(podId: string, rssi: number): void {
    const pod = this.pods.get(podId);
    if (!pod) return;
    pod.rssi = Math.round(Math.max(-96, Math.min(-38, rssi)));
    this.emitPods();
  }

  simulateTap(podId: string): void {
    const pod = this.pods.get(podId);
    if (!pod || !pod.connected) return;

    const now = performance.now();
    const isLit = pod.activeColor !== null && pod.litAtMs !== null;
    const elapsedMs = isLit && pod.litAtMs !== null ? Math.max(1, Math.round(now - pod.litAtMs)) : 0;

    let modeByte = 0x00;
    if (isLit) {
      modeByte = pod.autoOffOnTap ? 0x25 : 0x21;
    }

    const raw = new Uint8Array([
      modeByte,
      elapsedMs & 0xff,
      (elapsedMs >>> 8) & 0xff,
      (elapsedMs >>> 16) & 0xff,
      (elapsedMs >>> 24) & 0xff,
      0x00,
      0x00,
      0x00,
    ]);

    if (isLit && pod.autoOffOnTap) {
      pod.activeColor = null;
      pod.activeColorId = null;
      pod.litAtMs = null;
    }

    pod.lastTapAtMs = now;
    if (isLit) {
      pod.lastReactionMs = elapsedMs;
    }

    const packet = parseTapPacket(raw);
    this.log(
      'rx',
      podId,
      `Tap (${packet.mode}${isLit ? `, ${packet.reactionMs} ms` : ''})`,
      packet.rawHex
    );
    this.emitPods();

    const event: PodTapEvent = {
      podId,
      packet,
      receivedAtMs: now,
    };
    for (const listener of this.tapListeners) {
      listener(event);
    }
  }

  onTap(listener: (event: PodTapEvent) => void): () => void {
    this.tapListeners.add(listener);
    return () => this.tapListeners.delete(listener);
  }

  onPodsChanged(listener: (pods: PodState[]) => void): () => void {
    this.podsListeners.add(listener);
    return () => this.podsListeners.delete(listener);
  }

  onLog(listener: (entry: DiagnosticLogEntry) => void): () => void {
    this.logListeners.add(listener);
    return () => this.logListeners.delete(listener);
  }

  private emitPods(): void {
    const snapshot = this.getPods().map((p) => ({ ...p }));
    for (const listener of this.podsListeners) {
      listener(snapshot);
    }
  }

  private log(
    level: DiagnosticLogEntry['level'],
    podId: string | undefined,
    message: string,
    hex?: string
  ): void {
    const entry: DiagnosticLogEntry = {
      id: makeId(),
      at: Date.now(),
      level,
      podId,
      message,
      hex,
    };
    for (const listener of this.logListeners) {
      listener(entry);
    }
  }
}
