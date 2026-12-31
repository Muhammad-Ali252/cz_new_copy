import { Component, HostListener, OnInit, OnDestroy, ViewChild, signal, inject } from '@angular/core';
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

const GAME_CODE = 'SHININGDIAMOND';

export interface Payline {
  id: number;
  pattern: number[]; // 5 row indices [r0, r1, r2, r3, r4] (0=top, 1=middle, 2=bottom)
  color: string;
}

export interface SymbolDef {
  id: string;
  name: string;
  type: 'wild' | 'high' | 'low';
  payouts: { [count: number]: number }; // count -> multiplier on line bet
  color: string;
  image: string;
}

export interface CellState {
  symbolId: string;
  isWinning?: boolean;
}

@Component({
  selector: 'app-shining-diamond',
  standalone: true,
  imports: [CommonModule, FormsModule, GameWalletPanelComponent, GameBackButtonComponent, GameLoadingScreenComponent],
  templateUrl: './shining-diamond.html',
  styleUrl: './shining-diamond.scss',
})
export class ShiningDiamondComponent implements OnInit, OnDestroy {
  private vaultWin = inject(VaultWinService);
  @ViewChild('walletPanel') walletPanel!: GameWalletPanelComponent;
  isLoading = signal(true);
  private readonly destroy$ = new Subject<void>();
  private toastr = inject(GameToastService).forGame('shining-diamond');
  customerId = '';
  minBet = 0.5;
  maxBet = 50.0;
  private pendingWinAmount = 0;
  private pendingBalance = 0;

  // Mobile tilt detection
  isPortrait = signal<boolean>(false);
  forceLandscapePreview = signal<boolean>(false);

  // Jackpots Display
  grandJackpot = signal<number>(1500.0);
  majorJackpot = signal<number>(500.0);
  minorJackpot = signal<number>(100.01);
  miniJackpot = signal<number>(20.01);

  // Player state
  balance = signal<number>(1000.0);
  betLevels = [0.5, 1.0, 2.5, 5.0, 10.0, 25.0, 50.0];
  totalBetSig = signal<number>(0.5); // Default total bet = 0.50
  lastWin = signal<number>(0.0);
  statusMessage = signal<string>('GOOD LUCK');
  statusType = signal<'normal' | 'win'>('normal');

  // Game state
  isSpinning = signal<boolean>(false);
  isAutoSpin = signal<boolean>(false);
  autoSpinCount = signal<number>(0);
  isTurbo = signal<boolean>(false);
  soundEnabled = signal<boolean>(true);

