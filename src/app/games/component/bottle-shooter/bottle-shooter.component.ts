import { BetHalfDoubleComponent } from '../../shared/bet-half-double/bet-half-double.component';
import { inject,
  Component,
  OnInit,
  AfterViewInit,
  OnDestroy,
  ElementRef,
  ViewChild,
  signal,
  computed,
  effect,
  HostListener,
  NgZone,
  ChangeDetectorRef
} from '@angular/core';
import { GameEngineApiService } from '../../../Services/game-engine-api.service';
import { GameBetLimitsService, BetLimits } from '../../../Services/game-bet-limits.service';
import { GameWalletPanelComponent } from '../../shared/game-wallet-panel/game-wallet-panel.component';
import { GameBackButtonComponent } from '../../shared/game-back-button/game-back-button.component';
import {
  trigger,
  transition,
  style,
  animate,
  keyframes
} from '@angular/animations';
import { NgClass, CommonModule } from '@angular/common';
import { VaultWinService } from '../../../Services/vault-win.service';

// ==========================================
// 1. SOUND ENGINE (Web Audio + Asset Loader + Realistic Glass FX)
// ==========================================
class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted: boolean = false;

  private assetUrls = {
    shatter: 'http://googleusercontent.com/file_content/0',
    shoot: 'http://googleusercontent.com/file_content/1',
  };

  private buffers: Partial<Record<string, AudioBuffer>> = {};
  private loadingPromises: Partial<Record<string, Promise<AudioBuffer | null>>> = {};

  private init() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    
    if (this.ctx) {
      this.preloadAsset('shoot');
      this.preloadAsset('shatter');
    }
  }

  private async preloadAsset(key: 'shoot' | 'shatter'): Promise<AudioBuffer | null> {
    if (this.buffers[key]) return this.buffers[key]!;
    if (this.loadingPromises[key]) return await this.loadingPromises[key]!;

    const promise = (async () => {
      try {
        if (!this.ctx) return null;
        const response = await fetch(this.assetUrls[key]);
        const arrayBuffer = await response.arrayBuffer();
        const audioBuffer = await this.ctx.decodeAudioData(arrayBuffer);
        this.buffers[key] = audioBuffer;
        return audioBuffer;
      } catch (e) {
        console.warn(`Failed to load asset "${key}". Using synthesizer fallback.`);
        return null;
      }
    })();

    this.loadingPromises[key] = promise;
    return await promise;
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  setMute(state: boolean) {
    this.muted = state;
  }

  isMuted() {
    return this.muted;
  }

  async playShoot() {
    if (this.muted) return;
    this.init();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;

    const buffer = await this.preloadAsset('shoot');
    if (buffer) {
      try {
        const source = this.ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(this.ctx.destination);
        source.start(now);
        return;
      } catch (e) {}
    }

    let shaper: WaveShaperNode | null = null;
    let wetGain: GainNode | null = null;
    try {
      const makeDistortionCurve = (amount: number) => {
        const k = amount;
        const n_samples = 2048;
        const curve = new Float32Array(n_samples);
        for (let i = 0; i < n_samples; ++i) {
          const x = (i * 2) / n_samples - 1;
          curve[i] = ((3 + k) * x) / (3 + k * Math.abs(x));
        }
        return curve;
      };
      shaper = this.ctx.createWaveShaper();
      shaper.curve = makeDistortionCurve(18);
      shaper.oversample = '4x';
      wetGain = this.ctx.createGain();
      wetGain.gain.setValueAtTime(1.4, now);
      wetGain.connect(shaper);
      shaper.connect(this.ctx.destination);
    } catch (e) {}

    const dest = wetGain || this.ctx.destination;

    try {
      const clickBufferSize = this.ctx.sampleRate * 0.012;
      const clickBuffer = this.ctx.createBuffer(1, clickBufferSize, this.ctx.sampleRate);
      const clickData = clickBuffer.getChannelData(0);
      for (let i = 0; i < clickBufferSize; i++) clickData[i] = Math.random() * 2 - 1;
      const clickNode = this.ctx.createBufferSource();
      clickNode.buffer = clickBuffer;
      const clickFilter = this.ctx.createBiquadFilter();
      clickFilter.type = 'highpass';
      clickFilter.frequency.setValueAtTime(5000, now);
      const clickGain = this.ctx.createGain();
      clickGain.gain.setValueAtTime(0.4, now);
      clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.01);
      clickNode.connect(clickFilter);
      clickFilter.connect(clickGain);
      clickGain.connect(dest);
      clickNode.start(now);
      clickNode.stop(now + 0.015);
    } catch (e) {}

    try {
      const crackBufferSize = this.ctx.sampleRate * 0.02;
      const crackBuffer = this.ctx.createBuffer(1, crackBufferSize, this.ctx.sampleRate);
      const crackData = crackBuffer.getChannelData(0);
      for (let i = 0; i < crackBufferSize; i++) crackData[i] = Math.random() * 2 - 1;
      const crackNode = this.ctx.createBufferSource();
      crackNode.buffer = crackBuffer;
      const crackFilter = this.ctx.createBiquadFilter();
      crackFilter.type = 'highpass';
      crackFilter.frequency.setValueAtTime(3200, now);
      const crackGain = this.ctx.createGain();
      crackGain.gain.setValueAtTime(1.5, now);
      crackGain.gain.exponentialRampToValueAtTime(0.001, now + 0.018);
      crackNode.connect(crackFilter);
      crackFilter.connect(crackGain);
      crackGain.connect(dest);
      crackNode.start(now);
      crackNode.stop(now + 0.022);
    } catch (e) {}

    try {
      const blastBufferSize = this.ctx.sampleRate * 0.22;
      const blastBuffer = this.ctx.createBuffer(1, blastBufferSize, this.ctx.sampleRate);
      const blastData = blastBuffer.getChannelData(0);
      for (let i = 0; i < blastBufferSize; i++) blastData[i] = Math.random() * 2 - 1;
      const blastNode = this.ctx.createBufferSource();
      blastNode.buffer = blastBuffer;
      const blastFilter = this.ctx.createBiquadFilter();
      blastFilter.type = 'lowpass';
      blastFilter.frequency.setValueAtTime(320, now);
      blastFilter.Q.setValueAtTime(1.5, now);
      const blastGain = this.ctx.createGain();
      blastGain.gain.setValueAtTime(2.2, now);
      blastGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      blastNode.connect(blastFilter);
      blastFilter.connect(blastGain);
      blastGain.connect(dest);
      blastNode.start(now);
      blastNode.stop(now + 0.22);
    } catch (e) {}

    try {
      const thumpOsc = this.ctx.createOscillator();
      const thumpGain = this.ctx.createGain();
      thumpOsc.type = 'triangle';
      thumpOsc.frequency.setValueAtTime(180, now);
      thumpOsc.frequency.exponentialRampToValueAtTime(40, now + 0.055);
      thumpGain.gain.setValueAtTime(2.4, now);
      thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      thumpOsc.connect(thumpGain);
      thumpGain.connect(dest);
      thumpOsc.start(now);
      thumpOsc.stop(now + 0.09);
    } catch (e) {}
  }

  async playShatter() {
    if (this.muted) return;
    this.init();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;

    const buffer = await this.preloadAsset('shatter');
    if (buffer) {
      try {
        const source = this.ctx.createBufferSource();
        source.buffer = buffer;
        const fileGain = this.ctx.createGain();
        fileGain.gain.setValueAtTime(0.85, now);
        source.connect(fileGain);
        fileGain.connect(this.ctx.destination);
        source.start(now);
        return;
      } catch (e) {}
    }

    try {
      const snapOsc = this.ctx.createOscillator();
      const snapGain = this.ctx.createGain();
      snapOsc.type = 'triangle';
      snapOsc.frequency.setValueAtTime(3600, now);
      snapOsc.frequency.exponentialRampToValueAtTime(900, now + 0.025);

      snapGain.gain.setValueAtTime(0.85, now);
      snapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.03);

      snapOsc.connect(snapGain);
      snapGain.connect(this.ctx.destination);
      snapOsc.start(now);
      snapOsc.stop(now + 0.035);
    } catch (e) {}

    const glassResonances = [2850, 4320, 5700, 7100];
    glassResonances.forEach((freq, idx) => {
      try {
        const osc = this.ctx!.createOscillator();
        const gain = this.ctx!.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.7, now + 0.15 + idx * 0.02);

        const vol = 0.18 / (idx + 1);
        gain.gain.setValueAtTime(vol, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18 + idx * 0.04);

        osc.connect(gain);
        gain.connect(this.ctx!.destination);
        osc.start(now);
        osc.stop(now + 0.25);
      } catch (e) {}
    });

    try {
      const bufferSize = this.ctx.sampleRate * 0.22;
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;

      const noise = this.ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(4500, now);
      filter.Q.setValueAtTime(1.8, now);

      const noiseGain = this.ctx.createGain();
      noiseGain.gain.setValueAtTime(0.75, now);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);

      noise.connect(filter);
      filter.connect(noiseGain);
      noiseGain.connect(this.ctx.destination);
      noise.start(now);
      noise.stop(now + 0.22);
    } catch (e) {}

    try {
      for (let i = 0; i < 6; i++) {
        const delay = 0.015 + Math.random() * 0.15;
        const shardTime = now + delay;
        const duration = 0.02 + Math.random() * 0.04;

        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();

        osc.type = 'sine';
        const shardFreq = 3200 + Math.random() * 3800;
        osc.frequency.setValueAtTime(shardFreq, shardTime);

        gain.gain.setValueAtTime(0, now);
        gain.gain.setValueAtTime(0.08, shardTime);
        gain.gain.exponentialRampToValueAtTime(0.0001, shardTime + duration);

        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(shardTime);
        osc.stop(shardTime + duration + 0.01);
      }
    } catch (e) {}
  }

  playCashOut() {
    if (this.muted) return;
    this.init();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const notes = [261.63, 329.63, 392.00, 523.25, 659.25];

    notes.forEach((freq, idx) => {
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.08);

      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(0.1, now + idx * 0.08 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.35);

      osc.connect(gain);
      gain.connect(this.ctx!.destination);

      osc.start(now + idx * 0.08);
      osc.stop(now + idx * 0.08 + 0.4);
    });
  }

  playGameOver() {
    if (this.muted) return;
    this.init();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.linearRampToValueAtTime(80, now + 0.6);

    gain.gain.setValueAtTime(0.2, now);
    gain.gain.linearRampToValueAtTime(0.01, now + 0.6);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(300, now);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);

    osc.start();
    osc.stop(now + 0.6);
  }

  playExplosion() {
    if (this.muted) return;
    this.init();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;

    try {
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate([250, 100, 350, 150, 500]);
      }
    } catch (e) {}

    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(180, now);
    osc.frequency.exponentialRampToValueAtTime(25, now + 1.2);
    
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(280, now);
    filter.frequency.exponentialRampToValueAtTime(30, now + 1.0);

    oscGain.gain.setValueAtTime(0.9, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 1.2);

    osc.connect(filter);
    filter.connect(oscGain);
    oscGain.connect(this.ctx.destination);

    osc.start(now);
    osc.stop(now + 1.25);

    try {
      const crunchOsc = this.ctx.createOscillator();
      const crunchGain = this.ctx.createGain();
      crunchOsc.type = 'square';
      crunchOsc.frequency.setValueAtTime(65, now);
      crunchOsc.frequency.exponentialRampToValueAtTime(15, now + 0.8);

      const crunchFilter = this.ctx.createBiquadFilter();
      crunchFilter.type = 'lowpass';
      crunchFilter.frequency.setValueAtTime(120, now);

      crunchGain.gain.setValueAtTime(0.7, now);
      crunchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.8);

      crunchOsc.connect(crunchFilter);
      crunchFilter.connect(crunchGain);
      crunchGain.connect(this.ctx.destination);

      crunchOsc.start(now);
      crunchOsc.stop(now + 0.85);
    } catch (e) {}

    try {
      const subOsc = this.ctx.createOscillator();
      const subGain = this.ctx.createGain();
      subOsc.type = 'sine';
      subOsc.frequency.setValueAtTime(95, now);
      subOsc.frequency.exponentialRampToValueAtTime(5, now + 1.4);

      subGain.gain.setValueAtTime(1.2, now);
      subGain.gain.exponentialRampToValueAtTime(0.001, now + 1.4);

      subOsc.connect(subGain);
      subGain.connect(this.ctx.destination);

      subOsc.start(now);
      subOsc.stop(now + 1.45);
    } catch (e) {}
  }

  playBet() {
    if (this.muted) return;
    this.init();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(987.77, now);
    osc.frequency.setValueAtTime(1318.51, now + 0.06);

    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

    osc.connect(gain);
    gain.connect(this.ctx.destination);

    osc.start();
    osc.stop(now + 0.15);
  }
}

