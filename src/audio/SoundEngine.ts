import type { ChessColor } from '../chess/types';

const MASTER_GAIN = 0.78;
const MUTE_RAMP_SECONDS = 0.05;
const AMBIENT_GAIN = 0.018;

type AudioContextCtor = typeof AudioContext;

function resolveAudioContextCtor(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private ambientSource: AudioBufferSourceNode | null = null;
  private ambientFilter: BiquadFilterNode | null = null;
  private ambientLfo: OscillatorNode | null = null;
  private ambientLfoGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;

  private muted = false;
  private ambientEnabled = true;
  private unlocked = false;
  private disposed = false;

  /**
   * Lazily creates and resumes the Web Audio context on the first user gesture.
   * Safe in headless / autoplay-restricted environments (never throws or rejects).
   */
  public unlock(): void {
    if (this.disposed) return;

    if (!this.ctx) {
      const Ctor = resolveAudioContextCtor();
      if (!Ctor) return;

      try {
        const ctx = new Ctor();
        const compressor = ctx.createDynamicsCompressor();
        compressor.threshold.value = -10;
        compressor.knee.value = 18;
        compressor.ratio.value = 4;
        compressor.attack.value = 0.004;
        compressor.release.value = 0.14;

        const masterGain = ctx.createGain();
        masterGain.gain.value = this.muted ? 0 : MASTER_GAIN;

        masterGain.connect(compressor);
        compressor.connect(ctx.destination);

        this.ctx = ctx;
        this.compressor = compressor;
        this.masterGain = masterGain;
        this.noiseBuffer = this.createNoiseBuffer(ctx, 2.0);
        this.initAmbientBed(ctx, masterGain);
      } catch {
        return;
      }
    }

    this.unlocked = true;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    this.syncAmbientGain();
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (!this.ctx || !this.masterGain || this.disposed) return;

    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, now);
    this.masterGain.gain.linearRampToValueAtTime(
      muted ? 0 : MASTER_GAIN,
      now + MUTE_RAMP_SECONDS,
    );
    this.syncAmbientGain();
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setAmbientEnabled(enabled: boolean): void {
    this.ambientEnabled = enabled;
    this.syncAmbientGain();
  }

  public isAmbientEnabled(): boolean {
    return this.ambientEnabled;
  }

  public playSelect(): void {
    const ready = this.ensureReady();
    if (!ready) return;
    const { ctx, out, now } = ready;

    // Crisp carved-stone click
    this.triggerNoiseBurst(ctx, out, {
      start: now,
      duration: 0.024,
      filterType: 'bandpass',
      freqStart: 2450,
      freqEnd: 1700,
      q: 2.2,
      gain: 0.16,
    });

    // Subtle high harmonic tick (~1320 Hz, 45ms)
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1320, now);
    osc.frequency.exponentialRampToValueAtTime(1180, now + 0.045);

    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.11, now + 0.004);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.048);

    osc.connect(env);
    env.connect(out);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  public playMove(isKnight = false): void {
    const ready = this.ensureReady();
    if (!ready) return;
    const { ctx, out, now } = ready;

    if (isKnight) {
      // Clean double-step arc landing for Knight
      this.triggerStoneSlide(ctx, out, now, 0.11, 0.075, 760, 540);
      this.triggerWeightedThud(ctx, out, now + 0.065, 118, 56, 0.14);
      this.triggerWeightedThud(ctx, out, now + 0.165, 92, 42, 0.26);
    } else {
      // Smooth 180ms bandpass stone slide + dry weighted low-end landing thud
      this.triggerStoneSlide(ctx, out, now, 0.18, 0.12, 620, 410);
      this.triggerWeightedThud(ctx, out, now + 0.135, 92, 44, 0.25);
    }
  }

  public playCapture(attackerColor: ChessColor): void {
    const ready = this.ensureReady();
    if (!ready) return;
    const { ctx, out, now } = ready;

    // 1. Sharp metallic / kinetic strike transient + sub-impact punch
    this.triggerNoiseBurst(ctx, out, {
      start: now,
      duration: 0.045,
      filterType: 'bandpass',
      freqStart: 2900,
      freqEnd: 1400,
      q: 1.6,
      gain: 0.34,
    });
    this.triggerWeightedThud(ctx, out, now, 138, 40, 0.34);

    // 2. Staggered multi-burst stone-shatter crackle (4 bursts + 4 mineral clinks)
    const crackleOffsets = [0.018, 0.058, 0.115, 0.185];
    const crackleFreqs = [2150, 2780, 1820, 3150];
    const crackleGains = [0.22, 0.17, 0.13, 0.085];

    for (let i = 0; i < crackleOffsets.length; i++) {
      this.triggerNoiseBurst(ctx, out, {
        start: now + crackleOffsets[i],
        duration: 0.04 + i * 0.008,
        filterType: 'bandpass',
        freqStart: crackleFreqs[i],
        freqEnd: crackleFreqs[i] * 0.72,
        q: 2.8,
        gain: crackleGains[i],
      });
    }

    const clinkOffsets = [0.022, 0.068, 0.13, 0.21];
    const clinkFreqs = [1940, 2680, 3420, 4080];
    for (let i = 0; i < clinkOffsets.length; i++) {
      const start = now + clinkOffsets[i];
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(clinkFreqs[i], start);
      osc.frequency.exponentialRampToValueAtTime(clinkFreqs[i] * 0.94, start + 0.09);

      const peak = 0.075 * (1 - i * 0.16);
      env.gain.setValueAtTime(0.0001, start);
      env.gain.linearRampToValueAtTime(peak, start + 0.003);
      env.gain.exponentialRampToValueAtTime(0.0001, start + 0.095);

      osc.connect(env);
      env.connect(out);
      osc.start(start);
      osc.stop(start + 0.105);
    }

    // 3. Subtle team harmonic tail
    if (attackerColor === 'w') {
      // Warm golden fifth (A4 + E5)
      this.triggerBellTone(ctx, out, now + 0.02, 440, 0.48, 0.085, 'triangle');
      this.triggerBellTone(ctx, out, now + 0.035, 659.25, 0.52, 0.06, 'sine');
    } else {
      // Icy crystalline FM shimmer for Symbiote Black
      const start = now + 0.015;
      const carrier = ctx.createOscillator();
      const modulator = ctx.createOscillator();
      const modGain = ctx.createGain();
      const env = ctx.createGain();

      carrier.type = 'sine';
      carrier.frequency.setValueAtTime(740, start);
      carrier.frequency.exponentialRampToValueAtTime(718, start + 0.52);

      modulator.type = 'sine';
      modulator.frequency.setValueAtTime(1110, start);
      modGain.gain.setValueAtTime(240, start);
      modGain.gain.exponentialRampToValueAtTime(12, start + 0.48);

      env.gain.setValueAtTime(0.0001, start);
      env.gain.linearRampToValueAtTime(0.085, start + 0.014);
      env.gain.exponentialRampToValueAtTime(0.0001, start + 0.52);

      modulator.connect(modGain);
      modGain.connect(carrier.frequency);
      carrier.connect(env);
      env.connect(out);

      modulator.start(start);
      carrier.start(start);
      modulator.stop(start + 0.55);
      carrier.stop(start + 0.55);
    }
  }

  public playCastle(): void {
    const ready = this.ensureReady();
    if (!ready) return;
    const { ctx, out, now } = ready;

    // Dual heavy stone slides + staggered regal double-thud
    this.triggerStoneSlide(ctx, out, now, 0.22, 0.14, 520, 320);
    this.triggerWeightedThud(ctx, out, now + 0.15, 88, 40, 0.27);

    this.triggerStoneSlide(ctx, out, now + 0.13, 0.18, 0.12, 480, 300);
    this.triggerWeightedThud(ctx, out, now + 0.29, 74, 36, 0.29);
  }

  public playPromotion(): void {
    const ready = this.ensureReady();
    if (!ready) return;
    const { ctx, out, now } = ready;

    // Luminous ascending major-triad crystalline arpeggio: C5 -> E5 -> G5 -> C6
    const notes = [523.25, 659.25, 783.99, 1046.5];
    for (let i = 0; i < notes.length; i++) {
      const start = now + i * 0.075;
      const dur = i === notes.length - 1 ? 0.72 : 0.42;
      this.triggerBellTone(ctx, out, start, notes[i], dur, 0.11, 'sine');
      this.triggerBellTone(ctx, out, start + 0.004, notes[i] * 2, dur * 0.55, 0.032, 'triangle');
    }
  }

  public playCheck(): void {
    const ready = this.ensureReady();
    if (!ready) return;
    const { ctx, out, now } = ready;

    // Tense cathedral bronze bell / minor-second warning resonance (E4 + F4 + bronze overtone)
    this.triggerBellTone(ctx, out, now, 329.63, 0.78, 0.12, 'triangle');
    this.triggerBellTone(ctx, out, now + 0.008, 349.23, 0.74, 0.105, 'sine');
    this.triggerBellTone(ctx, out, now, 915.0, 0.42, 0.045, 'sine');
    this.triggerNoiseBurst(ctx, out, {
      start: now,
      duration: 0.028,
      filterType: 'bandpass',
      freqStart: 2200,
      freqEnd: 1600,
      q: 3.5,
      gain: 0.1,
    });
  }

  public playGameOver(outcome: 'win' | 'loss' | 'draw'): void {
    const ready = this.ensureReady();
    if (!ready) return;
    const { ctx, out, now } = ready;

    if (outcome === 'win') {
      // Open Cmaj9 cathedral shimmer
      const freqs = [130.81, 196.0, 246.94, 293.66, 329.63, 392.0];
      for (let i = 0; i < freqs.length; i++) {
        this.triggerCathedralChordVoice(
          ctx,
          out,
          now + i * 0.055,
          freqs[i],
          2.2,
          i === 0 ? 0.11 : 0.072,
          i % 2 === 0 ? 'triangle' : 'sine',
        );
      }
    } else if (outcome === 'loss') {
      // Solemn C-minor cathedral toll
      const freqs = [65.41, 130.81, 155.56, 196.0, 261.63];
      for (let i = 0; i < freqs.length; i++) {
        this.triggerCathedralChordVoice(
          ctx,
          out,
          now + i * 0.04,
          freqs[i],
          2.4,
          i === 0 ? 0.13 : 0.075,
          i < 2 ? 'triangle' : 'sine',
        );
      }
    } else {
      // Suspended C-G fifth decay for draw
      const freqs = [130.81, 196.0, 293.66];
      for (let i = 0; i < freqs.length; i++) {
        this.triggerCathedralChordVoice(
          ctx,
          out,
          now + i * 0.05,
          freqs[i],
          1.65,
          0.085,
          'sine',
        );
      }
    }
  }

  public playCelebration(): void {
    const ready = this.ensureReady();
    if (!ready) return;
    const { ctx, out, now } = ready;

    // Warm, short ascending bell chime: G4 -> B4 -> D5 -> G5 (~0.48s total)
    const notes = [392.0, 493.88, 587.33, 783.99];
    for (let i = 0; i < notes.length; i++) {
      const start = now + i * 0.065;
      const isFinal = i === notes.length - 1;
      const duration = isFinal ? 0.285 : 0.24;
      const fundamentalGain = isFinal ? 0.085 : 0.072;
      this.triggerBellTone(ctx, out, start, notes[i], duration, fundamentalGain, 'triangle');
      this.triggerBellTone(
        ctx,
        out,
        start + 0.004,
        notes[i] * 2,
        duration * 0.55,
        0.022,
        'sine',
      );
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    try {
      this.ambientSource?.stop();
    } catch {
      // Ignore if already stopped
    }
    try {
      this.ambientLfo?.stop();
    } catch {
      // Ignore if already stopped
    }

    this.ambientSource?.disconnect();
    this.ambientFilter?.disconnect();
    this.ambientLfo?.disconnect();
    this.ambientLfoGain?.disconnect();
    this.ambientGain?.disconnect();
    this.masterGain?.disconnect();
    this.compressor?.disconnect();

    this.ambientSource = null;
    this.ambientFilter = null;
    this.ambientLfo = null;
    this.ambientLfoGain = null;
    this.ambientGain = null;
    this.masterGain = null;
    this.compressor = null;
    this.noiseBuffer = null;

    if (this.ctx) {
      const ctxToClose = this.ctx;
      this.ctx = null;
      void ctxToClose.close().catch(() => {});
    }
  }

  private ensureReady(): { ctx: AudioContext; out: GainNode; now: number } | null {
    if (this.disposed || this.muted || !this.unlocked || !this.ctx || !this.masterGain) {
      return null;
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return { ctx: this.ctx, out: this.masterGain, now: this.ctx.currentTime };
  }

  private createNoiseBuffer(ctx: AudioContext, durationSeconds: number): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * durationSeconds));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private initAmbientBed(ctx: AudioContext, masterGain: GainNode): void {
    if (!this.noiseBuffer) return;

    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    source.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 185;
    filter.Q.value = 0.8;

    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 0.11;

    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 42;

    const ambGain = ctx.createGain();
    ambGain.gain.value = 0;

    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    source.connect(filter);
    filter.connect(ambGain);
    ambGain.connect(masterGain);

    source.start();
    lfo.start();

    this.ambientSource = source;
    this.ambientFilter = filter;
    this.ambientLfo = lfo;
    this.ambientLfoGain = lfoGain;
    this.ambientGain = ambGain;
  }

  private syncAmbientGain(): void {
    if (!this.ctx || !this.ambientGain || this.disposed) return;
    const target = this.unlocked && !this.muted && this.ambientEnabled ? AMBIENT_GAIN : 0;
    const now = this.ctx.currentTime;
    this.ambientGain.gain.cancelScheduledValues(now);
    this.ambientGain.gain.setValueAtTime(this.ambientGain.gain.value, now);
    this.ambientGain.gain.linearRampToValueAtTime(target, now + 0.15);
  }

  private triggerStoneSlide(
    ctx: AudioContext,
    out: GainNode,
    start: number,
    duration: number,
    peakGain: number,
    freqStart: number,
    freqEnd: number,
  ): void {
    if (!this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freqStart, start);
    filter.frequency.exponentialRampToValueAtTime(freqEnd, start + duration);
    filter.Q.value = 1.9;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(peakGain, start + duration * 0.25);
    env.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    src.connect(filter);
    filter.connect(env);
    env.connect(out);
    src.start(start, Math.random() * 1.2);
    src.stop(start + duration + 0.02);
  }

  private triggerWeightedThud(
    ctx: AudioContext,
    out: GainNode,
    start: number,
    freqStart: number,
    freqEnd: number,
    peakGain: number,
  ): void {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freqStart, start);
    osc.frequency.exponentialRampToValueAtTime(freqEnd, start + 0.095);

    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(peakGain, start + 0.005);
    env.gain.exponentialRampToValueAtTime(0.0001, start + 0.13);

    osc.connect(env);
    env.connect(out);
    osc.start(start);
    osc.stop(start + 0.145);

    // Dry stone contact transient
    this.triggerNoiseBurst(ctx, out, {
      start,
      duration: 0.032,
      filterType: 'lowpass',
      freqStart: 560,
      freqEnd: 240,
      q: 0.8,
      gain: peakGain * 0.55,
    });
  }

  private triggerNoiseBurst(
    ctx: AudioContext,
    out: GainNode,
    opts: {
      start: number;
      duration: number;
      filterType: BiquadFilterType;
      freqStart: number;
      freqEnd: number;
      q: number;
      gain: number;
    },
  ): void {
    if (!this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = opts.filterType;
    filter.frequency.setValueAtTime(opts.freqStart, opts.start);
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(40, opts.freqEnd),
      opts.start + opts.duration,
    );
    filter.Q.value = opts.q;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, opts.start);
    env.gain.linearRampToValueAtTime(opts.gain, opts.start + 0.003);
    env.gain.exponentialRampToValueAtTime(0.0001, opts.start + opts.duration);

    src.connect(filter);
    filter.connect(env);
    env.connect(out);

    src.start(opts.start, Math.random() * 1.4);
    src.stop(opts.start + opts.duration + 0.015);
  }

  private triggerBellTone(
    ctx: AudioContext,
    out: GainNode,
    start: number,
    freq: number,
    duration: number,
    peakGain: number,
    type: OscillatorType,
  ): void {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);

    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(peakGain, start + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    osc.connect(env);
    env.connect(out);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  private triggerCathedralChordVoice(
    ctx: AudioContext,
    out: GainNode,
    start: number,
    freq: number,
    duration: number,
    peakGain: number,
    type: OscillatorType,
  ): void {
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(freq * 4.2, start);
    filter.frequency.exponentialRampToValueAtTime(Math.max(180, freq * 1.6), start + duration);

    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(peakGain, start + 0.065);
    env.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    osc.connect(filter);
    filter.connect(env);
    env.connect(out);
    osc.start(start);
    osc.stop(start + duration + 0.04);
  }
}