  // Symbols Master Definition with exact public folder images
  readonly symbols: Record<string, SymbolDef> = {
    WILD: {
      id: 'WILD',
      name: 'Wild Skyline',
      type: 'wild',
      payouts: { 3: 25, 4: 100, 5: 500 },
      color: '#f59e0b',
      image: 'wild.webp',
    },
    SCATTER: {
      id: 'SCATTER',
      name: 'Brilliant Diamond',
      type: 'high',
      payouts: { 3: 25, 4: 75, 5: 300 },
      color: '#38bdf8',
      image: 'diamond.webp',
    },
    BONUS: {
      id: 'BONUS',
      name: 'Ruby Heart',
      type: 'high',
      payouts: { 3: 25, 4: 75, 5: 300 },
      color: '#dc2626',
      image: 'bonus.webp',
    },
    WOMAN: {
      id: 'WOMAN',
      name: 'Pink Lady',
      type: 'high',
      payouts: { 3: 20, 4: 50, 5: 250 },
      color: '#ec4899',
      image: 'girl.webp',
    },
    MAN: {
      id: 'MAN',
      name: 'Gentleman',
      type: 'high',
      payouts: { 3: 20, 4: 40, 5: 200 },
      color: '#3b82f6',
      image: 'men.webp',
    },
    CRUISE: {
      id: 'CRUISE',
      name: 'Cruise Yacht',
      type: 'high',
      payouts: { 3: 10, 4: 25, 5: 150 },
      color: '#06b6d4',
      image: 'ship.webp',
    },
    CAR: {
      id: 'CAR',
      name: 'Luxury Car',
      type: 'high',
      payouts: { 3: 10, 4: 25, 5: 150 },
      color: '#f97316',
      image: 'car.webp',
    },
    WATCH: {
      id: 'WATCH',
      name: 'Gold Watch',
      type: 'high',
      payouts: { 3: 10, 4: 20, 5: 100 },
      color: '#eab308',
      image: 'watch.webp',
    },
    RING: {
      id: 'RING',
      name: 'Diamond Ring',
      type: 'high',
      payouts: { 3: 10, 4: 20, 5: 100 },
      color: '#a855f7',
      image: 'ring.webp',
    },
    SPADE: {
      id: 'SPADE',
      name: 'Spade',
      type: 'low',
      payouts: { 3: 5, 4: 15, 5: 50 },
      color: '#9333ea',
      image: 'spade.webp',
    },
    DIAMOND: {
      id: 'DIAMOND',
      name: 'Diamond',
      type: 'low',
      payouts: { 3: 5, 4: 15, 5: 50 },
      color: '#2563eb',
      image: 'blue.webp',
    },
    HEART: {
      id: 'HEART',
      name: 'Heart',
      type: 'low',
      payouts: { 3: 5, 4: 15, 5: 50 },
      color: '#ef4444',
      image: 'red.webp',
    },
    CLUB: {
      id: 'CLUB',
      name: 'Club',
      type: 'low',
      payouts: { 3: 5, 4: 15, 5: 50 },
      color: '#22c55e',
      image: 'green.webp',
    },
  };

  // 5 visible reels x 3 rows
  reels: CellState[][] = [
    [{ symbolId: 'WILD' }, { symbolId: 'SCATTER' }, { symbolId: 'BONUS' }],
    [{ symbolId: 'CRUISE' }, { symbolId: 'MAN' }, { symbolId: 'WOMAN' }],
    [{ symbolId: 'RING' }, { symbolId: 'WATCH' }, { symbolId: 'CAR' }],
    [{ symbolId: 'HEART' }, { symbolId: 'DIAMOND' }, { symbolId: 'SPADE' }],
    [{ symbolId: 'SPADE' }, { symbolId: 'RING' }, { symbolId: 'CLUB' }],
  ];

  // Reel Strip Arrays for Real Spinning Motion
  reelStrips: string[][] = [
    ['WILD', 'SCATTER', 'BONUS'],
    ['CRUISE', 'MAN', 'WOMAN'],
    ['RING', 'WATCH', 'CAR'],
    ['HEART', 'DIAMOND', 'SPADE'],
    ['SPADE', 'RING', 'CLUB'],
  ];

  // Visual animation flags for each of the 5 reels
  isReelRolling = [signal<boolean>(false), signal<boolean>(false), signal<boolean>(false), signal<boolean>(false), signal<boolean>(false)];
  isReelBouncing = [signal<boolean>(false), signal<boolean>(false), signal<boolean>(false), signal<boolean>(false), signal<boolean>(false)];

  // Active winning lines and glow state
  winningLines = signal<{ line: Payline; winAmount: number; symbolId: string; count: number }[]>([]);
  showWinningLines = signal<boolean>(false);
  hasAnyWin = signal<boolean>(false);

  // House Edge & 40% Table Profit Algorithm Stats
  totalWagered = signal<number>(0);
  totalPaidOut = signal<number>(0);
  readonly targetRTP = 0.60; // 60% Return to Player = 40% Table/House Profit

  // Rules / Paytable Modal
  showRulesModal = signal<boolean>(false);
  activeRulesTab = signal<'paytable' | 'lines'>('paytable');

  // Big Win Celebration Overlay
  showBigWinCelebration = signal<boolean>(false);
  celebrationTitle = signal<string>('BIG WIN!');
  celebrationAmount = signal<number>(0);