export const audio = new SoundEngine();

// ==========================================
// 2. TYPES & CONFIGURATIONS
// ==========================================
export type GameState = 'BETTING' | 'PLAYING' | 'GAMEOVER';
export type BetAmount = number;

export interface LeaderboardEntry {
  id: string;
  name: string;
  score: number;
  bet: number;
  winnings: number;
  date: string;
}

export interface BulletConfig {
  isBomb: boolean;
  multiplier: number;
  fired: boolean;
  resultText: string;
}

interface Spark {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
}

interface ShrapnelConfig {
  tx: number;
  ty: number;
  isYellow: boolean;
  isOrange: boolean;
  isRed: boolean;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rotation: number;
  rotSpeed: number;
  alpha: number;
  color: string;
  type?: 'glass' | 'fire' | 'smoke' | 'shockwave';
}

interface LaserShot {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  life: number;
}

interface GameBottle {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  shattered: boolean;
  scale: number;
  rotation: number;
  type?: string;
}

export const BOTTLE_CONFIGS: Record<string, {
  glass: { base: string; mid: string; light: string; accent: string; dark: string };
  capsule: { base: string; accent: string };
  label: { bg: string; text: string; subText: string; name: string; sub: string; year: string; subline: string };
  crest: string;
  sketch: string;
  particles: string[];
}> = {
  CABERNET_ROSE: {
    glass: { base: '#fecdd3', mid: '#ffe4e6', light: '#ffffff', accent: '#e11d48', dark: '#fbcfe8' },
    capsule: { base: '#be123c', accent: '#fb7185' },
    label: { bg: '#fafaf9', text: '#1c1917', subText: '#be123c', name: 'KARLO', sub: 'ROSE', year: '2021', subline: 'CABERNET ROSE' },
    crest: 'shield-k',
    sketch: 'bridge',
    particles: ['#fecdd3', '#ffe4e6', '#be123c', '#fb7185', '#fafaf9']
  },
  SAUVIGNON_BLANC: {
    glass: { base: '#a7f3d0', mid: '#cbd5e1', light: '#f0fdf4', accent: '#10b981', dark: '#34d399' },
    capsule: { base: '#059669', accent: '#6ee7b7' },
    label: { bg: '#fefaf0', text: '#064e3b', subText: '#d97706', name: 'MONT', sub: 'VERT', year: '2020', subline: 'SAUVIGNON BLANC' },
    crest: 'wreath-s',
    sketch: 'hills',
    particles: ['#a7f3d0', '#cbd5e1', '#059669', '#6ee7b7', '#fefaf0']
  },
  PINOT_GRIGIO: {
    glass: { base: '#bbf7d0', mid: '#dcfce7', light: '#f0fdf4', accent: '#059669', dark: '#a7f3d0' },
    capsule: { base: '#10b981', accent: '#a7f3d0' },
    label: { bg: '#f0fdf4', text: '#064e3b', subText: '#059669', name: 'VALLE', sub: 'VERDE', year: '2021', subline: 'PINOT GRIGIO' },
    crest: 'leaf',
    sketch: 'vines',
    particles: ['#bbf7d0', '#dcfce7', '#10b981', '#a7f3d0', '#f0fdf4']
  },
  CHARDONNAY: {
    glass: { base: '#fef08a', mid: '#fef9c3', light: '#ffffff', accent: '#ca8a04', dark: '#fde047' },
    capsule: { base: '#b45309', accent: '#fffbeb' },
    label: { bg: '#0f172a', text: '#fbe790', subText: '#eab308', name: 'GRAND', sub: 'CRU', year: '2019', subline: 'CHARDONNAY' },
    crest: 'crown',
    sketch: 'sun',
    particles: ['#fef08a', '#fef9c3', '#b45309', '#0f172a', '#fbe790']
  },
  PROSECCO_ROSE: {
    glass: { base: '#fbcfe8', mid: '#fff1f2', light: '#ffffff', accent: '#db2777', dark: '#fbcfe8' },
    capsule: { base: '#f472b6', accent: '#fff1f2' },
    label: { bg: '#faf5ff', text: '#86198f', subText: '#ec4899', name: 'FLEUR', sub: 'ROSÉ', year: 'NV', subline: 'SPARKLING BRUT' },
    crest: 'rose',
    sketch: 'vines',
    particles: ['#fbcfe8', '#fff1f2', '#f472b6', '#faf5ff', '#86198f']
  },
  RIESLING_BLUE: {
    glass: { base: '#bfdbfe', mid: '#dbeafe', light: '#f0f9ff', accent: '#2563eb', dark: '#93c5fd' },
    capsule: { base: '#64748b', accent: '#f8fafc' },
    label: { bg: '#f0fdfa', text: '#1e3a8a', subText: '#2563eb', name: 'BLUE', sub: 'SPIRES', year: '2021', subline: 'DRY RIESLING' },
    crest: 'diamond',
    sketch: 'evergreens',
    particles: ['#bfdbfe', '#dbeafe', '#64748b', '#f0fdfa', '#1e3a8a']
  },
  MOSCATO_PALE: {
    glass: { base: '#99f6e4', mid: '#ccfbf1', light: '#f0fdfa', accent: '#0d9488', dark: '#a5f3fc' },
    capsule: { base: '#0d9488', accent: '#99f6e4' },
    label: { bg: '#f0fdfa', text: '#115e59', subText: '#0d9488', name: 'OCEAN', sub: 'BREEZE', year: '2020', subline: 'MOSCATO' },
    crest: 'star',
    sketch: 'horizon',
    particles: ['#99f6e4', '#ccfbf1', '#0d9488', '#f0fdfa', '#115e59']
  },
  VIOGNIER_HONEY: {
    glass: { base: '#fed7aa', mid: '#ffedd5', light: '#fff7ed', accent: '#d97706', dark: '#fdba74' },
    capsule: { base: '#f97316', accent: '#ffedd5' },
    label: { bg: '#fffbeb', text: '#7c2d12', subText: '#b45309', name: 'AMBER', sub: 'GLOW', year: '2018', subline: 'VIOGNIER' },
    crest: 'sun',
    sketch: 'cabin',
    particles: ['#fed7aa', '#ffedd5', '#f97316', '#fffbeb', '#7c2d12']
  },
  CHAMPAGNE_GOLD: {
    glass: { base: '#fef08a', mid: '#fefcbf', light: '#ffffff', accent: '#eab308', dark: '#fde047' },
    capsule: { base: '#ca8a04', accent: '#fef08a' },
    label: { bg: '#fafaf9', text: '#7c2d12', subText: '#d97706', name: 'ROYAL', sub: 'CRISTAL', year: '2015', subline: 'BRUT CHAMPAGNE' },
    crest: 'crown',
    sketch: 'sun',
    particles: ['#fef08a', '#fefcbf', '#ca8a04', '#fafaf9', '#7c2d12']
  },
  ROUSSANNE_PALE: {
    glass: { base: '#cbd5e1', mid: '#e2e8f0', light: '#f8fafc', accent: '#64748b', dark: '#cbd5e1' },
    capsule: { base: '#64748b', accent: '#f1f5f9' },
    label: { bg: '#f8fafc', text: '#1e293b', subText: '#64748b', name: 'STONE', sub: 'WALL', year: '2019', subline: 'ROUSSANNE' },
    crest: 'shield',
    sketch: 'bridge',
    particles: ['#cbd5e1', '#e2e8f0', '#64748b', '#f8fafc', '#1e293b']
  },
  GRENACHE_BLANC: {
    glass: { base: '#d9f99d', mid: '#f7fee7', light: '#ffffff', accent: '#84cc16', dark: '#bef264' },
    capsule: { base: '#84cc16', accent: '#f7fee7' },
    label: { bg: '#f7fee7', text: '#3f6212', subText: '#65a30d', name: 'VERDE', sub: 'SOL', year: '2021', subline: 'GRENACHE BLANC' },
    crest: 'leaf',
    sketch: 'hills',
    particles: ['#d9f99d', '#f7fee7', '#84cc16', '#f7fee7', '#3f6212']
  },
  SEMILLON_GOLD: {
    glass: { base: '#fde047', mid: '#fef3c7', light: '#ffffff', accent: '#ea580c', dark: '#fcd34d' },
    capsule: { base: '#ea580c', accent: '#fef3c7' },
    label: { bg: '#fffbeb', text: '#7c2d12', subText: '#ea580c', name: 'GOLDEN', sub: 'GATE', year: '2017', subline: 'SEMILLON' },
    crest: 'star',
    sketch: 'horizon',
    particles: ['#fde047', '#fef3c7', '#ea580c', '#fffbeb', '#7c2d12']
  },
  VERMENTINO_LIME: {
    glass: { base: '#bef264', mid: '#ecfccb', light: '#f7fee7', accent: '#65a30d', dark: '#d9f99d' },
    capsule: { base: '#65a30d', accent: '#ecfccb' },
    label: { bg: '#ecfccb', text: '#1a2e05', subText: '#4d7c0f', name: 'LIME', sub: 'COAST', year: '2022', subline: 'VERMENTINO' },
    crest: 'leaf',
    sketch: 'vines',
    particles: ['#bef264', '#ecfccb', '#65a30d', '#ecfccb', '#1a2e05']
  },
  CHENIN_WHEAT: {
    glass: { base: '#fde047', mid: '#fffbeb', light: '#ffffff', accent: '#b45309', dark: '#fef08a' },
    capsule: { base: '#b45309', accent: '#fffbeb' },
    label: { bg: '#fffbeb', text: '#451a03', subText: '#b45309', name: 'VALLEY', sub: 'WHEAT', year: '2018', subline: 'CHENIN BLANC' },
    crest: 'shield',
    sketch: 'cabin',
    particles: ['#fde047', '#fffbeb', '#b45309', '#fffbeb', '#451a03']
  },
  GEWURZ_APRICOT: {
    glass: { base: '#fed7aa', mid: '#ffedd5', light: '#fff7ed', accent: '#f97316', dark: '#fdba74' },
    capsule: { base: '#f97316', accent: '#ffedd5' },
    label: { bg: '#fff7ed', text: '#7c2d12', subText: '#ea580c', name: 'SWEET', sub: 'BREEZE', year: '2020', subline: 'GEWÜRZTRAMINER' },
    crest: 'grapes',
    sketch: 'hills',
    particles: ['#fed7aa', '#ffedd5', '#f97316', '#fff7ed', '#7c2d12']
  },
  SYRAH_ROSE: {
    glass: { base: '#fbcfe8', mid: '#fce7f3', light: '#fdf2f8', accent: '#db2777', dark: '#f472b6' },
    capsule: { base: '#db2777', accent: '#fce7f3' },
    label: { bg: '#fdf2f8', text: '#831843', subText: '#db2777', name: 'WILD', sub: 'ROSE', year: '2021', subline: 'SYRAH ROSÉ' },
    crest: 'rose',
    sketch: 'vines',
    particles: ['#fbcfe8', '#fce7f3', '#db2777', '#fdf2f8', '#831843']
  },
  SANGIOVESE_BLUSH: {
    glass: { base: '#fecdd3', mid: '#ffe4e6', light: '#fff1f2', accent: '#e11d48', dark: '#fda4af' },
    capsule: { base: '#e11d48', accent: '#ffe4e6' },
    label: { bg: '#fff1f2', text: '#881337', subText: '#e11d48', name: 'TUSCAN', sub: 'GLOW', year: '2019', subline: 'SANGIOVESE ROSÉ' },
    crest: 'shield',
    sketch: 'cabin',
    particles: ['#fecdd3', '#ffe4e6', '#e11d48', '#fff1f2', '#881337']
  },
  ALBARINO_PALE: {
    glass: { base: '#99f6e4', mid: '#e0f2fe', light: '#f0fdfa', accent: '#0284c7', dark: '#22d3ee' },
    capsule: { base: '#0284c7', accent: '#e0f2fe' },
    label: { bg: '#f0fdfa', text: '#0369a1', subText: '#0284c7', name: 'COAST', sub: 'WIND', year: '2021', subline: 'ALBARIÑO' },
    crest: 'diamond',
    sketch: 'horizon',
    particles: ['#99f6e4', '#e0f2fe', '#0284c7', '#f0fdfa', '#0369a1']
  },
  MARSANNE_CREAM: {
    glass: { base: '#fef08a', mid: '#fffbeb', light: '#ffffff', accent: '#d97706', dark: '#fde047' },
    capsule: { base: '#d97706', accent: '#fffbeb' },
    label: { bg: '#fffbeb', text: '#7c2d12', subText: '#d97706', name: 'CREAM', sub: 'VALE', year: '2018', subline: 'MARSANNE' },
    crest: 'star',
    sketch: 'sun',
    particles: ['#fef08a', '#fffbeb', '#d97706', '#fffbeb', '#7c2d12']
  },
  SANCERRE_FLINT: {
    glass: { base: '#cbd5e1', mid: '#f1f5f9', light: '#ffffff', accent: '#475569', dark: '#e2e8f0' },
    capsule: { base: '#475569', accent: '#f1f5f9' },
    label: { bg: '#f1f5f9', text: '#334155', subText: '#475569', name: 'FLINT', sub: 'STONE', year: '2020', subline: 'SANCERRE BLANC' },
    crest: 'shield',
    sketch: 'hills',
    particles: ['#cbd5e1', '#f1f5f9', '#475569', '#f1f5f9', '#334155']
  },
  MULLER_PEACH: {
    glass: { base: '#fed7aa', mid: '#fff7ed', light: '#ffffff', accent: '#ea580c', dark: '#fecdd3' },
    capsule: { base: '#ea580c', accent: '#fff7ed' },
    label: { bg: '#fff7ed', text: '#7c2d12', subText: '#ea580c', name: 'RIVER', sub: 'PEACH', year: '2021', subline: 'MÜLLER-THURGAU' },
    crest: 'grapes',
    sketch: 'vines',
    particles: ['#fed7aa', '#fff7ed', '#ea580c', '#fff7ed', '#7c2d12']
  }
};

