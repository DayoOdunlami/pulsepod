/**
 * Zero-dependency Web Audio cue synthesizer + optional SpeechSynthesis colour callouts.
 */
class AudioCueEngine {
  private ctx: AudioContext | null = null;
  /** Silences everything at once, even in the middle of a run. */
  quiet = false;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private tone(
    freq: number,
    durationMs: number,
    type: OscillatorType = 'sine',
    gainPeak = 0.14,
    delayMs = 0
  ): void {
    if (this.quiet) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delayMs / 1000;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationMs / 1000);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationMs / 1000 + 0.02);
  }

  countdownTick(enabled: boolean): void {
    if (!enabled) return;
    this.tone(520, 90, 'triangle', 0.13);
  }

  goSignal(enabled: boolean): void {
    if (!enabled) return;
    this.tone(880, 180, 'triangle', 0.18);
  }

  /**
   * The bleep test's beep. The other sounds fade as soon as they start, which is a click from ten metres away, so this one
   * holds at full strength. One for each beep, three for a new level, and one long low one when it is over.
   */
  bleep(enabled: boolean, kind: 'beep' | 'level' | 'over'): void {
    if (!enabled || this.quiet) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const [freq, ms, times] = kind === 'beep' ? [1000, 380, 1] : kind === 'level' ? [1200, 200, 3] : [600, 1100, 1];
    for (let i = 0; i < times; i++) {
      const from = ctx.currentTime + 0.01 + (i * (ms + 90)) / 1000, to = from + ms / 1000, osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.type = 'square'; osc.frequency.setValueAtTime(freq, from);
      gain.gain.setValueAtTime(0, from); gain.gain.linearRampToValueAtTime(0.7, from + 0.008); gain.gain.setValueAtTime(0.7, to - 0.02); gain.gain.linearRampToValueAtTime(0, to);
      osc.connect(gain); gain.connect(ctx.destination); osc.start(from); osc.stop(to + 0.01);
    }
  }

  arm(enabled: boolean): void {
    if (!enabled) return;
    this.tone(440, 80, 'sine', 0.11);
    this.tone(660, 120, 'sine', 0.11, 70);
  }

  hit(enabled: boolean, streak = 1): void {
    if (!enabled) return;
    // Gentle upward musical step on streaks (capped at +6 semitones so it stays crisp, never shrill)
    const steps = Math.min(6, Math.floor(Math.max(0, streak - 1) / 3));
    const ratio = Math.pow(2, steps / 12);
    this.tone(Math.round(740 * ratio), 65, 'sine', 0.12);
    this.tone(Math.round(1040 * ratio), 80, 'sine', 0.1, 42);
  }

  error(enabled: boolean): void {
    if (!enabled) return;
    this.tone(190, 180, 'sawtooth', 0.12);
  }

  roundEnd(enabled: boolean): void {
    if (!enabled) return;
    this.tone(660, 130, 'triangle', 0.15);
    this.tone(440, 180, 'triangle', 0.14, 140);
  }

  finish(enabled: boolean): void {
    if (!enabled) return;
    this.tone(587, 110, 'triangle', 0.14, 0);
    this.tone(784, 110, 'triangle', 0.14, 110);
    this.tone(1046, 240, 'triangle', 0.16, 220);
  }

  sonarPing(enabled: boolean, proximityPct: number): void {
    if (!enabled) return;
    const clamped = Math.max(0, Math.min(100, proximityPct));
    const freq = Math.round(330 + (clamped / 100) * 620);
    const dur = Math.round(110 - (clamped / 100) * 45);
    this.tone(freq, dur, 'sine', 0.12);
  }

  speak(text: string, enabled: boolean): void {
    if (!enabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.rate = 1.15;
      utter.pitch = 1.0;
      window.speechSynthesis.speak(utter);
    } catch {
      // Ignore speech synthesis errors
    }
  }
}

export const audioCues = new AudioCueEngine();