  // 50 Paylines
  readonly paylines: Payline[] = [
    { id: 1, pattern: [1, 1, 1, 1, 1], color: '#f59e0b' },
    { id: 2, pattern: [0, 0, 0, 0, 0], color: '#3b82f6' },
    { id: 3, pattern: [2, 2, 2, 2, 2], color: '#10b981' },
    { id: 4, pattern: [0, 1, 2, 1, 0], color: '#ef4444' },
    { id: 5, pattern: [2, 1, 0, 1, 2], color: '#8b5cf6' },
    { id: 6, pattern: [0, 0, 1, 0, 0], color: '#ec4899' },
    { id: 7, pattern: [2, 2, 1, 2, 2], color: '#06b6d4' },
    { id: 8, pattern: [1, 2, 2, 2, 1], color: '#eab308' },
    { id: 9, pattern: [1, 0, 0, 0, 1], color: '#14b8a6' },
    { id: 10, pattern: [0, 2, 2, 2, 0], color: '#f97316' },
    { id: 11, pattern: [2, 0, 0, 0, 2], color: '#6366f1' },
    { id: 12, pattern: [0, 1, 0, 1, 0], color: '#d946ef' },
    { id: 13, pattern: [2, 1, 2, 1, 2], color: '#84cc16' },
    { id: 14, pattern: [1, 0, 1, 0, 1], color: '#0284c7' },
    { id: 15, pattern: [1, 2, 1, 2, 1], color: '#fb923c' },
    { id: 16, pattern: [0, 0, 2, 0, 0], color: '#a855f7' },
    { id: 17, pattern: [2, 2, 0, 2, 2], color: '#4ade80' },
    { id: 18, pattern: [0, 1, 1, 1, 0], color: '#f43f5e' },
    { id: 19, pattern: [2, 1, 1, 1, 2], color: '#38bdf8' },
    { id: 20, pattern: [1, 1, 0, 1, 1], color: '#facc15' },
    { id: 21, pattern: [1, 1, 2, 1, 1], color: '#2dd4bf' },
    { id: 22, pattern: [0, 2, 0, 2, 0], color: '#c084fc' },
    { id: 23, pattern: [2, 0, 2, 0, 2], color: '#f87171' },
    { id: 24, pattern: [1, 0, 2, 0, 1], color: '#34d399' },
    { id: 25, pattern: [1, 2, 0, 2, 1], color: '#fbbf24' },
    { id: 26, pattern: [0, 0, 1, 2, 2], color: '#818cf8' },
    { id: 27, pattern: [2, 2, 1, 0, 0], color: '#f472b6' },
    { id: 28, pattern: [1, 2, 1, 0, 1], color: '#22d3ee' },
    { id: 29, pattern: [1, 0, 1, 2, 1], color: '#a3e635' },
    { id: 30, pattern: [0, 1, 2, 2, 2], color: '#e879f9' },
    { id: 31, pattern: [2, 1, 0, 0, 0], color: '#60a5fa' },
    { id: 32, pattern: [0, 0, 0, 1, 2], color: '#fb7185' },
    { id: 33, pattern: [2, 2, 2, 1, 0], color: '#4ade80' },
    { id: 34, pattern: [0, 2, 1, 0, 2], color: '#fde047' },
    { id: 35, pattern: [2, 0, 1, 2, 0], color: '#2dd4bf' },
    { id: 36, pattern: [0, 2, 0, 1, 2], color: '#c084fc' },
    { id: 37, pattern: [2, 0, 2, 1, 0], color: '#fb923c' },
    { id: 38, pattern: [1, 0, 2, 1, 0], color: '#38bdf8' },
    { id: 39, pattern: [1, 2, 0, 1, 2], color: '#f43f5e' },
    { id: 40, pattern: [0, 1, 1, 2, 2], color: '#a3e635' },
    { id: 41, pattern: [2, 1, 1, 0, 0], color: '#818cf8' },
    { id: 42, pattern: [0, 0, 1, 1, 2], color: '#f472b6' },
    { id: 43, pattern: [2, 2, 1, 1, 0], color: '#22d3ee' },
    { id: 44, pattern: [1, 2, 2, 1, 0], color: '#facc15' },
    { id: 45, pattern: [1, 0, 0, 1, 2], color: '#4ade80' },
    { id: 46, pattern: [0, 1, 0, 2, 1], color: '#fb7185' },
    { id: 47, pattern: [2, 1, 2, 0, 1], color: '#60a5fa' },
    { id: 48, pattern: [0, 2, 1, 2, 0], color: '#e879f9' },
    { id: 49, pattern: [2, 0, 1, 0, 2], color: '#2dd4bf' },
    { id: 50, pattern: [1, 1, 2, 2, 1], color: '#fbbf24' },
  ];

