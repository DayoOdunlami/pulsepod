import { Capacitor } from '@capacitor/core';
import { BleClient, ScanMode, type ScanResult } from '@capacitor-community/bluetooth-le';
import {
  BLAZEPOD_COMPANY_ID,
  BLE_UUIDS,
  computeAuthPayload,
  encodeColorCommand,
  OFF_COLOR_COMMAND,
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
  GatherOptions,
  PodState,
  PodTapEvent,
  PodTransport,
  TransportCapabilities,
} from './types';

interface ConnectedNativePod {
  state: PodState;
  deviceId: string;
  writeChain: Promise<void>;
}

const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function makeId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function extractManufacturerBytes(
  manufacturerData?: Record<string, DataView>
): Uint8Array | null {
  if (!manufacturerData) return null;

  for (const [key, dv] of Object.entries(manufacturerData)) {
    const asDec = Number(key);
    const asHex = parseInt(key.replace(/^0x/i, ''), 16);
    if (
      (asDec === BLAZEPOD_COMPANY_ID || asHex === BLAZEPOD_COMPANY_ID) &&
      dv.byteLength >= 5
    ) {
      return new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength).slice();
    }
  }

  for (const dv of Object.values(manufacturerData)) {
    if (dv.byteLength >= 5) {
      return new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength).slice();
    }
  }

  return null;
}

/**
 * Native iOS (CoreBluetooth) & Android BLE transport powered by @capacitor-community/bluetooth-le.
 * Reads raw ManufacturerData natively without browser flags or Bluefy.
 */
export class CapacitorBleTransport implements PodTransport {
  readonly kind = 'capacitor' as const;

  private initialized = false;
  /** When recent searches started, to stay under Android's limit. */
  private starts: number[] = [];
  private pods = new Map<string, ConnectedNativePod>();
  private tapListeners = new Set<(event: PodTapEvent) => void>();
  private podsListeners = new Set<(pods: PodState[]) => void>();
  private logListeners = new Set<(entry: DiagnosticLogEntry) => void>();

  getCapabilities(): TransportCapabilities {
    const isNative = Capacitor.isNativePlatform();
    return {
      kind: 'capacitor',
      supported: isNative,
      canReadAdvertisements: isNative,
      reason: isNative
        ? `Native ${Capacitor.getPlatform().toUpperCase()} BLE ready — full CoreBluetooth/Android GATT & raw advertisement access.`
        : 'Native BLE transport is active inside the compiled iOS or Android Capacitor app.',
    };
  }

  getPods(): PodState[] {
    return Array.from(this.pods.values())
      .map((p) => ({ ...p.state }))
      .sort((a, b) => a.slot - b.slot);
  }

  private async ensureInitialized(): Promise<void> {
    if (this.initialized) return;
    await BleClient.initialize({ androidNeverForLocation: true });
    this.initialized = true;
    this.log('info', undefined, `Native BLE initialized (${Capacitor.getPlatform()})`);
  }

  async connectPod(options: ConnectOptions = {}): Promise<PodState> {
    await this.ensureInitialized();

    this.log('info', undefined, 'Scanning for nearby BlazePod over native BLE…');
    const discovered = await this.scanForNextPod(7000);
    if (!discovered) {
      throw new Error(
        'No new BlazePod found nearby. Tap a pod to wake it up and make sure the official BlazePod app is closed.'
      );
    }
    return this.open(discovered, options);
  }

