import type { Biome } from '../world/Chunk.ts';

export class Soundscape {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private muted = false;
  private started = false;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private lastEnvironmentUpdate = 0;

  async unlock(): Promise<void> {
    this.ensureContext();
    if (!this.context) return;
    if (this.context.state === 'suspended') await this.context.resume();
    if (!this.started) {
      this.started = true;
      this.startWind();
    }
  }

  toggleMuted(): boolean {
    this.muted = !this.muted;
    if (this.context && this.master) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.34, this.context.currentTime, 0.03);
    }
    return this.muted;
  }

  playPulse(): void {
    this.tone(118, 460, 0.52, 0.12, 'sine');
    this.tone(236, 690, 0.38, 0.055, 'triangle', 0.06);
  }

  playCollect(index: number): void {
    const root = 330 * Math.pow(2, (index % 7) / 12);
    [1, 1.25, 1.5, 2].forEach((ratio, note) => {
      this.tone(root * ratio, root * ratio * 1.02, 0.48, 0.12, 'sine', note * 0.075);
    });
  }

  playJump(): void {
    this.tone(140, 230, 0.16, 0.045, 'triangle');
  }

  playLand(impact: number): void {
    this.tone(92, 48, 0.13, Math.min(0.055, impact * 0.003), 'sine');
  }

  playStep(sprinting: boolean): void {
    this.tone(sprinting ? 72 : 64, 48, 0.045, sprinting ? 0.022 : 0.015, 'triangle');
  }

  playWindStep(): void {
    this.tone(96, 720, 0.24, 0.09, 'sine');
    this.tone(320, 110, 0.3, 0.04, 'triangle', 0.03);
  }

  playUnlock(note: number): void {
    const root = 220 * Math.pow(2, note / 12);
    this.tone(root, root * 2, 0.5, 0.08, 'sine');
    this.tone(root * 1.5, root * 2.5, 0.7, 0.055, 'triangle', 0.08);
  }

  playFinale(): void {
    const notes = [0, 4, 7, 11, 14, 19, 24];
    notes.forEach((semitone, index) => {
      const frequency = 196 * Math.pow(2, semitone / 12);
      this.tone(frequency, frequency * 1.015, 1.8, 0.1, 'sine', index * 0.18);
    });
    this.tone(98, 392, 3.2, 0.08, 'triangle', 0.25);
  }

  updateEnvironment(biome: Biome, speed: number, chorusRestored: boolean): void {
    if (!this.context || !this.windFilter || !this.windGain) return;
    const now = this.context.currentTime;
    if (now - this.lastEnvironmentUpdate < 0.12) return;
    this.lastEnvironmentUpdate = now;
    const frequencies: Record<Biome, number> = {
      tideline: 760,
      meadow: 610,
      grove: 430,
      highlands: 900,
      aether: 1120
    };
    const targetFrequency = frequencies[biome] + Math.min(speed, 18) * 22;
    const targetGain = 0.055 + Math.min(speed / 18, 1) * 0.035 + (chorusRestored ? 0.025 : 0);
    this.windFilter.frequency.setTargetAtTime(targetFrequency, now, 0.4);
    this.windGain.gain.setTargetAtTime(targetGain, now, 0.5);
  }

  private ensureContext(): void {
    if (this.context) return;
    const AudioContextConstructor =
      window.AudioContext ??
      (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextConstructor) return;
    this.context = new AudioContextConstructor();
    this.master = this.context.createGain();
    this.master.gain.value = this.muted ? 0 : 0.34;
    this.master.connect(this.context.destination);
  }

  private tone(
    startFrequency: number,
    endFrequency: number,
    duration: number,
    volume: number,
    type: OscillatorType,
    delay = 0
  ): void {
    if (!this.context || !this.master || this.muted) return;
    const start = this.context.currentTime + delay;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(startFrequency, start);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, endFrequency), start + duration);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + Math.min(0.025, duration / 3));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    oscillator.connect(gain).connect(this.master);
    oscillator.start(start);
    oscillator.stop(start + duration + 0.02);
  }

  private startWind(): void {
    if (!this.context || !this.master) return;
    const length = this.context.sampleRate * 3;
    const buffer = this.context.createBuffer(1, length, this.context.sampleRate);
    const channel = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      last = last * 0.985 + white * 0.015;
      channel[i] = last;
    }
    const source = this.context.createBufferSource();
    const filter = this.context.createBiquadFilter();
    const gain = this.context.createGain();
    source.buffer = buffer;
    source.loop = true;
    filter.type = 'lowpass';
    filter.frequency.value = 620;
    gain.gain.value = 0.055;
    this.windFilter = filter;
    this.windGain = gain;
    source.connect(filter).connect(gain).connect(this.master);
    source.start();
  }
}