  private audioCtx: AudioContext | null = null;
  private autoSpinTimer: any = null;
  private holdAutoTimer: any = null;

  constructor(
    private engine: GameEngineApiService,
    private betLimits: GameBetLimitsService,
  ) {}

  ngOnInit() {
    this.customerId = localStorage.getItem('customerId') || '';
    this.betLimits.load(GAME_CODE).then(l => {
      this.minBet = l.minBet;
      this.maxBet = l.maxBet;
      this.totalBetSig.set(this.clampBet(this.totalBet));
    });
    this.checkOrientation();
    this.setupInitialReelStrips();
  }

  ngOnDestroy() {
    if (this.autoSpinTimer) clearTimeout(this.autoSpinTimer);
    if (this.holdAutoTimer) clearTimeout(this.holdAutoTimer);
    if (this.audioCtx) {
      try { this.audioCtx.close(); } catch (e) {}
    }
    this.destroy$.next();
    this.destroy$.complete();
  }

  @HostListener('window:resize')
  onResize() {
    this.checkOrientation();
  }

  @HostListener('window:orientationchange')
  onOrientationChange() {
    this.checkOrientation();
  }

  checkOrientation() {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') return;
    const isMobile = /Android|iPhone|iPad|iPod|webOS|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
    const portrait = window.innerHeight > window.innerWidth;
    this.isPortrait.set(portrait && (isMobile || window.innerWidth < 768));
  }

  togglePreviewLandscape() {
    this.forceLandscapePreview.update(v => !v);
  }

  get totalBet(): number {
    return this.totalBetSig();
  }

  get lineBet(): number {
    return this.totalBet / 50;
  }

  private clampBet(amount: number): number {
    if (!Number.isFinite(amount)) return this.minBet;
    return Math.min(this.maxBet, Math.max(this.minBet, amount));
  }

  setBet(amount: number) {
    if (this.isSpinning()) return;
    this.totalBetSig.set(this.clampBet(amount));
  }

  increaseBet() {
    if (this.isSpinning()) return;
    this.playSound('click');
    const closest = this.betLevels.reduce((best, _, i) =>
      Math.abs(this.betLevels[i] - this.totalBet) < Math.abs(this.betLevels[best] - this.totalBet) ? i : best, 0);
    if (closest < this.betLevels.length - 1) {
      this.totalBetSig.set(this.clampBet(this.betLevels[closest + 1]));
    }
  }

  decreaseBet() {
    if (this.isSpinning()) return;
    this.playSound('click');
    const closest = this.betLevels.reduce((best, _, i) =>
      Math.abs(this.betLevels[i] - this.totalBet) < Math.abs(this.betLevels[best] - this.totalBet) ? i : best, 0);
    if (closest > 0) {
      this.totalBetSig.set(this.clampBet(this.betLevels[closest - 1]));
    }
  }

  toggleTurbo() {
    this.playSound('click');
    this.isTurbo.update(v => !v);
  }

  toggleSound() {
    this.soundEnabled.update(v => !v);
  }

  onSpinPressStart() {
    if (this.isSpinning()) return;
    this.holdAutoTimer = setTimeout(() => {
      this.toggleAutoSpin();
    }, 550);
  }

