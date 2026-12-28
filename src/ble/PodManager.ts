import { Capacitor } from '@capacitor/core';
import { CapacitorBleTransport } from './CapacitorBleTransport';
import { WebBluetoothTransport } from './WebBluetoothTransport';
import { VirtualPodTransport } from './VirtualPodTransport';
import type {
  ConnectOptions,
  DiagnosticLogEntry,
  PodState,
  PodTapEvent,
  PodTransport,
  TransportCapabilities,
  TransportKind,
} from './types';
import { scaleRgb, type PodColorId, type RGB } from './protocol';

const POD_NAMES_KEY = 'pulsepod.podNames.v1';
const BRIGHTNESS_KEY = 'pulsepod.brightness.v1';

function loadBrightness(): number {
  try {
    const raw = localStorage.getItem(BRIGHTNESS_KEY);
    const num = raw ? Number(raw) : 1;
    if (Number.isFinite(num) && num >= 0.25 && num <= 1) return num;
  } catch {
    // ignore
  }
  return 1;
}

function saveBrightness(val: number): void {
  try {
    localStorage.setItem(BRIGHTNESS_KEY, String(val));
  } catch {
    // ignore
  }
}

function loadPodNames(): Record<string, string> {
  try {
    const raw = localStorage.getItem(POD_NAMES_KEY);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function savePodNames(names: Record<string, string>): void {
  try {
    localStorage.setItem(POD_NAMES_KEY, JSON.stringify(names));
  } catch {
    // Ignore storage quota errors
  }
}

export class PodManager {
  private readonly capacitorTransport = new CapacitorBleTransport();
  private readonly webTransport = new WebBluetoothTransport();
  private readonly virtualTransport = new VirtualPodTransport(6);

  private activeTransport: PodTransport;
  private unsubs: Array<() => void> = [];
  private podNames: Record<string, string> = loadPodNames();
  private brightness: number = loadBrightness();
  private logs: DiagnosticLogEntry[] = [];

  private podsListeners = new Set<(pods: PodState[]) => void>();
  private tapListeners = new Set<(event: PodTapEvent) => void>();
  private logListeners = new Set<(logs: DiagnosticLogEntry[]) => void>();
  private modeListeners = new Set<(kind: TransportKind) => void>();
  private brightnessListeners = new Set<(level: number) => void>();

  constructor() {
    // Default to native BLE on iOS/Android Capacitor, or Virtual Simulator on desktop/web so user can test immediately
    this.activeTransport = Capacitor.isNativePlatform()
      ? this.capacitorTransport
      : this.virtualTransport;
    this.bindTransport(this.activeTransport);
  }

  getBrightness(): number {
    return this.brightness;
  }

  setBrightness(level: number): void {
    const clamped = Math.max(0.25, Math.min(1, level));
    this.brightness = clamped;
    saveBrightness(clamped);
    for (const l of this.brightnessListeners) l(clamped);
  }

  onBrightnessChanged(listener: (level: number) => void): () => void {
    this.brightnessListeners.add(listener);
    return () => this.brightnessListeners.delete(listener);
  }

  getTransportKind(): TransportKind {
    return this.activeTransport.kind;
  }

  getAllCapabilities(): Record<TransportKind, TransportCapabilities> {
    return {
      capacitor: this.capacitorTransport.getCapabilities(),
      'web-bluetooth': this.webTransport.getCapabilities(),
      virtual: this.virtualTransport.getCapabilities(),
    };
  }

  async setTransportKind(kind: TransportKind): Promise<void> {
    if (this.activeTransport.kind === kind) return;
    await this.activeTransport.turnOffAll().catch(() => {});
    this.unbindTransport();

    if (kind === 'capacitor') {
      this.activeTransport = this.capacitorTransport;
    } else if (kind === 'web-bluetooth') {
      this.activeTransport = this.webTransport;
    } else {
      this.activeTransport = this.virtualTransport;
    }

    this.bindTransport(this.activeTransport);
    for (const listener of this.modeListeners) {
      listener(kind);
    }
    this.emitPods();
  }

  getPods(): PodState[] {
    return this.activeTransport.getPods().map((pod) => ({
      ...pod,
      name: this.podNames[pod.id] ?? pod.name,
    }));
  }

  getLogs(): DiagnosticLogEntry[] {
    return this.logs;
  }

  clearLogs(): void {
    this.logs = [];
    for (const listener of this.logListeners) {
      listener(this.logs);
    }
  }

  renamePod(podId: string, name: string): void {
    const trimmed = name.trim();
    if (!trimmed) {
      delete this.podNames[podId];
    } else {
      this.podNames[podId] = trimmed.slice(0, 24);
    }
    savePodNames(this.podNames);
    this.emitPods();
  }

  async connectPod(options?: ConnectOptions): Promise<PodState> {
    return this.activeTransport.connectPod(options);
  }

  async disconnectPod(podId: string): Promise<void> {
    await this.activeTransport.disconnectPod(podId);
  }

  async disconnectAll(): Promise<void> {
    await this.activeTransport.disconnectAll();
  }

  async setColor(
    podId: string,
    rgb: RGB,
    colorId: PodColorId | null,
    autoOffOnTap = true
  ): Promise<void> {
    const scaled = scaleRgb(rgb, this.brightness);
    await this.activeTransport.setColor(podId, scaled, colorId, autoOffOnTap);
  }

  async turnOff(podId: string): Promise<void> {
    await this.activeTransport.turnOff(podId);
  }

  async turnOffAll(): Promise<void> {
    await this.activeTransport.turnOffAll();
  }

  async identifyPod(podId: string): Promise<void> {
    await this.activeTransport.identifyPod(podId);
  }

  async readRssi(podId: string): Promise<number | null> {
    if (!this.activeTransport.readRssi) return null;
    return this.activeTransport.readRssi(podId);
  }

  simulateTap(podId: string): void {
    this.activeTransport.simulateTap?.(podId);
  }

  setVirtualPodCount(count: number): void {
    this.virtualTransport.setVirtualPodCount(count);
  }

  setVirtualPodRssi(podId: string, rssi: number): void {
    this.virtualTransport.setVirtualPodRssi(podId, rssi);
  }

  onPodsChanged(listener: (pods: PodState[]) => void): () => void {
    this.podsListeners.add(listener);
    return () => this.podsListeners.delete(listener);
  }

  onTap(listener: (event: PodTapEvent) => void): () => void {
    this.tapListeners.add(listener);
    return () => this.tapListeners.delete(listener);
  }

  onLogsChanged(listener: (logs: DiagnosticLogEntry[]) => void): () => void {
    this.logListeners.add(listener);
    return () => this.logListeners.delete(listener);
  }

  onModeChanged(listener: (kind: TransportKind) => void): () => void {
    this.modeListeners.add(listener);
    return () => this.modeListeners.delete(listener);
  }

  private bindTransport(transport: PodTransport): void {
    this.unsubs.push(
      transport.onPodsChanged(() => this.emitPods()),
      transport.onTap((ev) => {
        for (const l of this.tapListeners) l(ev);
      }),
      transport.onLog((entry) => {
        this.logs = [entry, ...this.logs].slice(0, 120);
        for (const l of this.logListeners) l(this.logs);
      })
    );
  }

  private unbindTransport(): void {
    for (const unsub of this.unsubs) unsub();
    this.unsubs = [];
  }

  private emitPods(): void {
    const snapshot = this.getPods();
    for (const listener of this.podsListeners) {
      listener(snapshot);
    }
  }
}

export const podManager = new PodManager();
