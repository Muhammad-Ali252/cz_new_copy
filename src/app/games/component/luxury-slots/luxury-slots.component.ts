import { Component, OnInit, OnDestroy, HostListener, ChangeDetectorRef, ViewChild, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Subject, takeUntil } from 'rxjs';
import { GameEngineApiService } from '../../../Services/game-engine-api.service';
import { GameWalletPanelComponent } from '../../shared/game-wallet-panel/game-wallet-panel.component';
import { GameBackButtonComponent } from '../../shared/game-back-button/game-back-button.component';
import { GameBetLimitsService } from '../../../Services/game-bet-limits.service';
import { GameToastService } from '../../../Services/game-toast.service';
import { GameLoadingScreenComponent } from '../../shared/game-loading-screen/game-loading-screen.component';
import { VaultWinService } from '../../../Services/vault-win.service';

const GAME_CODE = 'LUXURYSLOTS';

export type SymbolId =
  | 'wild'
  | 'coin'
  | 'jet'
  | 'yacht'
  | 'car'
  | 'ring'
  | 'cash'
  | 'watch'
  | 'goldbars'
  | 'silver'
  | 'goldingot';

export interface SymbolMeta {
  id: SymbolId;
  name: string;
  image: string;
  payouts: { count: number; mult: number }[];
  isSpecial?: boolean;
  description?: string;
}

export interface Payline {
  id: number;
  color: string;
  name: string;
  rows: [number, number, number, number, number];
}

export interface WinningLineResult {
  lineId: number;
  symbolId: SymbolId;
  symbolName: string;
  count: number;
  direction: 'LTR' | 'RTL';
  multiplier: number;
  hasWild: boolean;
  payout: number;
  positions: { reel: number; row: number }[];
  color: string;
}

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, GameWalletPanelComponent, GameBackButtonComponent, GameLoadingScreenComponent],
  templateUrl: './luxury-slots.component.html',
  styleUrls: ['./luxury-slots.component.scss']
})
export class AppComponent implements OnInit, OnDestroy {
  private vaultWin = inject(VaultWinService);
  @ViewChild('walletPanel') walletPanel!: GameWalletPanelComponent;
  private readonly destroy$ = new Subject<void>();
  private toastr = inject(GameToastService).forGame('luxury-slots');
  customerId = '';
  minBet = 0.09;
  maxBet = 90.00;
  private pendingWinAmount = 0;
  private pendingBalance = 0;

  readonly SYMBOL_IMAGES: Record<SymbolId, string> = {
    wild: '/assets/luxury-slots/wild.webp',
    coin: '/assets/luxury-slots/coin.webp',
    jet: '/assets/luxury-slots/jet.webp',
    yacht: '/assets/luxury-slots/yacht.webp',
    car: '/assets/luxury-slots/car.webp',
    ring: '/assets/luxury-slots/ring.webp',
    cash: '/assets/luxury-slots/cash.webp',
    watch: '/assets/luxury-slots/watch.webp',
    goldbars: '/assets/luxury-slots/goldbars.webp',
    silver: '/assets/luxury-slots/silver.webp',
    goldingot: '/assets/luxury-slots/goldingot.webp'
  };

