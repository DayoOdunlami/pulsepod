import {
  BLAZEPOD_COMPANY_ID,
  BLE_UUIDS,
  computeAuthPayload,
  encodeColorCommand,
  OFF_COLOR_COMMAND,
  OPTIONAL_SERVICES,
  parseHexBytes,
  parseTapPacket,
  POD_COLORS,
  toHex,
  type PodColorId,
  type RGB,
} from './protocol';
import type {
  ConnectOptions,
  DiagnosticLogEntry,
  PodState,
  PodTapEvent,
  PodTransport,
  TransportCapabilities,
} from './types';

// Minimal Web Bluetooth ambient types so strict TS builds without external @types/web-bluetooth
interface WebBluetoothDevice extends EventTarget {
  id: string;
  name?: string;
  gatt?: WebBluetoothRemoteGATTServer;
  watchAdvertisements?: (options?: { signal?: AbortSignal }) => Promise<void>;
}

interface WebBluetoothRemoteGATTServer {
  connected: boolean;
  connect(): Promise<WebBluetoothRemoteGATTServer>;
  disconnect(): void;
  getPrimaryService(service: string): Promise<WebBluetoothRemoteGATTService>;
}

interface WebBluetoothRemoteGATTService {
  getCharacteristic(characteristic: string): Promise<WebBluetoothRemoteGATTCharacteristic>;
}

interface WebBluetoothRemoteGATTCharacteristic extends EventTarget {
  value?: DataView;
  readValue(): Promise<DataView>;
  writeValue(value: BufferSource): Promise<void>;
  writeValueWithoutResponse?: (value: BufferSource) => Promise<void>;
  startNotifications(): Promise<WebBluetoothRemoteGATTCharacteristic>;
}

interface WebBluetoothAdvertisingEvent extends Event {
  manufacturerData?: Map<number, DataView>;
  rssi?: number;
}

interface ConnectedWebPod {
  state: PodState;
  device: WebBluetoothDevice;
  uartRx: WebBluetoothRemoteGATTCharacteristic;
  colorChar: WebBluetoothRemoteGATTCharacteristic;
  tapChar: WebBluetoothRemoteGATTCharacteristic;
  writeChain: Promise<void>;
}

function makeId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function getNavigatorBluetooth(): {
  requestDevice(options: Record<string, unknown>): Promise<WebBluetoothDevice>;
} | null {
  if (typeof navigator === 'undefined') return null;
  const nav = navigator as unknown as {
    bluetooth?: {
      requestDevice(options: Record<string, unknown>): Promise<WebBluetoothDevice>;
    };
  };
  return nav.bluetooth ?? null;
}

function hasWatchAdvertisements(): boolean {
  if (typeof window === 'undefined') return false;
  const proto = (
    window as unknown as {
      BluetoothDevice?: { prototype?: { watchAdvertisements?: unknown } };
    }
  ).BluetoothDevice?.prototype;
  return typeof proto?.watchAdvertisements === 'function';
}

export class WebBluetoothTransport implements PodTransport {
  readonly kind = 'web-bluetooth' as const;

  private pods = new Map<string, ConnectedWebPod>();
  private tapListeners = new Set<(event: PodTapEvent) => void>();
  private podsListeners = new Set<(pods: PodState[]) => void>();
  private logListeners = new Set<(entry: DiagnosticLogEntry) => void>();

  getCapabilities(): TransportCapabilities {
    const bt = getNavigatorBluetooth();
    if (!bt) {
      return {
        kind: 'web-bluetooth',
        supported: false,
        canReadAdvertisements: false,
        reason:
          'Web Bluetooth is unavailable in this browser. Use Android/Desktop Chrome or Edge, Bluefy on iOS, or build the native Capacitor app.',
      };
    }

    const canWatch = hasWatchAdvertisements();
    return {
      kind: 'web-bluetooth',
      supported: true,
      canReadAdvertisements: canWatch,
      reason: canWatch
        ? 'Web Bluetooth with live advertisement reading is ready.'
        : 'Web Bluetooth is available, but watchAdvertisements() is disabled. Enable chrome://flags/#enable-experimental-web-platform-features in Chrome, or paste Manufacturer Data manually in Diagnostics.',
    };
  }

