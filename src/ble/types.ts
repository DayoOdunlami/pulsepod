import type { ParsedTapPacket, PodColorId, RGB } from './protocol';

export type TransportKind = 'capacitor' | 'web-bluetooth' | 'virtual';

export interface PodState {
  id: string;
  slot: number;
  name: string;
  connected: boolean;
  authenticated: boolean;
  battery: number | null;
  rssi: number | null;
  activeColor: RGB | null;
  activeColorId: PodColorId | null;
  autoOffOnTap: boolean;
  litAtMs: number | null;
  lastTapAtMs: number | null;
  lastReactionMs: number | null;
  manufacturerHex: string | null;
  authHex: string | null;
  isVirtual: boolean;
}

export interface PodTapEvent {
  podId: string;
  packet: ParsedTapPacket;
  receivedAtMs: number;
}

export interface DiagnosticLogEntry {
  id: string;
  at: number;
  level: 'info' | 'tx' | 'rx' | 'warn' | 'error';
  podId?: string;
  message: string;
  hex?: string;
}

export interface ConnectOptions {
  /** Optional manual manufacturer data hex override for browsers lacking watchAdvertisements */
  manualManufacturerHex?: string;
  /** Allow selecting any BLE device (useful if pod local name differs across revisions) */
  acceptAllDevices?: boolean;
}

export interface TransportCapabilities {
  kind: TransportKind;
  supported: boolean;
  canReadAdvertisements: boolean;
  reason?: string;
}

export interface GatherOptions {
  /** How many pods he owns. The search ends when that many are in. 0 means keep going until told to stop. */
  want: number;
  /** Pods connected before, by id. */
  known: string[];
  /** Pods this phone is connected to through a different app. They stay silent, so no search can see them. */
  elsewhere?: (count: number) => void;
  /** Give up after this long with nobody new. */
  quietMs: number;
  progress: (connected: number) => void;
  stopped: () => boolean;
}

export interface PodTransport {
  readonly kind: TransportKind;
  getCapabilities(): TransportCapabilities;
  connectPod(options?: ConnectOptions): Promise<PodState>;
  /** Connects every pod that is awake, listening until all are in or it goes quiet. */
  gather?(options: GatherOptions): Promise<void>;
  disconnectPod(podId: string): Promise<void>;
  disconnectAll(): Promise<void>;
  setColor(podId: string, rgb: RGB, colorId: PodColorId | null, autoOffOnTap?: boolean): Promise<void>;
  turnOff(podId: string): Promise<void>;
  turnOffAll(): Promise<void>;
  identifyPod(podId: string): Promise<void>;
  /** Read live BLE RSSI signal strength (dBm) for a connected pod when supported */
  readRssi?(podId: string): Promise<number | null>;
  /** Lists what the pod offers over Bluetooth, reading only what it allows. Never writes. */
  describe?(podId: string): Promise<string[]>;
  /** Virtual simulator only: trigger a tap on a simulated pod */
  simulateTap?(podId: string): void;
  /** Virtual simulator only: configure how many virtual pods are attached */
  setVirtualPodCount?(count: number): void;
  /** Virtual simulator only: set simulated RSSI (dBm) for testing Hotter/Colder & Find Pod */
  setVirtualPodRssi?(podId: string, rssi: number): void;
  onTap(listener: (event: PodTapEvent) => void): () => void;
  onPodsChanged(listener: (pods: PodState[]) => void): () => void;
  onLog(listener: (entry: DiagnosticLogEntry) => void): () => void;
  getPods(): PodState[];
}