  readonly SYMBOLS_CATALOG: SymbolMeta[] = [
    {
      id: 'wild',
      name: 'Double Diamond WILD',
      image: '/assets/luxury-slots/wild.webp',
      payouts: [],
      isSpecial: true,
      description: 'Appears on reels 2, 3, 4 only. Substitutes & Doubles Pay (2x)!'
    },
    {
      id: 'coin',
      name: 'Liberty Medallion SCATTER',
      image: '/assets/luxury-slots/coin.webp',
      payouts: [
        { count: 5, mult: 100 },
        { count: 4, mult: 15 },
        { count: 3, mult: 2 }
      ],
      isSpecial: true,
      description: 'Scatters pay anywhere on reels & trigger Free Spins Bonus!'
    },
    {
      id: 'jet',
      name: 'Luxury Jetliner',
      image: '/assets/luxury-slots/jet.webp',
      payouts: [
        { count: 5, mult: 5000 },
        { count: 4, mult: 500 },
        { count: 3, mult: 50 },
        { count: 2, mult: 10 }
      ]
    },
    {
      id: 'yacht',
      name: 'Luxury Yacht',
      image: '/assets/luxury-slots/yacht.webp',
      payouts: [
        { count: 5, mult: 1000 },
        { count: 4, mult: 200 },
        { count: 3, mult: 30 },
        { count: 2, mult: 5 }
      ]
    },
    {
      id: 'car',
      name: 'Luxury Sedan',
      image: '/assets/luxury-slots/car.webp',
      payouts: [
        { count: 5, mult: 500 },
        { count: 4, mult: 100 },
        { count: 3, mult: 20 }
      ]
    },
    {
      id: 'ring',
      name: 'Diamond Ring',
      image: '/assets/luxury-slots/ring.webp',
      payouts: [
        { count: 5, mult: 200 },
        { count: 4, mult: 75 },
        { count: 3, mult: 15 }
      ]
    },
    {
      id: 'cash',
      name: 'Dollar Bundle',
      image: '/assets/luxury-slots/cash.webp',
      payouts: [
        { count: 5, mult: 200 },
        { count: 4, mult: 50 },
        { count: 3, mult: 10 }
      ]
    },
    {
      id: 'watch',
      name: 'Golden Chronograph',
      image: '/assets/luxury-slots/watch.webp',
      payouts: [
        { count: 5, mult: 150 },
        { count: 4, mult: 30 },
        { count: 3, mult: 10 }
      ]
    },
    {
      id: 'goldbars',
      name: 'Stacked Gold Bars',
      image: '/assets/luxury-slots/goldbars.webp',
      payouts: [
        { count: 5, mult: 150 },
        { count: 4, mult: 30 },
        { count: 3, mult: 5 }
      ]
    },
    {
      id: 'silver',
      name: 'Silver Bullion Bars',
      image: '/assets/luxury-slots/silver.webp',
      payouts: [
        { count: 5, mult: 120 },
        { count: 4, mult: 25 },
        { count: 3, mult: 5 }
      ]
    },
    {
      id: 'goldingot',
      name: 'Gold Ingot',
      image: '/assets/luxury-slots/goldingot.webp',
      payouts: [
        { count: 5, mult: 100 },
        { count: 4, mult: 20 },
        { count: 3, mult: 5 }
      ]
    }
  ];

  readonly PAYLINES: Payline[] = [
    { id: 1, name: 'Line 1 (Middle Straight)', color: '#ef4444', rows: [1, 1, 1, 1, 1] },
    { id: 2, name: 'Line 2 (Top Straight)', color: '#22c55e', rows: [0, 0, 0, 0, 0] },
    { id: 3, name: 'Line 3 (Bottom Straight)', color: '#3b82f6', rows: [2, 2, 2, 2, 2] },
    { id: 4, name: 'Line 4 (V-Shape)', color: '#f97316', rows: [0, 1, 2, 1, 0] },
    { id: 5, name: 'Line 5 (Inverted V)', color: '#eab308', rows: [2, 1, 0, 1, 2] },
    { id: 6, name: 'Line 6 (High to Low Step)', color: '#ec4899', rows: [0, 0, 1, 2, 2] },
    { id: 7, name: 'Line 7 (Low to High Step)', color: '#a855f7', rows: [2, 2, 1, 0, 0] },
    { id: 8, name: 'Line 8 (Top Arch)', color: '#6366f1', rows: [1, 0, 0, 0, 1] },
    { id: 9, name: 'Line 9 (Bottom Basin)', color: '#14b8a6', rows: [1, 2, 2, 2, 1] }
  ];

  readonly PILLAR_LINE_IDS = [4, 2, 6, 9, 1, 8, 7, 3, 5];