// ==========================================
// 3. MAIN COMPONENT DEFINITION
// ==========================================
@Component({
  selector: 'app-root',
  standalone: true,
  imports: [BetHalfDoubleComponent, CommonModule, NgClass, GameWalletPanelComponent, GameBackButtonComponent],
  templateUrl: './bottle-shooter.component.html',
  styles: [`
    :host {
      display: block;
      width: 100%;
      height: 100vh; height: 100dvh;
      height: 100dvh;
      background-color: #050505;
      overflow: hidden;
    }

    .inspect-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(0, 0, 0, 0.94);
      backdrop-filter: blur(12px);
      z-index: 999999;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 1.5rem;
    }

    .security-card {
      width: 100%;
      max-width: 440px;
      background: #0d0d10;
      border: 1px solid rgba(239, 68, 68, 0.45);
      border-radius: 20px;
      padding: 2.2rem 1.8rem;
      text-align: center;
      box-shadow: 0 15px 50px rgba(0, 0, 0, 0.9), 0 0 35px rgba(239, 68, 68, 0.25);
    }

    .security-card.restart-card {
      border-color: rgba(56, 189, 248, 0.45);
      box-shadow: 0 15px 50px rgba(0, 0, 0, 0.9), 0 0 35px rgba(56, 189, 248, 0.25);
    }

    .warning-icon {
      font-size: 38px;
      margin-bottom: 0.8rem;
    }

    .card-title {
      color: #ef4444;
      font-size: 1.5rem;
      font-weight: 900;
      letter-spacing: 1px;
      margin: 0 0 0.5rem;
    }

    .sub-pill {
      display: inline-block;
      padding: 0.3rem 0.9rem;
      border-radius: 999px;
      border: 1px solid #ef4444;
      color: #ef4444;
      font-weight: 700;
      font-size: 0.8rem;
      letter-spacing: 1px;
      margin-bottom: 1.2rem;
    }

    .desc-text {
      color: #94a3b8;
      font-size: 0.92rem;
      line-height: 1.5;
      margin-bottom: 1.5rem;
    }

    .reload-action-btn {
      width: 100%;
      padding: 0.9rem;
      background: linear-gradient(135deg, #0284c7, #38bdf8);
      color: #030712;
      font-weight: 900;
      font-size: 0.95rem;
      letter-spacing: 0.5px;
      border: none;
      border-radius: 12px;
      cursor: pointer;
      box-shadow: 0 4px 20px rgba(56, 189, 248, 0.4);
      transition: transform 0.15s ease, opacity 0.15s ease;
    }

    .reload-action-btn:hover {
      opacity: 0.95;
      transform: translateY(-2px);
    }

    .reload-action-btn:active {
      transform: translateY(1px);
    }
  `],
  animations: [
    trigger('shakePhase', [
      transition('* => fuse', [
        animate('0.15s linear', keyframes([
          style({ transform: 'translate(0px, 0px)', offset: 0 }),
          style({ transform: 'translate(-1px, 1px)', offset: 0.15 }),
          style({ transform: 'translate(1px, -1px)', offset: 0.3 }),
          style({ transform: 'translate(-1.5px, 1.5px)', offset: 0.45 }),
          style({ transform: 'translate(1.5px, -1.5px)', offset: 0.6 }),
          style({ transform: 'translate(-2px, 2px)', offset: 0.75 }),
          style({ transform: 'translate(2px, -2px)', offset: 0.9 }),
          style({ transform: 'translate(0px, 0px)', offset: 1 })
        ]))
      ]),
      transition('* => blast', [
        animate('0.5s ease-out', keyframes([
          style({ transform: 'translate(0px, 0px)', offset: 0 }),
          style({ transform: 'translate(-8px, 10px)', offset: 0.1 }),
          style({ transform: 'translate(8px, -10px)', offset: 0.2 }),
          style({ transform: 'translate(-12px, 14px)', offset: 0.3 }),
          style({ transform: 'translate(12px, -14px)', offset: 0.4 }),
          style({ transform: 'translate(-8px, 10px)', offset: 0.5 }),
          style({ transform: 'translate(8px, -10px)', offset: 0.6 }),
          style({ transform: 'translate(-4px, 5px)', offset: 0.7 }),
          style({ transform: 'translate(4px, -5px)', offset: 0.8 }),
          style({ transform: 'translate(0px, 0px)', offset: 1 })
        ]))
      ])
    ]),
    trigger('flashAnimation', [
      transition(':enter', [
        style({ opacity: 0 }),
        animate('0.5s ease-out', keyframes([
          style({ opacity: 0, offset: 0 }),
          style({ opacity: 1, offset: 0.15 }),
          style({ opacity: 1, offset: 0.45 }),
          style({ opacity: 0, offset: 1 })
        ]))
      ])
    ]),
    trigger('bombTransition', [
      transition(':enter', [
        style({ transform: 'scale(0.2) rotate(-45deg)', opacity: 0 }),
        animate('0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275)', 
          style({ transform: 'scale(1) rotate(0deg)', opacity: 1 })
        )
      ]),
      transition(':leave', [
        animate('0.15s ease-in', 
          style({ transform: 'scale(2.2)', opacity: 0, filter: 'brightness(3) blur(4px)' })
        )
      ])
    ]),
    trigger('fireballAnimation', [
      transition(':enter', [
        style({ transform: 'scale(0.1)', opacity: 1 }),
        animate('0.6s cubic-bezier(0.1, 0.8, 0.3, 1)', keyframes([
          style({ transform: 'scale(0.1)', opacity: 1, offset: 0 }),
          style({ transform: 'scale(2.5)', opacity: 1, offset: 0.5 }),
          style({ transform: 'scale(3.5)', opacity: 0, offset: 1 })
        ]))
      ])
    ]),
    trigger('shockwaveAnimation', [
      transition(':enter', [
        style({ transform: 'scale(0.1)', opacity: 1 }),
        animate('0.55s cubic-bezier(0.1, 0.8, 0.3, 1)', keyframes([
          style({ transform: 'scale(0.1)', opacity: 1, offset: 0 }),
          style({ transform: 'scale(4.0)', opacity: 0.9, offset: 0.7 }),
          style({ transform: 'scale(5.5)', opacity: 0, offset: 1 })
        ]))
      ])
    ]),
    trigger('shrapnelAnimation', [
      transition(':enter', [
        style({ transform: 'translate(0, 0) scale(1.5)', opacity: 1 }),
        animate('0.55s cubic-bezier(0.1, 0.8, 0.3, 1)', 
          style({ transform: 'translate(var(--tx), var(--ty)) scale(0.4)', opacity: 0 })
        )
      ])
    ]),
    trigger('cashoutModal', [
      transition(':enter', [
        style({ opacity: 0, transform: 'scale(0.8) translateY(20px)' }),
        animate('0.35s cubic-bezier(0.34, 1.56, 0.64, 1)', 
          style({ opacity: 1, transform: 'scale(1) translateY(0)' })
        )
      ]),
      transition(':leave', [
        animate('0.2s ease-in', 
          style({ opacity: 0, transform: 'scale(0.9) translateY(10px)' })
        )
      ])
    ])
  ]
})
export class AppComponent implements OnInit, AfterViewInit, OnDestroy {
  private vaultWin = inject(VaultWinService);
  // Loader State
  isLoading = signal<boolean>(true);
  loadingProgress = signal<number>(0);
  private loaderInterval: any = null;

