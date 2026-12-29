/**
 * Unofficial BlazePod® BLE protocol codec.
 * Based on publicly documented reverse engineering (sasodoma/blazepod-hacking).
 * Not affiliated with or endorsed by Play Coyotta Ltd / BlazePod®.
 */

export const BLAZEPOD_COMPANY_ID = 0x09d7; // 2519 decimal (Play Coyotta Ltd)

export const BLE_UUIDS = {
  UART_SERVICE: '6e400001-b5a3-f393-e0a9-e50e24dcca9e',
  UART_RX: '6e400002-b5a3-f393-e0a9-e50e24dcca9e',
  UART_TX: '6e400003-b5a3-f393-e0a9-e50e24dcca9e',
  COLOR_SERVICE: '50c97bfa-4cb8-4c84-b745-0e58a0280cd6',
  COLOR_CHAR: '50c912a2-4cb8-4c84-b745-0e58a0280cd6',
  TAP_SERVICE: '50c928bd-4cb8-4c84-b745-0e58a0280cd6',
  TAP_CHAR: '50c9727e-4cb8-4c84-b745-0e58a0280cd6',
  BATTERY_SERVICE: '0000180f-0000-1000-8000-00805f9b34fb',
  BATTERY_LEVEL: '00002a19-0000-1000-8000-00805f9b34fb',
  DEVICE_INFO_SERVICE: '0000180a-0000-1000-8000-00805f9b34fb',
} as const;

export const OPTIONAL_SERVICES: string[] = [
  BLE_UUIDS.UART_SERVICE,
  BLE_UUIDS.COLOR_SERVICE,
  BLE_UUIDS.TAP_SERVICE,
  BLE_UUIDS.BATTERY_SERVICE,
  BLE_UUIDS.DEVICE_INFO_SERVICE,
];

export interface RGB {
  r: number;
  g: number;
  b: number;
}

export type PodColorId =
  | 'cyan'
  | 'green'
  | 'red'
  | 'amber'
  | 'blue'
  | 'magenta'
  | 'white'
  | 'violet'
  | 'yellow';

export interface PodColorDef {
  id: PodColorId;
  name: string;
  rgb: RGB;
  hex: string;
}

export const POD_COLORS: Record<PodColorId, PodColorDef> = {
  cyan: { id: 'cyan', name: 'Cyan', rgb: { r: 0, g: 240, b: 255 }, hex: '#22d3ee' },
  green: { id: 'green', name: 'Green', rgb: { r: 0, g: 255, b: 40 }, hex: '#22c55e' },
  red: { id: 'red', name: 'Red', rgb: { r: 255, g: 0, b: 0 }, hex: '#ef4444' },
  amber: { id: 'amber', name: 'Amber', rgb: { r: 255, g: 140, b: 0 }, hex: '#f59e0b' },
  blue: { id: 'blue', name: 'Blue', rgb: { r: 0, g: 60, b: 255 }, hex: '#3b82f6' },
  magenta: { id: 'magenta', name: 'Magenta', rgb: { r: 255, g: 0, b: 190 }, hex: '#ec4899' },
  violet: { id: 'violet', name: 'Violet', rgb: { r: 150, g: 0, b: 255 }, hex: '#a855f7' },
  yellow: { id: 'yellow', name: 'Yellow', rgb: { r: 255, g: 215, b: 0 }, hex: '#ffe600' },
  white: { id: 'white', name: 'White', rgb: { r: 255, g: 255, b: 255 }, hex: '#f8fafc' },
};

export const POD_COLOR_LIST: PodColorDef[] = Object.values(POD_COLORS);

export const OFF_COLOR_COMMAND = new Uint8Array([0x00, 0x00, 0x00]);

/**
 * Computes the 7-byte unlock payload ('s','e','a' + 4-byte little-endian checksum)
 * from the pod's BLE ManufacturerSpecificData (uses the last 5 bytes: 1 offset + 4 seed).
 */
