/**
 * Zero-dependency Web Audio cue synthesizer + optional SpeechSynthesis colour callouts.
 */
class AudioCueEngine {
  private ctx: AudioContext | null = null;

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

  hit(enabled: boolean): void {
    if (!enabled) return;
    this.tone(740, 70, 'sine', 0.12);
    this.tone(1040, 85, 'sine', 0.1, 45);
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