  gameState = signal<GameState>('BETTING');
  playerName = signal<string>('BulletProof');
  balance = signal<number>(0);
  currentBet = signal<BetAmount>(1);
  quickBets: number[] = [5, 10, 25, 50];
  score = signal<number>(0);
  gameOverReason = signal<string | null>(null);
  isExploding = signal<boolean>(false);
  showCashoutPopup = signal<boolean>(false);
  showInfoModal = signal<boolean>(false);
  cashoutDetails = signal<{ bet: number; profits: number; total: number; hits: number }>({ bet: 0, profits: 0, total: 0, hits: 0 });
  viewLeaderboard = signal<boolean>(false);
  isMuted = signal<boolean>(false);
  roundWinnings = signal<number>(0);

  // Security Flags & State
  isDevToolsOpen = signal<boolean>(false);
  showDevToolsWarningModal = signal<boolean>(false);
  showInspectClosedModal = signal<boolean>(false);
  private devToolsCheckInterval: any = null;

  bullets = signal<BulletConfig[]>([]);
  currentBulletIndex = signal<number>(0);
  shotsFiredCount = signal<number>(0);
  luckProfile = signal<string>('');
  lastShotOutcome = signal<string | null>(null);
  leaderboard = signal<LeaderboardEntry[]>([]);

