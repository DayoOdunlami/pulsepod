import type { CameraFrameEvent, HitSource, Vec3 } from './types';

/**
 * Works out where every pod is from every look at every pod.
 *
 * The direction from the phone to a light is good to a few millimetres; how far away it is, is not. So each look
 * is trusted sideways and doubted along the line of sight, and looks from different places cross to fix the spot.
 * That is triangulation.
 * Two pods in the same picture share the phone's error, so the gap between them is better than either position.
 * The phone's own sense of place drifts as you walk (about 1%). Seeing an earlier pod again measures that drift and removes it.
 * A floor reading lands behind the pod, because the light sits on top of it and the line of sight carries on down.
 * How far behind depends on the pod's height, so that is worked out too.
 * All of it is one least squares problem: where the pods are, how tall they are, and how far the phone had drifted.
 */
type V = [number, number, number];
interface Look { pod: string; tMs: number; w: V; cam: V; source: HitSource; walked: number }
export interface Solved { pods: Map<string, Vec3 & { sureCm: number }>; between: (a: string, b: string) => { metres: number; sureCm: number } | null }

const NEAR = 0.4; // a steady light this close to a pinned pod is that pod
const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const mid = (vs: V[]): V => [0, 1, 2].map((k) => median(vs.map((v) => v[k]))) as V;
const gap = (a: V, b: V) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const RANGE: Record<HitSource, [number, number]> = { depth: [0.02, 0.025], plane: [0.02, 0.03], point: [0.05, 0.05], manual: [0.06, 0.03], instant: [1, 1] };

/** Cholesky, in place. The matrix is symmetric and made positive by the ties below. */
function factor(A: Float64Array[]) { for (let i = 0; i < A.length; i++) for (let j = 0; j <= i; j++) { let s = A[i][j]; for (let k = 0; k < j; k++) s -= A[i][k] * A[j][k]; A[i][j] = i === j ? Math.sqrt(Math.max(s, 1e-12)) : s / A[j][j]; } }
function back(L: Float64Array[], b: Float64Array) { const n = L.length, x = Float64Array.from(b); for (let i = 0; i < n; i++) { for (let k = 0; k < i; k++) x[i] -= L[i][k] * x[k]; x[i] /= L[i][i]; } for (let i = n - 1; i >= 0; i--) { for (let k = i + 1; k < n; k++) x[i] -= L[k][i] * x[k]; x[i] /= L[i][i]; } return x; }

export class RoomSolver {
  private looks: Look[] = [];
  private recent: CameraFrameEvent[] = [];
  private pins = new Map<string, V>();
  private lit = new Set<string>();
  private walked = 0;
  private last: V | null = null;
  private steps = new Map<number, number>();

  /** Which pinned pods are being kept alight, so their light can be used again as he walks. */
  setLit(ids: string[]) { this.lit = new Set(ids); }
  get litNow(): ReadonlySet<string> { return this.lit; }

  frame(ev: CameraFrameEvent) {
    if (ev.tracking !== 'tracking' || !ev.camera) return;
    const c: V = [ev.camera.x, ev.camera.y, ev.camera.z];
    if (this.last) this.walked += Math.min(0.5, gap(c, this.last)); this.last = c;
    this.steps.set(ev.tMs, this.walked);
    this.recent.push(ev); while (ev.tMs - this.recent[0].tMs > 3000) this.recent.shift();
    this.take(ev, [...this.pins].filter(([id]) => this.lit.has(id)));
  }
  /** Pods seen in the picture taken at this moment. */
  seenIn(tMs: number) { const out: string[] = []; for (let i = this.looks.length - 1; i >= 0 && this.looks[i].tMs === tMs; i--) out.push(this.looks[i].pod); return out; }
  /** Found by its flash. Uses the last few seconds of it too. */
  pin(id: string, at: Vec3, manual = false) {
    const p: V = [at.x, at.y, at.z]; this.looks = this.looks.filter((l) => l.pod !== id); this.pins.set(id, p);
    if (manual) { if (this.last) this.looks.push({ pod: id, tMs: this.recent.at(-1)!.tMs, w: p, cam: this.last, source: 'manual', walked: this.walked }); return; }
    for (const ev of this.recent) this.take(ev, [[id, p]]);
  }
  private take(ev: CameraFrameEvent, pins: [string, V][]) {
    if (!pins.length) return;
    const pairs = ev.peaks.flatMap((k, i) => (!k.world || k.source === 'instant' || k.chroma < 0.25 ? [] : pins.map(([id, p]) => ({ i, id, d: gap(p, [k.world!.x, k.world!.y, k.world!.z]) })))).filter((x) => x.d < NEAR).sort((a, b) => a.d - b.d);
    const used = new Set<number | string>();
    for (const { i, id } of pairs) {
      if (used.has(i) || used.has(id)) continue; used.add(i).add(id);
      const k = ev.peaks[i]; this.looks.push({ pod: id, tMs: ev.tMs, w: [k.world!.x, k.world!.y, k.world!.z], cam: [ev.camera!.x, ev.camera!.y, ev.camera!.z], source: k.source ?? 'plane', walked: this.steps.get(ev.tMs) ?? 0 });
    }
  }

