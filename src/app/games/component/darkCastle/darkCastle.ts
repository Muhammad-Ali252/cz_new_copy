import { Component, OnInit, OnDestroy, ViewChild, signal, computed, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subject, takeUntil } from 'rxjs';
import { GameEngineApiService } from '../../../Services/game-engine-api.service';
import { GameWalletPanelComponent } from '../../shared/game-wallet-panel/game-wallet-panel.component';
import { GameBackButtonComponent } from '../../shared/game-back-button/game-back-button.component';
import { GameBetLimitsService } from '../../../Services/game-bet-limits.service';
import { GameToastService } from '../../../Services/game-toast.service';
import { GameLoadingScreenComponent } from '../../shared/game-loading-screen/game-loading-screen.component';
import { VaultWinService } from '../../../Services/vault-win.service';

const GAME_CODE = 'DARKCASTLE';

export interface SymbolDef {
  id: string;
  name: string;
  img: string;
  color: string;
  isSpecial?: boolean;
  payouts: number[]; // Index corresponds to match count (0..6)
}

export interface WinningLine {
  lineIndex: number;
  symbolId: string;
  matchCount: number;
  payout: number;
  positions: { reel: number; row: number }[];
}

export interface BonusItem {
  id: number;
  revealed: boolean;
  type: 'cash' | 'multiplier' | 'climb';
  value: number;
  label: string;
  icon: string;
}

export interface BonusRow {
  tier: number;
  title: string;
  unlocked: boolean;
  items: BonusItem[];
}

@Component({
  selector: 'app-dark-castle',
  standalone: true,
  imports: [CommonModule, FormsModule, GameWalletPanelComponent, GameBackButtonComponent, GameLoadingScreenComponent],
  templateUrl: './darkCastle.html',
  styleUrl: './darkCastle.css',
})
export class DarkCastleComponent implements OnInit, OnDestroy {
  private vaultWin = inject(VaultWinService);
  @ViewChild('walletPanel') walletPanel!: GameWalletPanelComponent;
  isLoading = signal(true);
  private readonly destroy$ = new Subject<void>();
  private toastr = inject(GameToastService).forGame('dark-castle');
  customerId = '';
  minBet = 0.20;
  maxBet = 16.00;

  // --- Game Config & Constants ---
  readonly NUM_REELS = 6;
  readonly NUM_ROWS = 4;
  readonly NUM_LINES = 80;

  // Available bets per spin
  readonly BET_OPTIONS: number[] = [0.20, 0.40, 0.80, 1.60, 2.40, 4.00, 8.00, 16.00];

  // 80 Paylines: Matrix of [line 0..79][reel 0..5] = row index (0..3)
  readonly PAYLINES: number[][] = [
    [1, 1, 1, 1, 1, 1], // 1
    [2, 2, 2, 2, 2, 2], // 2
    [0, 0, 0, 0, 0, 0], // 3
    [3, 3, 3, 3, 3, 3], // 4
    [0, 0, 1, 2, 1, 0], // 5
    [3, 3, 2, 1, 2, 3], // 6
    [1, 1, 2, 3, 2, 1], // 7
    [2, 2, 1, 0, 1, 2], // 8
    [0, 0, 1, 0, 1, 0], // 9
    [0, 3, 2, 3, 3, 3], // 10
    [1, 2, 1, 1, 2, 1], // 11
    [2, 2, 2, 2, 1, 2], // 12
    [0, 1, 0, 1, 0, 1], // 13
    [0, 2, 3, 2, 3, 2], // 14
    [0, 0, 0, 1, 1, 0], // 15
    [3, 3, 2, 2, 3, 3], // 16
    [1, 0, 2, 2, 0, 1], // 17
    [2, 2, 1, 1, 2, 2], // 18
    [1, 1, 2, 2, 1, 1], // 19
    [1, 1, 0, 0, 1, 1], // 20
    [0, 1, 1, 1, 1, 0], // 21
    [3, 2, 2, 2, 2, 3], // 22
    [0, 2, 2, 2, 2, 0], // 23
    [2, 1, 1, 1, 1, 2], // 24
    [1, 3, 3, 3, 3, 1], // 25
    [2, 1, 1, 1, 1, 2], // 26
    [0, 3, 3, 3, 3, 0], // 27
    [1, 1, 1, 1, 1, 3], // 28
    [0, 3, 3, 3, 3, 0], // 29
    [2, 1, 1, 1, 1, 2], // 30
    [0, 0, 3, 3, 0, 0], // 31
    [3, 3, 1, 1, 3, 3], // 32
    [0, 0, 3, 3, 0, 0], // 33
    [3, 3, 1, 1, 3, 3], // 34
    [0, 0, 2, 2, 0, 0], // 35
    [3, 3, 0, 0, 3, 3], // 36
    [0, 1, 2, 3, 3, 3], // 37
    [3, 2, 1, 0, 0, 0], // 38
    [0, 0, 1, 2, 3, 3], // 39
    [3, 3, 2, 1, 0, 0], // 40
    [0, 1, 2, 2, 2, 2], // 41
    [3, 2, 1, 1, 1, 1], // 42
    [0, 0, 0, 0, 1, 2], // 43
    [3, 3, 3, 3, 2, 1], // 44
    [1, 1, 2, 3, 3, 3], // 45
    [2, 2, 1, 0, 0, 0], // 46
    [1, 1, 1, 1, 2, 3], // 47
    [2, 2, 2, 2, 1, 0], // 48
    [0, 1, 0, 1, 0, 1], // 49
    [3, 2, 3, 2, 3, 2], // 50
    [1, 2, 1, 2, 1, 2], // 51
    [2, 1, 2, 1, 2, 1], // 52
    [2, 3, 2, 3, 2, 3], // 53
    [1, 0, 1, 0, 1, 0], // 54
    [0, 2, 0, 2, 0, 2], // 55
    [1, 3, 1, 3, 1, 3], // 56
    [2, 0, 2, 0, 2, 0], // 57
    [3, 1, 3, 1, 3, 1], // 58
    [0, 3, 0, 3, 0, 3], // 59
    [3, 0, 3, 0, 3, 0], // 60
    [0, 1, 2, 3, 2, 1], // 61
    [3, 2, 1, 0, 1, 2], // 62
    [1, 2, 3, 2, 1, 0], // 63
    [2, 1, 0, 1, 2, 3], // 64
    [0, 1, 2, 3, 2, 3], // 65
    [3, 2, 1, 0, 1, 0], // 66
    [0, 2, 1, 0, 2, 3], // 67
    [3, 1, 2, 3, 1, 0], // 68
    [0, 1, 3, 1, 0, 2], // 69
    [3, 2, 0, 2, 3, 1], // 70
    [1, 2, 3, 2, 3, 2], // 71
    [2, 1, 0, 1, 0, 1], // 72
    [1, 0, 1, 2, 1, 0], // 73
    [2, 3, 2, 1, 2, 3], // 74
    [1, 2, 1, 0, 1, 2], // 75
    [2, 1, 2, 3, 2, 1], // 76
    [0, 3, 3, 3, 3, 0], // 77
    [3, 0, 0, 0, 0, 3], // 78
    [0, 1, 2, 1, 2, 3], // 79
    [3, 2, 1, 2, 1, 0]  // 80
  ];

