import { common, pairUp, type Shift } from './place';
import type { CameraFrameEvent, Vec3 } from './types';

export interface Light { id: string; at: Vec3; luma: number; /** The pod it turned out to be. */ pod?: string }
/** The camera follows six lights at most. */
export const MOST = 6;
const STEADY_MS = 900, OFF_MS = 650, BACK_MS = 500, REST_MS = 250, GONE_MS = 300;
const mid = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1];
const gap = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/**
 * Measuring without walking. Every pod is alight at once. When all of them are in the picture and the phone is still, each goes
 * dark in turn, and whichever light went out is that pod. `dark` is the pod to switch off right now, and everything runs on the camera's clock.
 */
export class StillSweep {
  stage: 'looking' | 'blinking' | 'done' = 'looking';
  lights: Light[] = [];
  dark: string | null = null;
  /** Lights in the picture now. */
  seen = 0;
  steady = false;
  /** A pod whose blink was never spotted, so he can move. */
  missed: string | null = null;
  private past: { tMs: number; cam: Vec3; at: { w: Vec3; luma: number }[] }[] = [];
  private blink: { from: number; tries: number; last: number; runs: Map<string, { now: number; best: number }> } | null = null;
  private waiting = 0;
  /** After a miss, time to step somewhere better. */
  private hold = 0;
  private shift: Shift = { u: 0, v: 0 };

  constructor(private pods: string[]) {}

  /** A pod dropped out, so stop looking for it. */
  drop(id: string) {
    this.pods = this.pods.filter((p) => p !== id);
    this.lights = this.lights.map((l) => (l.pod === id ? { ...l, pod: undefined } : l));
    if (this.dark === id) this.dark = null;
    this.blink = null;
    if (!this.pods.length) this.stage = 'done';
  }
  private next() { return this.pods.find((p) => !this.lights.some((l) => l.pod === p)) ?? null; }
  private restart() { this.stage = 'looking'; this.lights = []; this.past = []; this.blink = null; this.dark = null; this.waiting = 0; this.steady = false; this.shift = { u: 0, v: 0 }; }

  frame(ev: CameraFrameEvent, aspect = 0.45) {
    if (this.stage === 'done') return;
    if (ev.tracking !== 'tracking' || !ev.camera) { this.past = []; this.steady = false; if (this.blink) { this.blink = null; this.dark = null; } return; }
    if (this.stage === 'looking') this.look(ev); else this.watch(ev, aspect);
  }

  private look(ev: CameraFrameEvent) {
    const found = ev.peaks.filter((p) => p.chroma >= 0.25), at = found.flatMap((p) => (p.world && p.source !== 'instant' ? [{ w: p.world, luma: p.luma }] : []));
    this.seen = Math.min(found.length, this.pods.length);
    this.past.push({ tMs: ev.tMs, cam: ev.camera!, at });
    while (ev.tMs - this.past[0].tMs > STEADY_MS + 200) this.past.shift();
    this.steady = this.past.every((p) => gap(p.cam, ev.camera!) < 0.04);
    if (ev.tMs < this.hold || !this.steady || this.past.length < 8 || ev.tMs - this.past[0].tMs < STEADY_MS) return;
    const heaps: { w: Vec3[]; luma: number[] }[] = [];
    for (const p of this.past) for (const { w, luma } of p.at) {
      const h = heaps.map((x) => ({ x, d: gap(x.w[0], w) })).sort((a, b) => a.d - b.d)[0];
      if (h && h.d < 0.08) { h.x.w.push(w); h.x.luma.push(luma); } else heaps.push({ w: [w], luma: [luma] });
    }
    const real = heaps.filter((h) => h.w.length >= this.past.length * 0.6);
    if (real.length < this.pods.length || real.length > MOST) return;
    this.lights = real.map((h, i) => ({ id: `light-${i}`, luma: mid(h.luma), at: { x: mid(h.w.map((w) => w.x)), y: mid(h.w.map((w) => w.y)), z: mid(h.w.map((w) => w.z)) } }));
    this.stage = 'blinking'; this.waiting = ev.tMs; this.missed = null;
  }

  private watch(ev: CameraFrameEvent, aspect: number) {
    const pod = this.next();
    if (!pod) { this.stage = 'done'; this.dark = null; return; }
    const ids = new Set(this.lights.map((l) => l.id)), here = (ev.projected ?? []).filter((t) => ids.has(t.id)), there = pairUp(here, ev.peaks, ids, aspect, this.shift);
    if (there.size) this.shift = common(here.flatMap((t) => { const p = there.get(t.id); return p ? [{ u: p.u - t.u, v: p.v - t.v }] : []; }));
    this.seen = Math.min(there.size, this.pods.length);
    if (!this.blink) {
      // Everything must be back and in the picture before the next one goes dark.
      if (there.size < this.pods.length) { if (ev.tMs - this.waiting > 4000) this.restart(); return; }
      this.blink = { from: ev.tMs + REST_MS, tries: 0, last: ev.tMs, runs: new Map() };
    }
    const b = this.blink, since = ev.tMs - b.from, step = Math.min(200, ev.tMs - b.last); b.last = ev.tMs;
    if (since < 0) return;
    this.dark = since < OFF_MS ? pod : null;
    for (const l of this.lights) { const r = b.runs.get(l.id) ?? { now: 0, best: 0 }; r.now = there.has(l.id) ? 0 : r.now + step; r.best = Math.max(r.best, r.now); b.runs.set(l.id, r); }
    if (since < OFF_MS + BACK_MS) return;
    const gone = this.lights.filter((l) => b.runs.get(l.id)!.best >= GONE_MS), spare = this.lights.length - this.pods.length;
    // One light went out. A shiny floor can show a second, dimmer one that goes out with it.
    const clear = gone.length >= 1 && gone.length <= 1 + spare && gone.every((l) => !l.pod);
    if (clear) { const best = gone.sort((x, y) => y.luma - x.luma)[0]; best.pod = pod; this.blink = null; this.waiting = ev.tMs; if (!this.next()) this.stage = 'done'; return; }
    if (b.tries >= 2) { this.restart(); this.missed = pod; this.hold = ev.tMs + 2500; return; }
    this.blink = { from: ev.tMs + REST_MS, tries: b.tries + 1, last: ev.tMs, runs: new Map() };
  }
}
/** From one spot every distance leans the same way, so it is less sure than walking round, and says so. */
export const sureFromOneSpot = (sureCm: number, metresAway: number) => Math.max(sureCm, Math.round(1 + 1.2 * metresAway));
