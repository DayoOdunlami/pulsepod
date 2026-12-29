/**
 * High-clarity Web Audio synthesizer tailored for Wavelight Bleep & Yo-Yo IR1.
 * Self-contained inside src/bleep-lab/ so it respects Lumo's global sound/mute settings
 * without colliding with other game audio cues.
 */
class WavelightAudio {
  private ctx: AudioContext | null = null;

  private getCtx(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    if (!this.ctx) this.ctx = new Ctor();
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  private burst(
    freq: number,
    durationMs: number,
    type: OscillatorType,
    volume: number,
    delayMs = 0
  ): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    const start = ctx.currentTime + 0.008 + delayMs / 1000;
    const end = start + durationMs / 1000;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.008);
    gain.gain.setValueAtTime(volume, Math.max(start + 0.01, end - 0.018));
    gain.gain.linearRampToValueAtTime(0.0001, end);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(end + 0.015);
  }

  /** Authentic cutting Léger shuttle beep (dual-harmonic so it carries in gyms and outdoors). */
  shuttleBeep(enabled: boolean): void {
    if (!enabled) return;
    this.burst(1046.5, 340, 'square', 0.52, 0);
    this.burst(2093, 340, 'triangle', 0.22, 0);
  }

  /** Ascending triple chime marking a new level. */
  levelUp(enabled: boolean): void {
    if (!enabled) return;
    this.burst(988, 150, 'square', 0.5, 0);
    this.burst(1175, 150, 'square', 0.52, 195);
    this.burst(1568, 260, 'square', 0.58, 390);
  }

  /** Subtle pre-beep warning tick 1.2s before deadline. */
  preBeep(enabled: boolean): void {
    if (!enabled) return;
    this.burst(660, 75, 'triangle', 0.24, 0);
  }

  /** Crisp pod tap confirmation. */
  tapConfirm(enabled: boolean): void {
    if (!enabled) return;
    this.burst(880, 55, 'sine', 0.22, 0);
    this.burst(1320, 70, 'sine', 0.2, 40);
  }

  /** Yo-Yo IR1 active recovery start chime (calm descending interval). */
  recoveryStart(enabled: boolean): void {
    if (!enabled) return;
    this.burst(784, 160, 'sine', 0.3, 0);
    this.burst(523, 240, 'sine', 0.28, 170);
  }

  /** Countdown tick (3, 2, 1). */
  countdown(enabled: boolean, final = false): void {
    if (!enabled) return;
    this.burst(final ? 1046.5 : 587, final ? 260 : 110, 'triangle', final ? 0.45 : 0.26, 0);
  }

  /** Strike 1 warning buzz. */
  strike(enabled: boolean): void {
    if (!enabled) return;
    this.burst(240, 220, 'sawtooth', 0.32, 0);
    this.burst(195, 220, 'sawtooth', 0.32, 250);
  }

  /** Test finished / elimination tone. */
  finish(enabled: boolean): void {
    if (!enabled) return;
    this.burst(523, 180, 'triangle', 0.36, 0);
    this.burst(392, 220, 'triangle', 0.34, 190);
    this.burst(330, 520, 'square', 0.42, 420);
  }
}

export const wavelightAudio = new WavelightAudio();