  // Paytable definitions with exact values from user uploaded images
  readonly SYMBOLS: Record<string, SymbolDef> = {
    wild: {
      id: 'wild',
      name: 'Wild Lips',
      img: 'assets/symbols/wild.webp',
      color: '#ff0055',
      isSpecial: true,
      payouts: [0, 0, 0, 20, 50, 200, 500]
    },
    bonus: {
      id: 'bonus',
      name: 'Secret Bonus',
      img: 'assets/symbols/bonus.webp',
      color: '#eab308',
      isSpecial: true,
      payouts: [0, 0, 0, 1, 5, 10, 50]
    },
    scatter: {
      id: 'scatter',
      name: 'Dark Castle Scatter',
      img: 'assets/symbols/scatter.webp',
      color: '#38bdf8',
      isSpecial: true,
      payouts: [0, 0, 0, 2, 10, 50, 200]
    },
    vampire_female: {
      id: 'vampire_female',
      name: 'Vampire Countess',
      img: 'assets/symbols/vampire_female.webp',
      color: '#e11d48',
      payouts: [0, 0, 0, 15, 40, 100, 400]
    },
    vampire_male: {
      id: 'vampire_male',
      name: 'Vampire Count',
      img: 'assets/symbols/vampire_male.webp',
      color: '#8b5cf6',
      payouts: [0, 0, 0, 15, 40, 80, 300]
    },
    werewolf: {
      id: 'werewolf',
      name: 'Snarling Werewolf',
      img: 'assets/symbols/werewolf.webp',
      color: '#64748b',
      payouts: [0, 0, 0, 10, 20, 60, 250]
    },
    raven: {
      id: 'raven',
      name: 'Night Raven',
      img: 'assets/symbols/raven.webp',
      color: '#0284c7',
      payouts: [0, 0, 0, 10, 20, 60, 250]
    },
    rat: {
      id: 'rat',
      name: 'Demon Rat',
      img: 'assets/symbols/rat.webp',
      color: '#d97706',
      payouts: [0, 0, 0, 10, 20, 60, 250]
    },
    chalice: {
      id: 'chalice',
      name: 'Blood Chalice',
      img: 'assets/symbols/chalice.webp',
      color: '#dc2626',
      payouts: [0, 0, 0, 5, 10, 40, 200]
    },
    dagger: {
      id: 'dagger',
      name: 'Athame Dagger',
      img: 'assets/symbols/dagger.webp',
      color: '#06b6d4',
      payouts: [0, 0, 0, 5, 10, 40, 200]
    },
    demon: {
      id: 'demon',
      name: 'Demon Horned Mask',
      img: 'assets/symbols/demon.webp',
      color: '#9333ea',
      payouts: [0, 0, 0, 5, 10, 40, 200]
    },
    heart: {
      id: 'heart',
      name: 'Amber Heart Locket',
      img: 'assets/symbols/heart.webp',
      color: '#f59e0b',
      payouts: [0, 0, 0, 5, 10, 30, 150]
    },
    candles: {
      id: 'candles',
      name: 'Silver Candelabra',
      img: 'assets/symbols/candles.webp',
      color: '#cbd5e1',
      payouts: [0, 0, 0, 5, 10, 30, 150]
    },
    ring: {
      id: 'ring',
      name: 'Emerald Ring',
      img: 'assets/symbols/ring.webp',
      color: '#10b981',
      payouts: [0, 0, 0, 5, 10, 30, 150]
    }
  };

  readonly SYMBOL_LIST = Object.values(this.SYMBOLS);

  // --- Reactive Signals & State ---
  balance = signal<number>(100.00);
  currentBet = signal<number>(0.80); // Default to $0.80
  lastWin = signal<number>(0.00);
  displayWin = signal<number>(0.00);

  // Progressive Jackpots
  grandJackpot = signal<number>(1651.34);
  majorJackpot = signal<number>(520.44);
  minorJackpot = signal<number>(108.03);
  miniJackpot = signal<number>(22.44);


