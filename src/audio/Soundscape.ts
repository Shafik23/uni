export class Soundscape {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private muted = false;
  private started = false;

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
    gain.gain.value = 0.07;
    source.connect(filter).connect(gain).connect(this.master);
    source.start();
  }
}