  readonly REGULAR_SYMBOLS: SymbolId[] = [
    'goldingot',
    'silver',
    'goldbars',
    'watch',
    'cash',
    'ring',
    'car',
    'yacht',
    'jet'
  ];

  readonly BET_TIERS: number[] = [0.09, 0.18, 0.27, 0.45, 0.90, 1.80, 4.50, 9.00, 18.00, 45.00, 90.00];

  // --- LOADER STATE ---
  isLoading: boolean = true;

  // --- GAME STATE ---
  balance: number = 1000.00;
  currentBet: number = 0.09;
  lastWin: number = 0;
  displayedWin: number = 0;
  statusText: string = 'GOOD LUCK';
  isSpinning: boolean = false;
  autoSpin: boolean = false;
  autoSpinCount: number = 0;
  turboMode: boolean = false;
  soundEnabled: boolean = true;
  pingMs: number = 27;

  // Free Spins
  freeSpinsLeft: number = 0;
  isFreeSpinsMode: boolean = false;
  freeSpinsTotalWin: number = 0;

  // Modals
  showPaytableModal: boolean = false;
  showBigWinModal: boolean = false;
  bigWinTitle: string = 'BIG WIN!';
  bigWinAmount: number = 0;
  showFreeSpinsTriggerModal: boolean = false;
  freeSpinsTriggeredCount: number = 0;

  hoveredLineId: number | null = null;
  winningLines: WinningLineResult[] = [];
  winningCellsSet = new Set<string>();
  currentWinningLineCycleIndex: number = -1;

  private winCycleInterval: any = null;
  private autoHoldTimeout: any = null;
  private audioCtx: AudioContext | null = null;
  private rollIntervals: any[] = [];

  // Initial 5x3 Grid (Luxury Theme)
  grid: SymbolId[][] = [
    ['jet', 'car', 'goldbars'],
    ['yacht', 'wild', 'watch'],
    ['ring', 'coin', 'cash'],
    ['goldingot', 'wild', 'silver'],
    ['car', 'watch', 'jet']
  ];

  reelsState: {
    spinning: boolean;
    blur: boolean;
    landing: boolean;
  }[] = [];

  constructor(
    private cdr: ChangeDetectorRef,
    private engine: GameEngineApiService,
    private betLimits: GameBetLimitsService,
  ) {}

  ngOnInit(): void {
    this.customerId = localStorage.getItem('customerId') || '';
    this.betLimits.load(GAME_CODE).then(l => {
      this.minBet = l.minBet;
      this.maxBet = l.maxBet;
      this.currentBet = this.clampBet(this.currentBet);
    });
    this.initReelsState();
    setInterval(() => {
      this.pingMs = Math.floor(25 + Math.random() * 5);
      this.cdr.detectChanges();
    }, 4000);
  }