  sortedEntries = computed(() => {
    return [...this.leaderboard()].sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return b.winnings - a.winnings;
    });
  });

  bombPhase = signal<'fuse' | 'blast' | 'fade'>('fuse');
  sparks = signal<Spark[]>([]);
  shrapnelArray: ShrapnelConfig[] = [];
  private blastTimer: any;
  private fadeTimer: any;
  private sparkInterval: any;
  private touchMoveHandler = (e: TouchEvent) => this.handleTouchMove(e);

  @ViewChild('containerRef') containerRef!: ElementRef<HTMLDivElement>;
  @ViewChild('canvasRef') canvasRef!: ElementRef<HTMLCanvasElement>;

  readonly logicalWidth = 800;
  readonly logicalHeight = 480;

  fps = signal<number>(60);
  currentSpeedSignal = signal<number>(3.2);

  private arenaState = {
    bottles: [] as GameBottle[],
    bottleWidth: 32,
    bottleHeight: 85,
    bottleBaseSpeed: 3.2,
    bottleSpeedMultiplier: 0.5,
    currentSpeed: 3.2,
    particles: [] as Particle[],
    lasers: [] as LaserShot[],
    active: false,
    escapedTriggered: false,
    flashIntensity: 0,
  };

  private animationId!: number;
  private resizeObserver!: ResizeObserver;
  private lastTime = performance.now();
  private frameCount = 0;
  private fpsTimer = 0;

  // Real money: the LUCKYTRIGGER game wallet (wallet panel in the header). StartRound debits the
  // bet and seals the magazine, each hit is reported via RevealTile, cash-out settles on the server.
  customerId: string = '';
  limits: BetLimits = { minBet: 1, maxBet: 100 };
  private roundId: number | null = null;
  private roundStarting = false;
  private shotPending = false;
  private settling = false;
  @ViewChild('walletPanel') walletPanel?: GameWalletPanelComponent;

  constructor(
    private ngZone: NgZone,
    private cdr: ChangeDetectorRef,
    private engine: GameEngineApiService,
    private betLimits: GameBetLimitsService,
  ) {
    effect(() => {
      localStorage.setItem('golden_shooter_name', this.playerName());
    });

    effect(() => {
      localStorage.setItem('golden_shooter_leaderboard', JSON.stringify(this.leaderboard()));
    });
  }

  ngOnInit() {
    this.runInitialLoader();

    const savedName = localStorage.getItem('golden_shooter_name');
    if (savedName) this.playerName.set(savedName);

    this.customerId = localStorage.getItem('customerId') || '';
    this.betLimits.load('LUCKYTRIGGER').then(l => {
      this.limits = l;
      this.quickBets = this.betLimits.presets([5, 10, 25, 50], l);
      this.currentBet.set(this.betLimits.clamp(this.currentBet(), l));
    });

    const savedMuted = localStorage.getItem('golden_shooter_muted');
    if (savedMuted) {
      const isMutedBool = savedMuted === 'true';
      this.isMuted.set(isMutedBool);
      audio.setMute(isMutedBool);
    }

    // Only real scores from this device - the old pre-filled sample players were made up.
    const savedLeaderboard = localStorage.getItem('golden_shooter_leaderboard');
    if (savedLeaderboard) {
      try {
        this.leaderboard.set(JSON.parse(savedLeaderboard));
      } catch (e) {
        this.leaderboard.set([]);
      }
    }
  }

  ngAfterViewInit() {
    this.setupResizeMonitoring();
    this.startRenderEngine();
    this.preventMobileBounce();
  }

  // Inspect guard: none in this component - GameGuardService guards every game page from one place.
  // ==========================================
  // LOADER PROGRESSION & START GAME
  // ==========================================
  private runInitialLoader(): void {
    this.isLoading.set(true);
    this.loadingProgress.set(0);

    this.loaderInterval = setInterval(() => {
      const increment = Math.floor(Math.random() * 8) + 3;
      const nextProgress = this.loadingProgress() + increment;

      if (nextProgress >= 100) {
        this.loadingProgress.set(100);
        clearInterval(this.loaderInterval);
      } else {
        this.loadingProgress.set(nextProgress);
      }
      this.cdr.detectChanges();
    }, 50);
  }

  public startGame(): void {
    audio.playBet();
    this.isLoading.set(false);
    this.cdr.detectChanges();

    setTimeout(() => {
      this.setupResizeMonitoring();
      if (!this.animationId) {
        this.startRenderEngine();
      }
    }, 50);
  }

  restartGameAfterInspect(): void {
    window.location.reload();
  }

  private preventMobileBounce() {
    window.addEventListener('touchmove', this.touchMoveHandler, { passive: false });
  }

  private handleTouchMove(e: TouchEvent) {
    const target = e.target as HTMLElement;
    if (this.viewLeaderboard() && target && target.closest('.overflow-y-auto')) {
      return;
    }
    if (this.showInfoModal() && target && target.closest('.overflow-y-auto')) {
      return;
    }
    e.preventDefault();
  }

  toggleInfoModal() {
    if (this.isDevToolsOpen()) return;
    audio.playBet();
    this.showInfoModal.update((prev) => !prev);
  }

  handleToggleMute() {
    const muted = audio.toggleMute();
    this.isMuted.set(muted);
    localStorage.setItem('golden_shooter_muted', muted ? 'true' : 'false');
    if (!muted) audio.playBet();
  }

  halveBet() {
    if (this.isDevToolsOpen()) return;
    this.currentBet.set(this.betLimits.clamp(this.currentBet() / 2, this.limits));
  }

  doubleBet() {
    if (this.isDevToolsOpen()) return;
    this.currentBet.set(this.betLimits.clamp(this.currentBet() * 2, this.limits));
  }

  // Typed amount: any value is accepted and snapped into the GameEngineConfig min/max
  onBetInput(event: Event) {
    const input = event.target as HTMLInputElement;
    this.currentBet.set(this.betLimits.clamp(parseFloat(input.value), this.limits));
    input.value = String(this.currentBet());
  }

  adjustBet(offset: number) {
    if (this.isDevToolsOpen()) return;
    audio.playBet();
    const cap = Math.min(this.limits.maxBet, this.balance());
    this.currentBet.update((prev) => this.betLimits.clamp(prev + offset, { minBet: this.limits.minBet, maxBet: cap }));
  }

  setQuickBet(amount: BetAmount) {
    if (this.isDevToolsOpen()) return;
    audio.playBet();
    this.currentBet.set(this.betLimits.clamp(amount, this.limits));
  }

  updatePlayerName(event: Event) {
    if (this.isDevToolsOpen()) return;
    const target = event.target as HTMLInputElement;
    this.playerName.set(target.value);
  }

  handleStartRound() {
    audio.playBet();
    this.viewLeaderboard.set(false);
    this.showCashoutPopup.set(false);
    this.showInfoModal.set(false);

    if (this.roundStarting) return;

    const bet = this.currentBet();
    if (bet < this.limits.minBet || bet > this.limits.maxBet) {
      alert(`Bet must be between $${this.limits.minBet} and $${this.limits.maxBet}.`);
      return;
    }
    if (this.balance() < bet) {
      this.walletPanel?.openDeposit();
      return;
    }
    if (!this.customerId) {
      alert('Please log in again.');
      return;
    }

    // The server debits the bet and seals the 6-bullet magazine (which are bombs, what each good
    // bullet pays) in this call. Nothing about the bullets reaches the client until each shot
    // that hits is reported back - see processBulletShot.
    this.roundStarting = true;
    this.balance.update((prev) => prev - bet);
    this.engine.startRound(this.customerId, 'LUCKYTRIGGER', bet, 0).subscribe({
      next: (r) => {
        this.roundStarting = false;
        if (r?.responseCode === 200 && r.data) {
          this.roundId = r.data.roundId;
          this.applyRoundStart();
        } else {
          this.failRoundStart(bet, r?.errorMessage);
        }
      },
      error: () => {
        this.roundStarting = false;
        this.failRoundStart(bet);
      }
    });
  }

  private failRoundStart(bet: number, message?: string) {
    this.balance.update((prev) => prev + bet);
    this.walletPanel?.refresh();
    alert(message || 'Could not start the round. Please try again.');
  }

  private applyRoundStart() {
    this.luckProfile.set('🔒 Sealed Magazine');
    this.bullets.set(Array.from({ length: 6 }, () => ({ isBomb: false, multiplier: 0, fired: false, resultText: '' })));
    this.currentBulletIndex.set(0);
    this.shotsFiredCount.set(0);
    this.score.set(0);
    this.roundWinnings.set(0);
    this.lastShotOutcome.set(null);
    this.gameOverReason.set(null);

    this.arenaState.currentSpeed = this.arenaState.bottleBaseSpeed;
    this.currentSpeedSignal.set(this.arenaState.currentSpeed);
    this.arenaState.active = true;
    this.arenaState.bottles = [{
      id: 'initial',
      x: -40,
      y: 265,
      width: 32,
      height: 85,
      shattered: false,
      scale: 1,
      rotation: 0,
      type: 'CABERNET_ROSE',
    }];
    this.arenaState.escapedTriggered = false;
    this.arenaState.particles = [];
    this.arenaState.lasers = [];
    this.arenaState.flashIntensity = 0;

    this.gameState.set('PLAYING');
  }

  private bulletText(m: number): string {
    return m === 0 ? 'Empty' : `+${(m * 100).toFixed(m < 0.01 ? 1 : 0)}%`;
  }

  // Aim is the client's job: a miss just burns the bullet locally. A HIT is reported to the server
  // (RevealTile, tileIndex = bullet number), which alone knows whether that bullet was a bomb or
  // what it pays - so the player never sees the magazine in advance and can't choose which
  // bullets to land.
  processBulletShot(hitBottle: boolean) {
    if (this.isDevToolsOpen()) return;
    if (this.gameState() !== 'PLAYING') return;
    if (this.currentBulletIndex() >= 6) return;
    if (this.shotPending || this.settling) return;

    const shotIndex = this.currentBulletIndex();
    this.shotsFiredCount.set(shotIndex + 1);

    if (!hitBottle) {
      this.bullets.update((prev) => {
        const updated = [...prev];
        if (updated[shotIndex]) {
          updated[shotIndex] = { ...updated[shotIndex], fired: true, resultText: 'Missed' };
        }
        return updated;
      });

      this.currentBulletIndex.set(shotIndex + 1);
      this.lastShotOutcome.set('❌ Missed!');

      if (shotIndex + 1 >= 6) {
        this.settleRound('completed');
      } else {
        audio.playGameOver();
      }
      return;
    }

    this.shotPending = true;
    this.engine.revealTile(this.customerId, this.roundId!, shotIndex).subscribe({
      next: (r) => {
        this.shotPending = false;
        if (r?.responseCode === 200 && r.data) {
          this.applyShotResult(shotIndex, r.data);
        } else {
          this.applyShotResult(shotIndex, null);
          alert(r?.errorMessage || 'Shot could not be registered.');
        }
      },
      error: () => {
        this.shotPending = false;
        this.applyShotResult(shotIndex, null);
      }
    });
  }

  private applyShotResult(shotIndex: number, data: any | null) {
    const isBomb = !!data?.shotIsBomb;
    const multiplier = Number(data?.shotMultiplier) || 0;
    const resultText = isBomb ? 'BOMB' : (data ? this.bulletText(multiplier) : 'Missed');

    if (data) this.score.update((prev) => prev + 1);

    this.bullets.update((prev) => {
      const updated = [...prev];
      if (updated[shotIndex]) {
        updated[shotIndex] = { isBomb, multiplier, fired: true, resultText };
      }
      return updated;
    });
    this.currentBulletIndex.set(shotIndex + 1);

    if (isBomb) {
      audio.playExplosion();
      this.isExploding.set(true);
      this.triggerBombDetonation();

      setTimeout(() => {
        this.roundWinnings.set(0);
        this.lastShotOutcome.set('💥 BOMB!');
        this.gameOverReason.set('bomb');
        this.arenaState.active = false;
        this.gameState.set('GAMEOVER');
        this.isExploding.set(false);
        this.walletPanel?.refresh();

        this.addNewLeaderboardEntry(this.score(), 0);
      }, 1800);
      return;
    }

    if (data) {
      audio.playShatter();
      // Server's running total (fractions of the bet won so far, including the all-six bonus).
      this.roundWinnings.set(+((Number(data.currentMultiplier) - 1) * this.currentBet()).toFixed(2));
    }
    this.lastShotOutcome.set(resultText);

    if (shotIndex + 1 >= 6) {
      this.settleRound('completed');
    }
  }

  // Closes the round on the server (Sp_GameEngine_CashOutRound): it returns the stake plus the win
  // fractions of every good bullet hit, computed from its own record - not from anything shown here.
  private settleRound(reason: 'completed' | 'cashout') {
    if (this.settling) return;
    this.settling = true;
    const bet = this.currentBet();

    this.engine.cashOutRound(this.customerId, this.roundId!).subscribe({
      next: (r) => {
        this.settling = false;
        if (!(r?.responseCode === 200 && r.data)) {
          alert(r?.errorMessage || 'Could not close the round. Press cash out to retry.');
          return;
        }

        const payout = Number(r.data.payoutAmount) || 0;
        const profit = Math.max(0, +(payout - bet).toFixed(2));
        this.roundWinnings.set(profit);
        this.vaultWin.celebrate(payout, bet);
        if (Number.isFinite(Number(r.data.gameWalletBalance))) this.balance.set(Number(r.data.gameWalletBalance));

        if (reason === 'cashout') {
          audio.playCashOut();
          this.cashoutDetails.set({ bet, profits: profit, total: payout, hits: this.score() });
          this.addNewLeaderboardEntry(this.score(), profit);
          this.arenaState.active = false;
          this.showCashoutPopup.set(true);
        } else {
          if (profit > 0) audio.playCashOut(); else audio.playGameOver();
          this.gameOverReason.set('completed');
          this.arenaState.active = false;
          this.gameState.set('GAMEOVER');
          this.addNewLeaderboardEntry(this.score(), profit);
        }
        this.walletPanel?.refresh();
      },
      error: () => {
        this.settling = false;
        alert('Could not close the round. Press cash out to retry.');
      }
    });
  }

  private addNewLeaderboardEntry(finalScore: number, winnings: number) {
    const newEntry: LeaderboardEntry = {
      id: Math.random().toString(),
      name: this.playerName().trim() || 'Anonymous Shooter',
      score: finalScore,
      bet: this.currentBet(),
      winnings: winnings,
      date: new Date().toISOString().split('T')[0],
    };
    this.leaderboard.update((prev) => [...prev, newEntry]);
  }

  handleCashOut() {
    if (this.isDevToolsOpen()) return;
    if (this.currentBulletIndex() === 0) return;
    if (this.shotPending || this.settling) return;

    this.settleRound('cashout');
  }

  closeCashoutPopup() {
    audio.playBet();
    this.showCashoutPopup.set(false);
    this.gameState.set('BETTING');
  }

  handleRefillBalance() {
    if (this.isDevToolsOpen()) return;
    audio.playBet();
    this.walletPanel?.openDeposit();
  }

  handleResetLeaderboard() {
    if (this.isDevToolsOpen()) return;
    if (window.confirm('Clear all legendary high scores?')) {
      audio.playBet();
      this.leaderboard.set([]);
    }
  }

  toggleLeaderboardView() {
    if (this.isDevToolsOpen()) return;
    audio.playBet();
    this.viewLeaderboard.update((prev) => !prev);
  }

  private triggerBombDetonation() {
    this.generateShrapnelStaticPaths();
    this.bombPhase.set('fuse');

    this.blastTimer = setTimeout(() => {
      this.bombPhase.set('blast');
    }, 1200);

    this.fadeTimer = setTimeout(() => {
      this.bombPhase.set('fade');
    }, 1800);

    this.startSparksEngine();
  }

  private generateShrapnelStaticPaths() {
    const paths: ShrapnelConfig[] = [];
    for (let i = 0; i < 24; i++) {
      const angle = (i * 15 * Math.PI) / 180;
      const distance = 160 + Math.random() * 200;
      paths.push({
        tx: Math.cos(angle) * distance,
        ty: Math.sin(angle) * distance,
        isYellow: i % 3 === 0,
        isOrange: i % 3 === 1,
        isRed: i % 3 === 2
      });
    }
    this.shrapnelArray = paths;
  }

  private startSparksEngine() {
    this.sparkInterval = setInterval(() => {
      if (this.bombPhase() !== 'fuse') {
        clearInterval(this.sparkInterval);
        return;
      }

      this.sparks.update((prev) => {
        const newSparks = [...prev];
        for (let i = 0; i < 3; i++) {
          const angle = Math.random() * Math.PI * 2;
          const speed = 1.5 + Math.random() * 3.5;
          newSparks.push({
            id: Math.random(),
            x: 195,
            y: 20,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed - 0.5,
            size: 2 + Math.random() * 4,
            color: ['#ffffff', '#fbbf24', '#f59e0b', '#ef4444', '#ff7a00'][
              Math.floor(Math.random() * 5)
            ],
            alpha: 1,
          });
        }

        return newSparks
          .map((s) => ({
            ...s,
            x: s.x + s.vx,
            y: s.y + s.vy,
            vy: s.vy + 0.1,
            alpha: s.alpha - 0.04,
          }))
          .filter((s) => s.alpha > 0);
      });
    }, 30);
  }

  private setupResizeMonitoring() {
    const handleResize = () => {
      if (!this.containerRef || !this.canvasRef) return;
      const container = this.containerRef.nativeElement;
      const canvas = this.canvasRef.nativeElement;
      if (!container || !canvas) return;

      const containerWidth = container.clientWidth;
      const containerHeight = container.clientHeight;

      let targetWidth = containerWidth;
      let targetHeight = containerWidth * (this.logicalHeight / this.logicalWidth);

      if (targetHeight > containerHeight) {
        targetHeight = containerHeight;
        targetWidth = containerHeight * (this.logicalWidth / this.logicalHeight);
      }

      canvas.style.width = `${targetWidth}px`;
      canvas.style.height = `${targetHeight}px`;

      canvas.width = this.logicalWidth;
      canvas.height = this.logicalHeight;
    };

    handleResize();

    if (this.containerRef?.nativeElement) {
      this.resizeObserver = new ResizeObserver(() => handleResize());
      this.resizeObserver.observe(this.containerRef.nativeElement);
    }

    window.addEventListener('resize', handleResize);
  }

  private startRenderEngine() {
    if (!this.canvasRef) return;
    const canvas = this.canvasRef.nativeElement;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const loop = (time: number) => {
      this.updateAndRender(ctx, time);
      this.animationId = requestAnimationFrame(loop);
    };

    this.animationId = requestAnimationFrame(loop);
  }

  private updateAndRender(ctx: CanvasRenderingContext2D, time: number) {
    const delta = time - this.lastTime;
    this.lastTime = time;

    this.frameCount++;
    this.fpsTimer += delta;
    if (this.fpsTimer >= 1000) {
      this.fps.set(this.frameCount);
      this.frameCount = 0;
      this.fpsTimer = 0;
    }

    ctx.clearRect(0, 0, this.logicalWidth, this.logicalHeight);

    ctx.fillStyle = '#050505';
    ctx.fillRect(0, 0, this.logicalWidth, this.logicalHeight);

    ctx.strokeStyle = 'rgba(212, 175, 55, 0.02)';
    ctx.lineWidth = 1;
    const grid = 40;
    for (let x = 0; x < this.logicalWidth; x += grid) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, this.logicalHeight);
      ctx.stroke();
    }

    this.drawConveyorBelt(ctx, time, this.arenaState.currentSpeed);

    if (this.arenaState.flashIntensity > 0) {
      ctx.fillStyle = `rgba(212, 175, 55, ${this.arenaState.flashIntensity * 0.25})`;
      ctx.fillRect(0, 0, this.logicalWidth, this.logicalHeight);
      this.arenaState.flashIntensity -= 0.055;
    }

    const lastBottle = this.arenaState.bottles[this.arenaState.bottles.length - 1];
    if (!lastBottle || lastBottle.x >= 210) {
      const types = Object.keys(BOTTLE_CONFIGS);
      const chosenType = types[Math.floor(Math.random() * types.length)];
      this.arenaState.bottles.push({
        id: Math.random().toString(),
        x: -40,
        y: 265,
        width: 32,
        height: 85,
        shattered: false,
        scale: 1,
        rotation: 0,
        type: chosenType,
      });
    }

    this.arenaState.bottles.forEach((b) => {
      if (!b.shattered) {
        b.x += this.arenaState.currentSpeed;
        b.rotation = Math.sin(time * 0.005 + parseFloat(b.id) * 50) * 0.06;

        if (b.x > this.logicalWidth && !this.arenaState.escapedTriggered && this.arenaState.active) {
          this.arenaState.escapedTriggered = true;
        }
      }
    });

    while (this.arenaState.bottles.length > 0 && this.arenaState.bottles[0].x > this.logicalWidth + 100) {
      this.arenaState.bottles.shift();
      this.arenaState.escapedTriggered = false;
    }

    this.arenaState.bottles.forEach((b) => {
      if (!b.shattered) {
        this.drawBottle(ctx, b.x, b.y, b.width, b.height, b.rotation, b.type);
      }
    });

    this.drawLaserBeams(ctx);
    this.drawParticles(ctx);
    this.drawGunAndHands(ctx, time);
    this.drawBulletAmmunition(ctx);
    this.drawStaticCrosshair(ctx, time);
  }

  handleShoot(e: MouseEvent | TouchEvent) {
    if (e instanceof MouseEvent && e.button !== 0) return;
    e.preventDefault();

    if (!this.arenaState.active) return;

    audio.playShoot();

    this.arenaState.lasers.push({
      startX: 400,
      startY: 370,
      endX: 400,
      endY: 265,
      life: 0,
    });

    this.arenaState.flashIntensity = 0.65;

    let closestBottleIndex = -1;
    let minDistance = Infinity;

    this.arenaState.bottles.forEach((b, idx) => {
      if (!b.shattered) {
        const dist = Math.abs(b.x - 400);
        if (dist < minDistance) {
          minDistance = dist;
          closestBottleIndex = idx;
        }
      }
    });
    const hitboxWidth = this.arenaState.bottleWidth + 16;

    if (closestBottleIndex !== -1 && minDistance <= hitboxWidth / 2) {
      const b = this.arenaState.bottles[closestBottleIndex];
      b.shattered = true;

      const activeBulletIsBomb = this.bullets()[this.currentBulletIndex()]?.isBomb || false;

      if (activeBulletIsBomb) {
        this.arenaState.flashIntensity = 1.0;

        for (let i = 0; i < 48; i++) {
          const angle = Math.random() * Math.PI * 2;
          const speed = 2.5 + Math.random() * 9;
          this.arenaState.particles.push({
            x: b.x,
            y: b.y,
            vx: Math.cos(angle) * speed + (this.arenaState.currentSpeed * 0.15),
            vy: Math.sin(angle) * speed - 2.5,
            size: 7 + Math.random() * 14,
            rotation: Math.random() * Math.PI * 2,
            rotSpeed: (Math.random() - 0.5) * 0.25,
            alpha: 1,
            color: ['#ff2a00', '#ff6600', '#ff9900', '#ffcc00', '#ffffff'][Math.floor(Math.random() * 5)],
            type: 'fire',
          });
        }

        for (let i = 0; i < 24; i++) {
          const angle = Math.random() * Math.PI * 2;
          const speed = 0.4 + Math.random() * 3.5;
          this.arenaState.particles.push({
            x: b.x + (Math.random() - 0.5) * 18,
            y: b.y + (Math.random() - 0.5) * 18,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed - 1.2,
            size: 14 + Math.random() * 16,
            rotation: Math.random() * Math.PI * 2,
            rotSpeed: (Math.random() - 0.5) * 0.08,
            alpha: 0.75,
            color: ['#121212', '#2a2a2a', '#3e3e3e', '#555555'][Math.floor(Math.random() * 4)],
            type: 'smoke',
          });
        }

        this.arenaState.particles.push({
          x: b.x,
          y: b.y,
          vx: 0,
          vy: 0,
          size: 12,
          rotation: 0,
          rotSpeed: 0,
          alpha: 1,
          color: 'rgba(251, 191, 36, 0.9)',
          type: 'shockwave',
        });

        this.spawnGlassShardsDebris(b, 18);
        this.processBulletShot(true);
      } else {
        this.spawnGlassShardsDebris(b, 30);
        this.processBulletShot(true);
      }
    } else {
      this.processBulletShot(false);
    }
  }

  private spawnGlassShardsDebris(b: GameBottle, count: number) {
    const bType = b.type || 'CABERNET_ROSE';
    const conf = BOTTLE_CONFIGS[bType] || BOTTLE_CONFIGS['CABERNET_ROSE'];
    const colors = conf.particles;

    for (let i = 0; i < count; i++) {
      this.arenaState.particles.push({
        x: b.x + (Math.random() - 0.5) * 16,
        y: b.y + (Math.random() - 0.5) * 35,
        vx: (Math.random() - 0.5) * 11 + (this.arenaState.currentSpeed * 0.3),
        vy: (Math.random() - 0.5) * 10 - 5.5,
        size: 3.5 + Math.random() * 7,
        rotation: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 0.45,
        alpha: 1,
        color: colors[Math.floor(Math.random() * colors.length)],
        type: 'glass',
      });
    }
  }

  private drawBottle(c: CanvasRenderingContext2D, bx: number, by: number, bw: number, bh: number, rotation: number, bottleType?: string) {
    c.save();
    c.translate(bx, by);
    c.rotate(rotation);

    const bType = bottleType || 'CABERNET_ROSE';
    const conf = BOTTLE_CONFIGS[bType] || BOTTLE_CONFIGS['CABERNET_ROSE'];
    const glassColors = conf.glass;
    const capsuleColor = conf.capsule.base;
    const capsuleAccent = conf.capsule.accent;
    const labelBg = conf.label.bg;
    const labelText = conf.label.text;
    const labelSubText = conf.label.subText;
    const wineName = conf.label.name;
    const wineSub = conf.label.sub;
    const wineYear = conf.label.year;
    const wineSubline = conf.label.subline;

    const bodyGrad = c.createLinearGradient(-bw / 2, 0, bw / 2, 0);
    bodyGrad.addColorStop(0, glassColors.dark);
    bodyGrad.addColorStop(0.22, glassColors.base);
    bodyGrad.addColorStop(0.48, glassColors.mid);
    bodyGrad.addColorStop(0.68, glassColors.light);
    bodyGrad.addColorStop(0.85, glassColors.base);
    bodyGrad.addColorStop(1, glassColors.dark);

    c.fillStyle = 'rgba(0, 0, 0, 0.65)';
    c.beginPath();
    c.ellipse(0, bh / 2 + 3, bw / 2, 4, 0, 0, Math.PI * 2);
    c.fill();

    c.shadowColor = 'rgba(0, 0, 0, 0.25)';
    c.shadowBlur = 2.5;

    c.fillStyle = bodyGrad;
    c.beginPath();
    const r = 5.5;

    c.moveTo(-bw / 2 + r, bh / 2);
    c.quadraticCurveTo(-bw / 2, bh / 2, -bw / 2, bh / 2 - r);
    c.lineTo(-bw / 2, -bh / 7);
    c.quadraticCurveTo(-bw / 2, -bh / 2.9, -bw / 4.4, -bh / 2.8);
    c.lineTo(-bw / 4.4, -bh / 2 - bh / 4);
    c.lineTo(bw / 4.4, -bh / 2 - bh / 4);
    c.lineTo(bw / 4.4, -bh / 2.8);
    c.quadraticCurveTo(bw / 2, -bh / 2.9, bw / 2, -bh / 7);
    c.lineTo(bw / 2, bh / 2 - r);
    c.quadraticCurveTo(bw / 2, bh / 2, bw / 2 - r, bh / 2);
    c.closePath();
    c.fill();

    c.shadowBlur = 0;

    const capGrad = c.createLinearGradient(-bw / 4.4, 0, bw / 4.4, 0);
    capGrad.addColorStop(0, capsuleColor);
    capGrad.addColorStop(0.35, capsuleAccent);
    capGrad.addColorStop(0.7, capsuleColor);
    capGrad.addColorStop(1, glassColors.dark);

    c.fillStyle = capGrad;
    c.beginPath();
    const capTop = -bh / 2 - bh / 4;
    const capBottom = -bh / 2.8 - 4;
    c.rect(-bw / 4.4, capTop, (bw / 4.4) * 2, capBottom - capTop);
    c.fill();

    c.fillStyle = capsuleColor;
    c.fillRect(-bw / 4.1, capTop, (bw / 4.1) * 2, 2.5);

    c.fillStyle = glassColors.mid;
    c.fillRect(-bw / 4.3, capBottom, (bw / 4.3) * 2, 2);

    c.save();
    c.fillStyle = labelBg;
    c.strokeStyle = bType === 'CHARDONNAY' ? '#fbbf24' : 'rgba(0,0,0,0.12)';
    c.lineWidth = 1;

    c.beginPath();
    const lw = bw * 0.86;
    const lh = bh * 0.32;
    const lx = -lw / 2;
    const ly = -bh / 9;
    c.rect(lx, ly, lw, lh);
    c.fill();
    c.stroke();

    c.strokeStyle = labelSubText;
    c.lineWidth = 0.5;
    c.strokeRect(lx + 1.5, ly + 1.5, lw - 3, lh - 3);

    const cx_crest = 0;
    const cy_crest = ly + lh * 0.22;

    if (conf.crest === 'shield-k') {
      c.fillStyle = '#be123c';
      c.beginPath();
      c.moveTo(cx_crest - 3, cy_crest - 4);
      c.lineTo(cx_crest + 3, cy_crest - 4);
      c.lineTo(cx_crest + 3, cy_crest);
      c.quadraticCurveTo(cx_crest + 3, cy_crest + 4, cx_crest, cy_crest + 5);
      c.quadraticCurveTo(cx_crest - 3, cy_crest + 4, cx_crest - 3, cy_crest);
      c.closePath();
      c.fill();

      c.fillStyle = '#ffffff';
      c.font = 'bold 5px Georgia, serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('K', cx_crest, cy_crest + 0.3);
    } else if (conf.crest === 'wreath-s') {
      c.strokeStyle = '#d97706';
      c.lineWidth = 0.6;
      c.beginPath();
      c.arc(cx_crest, cy_crest, 3.2, 0, Math.PI * 2);
      c.stroke();
      c.fillStyle = '#d97706';
      c.font = '900 4.5px sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('S', cx_crest, cy_crest);
    } else if (conf.crest === 'leaf') {
      c.fillStyle = '#15803d';
      c.beginPath();
      c.ellipse(cx_crest, cy_crest, 2, 3.5, Math.PI / 4, 0, Math.PI * 2);
      c.fill();
    } else if (conf.crest === 'crown') {
      c.fillStyle = '#fbbf24';
      c.font = '6px sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('👑', cx_crest, cy_crest);
    } else if (conf.crest === 'rose') {
      c.fillStyle = '#db2777';
      c.beginPath();
      c.arc(cx_crest, cy_crest, 2.5, 0, Math.PI * 2);
      c.fill();
    } else if (conf.crest === 'diamond') {
      c.fillStyle = '#1e3a8a';
      c.beginPath();
      c.moveTo(cx_crest, cy_crest - 3.5);
      c.lineTo(cx_crest + 2.8, cy_crest);
      c.lineTo(cx_crest, cy_crest + 3.5);
      c.lineTo(cx_crest - 2.8, cy_crest);
      c.closePath();
      c.fill();
    } else if (conf.crest === 'star') {
      c.fillStyle = '#eab308';
      c.font = '7px sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('★', cx_crest, cy_crest);
    } else if (conf.crest === 'sun') {
      c.fillStyle = '#f59e0b';
      c.beginPath();
      c.arc(cx_crest, cy_crest, 2.5, 0, Math.PI * 2);
      c.fill();
    } else if (conf.crest === 'grapes') {
      c.fillStyle = '#7c3aed';
      for (let gx of [-1, 1]) {
        c.beginPath();
        c.arc(cx_crest + gx, cy_crest - 0.8, 1.2, 0, Math.PI * 2);
        c.fill();
      }
      c.beginPath();
      c.arc(cx_crest, cy_crest + 1, 1.2, 0, Math.PI * 2);
      c.fill();
    } else {
      c.fillStyle = '#475569';
      c.beginPath();
      c.moveTo(cx_crest - 2.8, cy_crest - 3.5);
      c.lineTo(cx_crest + 2.8, cy_crest - 3.5);
      c.lineTo(cx_crest + 2, cy_crest + 2);
      c.lineTo(cx_crest, cy_crest + 4);
      c.lineTo(cx_crest - 2, cy_crest + 2);
      c.closePath();
      c.fill();
    }

    c.fillStyle = labelText;
    c.font = 'bold 4.5px Georgia, serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(wineName, 0, ly + lh * 0.46);

    c.fillStyle = labelText;
    c.font = '900 5.5px Georgia, serif';
    c.fillText(wineSub, 0, ly + lh * 0.58);

    if (conf.sketch === 'bridge') {
      c.strokeStyle = 'rgba(120, 53, 15, 0.45)';
      c.lineWidth = 0.65;
      c.beginPath();
      c.moveTo(-bw * 0.35, ly + lh * 0.74);
      c.quadraticCurveTo(0, ly + lh * 0.61, bw * 0.35, ly + lh * 0.74);
      c.moveTo(-bw * 0.22, ly + lh * 0.77);
      c.quadraticCurveTo(0, ly + lh * 0.65, bw * 0.22, ly + lh * 0.77);
      c.stroke();

      c.beginPath();
      c.lineWidth = 0.45;
      for (let tx = -bw * 0.25; tx <= bw * 0.25; tx += 4.5) {
        c.moveTo(tx, ly + lh * 0.66);
        c.lineTo(tx, ly + lh * 0.74);
      }
      c.stroke();
    } else if (conf.sketch === 'hills') {
      c.strokeStyle = 'rgba(5, 150, 105, 0.45)';
      c.lineWidth = 0.65;
      c.beginPath();
      c.moveTo(-bw * 0.35, ly + lh * 0.72);
      c.quadraticCurveTo(-bw * 0.1, ly + lh * 0.64, bw * 0.15, ly + lh * 0.76);
      c.moveTo(-bw * 0.15, ly + lh * 0.76);
      c.quadraticCurveTo(bw * 0.1, ly + lh * 0.65, bw * 0.35, ly + lh * 0.7);
      c.stroke();
    } else if (conf.sketch === 'vines') {
      c.strokeStyle = 'rgba(236, 72, 153, 0.45)';
      c.lineWidth = 0.6;
      c.beginPath();
      c.moveTo(-bw * 0.35, ly + lh * 0.7);
      c.bezierCurveTo(-bw * 0.15, ly + lh * 0.6, bw * 0.15, ly + lh * 0.78, bw * 0.35, ly + lh * 0.7);
      c.stroke();
    } else if (conf.sketch === 'sun') {
      c.strokeStyle = 'rgba(217, 119, 6, 0.45)';
      c.lineWidth = 0.55;
      c.beginPath();
      c.arc(0, ly + lh * 0.7, 3.8, 0, Math.PI * 2);
      c.stroke();
      c.beginPath();
      for (let a = 0; a < Math.PI * 2; a += Math.PI / 4) {
        c.moveTo(Math.cos(a) * 4.5, ly + lh * 0.7 + Math.sin(a) * 4.5);
        c.lineTo(Math.cos(a) * 7, ly + lh * 0.7 + Math.sin(a) * 7);
      }
      c.stroke();
    } else if (conf.sketch === 'evergreens') {
      c.strokeStyle = 'rgba(37, 99, 235, 0.45)';
      c.lineWidth = 0.6;
      c.beginPath();
      for (let tx of [-bw * 0.18, 0, bw * 0.18]) {
        c.moveTo(tx, ly + lh * 0.58);
        c.lineTo(tx, ly + lh * 0.76);
        c.moveTo(tx, ly + lh * 0.6);
        c.lineTo(tx - 3.2, ly + lh * 0.66);
        c.moveTo(tx, ly + lh * 0.6);
        c.lineTo(tx + 3.2, ly + lh * 0.66);
        c.moveTo(tx, ly + lh * 0.66);
        c.lineTo(tx - 4, ly + lh * 0.73);
        c.moveTo(tx, ly + lh * 0.66);
        c.lineTo(tx + 4, ly + lh * 0.73);
      }
      c.stroke();
    } else if (conf.sketch === 'cabin') {
      c.strokeStyle = 'rgba(91, 33, 182, 0.45)';
      c.lineWidth = 0.65;
      c.beginPath();
      c.rect(-bw * 0.18, ly + lh * 0.65, bw * 0.36, lh * 0.11);
      c.moveTo(-bw * 0.22, ly + lh * 0.65);
      c.lineTo(0, ly + lh * 0.58);
      c.lineTo(bw * 0.22, ly + lh * 0.65);
      c.stroke();
    } else {
      c.strokeStyle = 'rgba(148, 163, 184, 0.35)';
      c.lineWidth = 0.65;
      c.beginPath();
      c.moveTo(-bw * 0.32, ly + lh * 0.76);
      c.lineTo(-bw * 0.1, ly + lh * 0.62);
      c.lineTo(bw * 0.12, ly + lh * 0.74);
      c.lineTo(bw * 0.32, ly + lh * 0.63);
      c.stroke();
    }

    c.fillStyle = labelSubText;
    c.font = 'bold 3.8px Georgia, serif';
    c.fillText(wineSubline, 0, ly + lh * 0.88);

    c.fillStyle = labelSubText;
    c.font = '5px monospace';
    c.fillText(wineYear, 0, ly + lh * 0.94);
    c.restore();

    const shineGradLeft = c.createLinearGradient(-bw / 3.2, 0, -bw / 5, 0);
    shineGradLeft.addColorStop(0, 'rgba(255, 255, 255, 0.24)');
    shineGradLeft.addColorStop(1, 'rgba(255, 255, 255, 0)');
    c.fillStyle = shineGradLeft;
    c.beginPath();
    c.rect(-bw / 3.2, -bh / 2.3, bw / 8, bh * 0.86);
    c.fill();

    const shineGradRight = c.createLinearGradient(bw / 5, 0, bw / 3.2, 0);
    shineGradRight.addColorStop(0, 'rgba(255, 255, 255, 0)');
    shineGradRight.addColorStop(1, 'rgba(255, 255, 255, 0.08)');
    c.fillStyle = shineGradRight;
    c.beginPath();
    c.rect(bw / 5, -bh / 2.3, bw / 8, bh * 0.86);
    c.fill();

    c.restore();
  }

  private drawConveyorBelt(c: CanvasRenderingContext2D, time: number, currentSpeed: number) {
    c.save();
    const beltY = 310;
    const beltHeight = 40;

    c.fillStyle = '#1c1c1e';
    c.fillRect(0, beltY, this.logicalWidth, beltHeight);

    c.strokeStyle = '#2d2d30';
    c.lineWidth = 4;
    const treadSpacing = 24;
    const treadOffset = (time * 0.05 * currentSpeed) % treadSpacing;
    for (let x = -treadSpacing; x < this.logicalWidth + treadSpacing; x += treadSpacing) {
      c.beginPath();
      c.moveTo(x + treadOffset, beltY);
      c.lineTo(x + treadOffset - 12, beltY + beltHeight);
      c.stroke();
    }

    c.fillStyle = '#111112';
    c.fillRect(0, beltY - 4, this.logicalWidth, 4);
    c.fillRect(0, beltY + beltHeight, this.logicalWidth, 4);

    c.fillStyle = '#d4af37';
    c.fillRect(0, beltY - 2, this.logicalWidth, 1.5);
    c.fillRect(0, beltY + beltHeight + 2, this.logicalWidth, 1.5);

    const numRollers = 7;
    const rollerSpacing = this.logicalWidth / numRollers;
    c.fillStyle = '#3a3a3c';
    c.strokeStyle = '#8e8e93';
    c.lineWidth = 1.5;
    for (let i = 0; i <= numRollers; i++) {
      const rx = (i * rollerSpacing + (time * 0.05 * currentSpeed)) % (this.logicalWidth + 100) - 50;
      const ry = beltY + beltHeight + 14;

      c.beginPath();
      c.arc(rx, ry, 11, 0, Math.PI * 2);
      c.fill();
      c.stroke();

      c.fillStyle = '#1c1c1e';
      c.beginPath();
      c.arc(rx, ry, 4, 0, Math.PI * 2);
      c.fill();

      c.save();
      c.translate(rx, ry);
      c.rotate(time * 0.008 * currentSpeed);
      c.strokeStyle = '#d4af37';
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(-9, 0);
      c.lineTo(9, 0);
      c.moveTo(0, -9);
      c.lineTo(0, 9);
      c.stroke();
      c.restore();

      c.fillStyle = '#3a3a3c';
    }

    c.restore();
  }

  private drawLaserBeams(ctx: CanvasRenderingContext2D) {
    for (let i = this.arenaState.lasers.length - 1; i >= 0; i--) {
      const laser = this.arenaState.lasers[i];
      laser.life += 0.12;
      if (laser.life >= 1) {
        this.arenaState.lasers.splice(i, 1);
        continue;
      }

      const alpha = 1 - laser.life;
      ctx.save();
      ctx.strokeStyle = `rgba(212, 175, 55, ${alpha})`;
      ctx.lineWidth = 5 * alpha;
      ctx.shadowColor = '#d4af37';
      ctx.shadowBlur = 18;

      ctx.beginPath();
      ctx.moveTo(laser.startX, laser.startY);
      ctx.lineTo(laser.endX, laser.endY);
      ctx.stroke();

      ctx.strokeStyle = `rgba(255, 255, 255, ${alpha})`;
      ctx.lineWidth = 1.8 * alpha;
      ctx.beginPath();
      ctx.moveTo(laser.startX, laser.startY);
      ctx.lineTo(laser.endX, laser.endY);
      ctx.stroke();

      ctx.fillStyle = `rgba(255, 250, 210, ${alpha})`;
      ctx.beginPath();
      ctx.arc(laser.endX, laser.endY, 7 * alpha, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  private drawParticles(ctx: CanvasRenderingContext2D) {
    for (let i = this.arenaState.particles.length - 1; i >= 0; i--) {
      const p = this.arenaState.particles[i];
      const pType = p.type || 'glass';

      if (pType === 'glass') {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.3;
        p.vx *= 0.985;
        p.rotation += p.rotSpeed;
        p.alpha -= 0.024;
      } else if (pType === 'fire') {
        p.x += p.vx;
        p.y += p.vy;
        p.vy -= 0.03;
        p.vx *= 0.94;
        p.vy *= 0.94;
        p.size = Math.max(0.1, p.size * 0.95);
        p.alpha -= 0.025;
      } else if (pType === 'smoke') {
        p.x += p.vx;
        p.y += p.vy;
        p.vy -= 0.14;
        p.vx *= 0.96;
        p.vy *= 0.96;
        p.size += 0.4;
        p.alpha -= 0.015;
      } else if (pType === 'shockwave') {
        p.size += 8.0;
        p.alpha -= 0.045;
      }

      if (p.alpha <= 0 || p.size <= 0.1) {
        this.arenaState.particles.splice(i, 1);
        continue;
      }

      ctx.save();
      ctx.globalAlpha = p.alpha;

      if (pType === 'glass') {
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.moveTo(-p.size / 2, -p.size / 2);
        ctx.lineTo(p.size / 2, -p.size / 3);
        ctx.lineTo(p.size / 3, p.size / 2);
        ctx.lineTo(-p.size / 3, p.size / 2);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.globalAlpha = p.alpha * 0.45;
        ctx.fillRect(-p.size / 4, -p.size / 4, p.size / 4, p.size / 2);
      } else if (pType === 'fire') {
        ctx.translate(p.x, p.y);
        ctx.shadowColor = p.color;
        ctx.shadowBlur = p.size * 1.5;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(0, 0, p.size, 0, Math.PI * 2);
        ctx.fill();
      } else if (pType === 'smoke') {
        ctx.translate(p.x, p.y);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(0, 0, p.size, 0, Math.PI * 2);
        ctx.fill();
      } else if (pType === 'shockwave') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 4 * p.alpha;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawGunAndHands(c: CanvasRenderingContext2D, time: number) {
    const gx = 400;
    const gy = 370;

    c.save();
    const breath = Math.sin(time * 0.0035) * 1.5;

    c.fillStyle = '#0a0a0c';
    c.beginPath();
    c.moveTo(gx - 75, this.logicalHeight);
    c.lineTo(gx - 35, gy + 75 + breath);
    c.lineTo(gx + 35, gy + 75 + breath);
    c.lineTo(gx + 75, this.logicalHeight);
    c.fill();

    c.strokeStyle = '#27272a';
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(gx - 75, this.logicalHeight);
    c.lineTo(gx - 35, gy + 75 + breath);
    c.moveTo(gx + 75, this.logicalHeight);
    c.lineTo(gx + 35, gy + 75 + breath);
    c.stroke();

    c.strokeStyle = 'rgba(212, 175, 55, 0.4)';
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(gx - 55, this.logicalHeight);
    c.lineTo(gx - 30, gy + 75 + breath);
    c.moveTo(gx + 55, this.logicalHeight);
    c.lineTo(gx + 30, gy + 75 + breath);
    c.stroke();

    c.fillStyle = '#1c1c1e';
    c.beginPath();
    c.arc(gx + 12, gy + 65 + breath, 22, 0, Math.PI * 2);
    c.arc(gx - 12, gy + 68 + breath, 24, 0, Math.PI * 2);
    c.fill();

    c.fillStyle = '#d4af37';
    c.beginPath();
    c.arc(gx + 12, gy + 62 + breath, 6, 0, Math.PI * 2);
    c.arc(gx - 12, gy + 65 + breath, 7, 0, Math.PI * 2);
    c.fill();

    c.fillStyle = '#111317';
    c.fillRect(gx - 14, gy + 45 + breath, 28, 40);

    c.strokeStyle = '#2d3748';
    c.lineWidth = 3;
    c.beginPath();
    c.arc(gx, gy + 55 + breath, 12, 0, Math.PI, false);
    c.stroke();

    c.strokeStyle = '#d4af37';
    c.lineWidth = 2.5;
    c.beginPath();
    c.moveTo(gx + 2, gy + 50 + breath);
    c.quadraticCurveTo(gx - 4, gy + 55 + breath, gx - 5, gy + 60 + breath);
    c.stroke();

    c.fillStyle = '#1e2024';
    c.fillRect(gx - 16, gy + breath, 32, 60);

    c.strokeStyle = '#0e0f11';
    c.lineWidth = 1.5;
    for (let i = 0; i < 6; i++) {
      const sy = gy + 32 + i * 4 + breath;
      c.beginPath();
      c.moveTo(gx - 15, sy);
      c.lineTo(gx - 10, sy);
      c.moveTo(gx + 10, sy);
      c.lineTo(gx + 15, sy);
      c.stroke();
    }

    c.fillStyle = '#d4af37';
    c.fillRect(gx - 15, gy + 12 + breath, 4, 18);
    c.fillRect(gx + 11, gy + 12 + breath, 4, 18);
    c.fillRect(gx - 2, gy + 16 + breath, 4, 25);

    const goldGrad = c.createLinearGradient(gx - 18, 0, gx + 18, 0);
    goldGrad.addColorStop(0, '#996515');
    goldGrad.addColorStop(0.3, '#fbbf24');
    goldGrad.addColorStop(0.5, '#fffbeb');
    goldGrad.addColorStop(0.7, '#fbbf24');
    goldGrad.addColorStop(1, '#996515');

    c.fillStyle = goldGrad;
    c.fillRect(gx - 18, gy - 8 + breath, 36, 12);

    c.fillStyle = '#111317';
    c.fillRect(gx - 14, gy - 5 + breath, 6, 3);
    c.fillRect(gx + 8, gy - 5 + breath, 6, 3);
    c.fillRect(gx - 3, gy - 8 + breath, 6, 2);

    c.fillStyle = '#22c55e';
    c.beginPath();
    c.arc(gx, gy - 6 + breath, 1.5, 0, Math.PI * 2);
    c.fill();

    c.fillStyle = '#22c55e';
    c.beginPath();
    c.arc(gx - 12, gy + 52 + breath, 1.2, 0, Math.PI * 2);
    c.arc(gx + 12, gy + 52 + breath, 1.2, 0, Math.PI * 2);
    c.fill();

    const laserPulse = 2 + Math.abs(Math.sin(time * 0.015)) * 1.8;
    c.fillStyle = '#ef4444';
    c.beginPath();
    c.arc(gx, gy + breath, laserPulse, 0, Math.PI * 2);
    c.fill();

    c.strokeStyle = 'rgba(239, 68, 68, 0.4)';
    c.lineWidth = 1;
    c.beginPath();
    c.arc(gx, gy + breath, laserPulse + 3, 0, Math.PI * 2);
    c.stroke();

    c.restore();
  }

  private drawBulletAmmunition(c: CanvasRenderingContext2D) {
    c.save();
    c.shadowColor = 'rgba(212, 175, 55, 0.4)';
    c.shadowBlur = 6;

    const drawOneBullet = (bx: number, by: number) => {
      c.fillStyle = '#fbbf24';
      c.beginPath();
      c.moveTo(bx - 3.5, by);
      c.quadraticCurveTo(bx, by - 12, bx + 3.5, by);
      c.closePath();
      c.fill();

      c.fillStyle = '#b45309';
      c.fillRect(bx - 3.5, by, 7, 14);

      c.fillStyle = '#1c1917';
      c.fillRect(bx - 3.5, by + 12, 7, 1.5);

      c.fillStyle = '#d97706';
      c.fillRect(bx - 3.5, by + 14, 7, 2.5);
    };

    for (let i = 0; i < 5; i++) {
      drawOneBullet(40 + i * 20, this.logicalHeight - 16);
    }

    for (let i = 0; i < 5; i++) {
      drawOneBullet(this.logicalWidth - 40 - i * 20, this.logicalHeight - 16);
    }

    c.restore();
  }

  private drawStaticCrosshair(c: CanvasRenderingContext2D, time: number) {
    const cx = 400;
    const cy = 265;

    c.save();
    const pulse = Math.sin(time * 0.01) * 1.5;
    const radius = 17 + pulse;

    c.strokeStyle = 'rgba(239, 68, 68, 0.15)';
    c.lineWidth = 1;
    c.beginPath();
    c.arc(cx, cy, radius + 4, 0, Math.PI * 2);
    c.stroke();

    c.fillStyle = '#ef4444';
    c.beginPath();
    c.arc(cx, cy, 1.5, 0, Math.PI * 2);
    c.fill();

    const tWidth = 4.5;
    const tHeight = 7.5;

    c.beginPath();
    c.moveTo(cx, cy - radius);
    c.lineTo(cx - tWidth, cy - radius - tHeight);
    c.lineTo(cx + tWidth, cy - radius - tHeight);
    c.closePath();
    c.fill();

    c.beginPath();
    c.moveTo(cx, cy + radius);
    c.lineTo(cx - tWidth, cy + radius + tHeight);
    c.lineTo(cx + tWidth, cy + radius + tHeight);
    c.closePath();
    c.fill();

    c.beginPath();
    c.moveTo(cx - radius, cy);
    c.lineTo(cx - radius - tHeight, cy - tWidth);
    c.lineTo(cx - radius - tHeight, cy + tWidth);
    c.closePath();
    c.fill();

    c.beginPath();
    c.moveTo(cx + radius, cy);
    c.lineTo(cx + radius + tHeight, cy - tWidth);
    c.lineTo(cx + radius + tHeight, cy + tWidth);
    c.closePath();
    c.fill();

    c.restore();
  }

  ngOnDestroy() {
    if (this.devToolsCheckInterval) clearInterval(this.devToolsCheckInterval);
    if (this.loaderInterval) clearInterval(this.loaderInterval);
    if (this.animationId) cancelAnimationFrame(this.animationId);
    if (this.resizeObserver) this.resizeObserver.disconnect();
    if (this.blastTimer) clearTimeout(this.blastTimer);
    if (this.fadeTimer) clearTimeout(this.fadeTimer);
    if (this.sparkInterval) clearInterval(this.sparkInterval);
    window.removeEventListener('touchmove', this.touchMoveHandler);
  }
}