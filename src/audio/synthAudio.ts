import type { PedestalReward, SimulationEvent, WeaponTier } from '../game/types';

export class SynthAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private enabled = true;
  private paused = false;
  private lastShotSoundAt = 0;
  private lastEnemyAttackAt = 0;

  public unlock(): void {
    if (!this.enabled || this.paused) return;
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {
        // Autoplay policy may defer until next gesture
      });
    }
  }

  public playStageTransition(stage: number): void {
    if (!this.enabled || this.paused) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const rootFreq = 320 + ((Math.max(1, stage) - 1) % 8) * 38;
    const notes = [rootFreq, rootFreq * 1.25, rootFreq * 1.5, rootFreq * 2];
    notes.forEach((freq, idx) => {
      if (!ctx || !this.masterGain) return;
      const t = now + idx * 0.08;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.08, t + 0.16);
      gain.gain.setValueAtTime(0.14, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.22);
    });
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.syncGain();
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (!this.ctx) return;
    if (paused) {
      if (this.ctx.state === 'running') {
        void this.ctx.suspend().catch(() => {});
      }
    } else if (this.enabled) {
      void this.ctx.resume().catch(() => {});
    }
    this.syncGain();
  }

  public handleSimulationEvents(events: readonly SimulationEvent[], weaponTier: WeaponTier): void {
    if (!this.enabled || this.paused) return;
    for (const ev of events) {
      switch (ev.type) {
        case 'shoot':
          this.playShot(weaponTier);
          break;
        case 'tile_collect':
          this.playTileChime(ev.value ?? 1);
          break;
        case 'math_gate':
          if ((ev.value ?? 1) >= 0) {
            this.playTileChime(2);
          } else {
            this.playBreak(130, 0.16);
          }
          break;
        case 'barrel_boom':
          this.playSlam();
          break;
        case 'overdrive_start':
          this.playUpgradeFanfare('minitank');
          break;
        case 'gate_break':
          this.playBreak(240, 0.14);
          break;
        case 'safe_break':
          this.playBreak(160, 0.22);
          break;
        case 'pedestal_break':
          this.playUpgradeFanfare(ev.reward ?? 'ak47');
          break;
        case 'enemy_kill':
          this.playPop(ev.value && ev.value >= 400 ? 320 : 520);
          break;
        case 'boss_slam':
          this.playSlam();
          break;
        case 'enemy_attack':
          this.playEnemyAttack();
          break;
        case 'hazard_hit':
          this.playBreak(120, 0.18);
          break;
        case 'victory':
          this.playVictory();
          break;
        case 'gameover':
          this.playGameOver();
          break;
        default:
          break;
      }
    }
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
      this.masterGain = null;
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtor = window.AudioContext;
      if (!AudioCtor) return null;
      try {
        this.ctx = new AudioCtor();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.enabled && !this.paused ? 0.24 : 0;
        this.masterGain.connect(this.ctx.destination);
      } catch {
        return null;
      }
    }
    return this.ctx;
  }

  private syncGain(): void {
    if (this.masterGain && this.ctx) {
      const target = this.enabled && !this.paused ? 0.24 : 0;
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.015);
    }
  }

  private playShot(tier: WeaponTier): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    if (now - this.lastShotSoundAt < 0.065) return;
    this.lastShotSoundAt = now;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = tier === 'rifle' ? 'triangle' : 'sawtooth';
    const startFreq = tier === 'rifle' ? 460 : tier === 'ak47' ? 620 : 760;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.055);

    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  private playEnemyAttack(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    if (now - this.lastEnemyAttackAt < 0.18) return;
    this.lastEnemyAttackAt = now;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.09);

    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  private playTileChime(bonus: number): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    const base = bonus >= 2 ? 780 : 620;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.35, now + 0.09);

    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  private playBreak(freq: number, dur: number): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(70, now + dur);

    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + dur + 0.01);
  }

  private playUpgradeFanfare(reward: PedestalReward): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || ctx.state !== 'running') return;
    const notes = reward === 'minitank' ? [523, 659, 784, 1046] : [440, 554, 659, 880];
    const now = ctx.currentTime;
    notes.forEach((hz, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + idx * 0.055;
      osc.frequency.setValueAtTime(hz, t);
      gain.gain.setValueAtTime(0.26, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(t);
      osc.stop(t + 0.19);
    });
  }

  private playPop(freq: number): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.45, now + 0.07);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.085);
  }

  private playSlam(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.32);
    gain.gain.setValueAtTime(0.45, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.35);
  }

  private playVictory(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || ctx.state !== 'running') return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    const now = ctx.currentTime;
    notes.forEach((hz, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + idx * 0.085;
      osc.frequency.setValueAtTime(hz, t);
      gain.gain.setValueAtTime(0.3, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(t);
      osc.stop(t + 0.36);
    });
  }

  private playGameOver(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || ctx.state !== 'running') return;
    const notes = [330, 277, 220, 165];
    const now = ctx.currentTime;
    notes.forEach((hz, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      const t = now + idx * 0.1;
      osc.frequency.setValueAtTime(hz, t);
      gain.gain.setValueAtTime(0.24, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(t);
      osc.stop(t + 0.25);
    });
  }
}