  onSpinPressEnd() {
    if (this.holdAutoTimer) {
      clearTimeout(this.holdAutoTimer);
      this.holdAutoTimer = null;
    }
  }

  toggleAutoSpin() {
    this.playSound('click');
    if (this.isAutoSpin()) {
      this.isAutoSpin.set(false);
      this.autoSpinCount.set(0);
      this.statusMessage.set('AUTO-SPIN STOPPED');
    } else {
      this.isAutoSpin.set(true);
      this.autoSpinCount.set(25);
      this.statusMessage.set('AUTO-SPIN STARTED (25)');
      if (!this.isSpinning()) {
        this.spin();
      }
    }
  }

  stopAutoSpin() {
    this.isAutoSpin.set(false);
    this.autoSpinCount.set(0);
  }

  // MAIN NORMAL SPIN FUNCTION
  spin() {
    if (this.isSpinning()) return;

    if (this.balance() < this.totalBet) {
      this.playSound('buzzer');
      this.statusMessage.set('INSUFFICIENT BALANCE! ADD SCORE FROM THE LOBBY');
      this.statusType.set('normal');
      this.stopAutoSpin();
      return;
    }

    this.isSpinning.set(true);
    this.showWinningLines.set(false);
    this.hasAnyWin.set(false);
    this.winningLines.set([]);
    this.lastWin.set(0);
    this.statusMessage.set('GOOD LUCK');
    this.statusType.set('normal');

    this.playSound('spin');

    // The server (InstantGameServices.PlaceBet via the SHININGDIAMOND catalog entries) decides
    // win/loss and the real payout before any reel animation starts - the grid below is purely
    // cosmetic, landing on a plausible win/loss shape for that outcome.
    this.engine.placeInstantBet(this.customerId, GAME_CODE, this.totalBet)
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
          this.runSpinAnimation(!!data.isWin);
        },
        error: () => {
          this.isSpinning.set(false);
          this.toastr.error('Spin failed. Please try again.');
        },
      });
  }

  private runSpinAnimation(isWin: boolean): void {
    const baseDuration = this.isTurbo() ? 300 : 700;
    const stagger = this.isTurbo() ? 80 : 200;

    const newOutcome = isWin ? this.generateLineWinGrid(this.pickWinTier()) : this.generateLossGrid();
    const symbolKeys = Object.keys(this.symbols);

    // Build rolling strips for real physical reel spin
    for (let c = 0; c < 5; c++) {
      const strip: string[] = [];
      for (let i = 0; i < 12; i++) {
        strip.push(symbolKeys[Math.floor(Math.random() * symbolKeys.length)]);
      }
      strip.push(newOutcome[c][0], newOutcome[c][1], newOutcome[c][2]);
      this.reelStrips[c] = strip;

      this.isReelBouncing[c].set(false);
      this.isReelRolling[c].set(true);
    }

    // Staggered stop for the 5 reels
    for (let c = 0; c < 5; c++) {
      setTimeout(() => {
        for (let r = 0; r < 3; r++) {
          this.reels[c][r] = {
            symbolId: newOutcome[c][r],
            isWinning: false,
          };
        }
        this.isReelRolling[c].set(false);
        this.isReelBouncing[c].set(true);
        this.playSound('reel_stop', 0.85 + c * 0.1);

        setTimeout(() => {
          this.isReelBouncing[c].set(false);
        }, 300);

        if (c === 4) {
          setTimeout(() => {
            this.evaluateSpinOutcome();
          }, 200);
        }
      }, baseDuration + c * stagger);
    }
  }

  // Picks a cosmetic win tier shape for the reel/payline rendering - independent of the real
  // payout, which already came back from the server in spin().
  private pickWinTier(): 'SMALL' | 'MEDIUM' | 'BIG' {
    const r = Math.random();
    if (r < 0.15) return 'BIG';
    if (r < 0.45) return 'MEDIUM';
    return 'SMALL';
  }

  /**
   * 40% TABLE PROFIT CONTROLLER (60% Target RTP)
   * Pure normal spins with natural small/medium/big line wins and losses.
   */
  private generateControlledOutcome(): string[][] {
    const wagered = this.totalWagered() > 0 ? this.totalWagered() : this.totalBet;
    const paid = this.totalPaidOut();
    const currentRTP = paid / wagered;

    // Dynamic balancing to maintain ~60% RTP (40% table profit)
    let bias = 0;
    if (currentRTP > 0.65) bias = -0.08;
    else if (currentRTP < 0.52) bias = 0.08;

    const roll = Math.random();

    // 1. Big Line Win (~4% chance)
    if (roll < 0.04 + bias * 0.02) {
      return this.generateLineWinGrid('BIG');
    }

    // 2. Medium Line Win (~13% chance)
    if (roll < 0.17 + bias * 0.04) {
      return this.generateLineWinGrid('MEDIUM');
    }

    // 3. Small Line Win (~27% chance)
    if (roll < 0.44 + bias * 0.06) {
      return this.generateLineWinGrid('SMALL');
    }

    // 4. Loss Spin (~56% chance)
    return this.generateLossGrid();
  }

  private generateLossGrid(): string[][] {
    const allSymbols = Object.keys(this.symbols);
    const grid: string[][] = Array.from({ length: 5 }, () => Array(3).fill(''));

    // Fill each column with alternating non-matching symbols to guarantee no 3-of-a-kind on lines
    for (let c = 0; c < 5; c++) {
      for (let r = 0; r < 3; r++) {
        const available = allSymbols.filter(s => {
          if (s === 'WILD') return false;
          if (c > 0 && grid[c - 1][r] === s) return false;
          if (r > 0 && grid[c][r - 1] === s) return false;
          return true;
        });
        grid[c][r] = available[Math.floor(Math.random() * available.length)] || 'CLUB';
      }
    }

    return grid;
  }

  private generateLineWinGrid(tier: 'SMALL' | 'MEDIUM' | 'BIG'): string[][] {
    const grid = this.generateLossGrid();
    const line = this.paylines[Math.floor(Math.random() * 12)];

    let sym = 'CLUB';
    let count = 3;

    if (tier === 'SMALL') {
      const smallSyms = ['SPADE', 'DIAMOND', 'HEART', 'CLUB', 'WATCH'];
      sym = smallSyms[Math.floor(Math.random() * smallSyms.length)];
      count = 3;
    } else if (tier === 'MEDIUM') {
      const medSyms = ['WATCH', 'RING', 'CAR', 'CRUISE', 'MAN'];
      sym = medSyms[Math.floor(Math.random() * medSyms.length)];
      count = Math.random() < 0.7 ? 3 : 4;
    } else {
      const bigSyms = ['WOMAN', 'SCATTER', 'BONUS', 'WILD', 'MAN', 'CRUISE'];
      sym = bigSyms[Math.floor(Math.random() * bigSyms.length)];
      count = Math.random() < 0.6 ? 4 : 5;
    }

    for (let i = 0; i < count; i++) {
      grid[i][line.pattern[i]] = sym;
    }

    if (tier !== 'SMALL' && Math.random() < 0.4) {
      grid[1][line.pattern[1]] = 'WILD';
    }

    return grid;
  }

  // EVALUATE NORMAL SPIN LINE WINS
  private evaluateSpinOutcome() {
    this.isSpinning.set(false);

    let totalLineWin = 0;
    const wins: { line: Payline; winAmount: number; symbolId: string; count: number }[] = [];

    for (const line of this.paylines) {
      const lineSymbols = [
        this.reels[0][line.pattern[0]].symbolId,
        this.reels[1][line.pattern[1]].symbolId,
        this.reels[2][line.pattern[2]].symbolId,
        this.reels[3][line.pattern[3]].symbolId,
        this.reels[4][line.pattern[4]].symbolId,
      ];

      let matchSymbol = '';
      let matchCount = 0;

      for (let i = 0; i < 5; i++) {
        const s = lineSymbols[i];

        if (i === 0) {
          matchSymbol = s;
          matchCount = 1;
        } else {
          if (matchSymbol === 'WILD') {
            matchSymbol = s;
            matchCount++;
          } else {
            if (s === matchSymbol || s === 'WILD') {
              matchCount++;
            } else {
              break;
            }
          }
        }
      }

      if (matchCount >= 3 && matchSymbol && this.symbols[matchSymbol]) {
        const symDef = this.symbols[matchSymbol];
        const mult = symDef.payouts[matchCount];
        if (mult && mult > 0) {
          const lineWin = +(mult * this.lineBet).toFixed(2);
          totalLineWin += lineWin;
          wins.push({ line, winAmount: lineWin, symbolId: matchSymbol, count: matchCount });

          for (let i = 0; i < matchCount; i++) {
            this.reels[i][line.pattern[i]].isWinning = true;
          }
        }
      }
    }

    // totalLineWin above is cosmetic only (picks which lines light up) - the real amount
    // credited always comes from the server (set in spin()'s placeInstantBet response).
    const realWin = +this.pendingWinAmount.toFixed(2);
    this.balance.set(this.pendingBalance);
    this.walletPanel?.refresh();

    if (realWin > 0) {
      this.hasAnyWin.set(true);
      this.lastWin.set(realWin);
      this.winningLines.set(wins);
      this.vaultWin.celebrate(realWin, this.totalBet);
      this.showWinningLines.set(true);

      if (realWin >= this.totalBet * 10) {
        this.triggerBigWin('BIG WIN!', realWin);
      } else {
        this.playSound('win');
        this.statusMessage.set(`WIN $${realWin.toFixed(2)} ON ${wins.length} LINES!`);
        this.statusType.set('win');
      }
    } else {
      this.hasAnyWin.set(false);
      this.statusMessage.set('GOOD LUCK');
      this.statusType.set('normal');
    }

    if (this.isAutoSpin()) {
      if (this.autoSpinCount() > 1) {
        this.autoSpinCount.update(c => c - 1);
        this.autoSpinTimer = setTimeout(() => {
          this.spin();
        }, this.isTurbo() ? 500 : 1200);
      } else {
        this.stopAutoSpin();
        this.statusMessage.set('AUTO-SPIN FINISHED');
      }
    }
  }

  triggerBigWin(title: string, amount: number) {
    this.celebrationTitle.set(title);
    this.celebrationAmount.set(amount);
    this.showBigWinCelebration.set(true);
    this.playSound('big_win');

    setTimeout(() => {
      this.showBigWinCelebration.set(false);
    }, 3200);
  }

  closeCelebration() {
    this.showBigWinCelebration.set(false);
  }

  openRules(tab: 'paytable' | 'lines' = 'paytable') {
    this.playSound('click');
    this.activeRulesTab.set(tab);
    this.showRulesModal.set(true);
  }

  closeRules() {
    this.playSound('click');
    this.showRulesModal.set(false);
  }

  private setupInitialReelStrips() {
    this.reels = [
      [{ symbolId: 'WILD' }, { symbolId: 'SCATTER' }, { symbolId: 'BONUS' }],
      [{ symbolId: 'CRUISE' }, { symbolId: 'MAN' }, { symbolId: 'WOMAN' }],
      [{ symbolId: 'RING' }, { symbolId: 'WATCH' }, { symbolId: 'CAR' }],
      [{ symbolId: 'HEART' }, { symbolId: 'DIAMOND' }, { symbolId: 'SPADE' }],
      [{ symbolId: 'SPADE' }, { symbolId: 'RING' }, { symbolId: 'CLUB' }],
    ];
    for (let c = 0; c < 5; c++) {
      this.reelStrips[c] = this.reels[c].map(cell => cell.symbolId);
    }
  }

  playSound(type: 'click' | 'spin' | 'reel_stop' | 'win' | 'big_win' | 'buzzer' | 'coin', pitch = 1.0) {
    if (!this.soundEnabled()) return;

    try {
      if (!this.audioCtx) {
        const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
        this.audioCtx = new AudioContextClass();
      }
      if (this.audioCtx.state === 'suspended') {
        this.audioCtx.resume();
      }

      const now = this.audioCtx.currentTime;

      if (type === 'click') {
        const osc = this.audioCtx.createOscillator();
        const gain = this.audioCtx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(800, now);
        osc.frequency.exponentialRampToValueAtTime(300, now + 0.05);
        gain.gain.setValueAtTime(0.2, now);
        gain.gain.linearRampToValueAtTime(0.01, now + 0.05);
        osc.connect(gain);
        gain.connect(this.audioCtx.destination);
        osc.start(now);
        osc.stop(now + 0.05);
      } else if (type === 'reel_stop') {
        const osc = this.audioCtx.createOscillator();
        const gain = this.audioCtx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(120 * pitch, now);
        osc.frequency.exponentialRampToValueAtTime(40 * pitch, now + 0.08);
        gain.gain.setValueAtTime(0.35, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.08);
        osc.connect(gain);
        gain.connect(this.audioCtx.destination);
        osc.start(now);
        osc.stop(now + 0.08);
      } else if (type === 'win') {
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((freq, idx) => {
          if (!this.audioCtx) return;
          const osc = this.audioCtx.createOscillator();
          const gain = this.audioCtx.createGain();
          const start = now + idx * 0.08;
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(freq, start);
          gain.gain.setValueAtTime(0.25, start);
          gain.gain.exponentialRampToValueAtTime(0.01, start + 0.2);
          osc.connect(gain);
          gain.connect(this.audioCtx.destination);
          osc.start(start);
          osc.stop(start + 0.2);
        });
      } else if (type === 'big_win') {
        const chord1 = [523.25, 659.25, 783.99];
        const chord2 = [587.33, 739.99, 880.0];
        const chord3 = [659.25, 830.61, 987.77];
        const chord4 = [1046.5, 1318.5, 1567.98];

        const playChord = (chord: number[], startTime: number, len: number) => {
          chord.forEach(f => {
            if (!this.audioCtx) return;
            const osc = this.audioCtx.createOscillator();
            const gain = this.audioCtx.createGain();
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(f, startTime);
            gain.gain.setValueAtTime(0.12, startTime);
            gain.gain.exponentialRampToValueAtTime(0.01, startTime + len);
            osc.connect(gain);
            gain.connect(this.audioCtx.destination);
            osc.start(startTime);
            osc.stop(startTime + len);
          });
        };

        playChord(chord1, now, 0.25);
        playChord(chord2, now + 0.2, 0.25);
        playChord(chord3, now + 0.4, 0.25);
        playChord(chord4, now + 0.6, 0.8);
      } else if (type === 'spin') {
        const osc = this.audioCtx.createOscillator();
        const gain = this.audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(220, now);
        osc.frequency.linearRampToValueAtTime(440, now + 0.3);
        gain.gain.setValueAtTime(0.15, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.3);
        osc.connect(gain);
        gain.connect(this.audioCtx.destination);
        osc.start(now);
        osc.stop(now + 0.3);
      } else if (type === 'buzzer') {
        const osc = this.audioCtx.createOscillator();
        const gain = this.audioCtx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(120, now);
        gain.gain.setValueAtTime(0.2, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.25);
        osc.connect(gain);
        gain.connect(this.audioCtx.destination);
        osc.start(now);
        osc.stop(now + 0.25);
      } else if (type === 'coin') {
        const osc = this.audioCtx.createOscillator();
        const gain = this.audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(987.77, now);
        osc.frequency.setValueAtTime(1318.5, now + 0.08);
        gain.gain.setValueAtTime(0.3, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.35);
        osc.connect(gain);
        gain.connect(this.audioCtx.destination);
        osc.start(now);
        osc.stop(now + 0.35);
      }
    } catch (e) {}
  }
}
