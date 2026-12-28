import { describe, expect, it } from 'vitest';
import {
  computeAuthPayload,
  encodeColorCommand,
  parseHexBytes,
  parseTapPacket,
  toHex,
} from './protocol';

describe('BlazePod BLE protocol codec', () => {
  it('matches the C reference auth payload for D7-09-5A-01-DE-AD-BE-EF', () => {
    // Verified by compiling sasodoma/blazepod-hacking/main.c with offset=0x01, seed={DE,AD,BE,EF}
    const mfr = new Uint8Array([0xd7, 0x09, 0x5a, 0x01, 0xde, 0xad, 0xbe, 0xef]);
    const payload = computeAuthPayload(mfr);
    expect(payload.length).toBe(7);
    expect(Array.from(payload.slice(0, 3))).toEqual([0x73, 0x65, 0x61]); // "sea"
    // Exact CRC + Jenkins avalanche output verified via gcc main.c
    expect(toHex(payload)).toBe('73-65-61-03-48-60-B6');
  });

  it('produces identical 7-byte output when given only the trailing 5 bytes', () => {
    const full = new Uint8Array([0xd7, 0x09, 0x5a, 0x01, 0xde, 0xad, 0xbe, 0xef]);
    const short = new Uint8Array([0x01, 0xde, 0xad, 0xbe, 0xef]);
    expect(toHex(computeAuthPayload(short))).toBe(toHex(computeAuthPayload(full)));
  });

  it('encodes colour commands in G-B-R order with optional auto-off flag', () => {
    expect(Array.from(encodeColorCommand({ r: 255, g: 16, b: 128 }, true))).toEqual([
      16, 128, 255, 1,
    ]);
    expect(Array.from(encodeColorCommand({ r: 255, g: 16, b: 128 }, false))).toEqual([
      16, 128, 255,
    ]);
    expect(Array.from(encodeColorCommand({ r: 0, g: 0, b: 0 }, true))).toEqual([0, 0, 0]);
  });

  it('parses 8-byte tap notification with hardware reaction milliseconds', () => {
    // 25 seconds = 25000 ms = 0x000061A8 -> little-endian A8 61 00 00
    const raw = new Uint8Array([0x25, 0xa8, 0x61, 0x00, 0x00, 0x11, 0x22, 0x33]);
    const parsed = parseTapPacket(raw);
    expect(parsed.mode).toBe('lit_auto_off');
    expect(parsed.reactionMs).toBe(25000);
  });

  it('parses loose manufacturer hex strings cleanly', () => {
    const bytes = parseHexBytes('0x09D7 0x5A01DEADBEEF');
    expect(bytes).not.toBeNull();
    expect(toHex(bytes!)).toBe('09-D7-5A-01-DE-AD-BE-EF');
  });
});