  getPods(): PodState[] {
    return Array.from(this.pods.values())
      .map((p) => ({ ...p.state }))
      .sort((a, b) => a.slot - b.slot);
  }

  async connectPod(options: ConnectOptions = {}): Promise<PodState> {
    const bt = getNavigatorBluetooth();
    if (!bt) {
      throw new Error(
        'Web Bluetooth is not supported in this browser. Open in Chrome/Edge (Android/Desktop), Bluefy (iOS), or use the native Capacitor app.'
      );
    }

    this.log('info', undefined, 'Opening BLE device picker…');

    const requestOptions = options.acceptAllDevices
      ? {
          acceptAllDevices: true,
          optionalServices: OPTIONAL_SERVICES,
          optionalManufacturerData: [BLAZEPOD_COMPANY_ID],
        }
      : {
          filters: [
            { manufacturerData: [{ companyIdentifier: BLAZEPOD_COMPANY_ID }] },
            { namePrefix: 'BlazePod' },
            { namePrefix: 'Blazepod' },
          ],
          optionalServices: OPTIONAL_SERVICES,
          optionalManufacturerData: [BLAZEPOD_COMPANY_ID],
        };

    const device = await bt.requestDevice(requestOptions);
    if (!device.gatt) {
      throw new Error('Selected BLE device has no GATT server.');
    }

    if (this.pods.has(device.id)) {
      throw new Error(`${device.name ?? 'Pod'} is already connected.`);
    }

    // Step 1: Obtain fresh ManufacturerSpecificData BEFORE connecting
    let mfrBytes: Uint8Array | null = null;
    let rssi: number | null = null;

    if (options.manualManufacturerHex) {
      mfrBytes = parseHexBytes(options.manualManufacturerHex);
      if (!mfrBytes) {
        throw new Error('Manual Manufacturer Data must contain at least 10 valid hex characters.');
      }
      this.log('info', device.id, 'Using manual Manufacturer Data', toHex(mfrBytes));
    } else {
      const ad = await this.readAdvertisement(device, 6000);
      mfrBytes = ad.mfrBytes;
      rssi = ad.rssi;
    }

    if (!mfrBytes || mfrBytes.length < 5) {
      throw new Error(
        'Could not read BlazePod Manufacturer Data from BLE advertisements. Enable chrome://flags/#enable-experimental-web-platform-features and restart Chrome, wake the pod with a tap, or enter Manufacturer Data manually in Diagnostics.'
      );
    }

    const authPayload = computeAuthPayload(mfrBytes);
    this.log(
      'info',
      device.id,
      `Captured Manufacturer Data (${toHex(mfrBytes)})`,
      toHex(mfrBytes)
    );

    // Step 2: Connect GATT and discover services
    const server = await device.gatt.connect();
    const uartService = await server.getPrimaryService(BLE_UUIDS.UART_SERVICE);
    const uartRx = await uartService.getCharacteristic(BLE_UUIDS.UART_RX);

    const colorService = await server.getPrimaryService(BLE_UUIDS.COLOR_SERVICE);
    const colorChar = await colorService.getCharacteristic(BLE_UUIDS.COLOR_CHAR);

    const tapService = await server.getPrimaryService(BLE_UUIDS.TAP_SERVICE);
    const tapChar = await tapService.getCharacteristic(BLE_UUIDS.TAP_CHAR);

    // Step 3: Send 7-byte unlock handshake immediately
    await this.writeChar(uartRx, authPayload);
    this.log('tx', device.id, 'Sent 7-byte unlock token to UART RX', toHex(authPayload));

    // Step 4: Subscribe to tap notifications
    await tapChar.startNotifications();

    // Step 5: Read battery if exposed
    let battery: number | null = null;
    try {
      const batService = await server.getPrimaryService(BLE_UUIDS.BATTERY_SERVICE);
      const batChar = await batService.getCharacteristic(BLE_UUIDS.BATTERY_LEVEL);
      const dv = await batChar.readValue();
      battery = dv.getUint8(0);
    } catch {
      battery = null;
    }

    const slot = this.pods.size + 1;
    const state: PodState = {
      id: device.id,
      slot,
      name: `Pod ${slot}`,
      connected: true,
      authenticated: true,
      battery,
      rssi,
      activeColor: null,
      activeColorId: null,
      autoOffOnTap: true,
      litAtMs: null,
      lastTapAtMs: null,
      lastReactionMs: null,
      manufacturerHex: toHex(mfrBytes),
      authHex: toHex(authPayload),
      isVirtual: false,
    };

    const record: ConnectedWebPod = {
      state,
      device,
      uartRx,
      colorChar,
      tapChar,
      writeChain: Promise.resolve(),
    };

    const onTapNotify = (ev: Event) => {
      const target = ev.target as WebBluetoothRemoteGATTCharacteristic | null;
      const dv = target?.value;
      if (!dv) return;
      const raw = new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength);
      const packet = parseTapPacket(raw);
      const now = performance.now();

      if (packet.mode === 'lit_auto_off') {
        record.state.activeColor = null;
        record.state.activeColorId = null;
        record.state.litAtMs = null;
      }
      record.state.lastTapAtMs = now;
      if (packet.reactionMs > 0) {
        record.state.lastReactionMs = packet.reactionMs;
      }

      this.log(
        'rx',
        device.id,
        `Tap (${packet.mode}, ${packet.reactionMs} ms)`,
        packet.rawHex
      );
      this.emitPods();

      const event: PodTapEvent = {
        podId: device.id,
        packet,
        receivedAtMs: now,
      };
      for (const listener of this.tapListeners) {
        listener(event);
      }
    };