  ngOnDestroy(): void {
    this.stopWinCycle();
    this.clearAllRollingIntervals();
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {});
    }
    this.destroy$.next();
    this.destroy$.complete();
  }

  @HostListener('window:keydown', ['$event'])
  handleKeyboardEvent(event: KeyboardEvent): void {
    if (event.code === 'Space') {
      event.preventDefault();
      if (!this.isSpinning && !this.showBigWinModal && !this.showFreeSpinsTriggerModal && !this.showPaytableModal) {
        this.spin();
      }
    }
  }

  get lineBet(): number {
    return this.currentBet / 9;
  }

  private initReelsState(): void {
    this.reelsState = [];
    for (let i = 0; i < 5; i++) {
      this.reelsState.push({
        spinning: false,
        blur: false,
        landing: false
      });
    }
  }

  // --- AUDIO SYNTHESIS ---
  private initAudio(): void {
    if (!this.audioCtx) {
      const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioContextClass) {
        this.audioCtx = new AudioContextClass();
      }
    }
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      this.audioCtx.resume();
    }
  }

  playClickSound(): void {
    if (!this.soundEnabled) return;
    this.initAudio();
    if (!this.audioCtx) return;

    const osc = this.audioCtx.createOscillator();
    const gain = this.audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(800, this.audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(400, this.audioCtx.currentTime + 0.05);

    gain.gain.setValueAtTime(0.15, this.audioCtx.currentTime);
    gain.gain.linearRampToValueAtTime(0.01, this.audioCtx.currentTime + 0.05);

    osc.connect(gain);
    gain.connect(this.audioCtx.destination);
    osc.start();
    osc.stop(this.audioCtx.currentTime + 0.05);
  }

  playReelStopSound(): void {
    if (!this.soundEnabled) return;
    this.initAudio();
    if (!this.audioCtx) return;

    const osc = this.audioCtx.createOscillator();
    const gain = this.audioCtx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, this.audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(80, this.audioCtx.currentTime + 0.08);

    gain.gain.setValueAtTime(0.2, this.audioCtx.currentTime);
    gain.gain.linearRampToValueAtTime(0.01, this.audioCtx.currentTime + 0.08);

    osc.connect(gain);
    gain.connect(this.audioCtx.destination);
    osc.start();
    osc.stop(this.audioCtx.currentTime + 0.08);
  }

  playWinSound(): void {
    if (!this.soundEnabled) return;
    this.initAudio();
    if (!this.audioCtx) return;

    const notes = [523.25, 659.25, 783.99, 1046.5]; // C5, E5, G5, C6
    notes.forEach((freq, idx) => {
      const osc = this.audioCtx!.createOscillator();
      const gain = this.audioCtx!.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, this.audioCtx!.currentTime + idx * 0.08);

      gain.gain.setValueAtTime(0.18, this.audioCtx!.currentTime + idx * 0.08);
      gain.gain.linearRampToValueAtTime(0.01, this.audioCtx!.currentTime + idx * 0.08 + 0.2);

      osc.connect(gain);
      gain.connect(this.audioCtx!.destination);
      osc.start(this.audioCtx!.currentTime + idx * 0.08);
      osc.stop(this.audioCtx!.currentTime + idx * 0.08 + 0.2);
    });
  }

  private clampBet(amount: number): number {
    if (!Number.isFinite(amount)) return this.minBet;
    return Math.min(this.maxBet, Math.max(this.minBet, amount));
  }

  setBet(amount: number): void {
    if (this.isSpinning) return;
    this.currentBet = this.clampBet(amount);
  }

  decreaseBet(): void {
    if (this.isSpinning) return;
    this.playClickSound();
    const closest = this.BET_TIERS.reduce((best, _, i) =>
      Math.abs(this.BET_TIERS[i] - this.currentBet) < Math.abs(this.BET_TIERS[best] - this.currentBet) ? i : best, 0);
    if (closest > 0) this.currentBet = this.clampBet(this.BET_TIERS[closest - 1]);
  }

  increaseBet(): void {
    if (this.isSpinning) return;
    this.playClickSound();
    const closest = this.BET_TIERS.reduce((best, _, i) =>
      Math.abs(this.BET_TIERS[i] - this.currentBet) < Math.abs(this.BET_TIERS[best] - this.currentBet) ? i : best, 0);
    if (closest < this.BET_TIERS.length - 1) this.currentBet = this.clampBet(this.BET_TIERS[closest + 1]);
  }

  toggleTurbo(): void {
    this.playClickSound();
    this.turboMode = !this.turboMode;
  }

  onSpinMouseDown(): void {
    this.autoHoldTimeout = setTimeout(() => {
      this.autoSpin = true;
      this.autoSpinCount = 50;
      this.statusText = 'AUTO SPINS: 50';
      if (!this.isSpinning) this.spin();
    }, 700);
  }

  onSpinMouseUp(): void {
    if (this.autoHoldTimeout) {
      clearTimeout(this.autoHoldTimeout);
      this.autoHoldTimeout = null;
    }
  }

  // Wild only allowed on reels 1, 2, 3 (reels 2, 3, 4)
  getRandomSymbol(reelIndex: number): SymbolId {
    if (reelIndex === 1 || reelIndex === 2 || reelIndex === 3) {
      const pool: SymbolId[] = [...this.REGULAR_SYMBOLS, 'coin', 'wild'];
      return pool[Math.floor(Math.random() * pool.length)];
    }
    const pool: SymbolId[] = [...this.REGULAR_SYMBOLS, 'coin'];
    return pool[Math.floor(Math.random() * pool.length)];
  }

  private clearAllRollingIntervals(): void {
    this.rollIntervals.forEach(intId => clearInterval(intId));
    this.rollIntervals = [];
  }

  // =========================================================================
  // LUXURY MATHEMATICAL ENGINE (55% RTP / 45% HOUSE EDGE)
  // =========================================================================
  // - Wild appears on reels 2, 3, and 4 only & DOUBLES line wins (2x)!
  // - Scatter (Liberty Medallion) awards Free Spins and Scatter payouts!
  // =========================================================================
  private generateControlledSpinGrid(): SymbolId[][] {
    const roll = Math.random();

    // 1. FREE SPINS BONUS (0.6% chance: 3 Scatters)
    if (roll < 0.006 && !this.isFreeSpinsMode) {
      const g = this.createBaseNonWinningGrid();
      g[0][Math.floor(Math.random() * 3)] = 'coin';
      g[2][Math.floor(Math.random() * 3)] = 'coin';
      g[4][Math.floor(Math.random() * 3)] = 'coin';
      return g;
    }

    // 2. BIG / WILD-DOUBLED WIN (2.4% chance: 4x-15x bet)
    if (roll < 0.030) {
      const highSyms: SymbolId[] = ['car', 'ring', 'cash'];
      const sym = highSyms[Math.floor(Math.random() * highSyms.length)];
      return this.createSpecificWinGrid(sym, 3, true); // With Wild 2x multiplier!
    }

    // 3. MODERATE WIN (9.0% chance: 1.2x - 3.5x bet)
    if (roll < 0.120) {
      const midSyms: SymbolId[] = ['watch', 'goldbars', 'silver'];
      const sym = midSyms[Math.floor(Math.random() * midSyms.length)];
      return this.createSpecificWinGrid(sym, 3, Math.random() < 0.3);
    }

    // 4. LOSS DISGUISED AS WIN (22.0% chance: pays 0.22x - 0.55x bet)
    if (roll < 0.340) {
      const lowSyms: SymbolId[] = ['goldingot', 'silver'];
      const sym = lowSyms[Math.floor(Math.random() * lowSyms.length)];
      return this.createSpecificWinGrid(sym, 3, false);
    }

    // 5. NEAR-MISS LOSS (20.0% chance: 2 Scatters or 2 Wilds)
    if (roll < 0.540) {
      const g = this.createBaseNonWinningGrid();
      if (Math.random() < 0.5) {
        g[0][1] = 'coin';
        g[2][0] = 'coin'; // 3rd scatter missing!
      } else {
        g[1][1] = 'wild'; // Reel 2
        g[2][1] = 'wild'; // Reel 3
      }
      return g;
    }

    // 6. CLEAN LOSS (46.0% chance)
    return this.createBaseNonWinningGrid();
  }

  // Guarantees no accidental paylines form
  private createBaseNonWinningGrid(): SymbolId[][] {
    const palette: SymbolId[][] = [
      ['goldingot', 'watch', 'yacht'],
      ['silver', 'ring', 'car'],
      ['goldbars', 'cash', 'jet'],
      ['watch', 'silver', 'ring'],
      ['ring', 'goldbars', 'goldingot']
    ];

    return palette.map(col => {
      const shuffled = [...col].sort(() => Math.random() - 0.5);
      return [shuffled[0], shuffled[1], shuffled[2]];
    });
  }

  // Generates exact line win (with optional Wild on reels 2, 3, 4)
  private createSpecificWinGrid(symbol: SymbolId, count: number, includeWild: boolean = false): SymbolId[][] {
    const grid = this.createBaseNonWinningGrid();
    const chosenLine = this.PAYLINES[Math.floor(Math.random() * this.PAYLINES.length)];

    for (let reel = 0; reel < count; reel++) {
      const row = chosenLine.rows[reel];
      // Wild only allowed on reels 2, 3, 4 (indices 1, 2, 3)
      if (includeWild && (reel === 1 || reel === 2) && Math.random() < 0.6) {
        grid[reel][row] = 'wild';
      } else {
        grid[reel][row] = symbol;
      }
    }

    // Ensure 4th and 5th reels on that line break the chain
    if (count < 5) {
      const rowBreak = chosenLine.rows[count];
      const other = this.REGULAR_SYMBOLS.find(s => s !== symbol) || 'goldingot';
      grid[count][rowBreak] = other;
    }

    return grid;
  }

  // ========================================================
  // REALISTIC SLOT STRIP ROLLING LOGIC
  // ========================================================
  spin(): void {
    if (this.isSpinning) return;

    if (!this.isFreeSpinsMode && this.balance < this.currentBet) {
      this.toastr.error('Insufficient balance! Add score from the lobby.');
      this.autoSpin = false;
      return;
    }

    this.isSpinning = true;
    this.lastWin = 0;
    this.displayedWin = 0;
    this.statusText = 'SPINNING...';
    this.winningLines = [];
    this.winningCellsSet.clear();
    this.stopWinCycle();
    this.clearAllRollingIntervals();

    if (this.isFreeSpinsMode) this.freeSpinsLeft--;

    // The server (InstantGameServices.PlaceBet via the LUXURYSLOTS catalog entries) decides
    // win/loss and the real payout before any reel animation starts - the grid below is purely
    // cosmetic, landing on a plausible win/loss shape for that outcome.
    this.engine.placeInstantBet(this.customerId, GAME_CODE, this.currentBet)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (response) => {
          if (response.responseCode !== 200) {
            this.isSpinning = false;
            this.toastr.error(response.errorMessage || 'Spin failed');
            return;
          }
          const data = response.data;
          this.pendingWinAmount = data.winAmount ?? 0;
          this.pendingBalance = data.currentBalance ?? this.balance;
          this.runSpinAnimation(!!data.isWin);
        },
        error: () => {
          this.isSpinning = false;
          this.toastr.error('Spin failed. Please try again.');
        },
      });
  }

  private runSpinAnimation(isWin: boolean): void {
    const targetGrid = isWin
      ? this.createSpecificWinGrid(this.REGULAR_SYMBOLS[Math.floor(Math.random() * this.REGULAR_SYMBOLS.length)], 3, Math.random() < 0.3)
      : this.createBaseNonWinningGrid();

    // 55ms fast continuous downward strip roll
    for (let r = 0; r < 5; r++) {
      this.reelsState[r].spinning = true;
      this.reelsState[r].blur = true;
      this.reelsState[r].landing = false;

      const rollInt = setInterval(() => {
        const newSym = this.getRandomSymbol(r);
        this.grid[r] = [newSym, this.grid[r][0], this.grid[r][1]];
        this.cdr.detectChanges();
      }, 55);

      this.rollIntervals[r] = rollInt;
    }

    // Staggered reel stop (Reel 1 first, then 2, 3, 4, 5)
    const baseStopDelay = this.turboMode ? 380 : 750;
    const staggerDelay = this.turboMode ? 150 : 280;

    for (let r = 0; r < 5; r++) {
      const stopTime = baseStopDelay + r * staggerDelay;

      setTimeout(() => {
        if (this.rollIntervals[r]) {
          clearInterval(this.rollIntervals[r]);
        }

        this.grid[r] = targetGrid[r];
        this.reelsState[r].spinning = false;
        this.reelsState[r].blur = false;
        this.reelsState[r].landing = true; // Landing bounce
        this.playReelStopSound();
        this.cdr.detectChanges();

        setTimeout(() => {
          this.reelsState[r].landing = false;
          this.cdr.detectChanges();
        }, 300);

        if (r === 4) {
          setTimeout(() => this.evaluateSpinResults(), 180);
        }
      }, stopTime);
    }
  }

  // --- EVALUATE WINNINGS ---
  private evaluateSpinResults(): void {
    let totalWin = 0;
    const newWinningLines: WinningLineResult[] = [];
    const winningCells = new Set<string>();

    // 1. Evaluate 9 Paylines Left to Right
    for (const line of this.PAYLINES) {
      const lineSymbols: SymbolId[] = line.rows.map((row, reel) => this.grid[reel][row]);

      const ltr = this.evaluateLineDirection(lineSymbols);
      if (ltr) {
        const payout = ltr.multiplier * this.lineBet;
        totalWin += payout;
        const positions = [];
        for (let reel = 0; reel < ltr.count; reel++) {
          positions.push({ reel, row: line.rows[reel] });
          winningCells.add(`${reel},${line.rows[reel]}`);
        }
        newWinningLines.push({
          lineId: line.id,
          symbolId: ltr.symbolId,
          symbolName: ltr.symbolName,
          count: ltr.count,
          direction: 'LTR',
          multiplier: ltr.multiplier,
          hasWild: ltr.hasWild,
          payout,
          positions,
          color: line.color
        });
      }
    }

    // 2. Liberty Medallion SCATTER Check (anywhere on reels)
    let scatterCount = 0;
    const scatterPositions: { reel: number; row: number }[] = [];
    for (let r = 0; r < 5; r++) {
      for (let row = 0; row < 3; row++) {
        if (this.grid[r][row] === 'coin') {
          scatterCount++;
          scatterPositions.push({ reel: r, row });
        }
      }
    }

    if (scatterCount >= 3) {
      scatterPositions.forEach(p => winningCells.add(`${p.reel},${p.row}`));
      const scatterMeta = this.SYMBOLS_CATALOG.find(s => s.id === 'coin');
      const payoutEntry = scatterMeta?.payouts.find(p => p.count === scatterCount);
      const scatterMult = payoutEntry ? payoutEntry.mult : (scatterCount >= 5 ? 100 : scatterCount === 4 ? 15 : 2);
      
      // Scatter pays based on total bet
      const scatterPayout = scatterMult * this.currentBet;
      totalWin += scatterPayout;

      const awardedSpins = scatterCount >= 5 ? 20 : scatterCount === 4 ? 10 : 5;
      this.freeSpinsTriggeredCount = awardedSpins;
      this.freeSpinsLeft += awardedSpins;
      this.isFreeSpinsMode = true;
      this.showFreeSpinsTriggerModal = true;
      this.statusText = `${awardedSpins} FREE SPINS!`;
    }

    // scatterCount is always 0 (createSpecificWinGrid/createBaseNonWinningGrid never place
    // 'coin' scatter tiles) - the free-spins bonus feature isn't wired into the real-money
    // engine yet.

    // totalWin above is cosmetic only (picks which lines light up) - the real amount credited
    // always comes from the server (set in spin()'s placeInstantBet response).
    const realWin = +this.pendingWinAmount.toFixed(2);
    this.balance = this.pendingBalance;
    this.walletPanel?.refresh();

    this.winningLines = newWinningLines;
    this.winningCellsSet = winningCells;
    this.lastWin = realWin;

    if (realWin > 0) {
      this.statusText = `WIN: $${realWin.toFixed(2)}`;
      this.vaultWin.celebrate(realWin, this.currentBet);
      this.playWinSound();

      if (realWin >= this.currentBet * 12) {
        this.bigWinTitle = realWin >= this.currentBet * 40 ? 'MEGA WIN!' : 'BIG WIN!';
        this.bigWinAmount = realWin;
        this.showBigWinModal = true;
      }
      this.startWinCycle();
    } else {
      this.statusText = this.isFreeSpinsMode ? `FREE SPINS: ${this.freeSpinsLeft}` : 'GOOD LUCK';
    }

    this.isSpinning = false;
    this.cdr.detectChanges();

    if (this.autoSpin && this.autoSpinCount > 0 && !this.showBigWinModal) {
      this.autoSpinCount--;
      setTimeout(() => this.spin(), 800);
    }
  }

  // Double Diamond Wild on reels 2, 3, 4 doubles winning combination (2x)!
  private evaluateLineDirection(line: SymbolId[]): { symbolId: SymbolId; symbolName: string; count: number; multiplier: number; hasWild: boolean } | null {
    // Left-to-right from reel 1 (index 0). First symbol cannot be wild (wild appears only on reels 2,3,4) or scatter.
    const firstSym = line[0];
    if (firstSym === 'coin' || firstSym === 'wild') return null;

    const targetSym = firstSym;
    let matchCount = 0;
    let hasWild = false;

    for (let reel = 0; reel < 5; reel++) {
      const sym = line[reel];
      if (sym === targetSym) {
        matchCount++;
      } else if (sym === 'wild') {
        matchCount++;
        hasWild = true; // One or more wilds double the pay!
      } else {
        break;
      }
    }

    const meta = this.SYMBOLS_CATALOG.find(s => s.id === targetSym);
    if (!meta) return null;

    const payoutEntry = meta.payouts.find(p => p.count === matchCount);
    if (payoutEntry) {
      let multiplier = payoutEntry.mult;
      if (hasWild) {
        multiplier *= 2; // "if one or more substitutes in a pay, that pay is doubled."
      }
      return {
        symbolId: targetSym,
        symbolName: meta.name,
        count: matchCount,
        multiplier,
        hasWild
      };
    }

    return null;
  }

  private startWinCycle(): void {
    this.stopWinCycle();
    if (this.winningLines.length <= 1) return;
    this.currentWinningLineCycleIndex = 0;
    this.winCycleInterval = setInterval(() => {
      this.currentWinningLineCycleIndex = (this.currentWinningLineCycleIndex + 1) % this.winningLines.length;
      this.cdr.detectChanges();
    }, 1800);
  }

  private stopWinCycle(): void {
    if (this.winCycleInterval) {
      clearInterval(this.winCycleInterval);
      this.winCycleInterval = null;
    }
    this.currentWinningLineCycleIndex = -1;
  }

  isCellWinning(reel: number, row: number): boolean {
    if (this.hoveredLineId !== null) {
      const line = this.PAYLINES.find(p => p.id === this.hoveredLineId);
      return line ? line.rows[reel] === row : false;
    }
    if (this.currentWinningLineCycleIndex >= 0 && this.winningLines.length > 0) {
      const cur = this.winningLines[this.currentWinningLineCycleIndex];
      return cur.positions.some(p => p.reel === reel && p.row === row);
    }
    return this.winningCellsSet.has(`${reel},${row}`);
  }

  getWinningColor(reel: number, row: number): string {
    if (this.hoveredLineId !== null) {
      const line = this.PAYLINES.find(p => p.id === this.hoveredLineId);
      return line ? line.color : '#eab308';
    }
    const found = this.winningLines.find(l => l.positions.some(p => p.reel === reel && p.row === row));
    return found ? found.color : '#eab308';
  }

  getLinePathPoints(line: Payline): string {
    return line.rows.map((row, reel) => `${50 + reel * 100},${50 + row * 100}`).join(' ');
  }

  closeModals(): void {
    this.showBigWinModal = false;
    this.showFreeSpinsTriggerModal = false;
    this.showPaytableModal = false;
  }

  openPaytable(tab: string = 'symbols'): void {
    this.showPaytableModal = true;
  }

  // --- LOADER METHODS ---
  startGame(): void {
    this.playClickSound();
    this.isLoading = false;
    this.cdr.detectChanges();
  }
}