  solve(): Solved | null {
    const ids = [...this.pins.keys()].filter((id) => this.looks.some((l) => l.pod === id));
    if (!ids.length) return null;
    // One reading per pod per moment. Frames 65 ms apart repeat the same error, so they do not count as separate evidence.
    const t0 = Math.min(...this.looks.map((l) => l.tMs)), span = Math.max(...this.looks.map((l) => l.tMs)) - t0, slot = Math.max(700, span / 90);
    const groups = new Map<string, Look[]>();
    for (const l of this.looks) { const k = `${Math.floor((l.tMs - t0) / slot)}|${l.pod}`; groups.set(k, [...(groups.get(k) ?? []), l]); }
    const times = [...new Set([...groups.keys()].map((k) => +k.split('|')[0]))].sort((a, b) => a - b);
    const floor = Math.min(...ids.map((id) => median(this.looks.filter((l) => l.pod === id).map((l) => l.w[1]))));
    const seen = [...groups].map(([k, g]) => {
      const w = mid(g.map((l) => l.w)), cam = mid(g.map((l) => l.cam)), d = Math.max(0.3, gap(w, cam)), u = [0, 1, 2].map((i) => (w[i] - cam[i]) / d) as V, src = g[g.length >> 1].source, [a, b] = RANGE[src];
      const across = 1 / (0.008 + 0.006 * d) ** 2, along = 1 / (a + b * d) ** 2;
      return { p: ids.indexOf(g[0].pod), c: times.indexOf(+k.split('|')[0]), w, walked: median(g.map((l) => l.walked)),
        tall: src !== 'manual' && w[1] < floor + 0.3 && u[1] < -0.1 ? (u.map((v) => v / -u[1]) as V) : ([0, 0, 0] as V), kind: src === 'depth' ? 1 : 0, W: [0, 1, 2].map((i) => [0, 1, 2].map((j) => (i === j ? across : 0) + (along - across) * u[i] * u[j])) };
    });
    const at = times.map((_, c) => median(seen.filter((s) => s.c === c).map((s) => s.walked)));
    const P = ids.length, H = 3 * (P + times.length), n = H + 2, x0 = ids.map((id) => this.pins.get(id)!), trust = seen.map(() => 1);
    let L: Float64Array[] = [], x = new Float64Array(n), misfit = 1;
    for (let pass = 0; pass < 5; pass++) {
      const A = Array.from({ length: n }, () => new Float64Array(n)), b = new Float64Array(n);
      seen.forEach((s, m) => { const p = 3 * s.p, c = 3 * (P + s.c); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { const v = s.W[i][j] * trust[m], r = s.w[j] - x0[s.p][j]; A[p + i][p + j] += v; A[c + i][c + j] += v; A[c + i][p + j] += v; A[p + i][c + j] += v; b[p + i] += v * r; b[c + i] += v * r; const h = H + s.kind, t = v * s.tall[j]; A[p + i][h] += t; A[h][p + i] += t; A[c + i][h] += t; A[h][c + i] += t; A[h][h] += s.tall[i] * t; b[h] += s.tall[i] * v * r; } });
      for (const [k, like, give] of [[0, 0.035, 0.012], [1, 0.015, 0.015]]) { A[H + k][H + k] += 1 / give ** 2; b[H + k] += like / give ** 2; }
      for (let k = 0; k < 3; k++) { A[3 * P + k][3 * P + k] += 1e6; for (let c = 1; c < times.length; c++) { const v = 1 / (0.003 + 0.012 * (at[c] - at[c - 1])) ** 2, i = 3 * (P + c) + k, j = i - 3; A[i][i] += v; A[j][j] += v; A[i][j] -= v; A[j][i] -= v; } }
      factor(A); L = A; x = back(L, b) as Float64Array<ArrayBuffer>;
      let sum = 0;
      seen.forEach((s, m) => { const r = [0, 1, 2].map((k) => s.w[k] - x0[s.p][k] - x[3 * s.p + k] - x[3 * (P + s.c) + k] - x[H + s.kind] * s.tall[k]); let q = 0; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) q += r[i] * s.W[i][j] * r[j]; trust[m] = 1 / (1 + q / 9); sum += Math.min(q, 9); });
      misfit = Math.max(1, sum / Math.max(1, 3 * (seen.length - P)));
    }
    const spot = ids.map((_, i) => [0, 1, 2].map((k) => x0[i][k] + x[3 * i + k]) as V);
    const sure = (i: number, j: number) => { const u = gap(spot[i], spot[j]) || 1, b = new Float64Array(n); for (let k = 0; k < 3; k++) { const v = (spot[i][k] - spot[j][k]) / u; b[3 * i + k] = v; b[3 * j + k] = -v; } const y = back(L, b); let q = 0; for (let k = 0; k < n; k++) q += b[k] * y[k]; return Math.sqrt(q * misfit); };
    const between = (a: string, b: string) => { const i = ids.indexOf(a), j = ids.indexOf(b); if (i < 0 || j < 0 || i === j) return null; const m = gap(spot[i], spot[j]); return { metres: m, sureCm: Math.max(1, 100 * Math.hypot(sure(i, j), 0.01 * m)) }; };
    const pods = new Map(ids.map((id, i) => { const o = ids.map((_, j) => j).filter((j) => j !== i); return [id, { x: spot[i][0], y: spot[i][1], z: spot[i][2], sureCm: Math.max(1, Math.round(100 * (o.length ? median(o.map((j) => sure(i, j))) / Math.SQRT2 : 0.06))) }] as const; }));
    return { pods, between };
  }
}