    tapChar.addEventListener('characteristicvaluechanged', onTapNotify);

    device.addEventListener('gattserverdisconnected', () => {
      this.pods.delete(device.id);
      this.reindexSlots();
      this.log('warn', device.id, `${state.name} disconnected`);
      this.emitPods();
    });

    this.pods.set(device.id, record);
    this.log('info', device.id, `${state.name} connected & unlocked`);
    this.emitPods();

    // Brief green confirmation flash
    void this.enqueueWrite(record, async () => {
      await this.writeChar(colorChar, encodeColorCommand(POD_COLORS.green.rgb, false));
      await new Promise((r) => setTimeout(r, 220));
      await this.writeChar(colorChar, OFF_COLOR_COMMAND);
    });

    return { ...state };
  }

  async disconnectPod(podId: string): Promise<void> {
    const record = this.pods.get(podId);
    if (!record) return;
    try {
      await this.turnOff(podId);
    } catch {
      // Ignore write failure during teardown
    }
    try {
      record.device.gatt?.disconnect();
    } catch {
      // Ignore disconnect errors
    }
    this.pods.delete(podId);
    this.reindexSlots();
    this.emitPods();
  }

  async disconnectAll(): Promise<void> {
    const ids = Array.from(this.pods.keys());
    for (const id of ids) {
      await this.disconnectPod(id);
    }
  }

  async setColor(
    podId: string,
    rgb: RGB,
    colorId: PodColorId | null,
    autoOffOnTap = true
  ): Promise<void> {
    const record = this.pods.get(podId);
    if (!record) return;
    const cmd = encodeColorCommand(rgb, autoOffOnTap);
    const isOff = rgb.r === 0 && rgb.g === 0 && rgb.b === 0;

    await this.enqueueWrite(record, async () => {
      await this.writeChar(record.colorChar, cmd);
      record.state.activeColor = isOff ? null : rgb;
      record.state.activeColorId = isOff ? null : colorId;
      record.state.autoOffOnTap = autoOffOnTap;
      record.state.litAtMs = isOff ? null : performance.now();
      this.log(
        'tx',
        podId,
        isOff ? 'LED off' : `LED ${colorId ?? 'custom'}`,
        toHex(cmd)
      );
      this.emitPods();
    });
  }

  async turnOff(podId: string): Promise<void> {
    const record = this.pods.get(podId);
    if (!record) return;
    await this.enqueueWrite(record, async () => {
      await this.writeChar(record.colorChar, OFF_COLOR_COMMAND);
      record.state.activeColor = null;
      record.state.activeColorId = null;
      record.state.litAtMs = null;
      this.log('tx', podId, 'LED off', toHex(OFF_COLOR_COMMAND));
      this.emitPods();
    });
  }

  async turnOffAll(): Promise<void> {
    await Promise.allSettled(
      Array.from(this.pods.keys()).map((id) => this.turnOff(id))
    );
  }

  async identifyPod(podId: string): Promise<void> {
    const record = this.pods.get(podId);
    if (!record) return;
    await this.setColor(podId, POD_COLORS.cyan.rgb, 'cyan', false);
    await new Promise((r) => setTimeout(r, 420));
    await this.turnOff(podId);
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

  private async readAdvertisement(
    device: WebBluetoothDevice,
    timeoutMs: number
  ): Promise<{ mfrBytes: Uint8Array | null; rssi: number | null }> {
    if (typeof device.watchAdvertisements !== 'function') {
      return { mfrBytes: null, rssi: null };
    }

    return new Promise((resolve) => {
      let settled = false;
      const ac = new AbortController();

      const finish = (mfrBytes: Uint8Array | null, rssi: number | null) => {
        if (settled) return;
        settled = true;
        device.removeEventListener('advertisementreceived', onAd);
        ac.abort();
        clearTimeout(timer);
        resolve({ mfrBytes, rssi });
      };

      const onAd = (ev: Event) => {
        const adEv = ev as WebBluetoothAdvertisingEvent;
        const map = adEv.manufacturerData;
        if (!map) return;

        let dv = map.get(BLAZEPOD_COMPANY_ID);
        if (!dv) {
          for (const candidate of map.values()) {
            if (candidate.byteLength >= 5) {
              dv = candidate;
              break;
            }
          }
        }
        if (dv && dv.byteLength >= 5) {
          const bytes = new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength).slice();
          finish(bytes, typeof adEv.rssi === 'number' ? adEv.rssi : null);
        }
      };

      const timer = setTimeout(() => finish(null, null), timeoutMs);
      device.addEventListener('advertisementreceived', onAd);

      device.watchAdvertisements!({ signal: ac.signal }).catch((err: unknown) => {
        this.log(
          'warn',
          device.id,
          `watchAdvertisements failed: ${err instanceof Error ? err.message : String(err)}`
        );
        finish(null, null);
      });
    });
  }

  private async writeChar(
    char: WebBluetoothRemoteGATTCharacteristic,
    data: Uint8Array
  ): Promise<void> {
    const copy = new Uint8Array(data);
    await char.writeValue(copy);
  }

  private enqueueWrite(record: ConnectedWebPod, task: () => Promise<void>): Promise<void> {
    const next = record.writeChain.then(task, task);
    record.writeChain = next.catch(() => {});
    return next;
  }

  private reindexSlots(): void {
    const ordered = Array.from(this.pods.values()).sort(
      (a, b) => a.state.slot - b.state.slot
    );
    ordered.forEach((p, idx) => {
      p.state.slot = idx + 1;
    });
  }

  private emitPods(): void {
    const snapshot = this.getPods();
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