  /**
   * Finds every pod that is awake, and keeps listening for more. Android ignores an app that starts more than
   * five searches in 30 seconds, and says nothing about it. So this listens once for a while, collects whoever
   * answers, stops listening to connect them (phones connect badly while searching), then listens again.
   */
  async gather({ want, known, elsewhere, quietMs, progress, stopped }: GatherOptions): Promise<void> {
    await this.ensureInitialized();
    const tries = new Map<string, number>();
    let quiet = Date.now();
    const all = () => want > 0 && this.pods.size >= want;
    // A connected pod stops announcing itself. After an update the app starts afresh but the phone still holds its
    // old pods, so let go of those first. Any that stay connected belong to another app.
    const taken = async () => (await BleClient.getConnectedDevices([]).catch(() => [])).filter((d) => !this.pods.has(d.deviceId) && (known.includes(d.deviceId) || /blazepod/i.test(d.name ?? ''))).map((d) => d.deviceId);
    const old = await taken();
    for (const id of old) { this.log('info', id, 'Letting go of an old connection'); await BleClient.disconnect(id).catch(() => {}); }
    if (old.length) await pause(800);
    let looked = 0, held = -1;
    const others = async () => {
      if (Date.now() - looked < 3000) return;
      looked = Date.now();
      const n = (await taken()).length;
      if (n !== held) { held = n; if (n) this.log('warn', undefined, `${n} held by another app`); elsewhere?.(n); }
    };
    const odd = new Set<string>();
    const over = () => stopped() || all() || Date.now() - quiet > quietMs;
    while (!over()) {
      const now = Date.now();
      this.starts = this.starts.filter((t) => now - t < 31000);
      if (this.starts.length >= 5) { await pause(300); continue; }
      const seen = new Map<string, ScanResult>();
      let lastNew = 0;
      this.starts.push(now);
      try {
        await BleClient.requestLEScan({ allowDuplicates: true, scanMode: ScanMode.SCAN_MODE_LOW_LATENCY }, (r) => {
          const id = r.device.deviceId, mfr = extractManufacturerBytes(r.manufacturerData);
          if (this.pods.has(id) || seen.has(id) || (tries.get(id) ?? 0) >= 4) return;
          const pod = known.includes(id) || (r.localName ?? r.device.name ?? '').toLowerCase().includes('blazepod') || Object.keys(r.manufacturerData ?? {}).some((k) => Number(k) === BLAZEPOD_COMPANY_ID);
          if (pod && mfr && mfr.length >= 5) { seen.set(id, r); lastNew = Date.now(); this.log('info', id, `Heard, signal ${r.rssi ?? '?'}`); }
          else if (pod && !odd.has(id)) { odd.add(id); this.log('warn', id, 'Heard, but without its unlock details yet'); }
        });
      } catch (e) {
        this.log('error', undefined, `Search failed: ${(e as Error).message ?? e}`);
        throw e;
      }
      // Give the others a moment to answer too, so one search serves them all. Longer once a few searches are used up.
      const settle = this.starts.length > 2 ? 5000 : 1500;
      while (!over() && !(seen.size && (Date.now() - lastNew > settle || (want > 0 && this.pods.size + seen.size >= want)))) { await others(); await pause(100); }
      await BleClient.stopLEScan().catch(() => {});
      for (const [id, r] of seen) {
        if (stopped()) break;
        try { await this.open(r); quiet = Date.now(); progress(this.pods.size); } catch (e) {
          tries.set(id, (tries.get(id) ?? 0) + 1);
          this.log('warn', id, `Did not connect, will try again: ${(e as Error).message ?? e}`);
          await BleClient.disconnect(id).catch(() => {});
        }
      }
    }
  }

  private async open(discovered: ScanResult, options: ConnectOptions = {}): Promise<PodState> {
    const deviceId = discovered.device.deviceId;
    let mfrBytes = options.manualManufacturerHex
      ? parseHexBytes(options.manualManufacturerHex)
      : extractManufacturerBytes(discovered.manufacturerData);

    if (!mfrBytes || mfrBytes.length < 5) {
      throw new Error(
        `Found ${discovered.localName ?? deviceId}, but Manufacturer Data was missing. Wake the pod and try again.`
      );
    }

    const authPayload = computeAuthPayload(mfrBytes);
    this.log('info', deviceId, `Scanned ${discovered.localName ?? 'BlazePod'}`, toHex(mfrBytes));

    await BleClient.connect(deviceId, () => {
      this.pods.delete(deviceId);
      this.reindexSlots();
      this.log('warn', deviceId, 'Pod disconnected');
      this.emitPods();
    }, { timeout: 7000 });

    // Write 7-byte unlock token to Nordic UART RX
    await BleClient.write(
      deviceId,
      BLE_UUIDS.UART_SERVICE,
      BLE_UUIDS.UART_RX,
      new DataView(authPayload.buffer, authPayload.byteOffset, authPayload.byteLength)
    );
    this.log('tx', deviceId, 'Sent 7-byte unlock token to UART RX', toHex(authPayload));

    // Read battery level if exposed
    let battery: number | null = null;
    try {
      const dv = await BleClient.read(
        deviceId,
        BLE_UUIDS.BATTERY_SERVICE,
        BLE_UUIDS.BATTERY_LEVEL
      );
      battery = dv.getUint8(0);
    } catch {
      battery = null;
    }

    const slot = this.pods.size + 1;
    const state: PodState = {
      id: deviceId,
      slot,
      name: `Pod ${slot}`,
      connected: true,
      authenticated: true,
      battery,
      rssi: typeof discovered.rssi === 'number' ? discovered.rssi : null,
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

    const record: ConnectedNativePod = {
      state,
      deviceId,
      writeChain: Promise.resolve(),
    };

    // Subscribe to 8-byte tap notifications
    await BleClient.startNotifications(
      deviceId,
      BLE_UUIDS.TAP_SERVICE,
      BLE_UUIDS.TAP_CHAR,
      (dv: DataView) => {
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
          deviceId,
          `Tap (${packet.mode}, ${packet.reactionMs} ms)`,
          packet.rawHex
        );
        this.emitPods();

        const event: PodTapEvent = {
          podId: deviceId,
          packet,
          receivedAtMs: now,
        };
        for (const listener of this.tapListeners) {
          listener(event);
        }
      }
    );

    this.pods.set(deviceId, record);
    this.log('info', deviceId, `${state.name} connected & unlocked`);
    this.emitPods();

    // Brief green confirmation flash
    void this.enqueueWrite(record, async () => {
      const green = encodeColorCommand(POD_COLORS.green.rgb, false);
      await BleClient.write(
        deviceId,
        BLE_UUIDS.COLOR_SERVICE,
        BLE_UUIDS.COLOR_CHAR,
        new DataView(green.buffer, green.byteOffset, green.byteLength)
      );
      await new Promise((r) => setTimeout(r, 220));
      await BleClient.write(
        deviceId,
        BLE_UUIDS.COLOR_SERVICE,
        BLE_UUIDS.COLOR_CHAR,
        new DataView(
          OFF_COLOR_COMMAND.buffer,
          OFF_COLOR_COMMAND.byteOffset,
          OFF_COLOR_COMMAND.byteLength
        )
      );
    });

    return { ...state };
  }