export function computeAuthPayload(manufacturerData: Uint8Array): Uint8Array {
  if (manufacturerData.length < 5) {
    throw new Error(
      `Manufacturer data too short: expected at least 5 bytes, received ${manufacturerData.length}`
    );
  }

  const offset = manufacturerData[manufacturerData.length - 5];
  const seedStart = manufacturerData.length - 4;
  const poly = (0xedb88321 + (offset % 50)) >>> 0;

  let crc = 0xffffffff >>> 0;
  for (let i = 0; i < 4; i++) {
    crc = (crc ^ manufacturerData[seedStart + i]) >>> 0;
    for (let bit = 0; bit < 8; bit++) {
      if (crc & 1) {
        crc = ((crc >>> 1) ^ poly) >>> 0;
      } else {
        crc = crc >>> 1;
      }
    }
  }

  crc = (crc ^ 0xffffffff) >>> 0;
  crc = (crc + ((crc << 3) >>> 0)) >>> 0;
  crc = (crc ^ (crc >>> 11)) >>> 0;
  crc = (crc + ((crc << 15) >>> 0)) >>> 0;

  return new Uint8Array([
    0x73, // 's'
    0x65, // 'e'
    0x61, // 'a'
    crc & 0xff,
    (crc >>> 8) & 0xff,
    (crc >>> 16) & 0xff,
    (crc >>> 24) & 0xff,
  ]);
}

/**
 * Scales an RGB triplet by a brightness factor (0.2 to 1.0) for Night / Indoor / Sun intensity.
 */
export function scaleRgb(rgb: RGB, brightness: number): RGB {
  if (rgb.r === 0 && rgb.g === 0 && rgb.b === 0) return rgb;
  const factor = Math.max(0.2, Math.min(1, brightness));
  return {
    r: rgb.r > 0 ? Math.max(1, clampByte(rgb.r * factor)) : 0,
    g: rgb.g > 0 ? Math.max(1, clampByte(rgb.g * factor)) : 0,
    b: rgb.b > 0 ? Math.max(1, clampByte(rgb.b * factor)) : 0,
  };
}

/**
 * Encodes a BlazePod LED colour write command.
 * BlazePod expects G, B, R order; optional 4th byte 0x01 tells the pod to turn off immediately on tap.
 */
export function encodeColorCommand(rgb: RGB, autoOffOnTap = true): Uint8Array {
  const g = clampByte(rgb.g);
  const b = clampByte(rgb.b);
  const r = clampByte(rgb.r);
  if (g === 0 && b === 0 && r === 0) {
    return new Uint8Array([0, 0, 0]);
  }
  return autoOffOnTap
    ? new Uint8Array([g, b, r, 0x01])
    : new Uint8Array([g, b, r]);
}

export type TapMode = 'off_tap' | 'lit_stay_on' | 'lit_auto_off' | 'unknown';

export interface ParsedTapPacket {
  modeByte: number;
  mode: TapMode;
  reactionMs: number;
  /** Trailing bytes (bytes 5, 6, 7) of the 8-byte tap notification — inspected by the Sensitivity Probe */
  trailingBytes: number[];
  byteLength: number;
  rawHex: string;
}

/**
 * Parses an 8-byte tap notification from TAP_CHAR:
 * - byte 0: 0x00 (tapped while off), 0x21 (tapped while lit, stayed on), 0x25 (tapped while lit, turned off)
 * - bytes 1..4: uint32 little-endian elapsed milliseconds since pod lit up
 * - bytes 5..7: trailing undocumented bytes captured for auto sensitivity analysis
 */
export function parseTapPacket(bytes: Uint8Array): ParsedTapPacket {
  const rawHex = toHex(bytes);
  const trailingBytes = bytes.length > 5 ? Array.from(bytes.slice(5)) : [];
  if (bytes.length < 5) {
    return {
      modeByte: bytes[0] ?? 0,
      mode: 'unknown',
      reactionMs: 0,
      trailingBytes,
      byteLength: bytes.length,
      rawHex,
    };
  }

  const modeByte = bytes[0];
  let mode: TapMode = 'unknown';
  if (modeByte === 0x00) mode = 'off_tap';
  else if (modeByte === 0x21) mode = 'lit_stay_on';
  else if (modeByte === 0x25) mode = 'lit_auto_off';

  const reactionMs =
    (bytes[1] | (bytes[2] << 8) | (bytes[3] << 16) | (bytes[4] << 24)) >>> 0;

  return {
    modeByte,
    mode,
    reactionMs,
    trailingBytes,
    byteLength: bytes.length,
    rawHex,
  };
}

export function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

export function toHex(bytes: Uint8Array, sep = '-'): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).toUpperCase().padStart(2, '0'))
    .join(sep);
}

/**
 * Parses loose hex strings like "0x09D7 0x5A01DEADBEEF", "D7-09-5A-01-DE-AD-BE-EF", or "01DEADBEEF".
 */
export function parseHexBytes(input: string): Uint8Array | null {
  const cleaned = input.replace(/0x/gi, '').replace(/[^0-9a-fA-F]/g, '');
  if (cleaned.length < 10 || cleaned.length % 2 !== 0) {
    return null;
  }
  const out = new Uint8Array(cleaned.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(cleaned.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}
