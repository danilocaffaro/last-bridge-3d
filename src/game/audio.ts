import type { WeaponId } from './types';

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;

  private lastShotAt = 0;
  private lastSniperAt = 0;
  private lastHeavyAt = 0;
  private lastCritAt = 0;
  private lastGateTickAt = 0;
  private lastZombieHitAt = 0;
  private lastSoldierLostAt = 0;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 0.6;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private ready(): AudioContext | null {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return null;
    return this.ctx;
  }

  private tone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0
  ): void {
    const ctx = this.ready();
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(30, freqStart), t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), t0 + duration);
    gain.gain.setValueAtTime(volume, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.01);
  }

  private noise(duration: number, filterFreq: number, volume: number): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    const t0 = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(filterFreq, t0);
    filter.frequency.exponentialRampToValueAtTime(120, t0 + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(t0);
    src.stop(t0 + duration + 0.02);
  }

  public playShot(weapon: WeaponId): void {
    const now = performance.now();
    if (now - this.lastShotAt < 65) return;
    this.lastShotAt = now;

    switch (weapon) {
      case 'pistol':
        this.tone(540, 180, 0.055, 'triangle', 0.045);
        break;
      case 'smg':
        this.tone(680, 210, 0.04, 'square', 0.028);
        break;
      case 'shotgun':
        this.noise(0.11, 1400, 0.08);
        this.tone(240, 75, 0.09, 'sawtooth', 0.045);
        break;
      case 'auto_shotgun':
        this.noise(0.095, 1650, 0.085);
        this.tone(280, 82, 0.075, 'sawtooth', 0.048);
        break;
      case 'saw_shotgun':
        this.noise(0.16, 1150, 0.12);
        this.tone(190, 52, 0.14, 'sawtooth', 0.068);
        break;
      case 'flamethrower':
        this.noise(0.09, 680, 0.065);
        this.tone(140, 95, 0.075, 'sawtooth', 0.022);
        break;
      case 'napalm':
        this.noise(0.16, 520, 0.095);
        this.tone(110, 62, 0.14, 'sawtooth', 0.042);
        break;
      case 'laser':
        this.tone(1180, 320, 0.085, 'sawtooth', 0.032);
        break;
      case 'sniper':
        this.noise(0.15, 2500, 0.11);
        this.tone(1420, 165, 0.18, 'sawtooth', 0.065);
        this.tone(330, 68, 0.22, 'triangle', 0.08);
        break;
      case 'burst_sniper':
        this.noise(0.085, 2200, 0.07);
        this.tone(980, 210, 0.08, 'sawtooth', 0.045);
        break;
      case 'railgun':
        this.tone(1850, 140, 0.22, 'sawtooth', 0.07);
        this.tone(620, 1280, 0.06, 'sine', 0.05);
        this.noise(0.12, 3200, 0.09);
        break;
      case 'minigun':
        this.tone(620, 190, 0.036, 'square', 0.026);
        this.noise(0.03, 1800, 0.02);
        break;
      case 'grenade':
        // Hollow MGL launcher thump
        this.tone(185, 62, 0.13, 'triangle', 0.09);
        this.noise(0.09, 760, 0.055);
        break;
      case 'mortar':
        // Deep hollow steel tube "THOOMP"
        this.tone(145, 48, 0.22, 'triangle', 0.12);
        this.tone(310, 110, 0.1, 'sine', 0.055);
        this.noise(0.14, 620, 0.08);
        break;
      case 'rocket':
        this.noise(0.16, 950, 0.075);
        this.tone(200, 80, 0.14, 'sawtooth', 0.045);
        break;
      case 'missile':
        this.noise(0.24, 1400, 0.095);
        this.tone(340, 720, 0.09, 'sine', 0.04);
        this.tone(210, 90, 0.18, 'sawtooth', 0.05);
        break;
    }
  }

  public playGateTick(value: number): void {
    const now = performance.now();
    if (now - this.lastGateTickAt < 48) return;
    this.lastGateTickAt = now;

    const clamped = Math.max(-20, Math.min(25, value));
    const freq = 340 + (clamped + 20) * 12;
    this.tone(freq, freq * 1.15, 0.045, 'triangle', 0.045);
  }

  public playGateFlipBlue(): void {
    this.tone(523.25, 659.25, 0.1, 'triangle', 0.09, 0);
    this.tone(659.25, 783.99, 0.11, 'triangle', 0.09, 0.07);
    this.tone(783.99, 1046.5, 0.18, 'triangle', 0.1, 0.14);
  }

  public playGatePass(positive: boolean): void {
    if (positive) {
      this.tone(440, 660, 0.1, 'sine', 0.08, 0);
      this.tone(660, 880, 0.16, 'triangle', 0.09, 0.07);
    } else {
      this.tone(220, 95, 0.22, 'sawtooth', 0.08);
    }
  }

  public playBarrelBreak(): void {
    this.noise(0.16, 1600, 0.11);
    this.tone(320, 640, 0.12, 'triangle', 0.08, 0.03);
    this.tone(540, 920, 0.14, 'triangle', 0.07, 0.09);
  }

  public playExplosion(): void {
    this.noise(0.45, 950, 0.2);
    this.tone(130, 34, 0.38, 'sawtooth', 0.14);
  }

  public playZombieHit(): void {
    const now = performance.now();
    if (now - this.lastZombieHitAt < 70) return;
    this.lastZombieHitAt = now;
    this.tone(190, 95, 0.045, 'square', 0.018);
  }

  public playSoldierLost(): void {
    const now = performance.now();
    if (now - this.lastSoldierLostAt < 90) return;
    this.lastSoldierLostAt = now;
    this.tone(280, 110, 0.12, 'sawtooth', 0.055);
  }

  public playBossAlert(): void {
    this.tone(190, 140, 0.25, 'sawtooth', 0.1, 0);
    this.tone(190, 140, 0.25, 'sawtooth', 0.1, 0.28);
    this.tone(260, 90, 0.4, 'sawtooth', 0.11, 0.56);
  }

  public playBossSlam(): void {
    this.noise(0.32, 650, 0.18);
    this.tone(110, 32, 0.32, 'triangle', 0.15);
  }

  public playVictory(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
      this.tone(n, n * 1.02, 0.22, 'triangle', 0.09, i * 0.1);
    });
  }

  public playDefeat(): void {
    const notes = [330, 293.66, 246.94, 174.61];
    notes.forEach((n, i) => {
      this.tone(n, n * 0.92, 0.26, 'sawtooth', 0.08, i * 0.13);
    });
  }

  public playShieldClang(): void {
    const now = performance.now();
    if (now - this.lastZombieHitAt < 65) return;
    this.lastZombieHitAt = now;
    this.tone(920, 560, 0.055, 'triangle', 0.036);
  }

  public playAirstrike(): void {
    // Dramatic jet roar swooping down + rising alarm ping
    this.noise(1.15, 1650, 0.18);
    this.tone(420, 110, 0.95, 'sawtooth', 0.08);
    this.tone(880, 1320, 0.14, 'triangle', 0.09, 0.02);
  }

  public playComboChime(combo: number): void {
    const pitch = Math.min(1300, 520 + combo * 6);
    this.tone(pitch, pitch * 1.25, 0.12, 'triangle', 0.065);
  }

  public playSniperShot(): void {
    const now = performance.now();
    if (now - this.lastSniperAt < 110) return;
    this.lastSniperAt = now;
    this.noise(0.14, 2400, 0.11);
    this.tone(1480, 180, 0.18, 'sawtooth', 0.065);
    this.tone(360, 72, 0.22, 'triangle', 0.08);
  }

  public playHeavyShot(): void {
    const now = performance.now();
    if (now - this.lastHeavyAt < 110) return;
    this.lastHeavyAt = now;
    this.noise(0.18, 920, 0.1);
    this.tone(175, 58, 0.2, 'sawtooth', 0.075);
  }

  public playCritHit(): void {
    const now = performance.now();
    if (now - this.lastCritAt < 90) return;
    this.lastCritAt = now;
    this.tone(980, 1620, 0.09, 'triangle', 0.055);
  }

  public playUnitRecruit(): void {
    this.tone(440, 620, 0.08, 'triangle', 0.065, 0);
    this.tone(660, 880, 0.12, 'triangle', 0.075, 0.06);
  }
}