  async describe(podId: string): Promise<string[]> {
    const out: string[] = [], known = Object.values(BLE_UUIDS) as string[];
    const plain = (u: string) => (known.includes(u) ? '' : /^0000180[01]-/.test(u) ? ' (standard)' : u.startsWith('8e400001-f315') ? ' (firmware updates, never touched)' : ' (not documented)');
    for (const s of await BleClient.getServices(podId)) {
      out.push(`${s.uuid}${plain(s.uuid)}`);
      for (const c of s.characteristics) {
        const can = Object.entries(c.properties).filter(([, on]) => on).map(([k]) => k).join(' ');
        let holds = '';
        if (c.properties.read) try { const v = await BleClient.read(podId, s.uuid, c.uuid); holds = ` = ${toHex(new Uint8Array(v.buffer, v.byteOffset, v.byteLength))}`; } catch { holds = ' = would not say'; }
        out.push(`  ${c.uuid} [${can}]${holds}`);
      }
    }
    return out;
  }

  async disconnectPod(podId: string): Promise<void> {
    const record = this.pods.get(podId);
    if (!record) return;
    try {
      await this.turnOff(podId);
    } catch {
      // Ignore
    }
    try {
      await BleClient.disconnect(podId);
    } catch {
      // Ignore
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
      await BleClient.write(
        podId,
        BLE_UUIDS.COLOR_SERVICE,
        BLE_UUIDS.COLOR_CHAR,
        new DataView(cmd.buffer, cmd.byteOffset, cmd.byteLength)
      );
      record.state.activeColor = isOff ? null : rgb;
      record.state.activeColorId = isOff ? null : colorId;
      record.state.autoOffOnTap = autoOffOnTap;
      record.state.litAtMs = isOff ? null : performance.now();
      this.log('tx', podId, isOff ? 'LED off' : `LED ${colorId ?? 'custom'}`, toHex(cmd));
      this.emitPods();
    });
  }

  async turnOff(podId: string): Promise<void> {
    const record = this.pods.get(podId);
    if (!record) return;
    await this.enqueueWrite(record, async () => {
      await BleClient.write(
        podId,
        BLE_UUIDS.COLOR_SERVICE,
        BLE_UUIDS.COLOR_CHAR,
        new DataView(
          OFF_COLOR_COMMAND.buffer,
          OFF_COLOR_COMMAND.byteOffset,
          OFF_COLOR_COMMAND.byteLength
        )
      );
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
    await this.setColor(podId, POD_COLORS.cyan.rgb, 'cyan', false);
    await new Promise((r) => setTimeout(r, 420));
    await this.turnOff(podId);
  }

  async readRssi(podId: string): Promise<number | null> {
    const record = this.pods.get(podId);
    if (!record) return null;
    try {
      const value = await BleClient.readRssi(podId);
      if (typeof value === 'number' && Number.isFinite(value)) {
        record.state.rssi = value;
        return value;
      }
      return null;
    } catch {
      return null;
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

  private async scanForNextPod(timeoutMs: number): Promise<ScanResult | null> {
    this.starts.push(Date.now());
    return new Promise((resolve) => {
      let settled = false;

      const finish = async (result: ScanResult | null) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try {
          await BleClient.stopLEScan();
        } catch {
          // Ignore stop errors
        }
        resolve(result);
      };

      const timer = setTimeout(() => {
        void finish(null);
      }, timeoutMs);

      BleClient.requestLEScan({ allowDuplicates: true }, (result) => {
        if (this.pods.has(result.device.deviceId)) return;
        const name = (result.localName ?? result.device.name ?? '').toLowerCase();
        const mfr = extractManufacturerBytes(result.manufacturerData);
        const isBlazePod = name.includes('blazepod') || Boolean(mfr);
        if (isBlazePod && mfr && mfr.length >= 5) {
          void finish(result);
        }
      }).catch((err: unknown) => {
        this.log(
          'error',
          undefined,
          `Native BLE scan failed: ${err instanceof Error ? err.message : String(err)}`
        );
        void finish(null);
      });
    });
  }

  private enqueueWrite(record: ConnectedNativePod, task: () => Promise<void>): Promise<void> {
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