  // Reel State (6 reels x 4 visible rows)
  grid = signal<string[][]>([
    ['vampire_male', 'vampire_female', 'wild', 'scatter'],
    ['chalice', 'rat', 'raven', 'werewolf'],
    ['candles', 'heart', 'demon', 'dagger'],
    ['werewolf', 'chalice', 'scatter', 'ring'],
    ['chalice', 'vampire_male', 'candles', 'dagger'],
    ['wild', 'werewolf', 'heart', 'heart']
  ]);

  batSubSymbols = signal<boolean[][]>([
    [false, false, false, false],
    [false, false, false, false],
    [false, false, false, false],
    [false, false, false, false],
    [false, false, false, false],
    [false, false, false, false]
  ]);

  // Real Reel Spinning models
  isSpinning = signal<boolean>(false);
  reelSpinning = signal<boolean[]>([false, false, false, false, false, false]);
  reelStopping = signal<boolean[]>([false, false, false, false, false, false]);
  reelStrips = signal<string[][]>([[], [], [], [], [], []]);

  // Twin Feature
  twinReels = signal<number[]>([1, 2]);
  isTwinActive = signal<boolean>(true);

  // Bat Progression Feature
  batSockets = signal<number[]>([0, 1, 0, 0, 0, 0]);
  wildReelSpins = signal<number[]>([0, 0, 0, 0, 0, 0]);

  // Winning Lines & Effects
  winningLines = signal<WinningLine[]>([]);
  activeLineIndex = signal<number>(-1);
  winningCellHighlights = signal<boolean[][]>([
    [false, false, false, false],
    [false, false, false, false],
    [false, false, false, false],
    [false, false, false, false],
    [false, false, false, false],
    [false, false, false, false]
  ]);

  // Game Modes
  isTurbo = signal<boolean>(false);
  isAutoSpin = signal<boolean>(false);
  autoSpinCount = signal<number>(0);
  soundEnabled = signal<boolean>(true);

  // Darkest Hour Free Games
  isFreeSpins = signal<boolean>(false);
  freeSpinsRemaining = signal<number>(0);
  freeSpinsTotalWon = signal<number>(0);
  freeSpinsInitialCount = signal<number>(10);

  // Vampire's Secret Bonus Game
  isBonusGameActive = signal<boolean>(false);
  bonusRows = signal<BonusRow[]>([]);
  bonusGameCurrentTier = signal<number>(0);
  bonusGameTotalWon = signal<number>(0);
  bonusGameOver = signal<boolean>(false);

  // Modals & Panels
  showPaytableModal = signal<boolean>(false);
  showBigWinModal = signal<boolean>(false);
  bigWinTitle = signal<string>('BIG WIN!');
  bigWinAmount = signal<number>(0);

  // System & Footer Stats
  latency = signal<number>(32);
  transactionId = signal<string>('224397021119194315');

  // Audio Context (Synthesizer)
  private audioCtx: AudioContext | null = null;
  private lineCycleTimer: any = null;
  private autoSpinTimer: any = null;
  private rollingWinTimer: any = null;

  constructor(
    private engine: GameEngineApiService,
    private betLimits: GameBetLimitsService,
  ) {}

  ngOnInit() {
    this.customerId = localStorage.getItem('customerId') || '';
    this.betLimits.load(GAME_CODE).then(l => {
      this.minBet = l.minBet;
      this.maxBet = l.maxBet;
      this.currentBet.set(this.clampBet(this.currentBet()));
    });
    this.initAudio();
    this.initReelStrips();
    this.randomizeTwinReels();
    this.updateTransactionId();
  }

  ngOnDestroy() {
    this.stopLineCycle();
    if (this.autoSpinTimer) clearTimeout(this.autoSpinTimer);
    if (this.rollingWinTimer) clearInterval(this.rollingWinTimer);
    if (this.audioCtx && this.audioCtx.state !== 'closed') {
      this.audioCtx.close().catch(() => {});
    }
    this.destroy$.next();
    this.destroy$.complete();
  }

  getSocketPos(reelIdx: number, socketNum: number): string {
    const base = 15.8 + reelIdx * 12.6;
    return (socketNum === 1 ? base : base + 4.9) + '%';
  }

  private initReelStrips() {
    const strips: string[][] = [];
    const current = this.grid();
    for (let c = 0; c < this.NUM_REELS; c++) {
      strips.push([...current[c]]);
    }
    this.reelStrips.set(strips);
  }

