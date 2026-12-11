import type { WeaponAudioProfile } from '../shared/weapons';

/**
 * Zero-dependency Web Audio API synthesizer for all 20 firearms, melee slashes,
 * mechanical reload foley, plane jump/chute, loot pickup, healing, and footsteps.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private reloadTimers: number[] = [];

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      // Pre-build 1.2s white noise buffer reused across all gunshots and foley
      const sampleRate = this.ctx.sampleRate;
      const len = Math.floor(sampleRate * 1.2);
      const buf = this.ctx.createBuffer(1, len, sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public playWeaponShot(profile: WeaponAudioProfile, distance = 0): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    const maxHear = profile.suppressed ? 42 : 110;
    const atten = distance <= 1 ? 1 : Math.max(0, 1 - distance / maxHear) ** 1.65;
    if (atten < 0.025) return;

    const now = ctx.currentTime;
    const pitchJitter = 0.94 + Math.random() * 0.12;
    const distScale = distance > 14 ? 0.72 : 1;

    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = profile.suppressed ? 'highpass' : 'bandpass';
    bp.frequency.setValueAtTime(profile.crackFreq * distScale * pitchJitter, now);
    bp.frequency.exponentialRampToValueAtTime(Math.max(180, profile.crackFreq * 0.24), now + profile.decay);
    bp.Q.value = profile.suppressed ? 0.6 : 0.85;

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(profile.noiseGain * atten, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + profile.decay + (distance > 15 ? 0.08 : 0.02));

    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + profile.decay + 0.12);

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(profile.punchFreq * pitchJitter, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(32, profile.punchFreq * 0.26), now + Math.min(0.18, profile.decay * 0.6));

    const oGain = ctx.createGain();
    oGain.gain.setValueAtTime(profile.punchGain * atten, now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + Math.min(0.2, profile.decay * 0.68));

    osc.connect(oGain);
    oGain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + Math.min(0.22, profile.decay * 0.72));

    if (distance <= 2 && !profile.suppressed) {
      const echo = ctx.createBufferSource();
      echo.buffer = this.noiseBuffer;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 720;
      const eGain = ctx.createGain();
      eGain.gain.setValueAtTime(0.0001, now + 0.075);
      eGain.gain.linearRampToValueAtTime(Math.min(0.12, profile.noiseGain * 0.2), now + 0.095);
      eGain.gain.exponentialRampToValueAtTime(0.001, now + 0.28 + profile.decay * 0.5);
      echo.connect(lp);
      lp.connect(eGain);
      eGain.connect(ctx.destination);
      echo.start(now + 0.075);
      echo.stop(now + 0.32 + profile.decay * 0.5);
    }
  }

  public playRifleShot(distance = 0): void {
    this.playWeaponShot(
      { crackFreq: 1550, decay: 0.16, punchFreq: 195, punchGain: 0.32, noiseGain: 0.36 },
      distance,
    );
  }

  public playMeleeSwing(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1400, now);
    bp.frequency.exponentialRampToValueAtTime(420, now + 0.14);
    bp.Q.value = 1.4;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.22, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    src.connect(bp);
    bp.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.18);
  }

  public playDryFire(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1150, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.025);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.035);
  }

  private playClick(freq: number, dur: number, vol: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.45, now + dur);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.01);
  }

  public playReloadSequence(durationSec = 1.85): void {
    this.cancelReload();
    const s = Math.max(0.55, durationSec / 1.85);
    this.playClick(620, 0.055, 0.11);
    this.reloadTimers.push(
      window.setTimeout(() => this.playClick(340, 0.08, 0.09), Math.round(260 * s)),
      window.setTimeout(() => this.playClick(260, 0.09, 0.16), Math.round(1180 * s)),
      window.setTimeout(() => this.playClick(920, 0.055, 0.11), Math.round(1480 * s)),
      window.setTimeout(() => this.playClick(760, 0.065, 0.14), Math.round(1620 * s)),
    );
  }

  public cancelReload(): void {
    for (const id of this.reloadTimers) clearTimeout(id);
    this.reloadTimers = [];
  }

  public playHitmarker(headshot: boolean, killed: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = headshot ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(headshot ? 1980 : 1240, now);
    osc.frequency.exponentialRampToValueAtTime(headshot ? 1420 : 680, now + 0.055);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(headshot ? 0.2 : 0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.065);

    if (killed) {
      const kOsc = ctx.createOscillator();
      kOsc.type = 'sine';
      kOsc.frequency.setValueAtTime(520, now + 0.03);
      kOsc.frequency.exponentialRampToValueAtTime(880, now + 0.13);
      const kGain = ctx.createGain();
      kGain.gain.setValueAtTime(0.16, now + 0.03);
      kGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      kOsc.connect(kGain);
      kGain.connect(ctx.destination);
      kOsc.start(now + 0.03);
      kOsc.stop(now + 0.16);
    }
  }

  public playTakeDamage(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 280;
    osc.frequency.setValueAtTime(135, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.14);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(lp);
    lp.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  public playFootstep(sprint: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = (sprint ? 420 : 310) + Math.random() * 90;
    bp.Q.value = 1.6;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(sprint ? 0.065 : 0.038, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    src.connect(bp);
    bp.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.07);
  }

  public playSlide(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(920, now);
    bp.frequency.exponentialRampToValueAtTime(290, now + 0.56);
    bp.Q.value = 1.1;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.2, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
    src.connect(bp);
    bp.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.6);
  }

  public playBuildPlace(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(92, now + 0.085);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);
    this.playClick(680, 0.04, 0.09);
  }

  public playBuildHit(distance = 0): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const atten = distance <= 2 ? 1 : Math.max(0, 1 - distance / 70) ** 1.5;
    if (atten < 0.04) return;
    this.playClick(380 + Math.random() * 90, 0.045, 0.12 * atten);
  }

  public playBuildBreak(distance = 0): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const atten = distance <= 2 ? 1 : Math.max(0, 1 - distance / 85) ** 1.5;
    if (atten < 0.04) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1100, now);
    lp.frequency.exponentialRampToValueAtTime(220, now + 0.24);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.28 * atten, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    src.connect(lp);
    lp.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.28);
  }

  public playLootPickup(isMedkit = false): void {
    this.playClick(isMedkit ? 540 : 480, 0.055, 0.13);
    window.setTimeout(() => this.playClick(isMedkit ? 860 : 740, 0.065, 0.13), 55);
  }

  public playHealComplete(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523, 659, 784].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.06);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.14, now + i * 0.06);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.06 + 0.22);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now + i * 0.06);
      osc.stop(now + i * 0.06 + 0.24);
    });
  }

  public playPlaneJump(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = ctx.createBiquadFilter();
    lp.type = 'bandpass';
    lp.frequency.setValueAtTime(360, now);
    lp.frequency.exponentialRampToValueAtTime(1100, now + 0.35);
    lp.frequency.exponentialRampToValueAtTime(420, now + 0.9);
    lp.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.24, now + 0.12);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
    src.connect(lp);
    lp.connect(g);
    g.connect(ctx.destination);
    src.start(now);
    src.stop(now + 1.0);
  }

  public playChuteOpen(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1400, now);
    lp.frequency.exponentialRampToValueAtTime(240, now + 0.42);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    src.connect(lp);
    lp.connect(g);
    g.connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.48);
  }

  public playLandImpact(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(135, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.16);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  public playCountdownTick(urgent: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(urgent ? 880 : 540, now);
    osc.frequency.exponentialRampToValueAtTime(urgent ? 1040 : 480, now + 0.08);
    const g = ctx.createGain();
    g.gain.setValueAtTime(urgent ? 0.16 : 0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  public playVictoryFanfare(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const start = now + i * 0.11;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(0.18, start + 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, start + (i === notes.length - 1 ? 0.95 : 0.34));
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + (i === notes.length - 1 ? 0.98 : 0.36));
    });
  }

  public dispose(): void {
    this.cancelReload();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