  // --- Audio Synthesizer ---
  private initAudio() {
    if (typeof window === 'undefined') return;
    try {
      const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioContextClass) {
        this.audioCtx = new AudioContextClass();
      }
    } catch {
      // Audio fallback
    }
  }

  private ensureAudioContext() {
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }
  }

  playSound(type: 'spin' | 'stop' | 'win' | 'bigwin' | 'bat' | 'wildreel' | 'click' | 'bonus_open' | 'bonus_pick') {
    if (!this.soundEnabled() || !this.audioCtx) return;
    this.ensureAudioContext();

    const ctx = this.audioCtx;
    const now = ctx.currentTime;

    switch (type) {
      case 'click': {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(600, now);
        osc.frequency.exponentialRampToValueAtTime(300, now + 0.05);
        gain.gain.setValueAtTime(0.2, now);
        gain.gain.linearRampToValueAtTime(0.01, now + 0.05);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.05);
        break;
      }
      case 'spin': {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(120, now);
        osc.frequency.linearRampToValueAtTime(240, now + 0.35);
        gain.gain.setValueAtTime(0.12, now);
        gain.gain.linearRampToValueAtTime(0.01, now + 0.35);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.35);
        break;
      }
      case 'stop': {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(160, now);
        osc.frequency.exponentialRampToValueAtTime(45, now + 0.1);
        gain.gain.setValueAtTime(0.35, now);
        gain.gain.linearRampToValueAtTime(0.01, now + 0.1);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.1);
        break;
      }
      case 'bat': {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(520, now);
        osc.frequency.exponentialRampToValueAtTime(1040, now + 0.25);
        gain.gain.setValueAtTime(0.25, now);
        gain.gain.linearRampToValueAtTime(0.01, now + 0.3);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.3);
        break;
      }
      case 'wildreel': {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(220, now);
        osc.frequency.exponentialRampToValueAtTime(440, now + 0.4);
        gain.gain.setValueAtTime(0.4, now);
        gain.gain.linearRampToValueAtTime(0.01, now + 0.5);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.5);
        break;
      }
      case 'win': {
        const notes = [440, 554.37, 659.25, 880];
        notes.forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(freq, now + idx * 0.08);
          gain.gain.setValueAtTime(0.25, now + idx * 0.08);
          gain.gain.exponentialRampToValueAtTime(0.01, now + idx * 0.08 + 0.25);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now + idx * 0.08);
          osc.stop(now + idx * 0.08 + 0.25);
        });
        break;
      }
      case 'bigwin': {
        const chords = [
          [523.25, 659.25, 783.99],
          [587.33, 739.99, 880.00],
          [659.25, 830.61, 987.77],
          [1046.50, 1318.51, 1567.98]
        ];
        chords.forEach((chord, cIdx) => {
          chord.forEach(f => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(f, now + cIdx * 0.18);
            gain.gain.setValueAtTime(0.2, now + cIdx * 0.18);
            gain.gain.exponentialRampToValueAtTime(0.01, now + cIdx * 0.18 + 0.35);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(now + cIdx * 0.18);
            osc.stop(now + cIdx * 0.18 + 0.35);
          });
        });
        break;
      }
      case 'bonus_open': {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(110, now);
        osc.frequency.exponentialRampToValueAtTime(55, now + 1.2);
        gain.gain.setValueAtTime(0.5, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 1.2);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 1.2);
        break;
      }
      case 'bonus_pick': {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(659.25, now);
        osc.frequency.exponentialRampToValueAtTime(880, now + 0.2);
        gain.gain.setValueAtTime(0.3, now);
        gain.gain.linearRampToValueAtTime(0.01, now + 0.25);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.25);
        break;
      }
    }
  }

  // --- 40% Table Profit Engine ---
  // Cosmetic grid only - the server (InstantGameServices.PlaceBet via the DARKCASTLE catalog
  // entries in InstantGameCatalog) already decided isWin and the real payout before this runs;
  // this just picks a tier ('loss'/'small'/'medium'/'big') that LOOKS right for that outcome and
  // reuses the existing visual grid builder below. The scatter/bonus-trigger tiers are never
  // selected here - that secondary bonus feature isn't wired into the real-money engine yet, so
  // those downstream code paths stay dead rather than fabricating un-governed payouts.
  private buildCosmeticGrid(isWin: boolean, multiplier: number): { grid: string[][]; batSubs: boolean[][] } {
    let tier: 'loss' | 'small' | 'medium' | 'big';
    if (!isWin) tier = 'loss';
    else if (multiplier >= 20) tier = 'big';
    else if (multiplier >= 4) tier = 'medium';
    else tier = 'small';
    return this.generateTargetGrid(tier);
  }

  private generateTargetGrid(tier: 'loss' | 'small' | 'medium' | 'big' | 'bonus' | 'freespins'): { grid: string[][]; batSubs: boolean[][] } {
    const regularSymbols = ['vampire_female', 'vampire_male', 'werewolf', 'raven', 'rat', 'chalice', 'dagger', 'demon', 'heart', 'candles', 'ring'];
    const highSymbols = ['vampire_female', 'vampire_male', 'werewolf', 'raven', 'rat'];
    const lowSymbols = ['chalice', 'dagger', 'demon', 'heart', 'candles', 'ring'];

    const newGrid: string[][] = [];
    const newBatSubs: boolean[][] = [];

    const twins = this.twinReels();
    const twinSet = new Set<number>(twins);
    if (this.isFreeSpins()) {
      const nextReel = Math.min(this.NUM_REELS - 1, Math.max(...twins) + 1);
      twinSet.add(nextReel);
    }

    for (let c = 0; c < this.NUM_REELS; c++) {
      newGrid[c] = [];
      newBatSubs[c] = [];
      for (let r = 0; r < this.NUM_ROWS; r++) {
        const pool = (tier === 'loss') ? lowSymbols : regularSymbols;
        newGrid[c][r] = pool[Math.floor(Math.random() * pool.length)];
        newBatSubs[c][r] = Math.random() < 0.07;
      }
    }

    if (tier === 'bonus') {
      const bonusCols = [1, 3, 5];
      bonusCols.forEach(col => {
        const row = Math.floor(Math.random() * this.NUM_ROWS);
        newGrid[col][row] = 'bonus';
      });
    } else if (tier === 'freespins') {
      const scatterCols = [0, 2, 4];
      scatterCols.forEach(col => {
        const row = Math.floor(Math.random() * this.NUM_ROWS);
        newGrid[col][row] = 'scatter';
      });
    } else if (tier === 'big') {
      const chosenSym = highSymbols[Math.floor(Math.random() * highSymbols.length)];
      for (let c = 0; c < 5; c++) {
        newGrid[c][1] = Math.random() < 0.35 ? 'wild' : chosenSym;
        newGrid[c][2] = Math.random() < 0.25 ? 'wild' : chosenSym;
      }
    } else if (tier === 'medium') {
      const chosenSym = regularSymbols[Math.floor(Math.random() * regularSymbols.length)];
      for (let c = 0; c < 4; c++) {
        newGrid[c][0] = chosenSym;
      }
    } else if (tier === 'small') {
      const chosenSym = lowSymbols[Math.floor(Math.random() * lowSymbols.length)];
      for (let c = 0; c < 3; c++) {
        newGrid[c][2] = chosenSym;
      }
    } else {
      newGrid[0] = ['candles', 'dagger', 'heart', 'ring'];
      newGrid[1] = ['chalice', 'demon', 'rat', 'werewolf'];
      newGrid[2] = ['ring', 'candles', 'vampire_male', 'heart'];
    }

    const primaryTwin = twins[0];
    for (const twCol of twinSet) {
      if (twCol !== primaryTwin && twCol < this.NUM_REELS) {
        newGrid[twCol] = [...newGrid[primaryTwin]];
        newBatSubs[twCol] = [...newBatSubs[primaryTwin]];
      }
    }

    for (let c = 0; c < this.NUM_REELS; c++) {
      if (this.wildReelSpins()[c] > 0) {
        for (let r = 0; r < this.NUM_ROWS; r++) {
          newGrid[c][r] = 'wild';
          newBatSubs[c][r] = false;
        }
      }
    }

    return { grid: newGrid, batSubs: newBatSubs };
  }

  // --- Real Reel Spinner Physics ---
  // What the server decided the current spin is worth - set once placeInstantBet resolves, read
  // by evaluateSpinResults() instead of trusting whatever the local payline math adds up to.
  private pendingWinAmount = 0;
  private pendingBalance = 0;

  spin() {
    if (this.isSpinning()) return;

    const bet = this.currentBet();
    if (this.balance() < bet && !this.isFreeSpins()) {
      this.toastr.error('Insufficient balance! Add score from the lobby.');
      this.isAutoSpin.set(false);
      return;
    }

    this.stopLineCycle();
    this.winningLines.set([]);
    this.resetWinningHighlights();
    this.lastWin.set(0);
    this.displayWin.set(0);
    this.isSpinning.set(true);
    this.playSound('spin');
    this.randomizeTwinReels();

    if (!this.isFreeSpins()) {
      this.grandJackpot.update(j => +(j + bet * 0.005).toFixed(2));
      this.majorJackpot.update(j => +(j + bet * 0.003).toFixed(2));
      this.minorJackpot.update(j => +(j + bet * 0.002).toFixed(2));
      this.miniJackpot.update(j => +(j + bet * 0.001).toFixed(2));
    } else {
      this.freeSpinsRemaining.update(r => Math.max(0, r - 1));
    }

    // The server (InstantGameServices.PlaceBet via the DARKCASTLE catalog entries) decides
    // win/loss and the real payout before any animation starts - the reel spin below is purely
    // visual, landing on a grid that LOOKS like that outcome (see buildCosmeticGrid).
    this.engine.placeInstantBet(this.customerId, GAME_CODE, bet)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (response) => {
          if (response.responseCode !== 200) {
            this.isSpinning.set(false);
            this.toastr.error(response.errorMessage || 'Spin failed');
            return;
          }
          const data = response.data;
          this.pendingWinAmount = data.winAmount ?? 0;
          this.pendingBalance = data.currentBalance ?? this.balance();

          const outcome = this.buildCosmeticGrid(!!data.isWin, data.multiplier ?? 0);
          this.buildDynamicReelStrips(outcome.grid);

          this.reelSpinning.set([true, true, true, true, true, true]);
          this.reelStopping.set([false, false, false, false, false, false]);

          const turbo = this.isTurbo();
          const baseStopDelay = turbo ? 180 : 800;
          const interval = turbo ? 100 : 350;

          for (let c = 0; c < this.NUM_REELS; c++) {
            const stopTime = baseStopDelay + c * interval;
            setTimeout(() => {
              this.stopReelMechanical(c, outcome.grid[c]);
            }, stopTime);
          }

          const totalDuration = baseStopDelay + this.NUM_REELS * interval + 250;
          setTimeout(() => {
            this.onAllReelsStopped(outcome.grid, outcome.batSubs, bet);
          }, totalDuration);
        },
        error: () => {
          this.isSpinning.set(false);
          this.toastr.error('Spin failed. Please try again.');
        },
      });
  }

  private randomizeTwinReels() {
    const start = Math.floor(Math.random() * (this.NUM_REELS - 1));
    this.twinReels.set([start, start + 1]);
  }

  private buildDynamicReelStrips(targetGrid: string[][]) {
    const regularIds = Object.keys(this.SYMBOLS);
    const strips: string[][] = [];
    const bufferCount = this.isTurbo() ? 8 : 16;

    for (let c = 0; c < this.NUM_REELS; c++) {
      const strip: string[] = [];
      for (let i = 0; i < bufferCount; i++) {
        strip.push(regularIds[Math.floor(Math.random() * regularIds.length)]);
      }
      strip.push(...targetGrid[c]);
      strips.push(strip);
    }
    this.reelStrips.set(strips);
  }

  private stopReelMechanical(reelIndex: number, finalReelSymbols: string[]) {
    const spinning = [...this.reelSpinning()];
    spinning[reelIndex] = false;
    this.reelSpinning.set(spinning);

    const stopping = [...this.reelStopping()];
    stopping[reelIndex] = true;
    this.reelStopping.set(stopping);

    const currentGrid = [...this.grid()];
    currentGrid[reelIndex] = [...finalReelSymbols];
    this.grid.set(currentGrid);

    this.playSound('stop');

    setTimeout(() => {
      const s = [...this.reelStopping()];
      s[reelIndex] = false;
      this.reelStopping.set(s);
    }, 300);
  }

  private onAllReelsStopped(finalGrid: string[][], batSubs: boolean[][], bet: number) {
    this.isSpinning.set(false);
    this.grid.set(finalGrid);
    this.batSubSymbols.set(batSubs);

    this.updateWildReelSpins();
    this.processBatSubSymbols(batSubs);

    setTimeout(() => {
      this.evaluateSpinResults(finalGrid, bet);
    }, 250);
  }

  private updateWildReelSpins() {
    const spins = [...this.wildReelSpins()];
    for (let c = 0; c < this.NUM_REELS; c++) {
      if (spins[c] > 0) {
        spins[c]--;
      }
    }
    this.wildReelSpins.set(spins);
  }

  // --- Bat Progression Feature ---
  private processBatSubSymbols(batSubs: boolean[][]) {
    let batFound = false;
    const currentSockets = [...this.batSockets()];
    const currentWilds = [...this.wildReelSpins()];

    for (let c = 0; c < this.NUM_REELS; c++) {
      const hasBatInReel = batSubs[c].some(hasBat => hasBat);
      if (hasBatInReel) {
        batFound = true;
        this.playSound('bat');

        if (currentSockets[c] < 2) {
          currentSockets[c]++;
          if (currentSockets[c] === 2) {
            currentSockets[c] = 0;
            const wildSpins = Math.floor(Math.random() * 3) + 2;
            currentWilds[c] = wildSpins;
            setTimeout(() => {
              this.playSound('wildreel');
            }, 300);
          }
        }
      }
    }

    if (batFound) {
      this.batSockets.set(currentSockets);
      this.wildReelSpins.set(currentWilds);
    }
  }

  // --- Win Evaluation & 80 Lines Calculation ---
  private evaluateSpinResults(grid: string[][], bet: number) {
    const lineBet = bet / this.NUM_LINES;
    const wins: WinningLine[] = [];
    let totalWin = 0;

    for (let lineIdx = 0; lineIdx < this.PAYLINES.length; lineIdx++) {
      const pattern = this.PAYLINES[lineIdx];
      const lineSymbols = pattern.map((row, col) => grid[col][row]);

      let targetSym = '';
      for (const s of lineSymbols) {
        if (s !== 'wild' && s !== 'scatter' && s !== 'bonus') {
          targetSym = s;
          break;
        }
      }

      if (!targetSym) targetSym = 'wild';

      let matchCount = 0;
      const positions: { reel: number; row: number }[] = [];

      for (let col = 0; col < this.NUM_REELS; col++) {
        const currentSym = lineSymbols[col];
        if (currentSym === targetSym || currentSym === 'wild') {
          matchCount++;
          positions.push({ reel: col, row: pattern[col] });
        } else {
          break;
        }
      }

      if (matchCount >= 3) {
        const symDef = this.SYMBOLS[targetSym];
        if (symDef && symDef.payouts[matchCount] > 0) {
          const payoutMultiplier = symDef.payouts[matchCount];
          const linePayout = +(payoutMultiplier * lineBet).toFixed(2);

          wins.push({
            lineIndex: lineIdx + 1,
            symbolId: targetSym,
            matchCount,
            payout: linePayout,
            positions
          });
          totalWin += linePayout;
        }
      }
    }

    let bonusCount = 0;
    for (let c = 0; c < this.NUM_REELS; c++) {
      for (let r = 0; r < this.NUM_ROWS; r++) {
        if (grid[c][r] === 'bonus') bonusCount++;
      }
    }
    if (bonusCount >= 3) {
      const bonusPayout = +(this.SYMBOLS['bonus'].payouts[Math.min(6, bonusCount)] * bet).toFixed(2);
      totalWin += bonusPayout;
    }

    let scatterCount = 0;
    for (let c = 0; c < this.NUM_REELS; c++) {
      for (let r = 0; r < this.NUM_ROWS; r++) {
        if (grid[c][r] === 'scatter') scatterCount++;
      }
    }
    if (scatterCount >= 3) {
      const scatterPayout = +(this.SYMBOLS['scatter'].payouts[Math.min(6, scatterCount)] * bet).toFixed(2);
      totalWin += scatterPayout;
    }

    // The locally-evaluated totalWin above is cosmetic only (picks which lines light up) - the
    // real amount credited always comes from the server (set in spin()'s placeInstantBet
    // response), never from this client-side payline math.
    const realWin = +this.pendingWinAmount.toFixed(2);
    this.balance.set(this.pendingBalance);
    this.walletPanel?.refresh();

    if (realWin > 0) {
      this.lastWin.set(realWin);

      if (this.isFreeSpins()) {
        this.freeSpinsTotalWon.update(w => +(w + realWin).toFixed(2));
      }

      this.winningLines.set(wins);
      this.startLineCycle(wins);
      this.animateRollingWin(realWin);

      this.vaultWin.celebrate(realWin, bet);
      if (realWin >= bet * 15) {
        this.triggerBigWin(realWin);
      } else {
        this.playSound('win');
      }
    } else {
      this.lastWin.set(0);
      this.displayWin.set(0);
    }

    if (bonusCount >= 3) {
      setTimeout(() => {
        this.triggerVampireBonusGame();
      }, 900);
      return;
    }

    if (scatterCount >= 3) {
      setTimeout(() => {
        this.triggerDarkestHourFreeSpins();
      }, 900);
      return;
    }

    this.handlePostSpinFlow();
  }

  private handlePostSpinFlow() {
    if (this.isFreeSpins()) {
      if (this.freeSpinsRemaining() <= 0) {
        setTimeout(() => {
          this.finishFreeSpins();
        }, 1400);
        return;
      } else {
        setTimeout(() => {
          this.spin();
        }, 1200);
        return;
      }
    }

    if (this.isAutoSpin()) {
      if (this.autoSpinCount() > 0) {
        this.autoSpinCount.update(c => c - 1);
        if (this.autoSpinCount() <= 0) {
          this.isAutoSpin.set(false);
          return;
        }
      }
      this.autoSpinTimer = setTimeout(() => {
        if (this.isAutoSpin()) {
          this.spin();
        }
      }, 1300);
    }
  }

  private animateRollingWin(targetWin: number) {
    if (this.rollingWinTimer) clearInterval(this.rollingWinTimer);

    const duration = 700;
    const steps = 18;
    const increment = targetWin / steps;
    let current = 0;

    this.rollingWinTimer = setInterval(() => {
      current += increment;
      if (current >= targetWin) {
        current = targetWin;
        clearInterval(this.rollingWinTimer);
      }
      this.displayWin.set(+current.toFixed(2));
    }, duration / steps);
  }

  private startLineCycle(wins: WinningLine[]) {
    this.stopLineCycle();
    if (wins.length === 0) return;

    this.highlightAllWinningCells(wins);

    let currentIdx = 0;
    this.activeLineIndex.set(wins[0].lineIndex);

    this.lineCycleTimer = setInterval(() => {
      currentIdx = (currentIdx + 1) % wins.length;
      this.activeLineIndex.set(wins[currentIdx].lineIndex);
      this.highlightSingleLine(wins[currentIdx]);
    }, 1800);
  }

  private stopLineCycle() {
    if (this.lineCycleTimer) {
      clearInterval(this.lineCycleTimer);
      this.lineCycleTimer = null;
    }
    this.activeLineIndex.set(-1);
  }

  private highlightAllWinningCells(wins: WinningLine[]) {
    const highlights = Array(this.NUM_REELS).fill(null).map(() => Array(this.NUM_ROWS).fill(false));
    for (const w of wins) {
      for (const pos of w.positions) {
        highlights[pos.reel][pos.row] = true;
      }
    }
    this.winningCellHighlights.set(highlights);
  }

  private highlightSingleLine(win: WinningLine) {
    const highlights = Array(this.NUM_REELS).fill(null).map(() => Array(this.NUM_ROWS).fill(false));
    for (const pos of win.positions) {
      highlights[pos.reel][pos.row] = true;
    }
    this.winningCellHighlights.set(highlights);
  }

  private resetWinningHighlights() {
    this.winningCellHighlights.set(
      Array(this.NUM_REELS).fill(null).map(() => Array(this.NUM_ROWS).fill(false))
    );
  }

  // --- Vampire's Secret Bonus Game ---
  private triggerVampireBonusGame() {
    this.playSound('bonus_open');
    this.isBonusGameActive.set(true);
    this.bonusGameOver.set(false);
    this.bonusGameTotalWon.set(0);
    this.bonusGameCurrentTier.set(0);

    const bet = this.currentBet();

    this.bonusRows.set([
      {
        tier: 0,
        title: 'Crypt Entrance - Ancient Coffins',
        unlocked: true,
        items: [
          { id: 1, revealed: false, type: 'cash', value: +(bet * 1.5).toFixed(2), label: `$${(bet * 1.5).toFixed(2)}`, icon: '⚰️' },
          { id: 2, revealed: false, type: 'climb', value: 0, label: 'CLIMB UP', icon: '🪜' },
          { id: 3, revealed: false, type: 'cash', value: +(bet * 2.0).toFixed(2), label: `$${(bet * 2.0).toFixed(2)}`, icon: '⚰️' },
          { id: 4, revealed: false, type: 'climb', value: 0, label: 'CLIMB UP', icon: '🪜' },
          { id: 5, revealed: false, type: 'cash', value: +(bet * 1.0).toFixed(2), label: `$${(bet * 1.0).toFixed(2)}`, icon: '⚰️' }
        ]
      },
      {
        tier: 1,
        title: 'Vampire Sanctum - Blood Goblets',
        unlocked: false,
        items: [
          { id: 6, revealed: false, type: 'cash', value: +(bet * 3.5).toFixed(2), label: `$${(bet * 3.5).toFixed(2)}`, icon: '🍷' },
          { id: 7, revealed: false, type: 'climb', value: 0, label: 'CLIMB UP', icon: '🪜' },
          { id: 8, revealed: false, type: 'cash', value: +(bet * 4.0).toFixed(2), label: `$${(bet * 4.0).toFixed(2)}`, icon: '🍷' },
          { id: 9, revealed: false, type: 'climb', value: 0, label: 'CLIMB UP', icon: '🪜' }
        ]
      },
      {
        tier: 2,
        title: 'Ritual Chamber - Gargoyle Relics',
        unlocked: false,
        items: [
          { id: 10, revealed: false, type: 'cash', value: +(bet * 8.0).toFixed(2), label: `$${(bet * 8.0).toFixed(2)}`, icon: '🗿' },
          { id: 11, revealed: false, type: 'climb', value: 0, label: 'MASTER VAULT', icon: '🗝️' },
          { id: 12, revealed: false, type: 'cash', value: +(bet * 10.0).toFixed(2), label: `$${(bet * 10.0).toFixed(2)}`, icon: '🗿' }
        ]
      },
      {
        tier: 3,
        title: "Dracula's Vault - Master Treasure",
        unlocked: false,
        items: [
          { id: 13, revealed: false, type: 'cash', value: +(bet * 35.0).toFixed(2), label: `$${(bet * 35.0).toFixed(2)}`, icon: '👑' },
          { id: 14, revealed: false, type: 'cash', value: +(bet * 50.0).toFixed(2), label: `$${(bet * 50.0).toFixed(2)}`, icon: '💎' }
        ]
      }
    ]);
  }

  pickBonusItem(tierIndex: number, item: BonusItem) {
    if (this.bonusGameOver() || item.revealed || tierIndex !== this.bonusGameCurrentTier()) return;

    this.playSound('bonus_pick');
    item.revealed = true;

    if (item.type === 'cash') {
      this.bonusGameTotalWon.update(w => +(w + item.value).toFixed(2));
      this.bonusGameOver.set(true);
      this.playSound('win');
    } else if (item.type === 'climb') {
      const nextTier = tierIndex + 1;
      if (nextTier < this.bonusRows().length) {
        this.bonusGameCurrentTier.set(nextTier);
        const rows = [...this.bonusRows()];
        rows[nextTier].unlocked = true;
        this.bonusRows.set(rows);
      } else {
        this.bonusGameOver.set(true);
      }
    }
  }

  // Unreachable in this pass - triggerVampireBonusGame() is never called since buildCosmeticGrid()
  // never places 'bonus' tiles (that secondary feature isn't wired into the real-money engine
  // yet). Left in place rather than deleted so re-enabling it later is a smaller diff; kept from
  // crediting local balance directly (not server-authoritative) in case that ever changes.
  collectBonusPrize() {
    this.isBonusGameActive.set(false);
    this.handlePostSpinFlow();
  }

  // --- Darkest Hour Free Games ---
  private triggerDarkestHourFreeSpins() {
    this.playSound('bonus_open');
    this.isFreeSpins.set(true);
    this.freeSpinsRemaining.set(this.freeSpinsInitialCount());
    this.freeSpinsTotalWon.set(0);

    setTimeout(() => {
      this.spin();
    }, 1400);
  }

  private finishFreeSpins() {
    this.isFreeSpins.set(false);
    const totalWon = this.freeSpinsTotalWon();
    if (totalWon > 0) {
      this.triggerBigWin(totalWon, 'DARKEST HOUR FREE SPINS WON!');
    }
    this.handlePostSpinFlow();
  }

  // --- Big Win Celebration ---
  private triggerBigWin(amount: number, customTitle?: string) {
    this.playSound('bigwin');
    this.bigWinTitle.set(customTitle || (amount >= this.currentBet() * 40 ? 'MEGA WIN!' : 'BIG WIN!'));
    this.bigWinAmount.set(amount);
    this.showBigWinModal.set(true);
  }

  closeBigWin() {
    this.showBigWinModal.set(false);
  }

  // --- Controls ---
  requestLandscapeTilt() {
    this.playSound('click');
    const docEl = document.documentElement;
    if (!document.fullscreenElement && docEl.requestFullscreen) {
      docEl.requestFullscreen().catch(() => {});
    }
    const screenOrientation = (window.screen as any)?.orientation;
    if (screenOrientation && typeof screenOrientation.lock === 'function') {
      screenOrientation.lock('landscape').catch(() => {});
    }
  }

  private clampBet(amount: number): number {
    if (!Number.isFinite(amount)) return this.minBet;
    return Math.min(this.maxBet, Math.max(this.minBet, amount));
  }

  setBet(amount: number) {
    this.currentBet.set(this.clampBet(amount));
  }

  increaseBet() {
    this.playSound('click');
    const closest = this.BET_OPTIONS.reduce((best, _, i) =>
      Math.abs(this.BET_OPTIONS[i] - this.currentBet()) < Math.abs(this.BET_OPTIONS[best] - this.currentBet()) ? i : best, 0);
    if (closest < this.BET_OPTIONS.length - 1) {
      this.currentBet.set(this.clampBet(this.BET_OPTIONS[closest + 1]));
    }
  }

  decreaseBet() {
    this.playSound('click');
    const closest = this.BET_OPTIONS.reduce((best, _, i) =>
      Math.abs(this.BET_OPTIONS[i] - this.currentBet()) < Math.abs(this.BET_OPTIONS[best] - this.currentBet()) ? i : best, 0);
    if (closest > 0) {
      this.currentBet.set(this.clampBet(this.BET_OPTIONS[closest - 1]));
    }
  }

  toggleTurbo() {
    this.playSound('click');
    this.isTurbo.update(t => !t);
  }

  toggleAutoSpin() {
    this.playSound('click');
    if (this.isAutoSpin()) {
      this.isAutoSpin.set(false);
      if (this.autoSpinTimer) clearTimeout(this.autoSpinTimer);
    } else {
      this.isAutoSpin.set(true);
      this.autoSpinCount.set(25);
      if (!this.isSpinning()) {
        this.spin();
      }
    }
  }

  toggleSound() {
    this.soundEnabled.update(s => !s);
  }

  togglePaytable() {
    this.playSound('click');
    this.showPaytableModal.update(v => !v);
  }

  toggleFullscreen() {
    this.playSound('click');
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  }

  private updateTransactionId() {
    const timestamp = Date.now().toString();
    const rand = Math.floor(Math.random() * 900000 + 100000).toString();
    this.transactionId.set(timestamp.slice(0, 12) + rand);
  }
}