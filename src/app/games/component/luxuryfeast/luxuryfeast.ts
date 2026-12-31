import { Component, OnInit, OnDestroy, HostListener, ChangeDetectorRef, ApplicationRef, ViewChild, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Subject, takeUntil } from 'rxjs';
import { GameEngineApiService } from '../../../Services/game-engine-api.service';
import { GameWalletPanelComponent } from '../../shared/game-wallet-panel/game-wallet-panel.component';
import { GameBackButtonComponent } from '../../shared/game-back-button/game-back-button.component';
import { GameBetLimitsService } from '../../../Services/game-bet-limits.service';
import { GameToastService } from '../../../Services/game-toast.service';
import { GameLoadingScreenComponent } from '../../shared/game-loading-screen/game-loading-screen.component';
import { VaultWinService } from '../../../Services/vault-win.service';

const GAME_CODE = 'LUXURYFEAST';

export type SymbolId = 'J' | 'Q' | 'K' | 'A' | 'brandy' | 'pie' | 'jam' | 'cornucopia' | 'scatter' | 'bell';

export interface CellItem {
  id: SymbolId;
  bellValue?: number;
  bellTier?: 'NORMAL' | 'MINI' | 'MINOR' | 'MAJOR';
  uid: string;
}

export interface WinLineInfo {
  lineIndex: number;
  cells: [number, number][]; // [col, row]
  symbol: SymbolId;
  count: number;
  payout: number;
}

export interface FlyingSparkle {
  id: number;
  startX: number;
  startY: number;
}

@Component({
  selector: 'app-luxuryfeast',
  standalone: true,
  imports: [CommonModule, GameWalletPanelComponent, GameBackButtonComponent, GameLoadingScreenComponent],
  templateUrl: './luxuryfeast.html',
  styleUrl: './luxuryfeast.css'
})
export class LuxuryfeastComponent implements OnInit, OnDestroy {
  private vaultWin = inject(VaultWinService);
  @ViewChild('walletPanel') walletPanel!: GameWalletPanelComponent;
  isLoading = true;
  private readonly destroy$ = new Subject<void>();
  private toastr = inject(GameToastService).forGame('luxuryfeast');
  customerId = '';
  minBet = 0.60;
  maxBet = 120.00;
  private pendingWinAmount = 0;
  private pendingBalance = 0;

  // Game balances & betting
  balance = 0;
  betOptions = [0.60, 1.20, 1.80, 3.00, 6.00, 12.00, 18.00, 30.00, 60.00, 120.00];
  totalBetValue = 6.00; // default
  linesOptions = [20, 40, 60, 80, 100];
  selectedLines = 60; // 60 default

  // ==================== 35% TABLE PROFIT (65% RTP) CONTROLLER ====================
  readonly TARGET_TABLE_PROFIT = 0.35;
  readonly TARGET_RTP = 1 - this.TARGET_TABLE_PROFIT; // 0.65
  totalDayWagered = 0;
  totalDayPaidOut = 0;
  spinCounter = 0;
  private currentBonusMaxBudget = 0;

  // 5 columns x 4 rows visible grid
  readonly COLS = 5;
  readonly ROWS = 4;
  readonly colIndices = [0, 1, 2, 3, 4];
  readonly rowIndices = [0, 1, 2, 3];
  grid: CellItem[][] = [];

  // Reel strip animation state per column (12 items per column during spin)
  reelStrips: CellItem[][] = [[], [], [], [], []];
  reelSpinning: boolean[] = [false, false, false, false, false];
  reelBouncing: boolean[] = [false, false, false, false, false];

  // Overall spin state
  isSpinning = false;
  quickSpin = false;
  statusText = 'Press spin to play';
  mobileStatusText = 'Tap "spin" button to play';
  lastWin = 0;
  displayedWin = 0;

  // Winning highlights
  winningLines: WinLineInfo[] = [];
  winningCellMap: boolean[][] = [];
  previewLinesCount: number | null = null;
  previewTimer: any = null;

  // Turkey Cloche & Sparkle animations
  turkeyExcited = false;
  turkeyLevel = 1;
  flyingSparkles: FlyingSparkle[] = [];
  private sparkleCounter = 0;

  // Hold & Win Bonus Mode
  inHoldAndWin = false;
  holdAndWinIntro = false;
  holdAndWinSummary = false;
  respinsLeft = 3;
  maxRespins = 3;
  lockedBells: boolean[][] = [];
  cellSpinning: boolean[][] = [];
  bonusTotalWin = 0;
  newBellLandedCells: boolean[][] = [];

  // Big win celebration overlay
  showWinCelebration = false;
  celebrationTitle = 'BIG WIN!';
  celebrationAmount = 0;

  // Autoplay
  isAutoPlaying = false;
  autoSpinsRemaining = 0;
  showAutoModal = false;

  // Modals
  showInfoModal = false;
  showSettingsModal = false;
  showBetModal = false;

  // Audio & Clock
  soundEnabled = true;
  currentTime = '01:24';
  private clockInterval: any;
  private audioCtx: AudioContext | null = null;
  private spinTicker: any = null;
  private autoTimer: any = null;
  private winCountInterval: any;

  // Base symbol weights
  private readonly baseSymbols: SymbolId[] = [
    'J', 'J', 'J', 'J', 'J', 'J',
    'Q', 'Q', 'Q', 'Q', 'Q', 'Q',
    'K', 'K', 'K', 'K', 'K',
    'A', 'A', 'A', 'A', 'A',
    'brandy', 'brandy', 'brandy',
    'pie', 'pie',
    'jam', 'jam',
    'cornucopia',
    'scatter',
    'bell', 'bell'
  ];

  // Payline definitions across 4 rows (0..3) for 5 columns
  private readonly allPaylines: number[][] = this.generatePaylines();

  constructor(
    private cdr: ChangeDetectorRef,
    private appRef: ApplicationRef,
    private engine: GameEngineApiService,
    private betLimits: GameBetLimitsService,
  ) {}

  ngOnInit(): void {
    this.customerId = localStorage.getItem('customerId') || '';
    this.betLimits.load(GAME_CODE).then(l => {
      this.minBet = l.minBet;
      this.maxBet = l.maxBet;
      this.totalBetValue = this.clampBet(this.totalBetValue);
    });
    this.loadDailyTableStats();
    this.initInitialScreenshotGrid();
    this.resetHighlightMaps();
    this.updateClock();
    if (typeof window !== 'undefined') {
      this.clockInterval = setInterval(() => this.updateClock(), 15000);
    }
  }

  ngOnDestroy(): void {
    if (this.clockInterval) clearInterval(this.clockInterval);
    this.clearSpinTimers();
    if (this.winCountInterval) clearInterval(this.winCountInterval);
    this.destroy$.next();
    this.destroy$.complete();
  }

  private refreshView(): void {
    try {
      this.cdr.detectChanges();
      this.appRef.tick();
    } catch {}
  }

  private getDailyStorageKey(): string {
    const d = new Date();
    return `luxury_feast_table_${d.getFullYear()}_${d.getMonth() + 1}_${d.getDate()}`;
  }

  private loadDailyTableStats(): void {
    try {
      const raw = localStorage.getItem(this.getDailyStorageKey());
      if (raw) {
        const parsed = JSON.parse(raw);
        this.totalDayWagered = Number(parsed.wagered) || 0;
        this.totalDayPaidOut = Number(parsed.paidOut) || 0;
        this.spinCounter = Number(parsed.spins) || 0;
      }
    } catch {}
  }

  private saveDailyTableStats(): void {
    try {
      localStorage.setItem(
        this.getDailyStorageKey(),
        JSON.stringify({
          wagered: this.totalDayWagered,
          paidOut: this.totalDayPaidOut,
          spins: this.spinCounter
        })
      );
    } catch {}
  }

  get totalBet(): number {
    return this.totalBetValue;
  }

  private clampBet(amount: number): number {
    if (!Number.isFinite(amount)) return this.minBet;
    return Math.min(this.maxBet, Math.max(this.minBet, amount));
  }

  setBet(amount: number): void {
    if (this.isSpinning || this.inHoldAndWin) return;
    this.totalBetValue = this.clampBet(amount);
    this.refreshGridBellValues();
    this.refreshView();
  }

  get miniJackpot(): number {
    return this.totalBet * 10;
  }

  get minorJackpot(): number {
    return this.totalBet * 25;
  }

  get majorJackpot(): number {
    return this.totalBet * 100;
  }

  get grandJackpot(): number {
    return this.totalBet * 500;
  }

  getPayValue(baseAtSixBet: number): number {
    return Math.round((baseAtSixBet * (this.totalBet / 6.00)) * 100) / 100;
  }

  private initInitialScreenshotGrid(): void {
    const initialLayout: { id: SymbolId; mult?: number; tier?: 'NORMAL' | 'MINI' | 'MINOR' | 'MAJOR' }[][] = [
      [
        { id: 'brandy' },
        { id: 'brandy' },
        { id: 'Q' },
        { id: 'Q' }
      ],
      [
        { id: 'K' },
        { id: 'pie' },
        { id: 'bell', mult: 2 },
        { id: 'bell', mult: 3 }
      ],
      [
        { id: 'brandy' },
        { id: 'brandy' },
        { id: 'brandy' },
        { id: 'A' }
      ],
      [
        { id: 'bell', mult: 5 },
        { id: 'pie' },
        { id: 'J' },
        { id: 'J' }
      ],
      [
        { id: 'J' },
        { id: 'bell', mult: 3 },
        { id: 'brandy' },
        { id: 'bell', mult: 100, tier: 'MAJOR' }
      ]
    ];

    this.grid = initialLayout.map((col, cIdx) =>
      col.map((cell, rIdx) => ({
        id: cell.id,
        bellValue: cell.mult ? cell.mult * this.totalBet : undefined,
        bellTier: cell.tier || 'NORMAL',
        uid: `init-${cIdx}-${rIdx}`
      }))
    );

    for (let c = 0; c < this.COLS; c++) {
      this.reelStrips[c] = [...this.grid[c], ...this.grid[c], ...this.grid[c]];
    }
  }

  private resetHighlightMaps(): void {
    this.winningCellMap = Array.from({ length: this.COLS }, () => Array(this.ROWS).fill(false));
    this.lockedBells = Array.from({ length: this.COLS }, () => Array(this.ROWS).fill(false));
    this.cellSpinning = Array.from({ length: this.COLS }, () => Array(this.ROWS).fill(false));
    this.newBellLandedCells = Array.from({ length: this.COLS }, () => Array(this.ROWS).fill(false));
  }

  private updateClock(): void {
    const now = new Date();
    const h = String(now.getHours()).padStart(2, '0');
    const m = String(now.getMinutes()).padStart(2, '0');
    this.currentTime = `${h}:${m}`;
    this.refreshView();
  }

  @HostListener('window:keydown', ['$event'])
  handleKeyDown(e: KeyboardEvent): void {
    if (e.code === 'Space' && !this.showInfoModal && !this.showSettingsModal && !this.showAutoModal && !this.showBetModal) {
      e.preventDefault();
      if (this.showWinCelebration) {
        this.closeWinCelebration();
      } else {
        this.onSpinButtonClick();
      }
    }
  }

  selectLines(lines: number): void {
    if (this.isSpinning || this.inHoldAndWin) return;
    this.selectedLines = lines;
    this.playTone(580, 0.06, 'sine', 0.12);
    this.refreshGridBellValues();

    this.previewLinesCount = lines;
    this.refreshView();
    if (this.previewTimer) clearTimeout(this.previewTimer);
    this.previewTimer = setTimeout(() => {
      this.previewLinesCount = null;
      this.refreshView();
    }, 900);
  }

  increaseBet(): void {
    if (this.isSpinning || this.inHoldAndWin) return;
    const closest = this.betOptions.reduce((best, _, i) =>
      Math.abs(this.betOptions[i] - this.totalBetValue) < Math.abs(this.betOptions[best] - this.totalBetValue) ? i : best, 0);
    if (closest < this.betOptions.length - 1) {
      this.totalBetValue = this.clampBet(this.betOptions[closest + 1]);
      this.playTone(660, 0.05, 'triangle', 0.14);
      this.refreshGridBellValues();
      this.refreshView();
    }
  }

  decreaseBet(): void {
    if (this.isSpinning || this.inHoldAndWin) return;
    const closest = this.betOptions.reduce((best, _, i) =>
      Math.abs(this.betOptions[i] - this.totalBetValue) < Math.abs(this.betOptions[best] - this.totalBetValue) ? i : best, 0);
    if (closest > 0) {
      this.totalBetValue = this.clampBet(this.betOptions[closest - 1]);
      this.playTone(440, 0.05, 'triangle', 0.14);
      this.refreshGridBellValues();
      this.refreshView();
    }
  }

  selectBetOption(index: number): void {
    if (this.isSpinning || this.inHoldAndWin) return;
    this.totalBetValue = this.clampBet(this.betOptions[index]);
    this.playTone(620, 0.05, 'triangle', 0.14);
    this.refreshGridBellValues();
    this.showBetModal = false;
    this.refreshView();
  }

  private refreshGridBellValues(): void {
    const multipliers = [1, 2, 3, 5, 10, 25, 100];
    for (let c = 0; c < this.COLS; c++) {
      for (let r = 0; r < this.ROWS; r++) {
        const cell = this.grid[c][r];
        if (cell.id === 'bell') {
          if (cell.bellTier === 'MAJOR') cell.bellValue = this.majorJackpot;
          else if (cell.bellTier === 'MINOR') cell.bellValue = this.minorJackpot;
          else if (cell.bellTier === 'MINI') cell.bellValue = this.miniJackpot;
          else {
            const m = multipliers[(c + r) % 4];
            cell.bellValue = m * this.totalBet;
          }
        }
      }
    }
  }

  onSpinButtonClick(): void {
    if (this.showWinCelebration) {
      this.closeWinCelebration();
      return;
    }
    if (this.inHoldAndWin) {
      return;
    }
    if (this.isSpinning) {
      return;
    }
    this.startSpin();
  }

  private createRandomCell(forceBell = false, allowBell = true, maxBellMult = 5): CellItem {
    let id: SymbolId;
    if (forceBell) {
      id = 'bell';
    } else {
      const pool = allowBell ? this.baseSymbols : this.baseSymbols.filter(s => s !== 'bell');
      id = pool[Math.floor(Math.random() * pool.length)];
    }

    return this.createSymbolCell(id, maxBellMult);
  }

  private createSymbolCell(id: SymbolId, maxBellMult = 5): CellItem {
    let bellValue: number | undefined;
    let bellTier: 'NORMAL' | 'MINI' | 'MINOR' | 'MAJOR' | undefined;

    if (id === 'bell') {
      const roll = Math.random();
      if (maxBellMult >= 100 && roll < 0.01) {
        bellTier = 'MAJOR';
        bellValue = this.majorJackpot;
      } else if (maxBellMult >= 25 && roll < 0.04) {
        bellTier = 'MINOR';
        bellValue = this.minorJackpot;
      } else if (maxBellMult >= 10 && roll < 0.12) {
        bellTier = 'MINI';
        bellValue = this.miniJackpot;
      } else {
        bellTier = 'NORMAL';
        const allowedMults = [1, 1, 2, 2, 3, 4, 5].filter(m => m <= Math.max(1, maxBellMult));
        const m = allowedMults[Math.floor(Math.random() * allowedMults.length)];
        bellValue = m * this.totalBet;
      }
    }

    return {
      id,
      bellValue,
      bellTier,
      uid: `sym-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`
    };
  }

  // ==================== 35% HOUSE PROFIT / 65% RTP OUTCOME ENGINE ====================
  // Creates a guaranteed losing 5x4 grid (0.00 payout) by ensuring Reel 0 and Reel 1 share no common regular symbols
  private createGuaranteedLosingGrid(): CellItem[][] {
    const col0Pool: SymbolId[] = ['J', 'K', 'brandy', 'pie'];
    const col1Pool: SymbolId[] = ['Q', 'A', 'jam'];
    const otherPool: SymbolId[] = ['J', 'Q', 'K', 'A', 'brandy', 'pie', 'jam', 'cornucopia', 'bell'];

    const grid: CellItem[][] = Array.from({ length: this.COLS }, () => []);
    let bells = 0;

    for (let c = 0; c < this.COLS; c++) {
      for (let r = 0; r < this.ROWS; r++) {
        let sym: SymbolId;
        if (c === 0) {
          sym = col0Pool[Math.floor(Math.random() * col0Pool.length)];
        } else if (c === 1) {
          sym = col1Pool[Math.floor(Math.random() * col1Pool.length)];
        } else {
          sym = otherPool[Math.floor(Math.random() * otherPool.length)];
          if (sym === 'bell') {
            if (bells >= 3) sym = 'J';
            else bells++;
          }
        }
        grid[c].push(this.createSymbolCell(sym, 5));
      }
    }
    return grid;
  }

  // Creates a guaranteed winning 5x4 grid with a controlled payout matching targetWin
  private createControlledWinningGrid(targetWin: number, maxAllowedWin: number): CellItem[][] {
    // Start from a clean losing grid so only our intended winning line(s) pay out!
    const grid = this.createGuaranteedLosingGrid();

    // Pick a winning symbol and match length (3 or 4) that fits targetWin
    const ratio = targetWin / this.totalBet;
    let winSym: SymbolId = 'J';
    let matchLen = 3;

    if (ratio >= 3.5) {
      winSym = 'pie';
      matchLen = 3; // 15.00 at 6.00 bet (2.5x) or 2 lines
    } else if (ratio >= 2.0) {
      winSym = 'brandy';
      matchLen = 3; // 10.00 at 6.00 bet (1.67x)
    } else {
      winSym = Math.random() < 0.5 ? 'Q' : 'K';
      matchLen = 3; // 5.00 at 6.00 bet (0.83x)
    }

    // Place winning symbol along one of the primary visible lines (0, 1, 2, 3, 4, or 5)
    const primaryLines = [
      [1, 1, 1, 1, 1],
      [2, 2, 2, 2, 2],
      [0, 0, 0, 0, 0],
      [3, 3, 3, 3, 3],
      [0, 1, 2, 1, 0],
      [3, 2, 1, 2, 3]
    ];
    const chosenLine = primaryLines[Math.floor(Math.random() * primaryLines.length)];
    const blockerSym: SymbolId = 'J';

    for (let c = 0; c < this.COLS; c++) {
      const targetRow = chosenLine[c];
      if (c < matchLen) {
        grid[c][targetRow] = this.createSymbolCell(winSym);
      } else if (c === matchLen) {
        // Ensure reel right after matchLen doesn't accidentally extend the match
        for (let r = 0; r < this.ROWS; r++) {
          if (grid[c][r].id === winSym) {
            grid[c][r] = this.createSymbolCell(blockerSym);
          }
        }
      }
    }

    // Verify payout doesn't exceed maxAllowedWin; if it does, downgrade symbol to 'J'
    const check = this.computeGridPayout(grid);
    if (check.totalPayout > maxAllowedWin * 1.35) {
      for (let c = 0; c < matchLen; c++) {
        grid[c][chosenLine[c]] = this.createSymbolCell('J');
      }
    }

    return grid;
  }

  private computeGridPayout(testGrid: CellItem[][]): { totalPayout: number; winLines: WinLineInfo[]; bellCount: number } {
    let totalPayout = 0;
    const linesToCheck = this.allPaylines.slice(0, this.selectedLines);
    const winLines: WinLineInfo[] = [];
    const betScale = (this.totalBet / 6.00) * (60 / this.selectedLines);

    for (let lIdx = 0; lIdx < linesToCheck.length; lIdx++) {
      const pattern = linesToCheck[lIdx];
      const firstSym = testGrid[0][pattern[0]].id;
      if (firstSym === 'scatter' || firstSym === 'bell') continue;

      let matchCount = 1;
      const matchedCells: [number, number][] = [[0, pattern[0]]];

      for (let c = 1; c < this.COLS; c++) {
        const sym = testGrid[c][pattern[c]].id;
        if (sym === firstSym) {
          matchCount++;
          matchedCells.push([c, pattern[c]]);
        } else {
          break;
        }
      }

      const rawBasePay = this.getSymbolLineBasePay(firstSym, matchCount);
      if (rawBasePay > 0) {
        const lineWin = Math.round(rawBasePay * betScale * 100) / 100;
        if (lineWin > 0) {
          totalPayout += lineWin;
          winLines.push({
            lineIndex: lIdx,
            cells: matchedCells,
            symbol: firstSym,
            count: matchCount,
            payout: lineWin
          });
        }
      }
    }

    const scatterCells: [number, number][] = [];
    let bellCount = 0;
    for (let c = 0; c < this.COLS; c++) {
      for (let r = 0; r < this.ROWS; r++) {
        if (testGrid[c][r].id === 'scatter') scatterCells.push([c, r]);
        if (testGrid[c][r].id === 'bell') bellCount++;
      }
    }

    if (scatterCells.length >= 3) {
      const scatterBase = scatterCells.length === 3 ? 3 : scatterCells.length === 4 ? 20 : 100;
      const scatterWin = Math.round(scatterBase * (this.totalBet / 6.00) * 100) / 100;
      totalPayout += scatterWin;
      winLines.push({
        lineIndex: -1,
        cells: scatterCells,
        symbol: 'scatter',
        count: scatterCells.length,
        payout: scatterWin
      });
    }

    totalPayout = Math.round(totalPayout * 100) / 100;
    return { totalPayout, winLines, bellCount };
  }

  /**
   * 35% Table Profit (65% RTP) Decision Engine:
   * - Guarantees realistic player wins AND losses on every session
   * - Tracks cumulative totalDayWagered and totalDayPaidOut so day-end table profit is 35%
   */
  private selectControlledOutcomeGrid(): CellItem[][] {
    // Target cumulative payout = 65% of totalDayWagered (so table profit = 35%)
    const targetCumulativeReturn = this.totalDayWagered * this.TARGET_RTP;
    // Small decaying session buffer allows natural early wins while converging strictly to 35% profit over the day
    const sessionLiquidityBuffer = this.totalBet * 3.5 * Math.exp(-this.spinCounter / 25);
    const availableReturnBudget = (targetCumulativeReturn - this.totalDayPaidOut) + sessionLiquidityBuffer;

    const currentRtp = this.totalDayWagered > 0 ? this.totalDayPaidOut / this.totalDayWagered : this.TARGET_RTP;

    // Determine whether this spin should WIN or LOSE:
    // Natural rhythm: ~40% of spins win, ~60% of spins lose, dynamically steered by 35% table profit target
    let shouldWin = false;

    if (this.spinCounter % 5 === 1 || this.spinCounter % 5 === 3) {
      // Regular win rhythm (2 out of every 5 spins = 40% hit rate) if budget allows
      shouldWin = availableReturnBudget >= this.totalBet * 0.75;
    } else {
      // On other spins, allow a win only if table profit is currently higher than 38% (currentRtp < 0.62)
      shouldWin = currentRtp < 0.61 && availableReturnBudget >= this.totalBet * 0.85 && Math.random() < 0.55;
    }

    // Hard cap: if player is already above 66% RTP (table profit < 34%) and past initial 4 spins, force a loss to protect 35% table profit
    if (this.spinCounter > 4 && (this.totalDayPaidOut > this.totalDayWagered * 0.66)) {
      shouldWin = false;
    }

    if (!shouldWin) {
      return this.createGuaranteedLosingGrid();
    }

    // Calculate desired win amount that keeps cumulative payout aligned with 65% RTP (35% table profit)
    const maxAllowedWin = Math.max(this.totalBet * 0.85, availableReturnBudget);
    const desiredWin = Math.min(maxAllowedWin, this.totalBet * (0.85 + Math.random() * 1.4));
    return this.createControlledWinningGrid(desiredWin, maxAllowedWin);
  }

  // ==================== FINITE REEL SPIN EXECUTION ====================
  startSpin(): void {
    if (this.isSpinning) return;
    if (this.balance < this.totalBet) {
      this.statusText = 'Insufficient balance! Add score from the lobby.';
      this.mobileStatusText = 'Insufficient balance! Add score from the lobby.';
      this.isAutoPlaying = false;
      this.refreshView();
      return;
    }

    this.clearSpinTimers();
    this.spinCounter++;

    // The server (InstantGameServices.PlaceBet via the LUXURYFEAST catalog entries) decides
    // win/loss and the real payout before any reel animation starts - everything below is purely
    // cosmetic, landing on a plausible win/loss shape for that outcome.
    this.engine.placeInstantBet(this.customerId, GAME_CODE, this.totalBet)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (response) => {
          if (response.responseCode !== 200) {
            this.toastr.error(response.errorMessage || 'Spin failed');
            return;
          }
          const data = response.data;
          this.pendingWinAmount = data.winAmount ?? 0;
          this.pendingBalance = data.currentBalance ?? this.balance;
          this.walletPanel?.refresh();
          this.runSpinAnimation(!!data.isWin);
        },
        error: () => {
          this.toastr.error('Spin failed. Please try again.');
        },
      });
  }

  private runSpinAnimation(isWin: boolean): void {
    const previousGrid = this.grid.map(col => [...col]);
    const targetGrid = isWin
      ? this.createControlledWinningGrid(this.totalBet * (0.85 + Math.random() * 1.4), this.totalBet * 2.25)
      : this.createGuaranteedLosingGrid();

    this.isSpinning = true;
    this.winningLines = [];
    this.lastWin = 0;
    this.displayedWin = 0;
    this.resetHighlightMaps();
    this.statusText = 'Spinning...';
    this.mobileStatusText = 'Spinning...';
    this.playSpinStartSound();

    // Build 12-item strip per column: [target 4 at top, 4 blur filler in middle, previous 4 at bottom]
    for (let c = 0; c < this.COLS; c++) {
      const filler: CellItem[] = [
        this.createRandomCell(false, false),
        this.createRandomCell(false, false),
        this.createRandomCell(false, false),
        this.createRandomCell(false, false)
      ];
      this.reelStrips[c] = [...targetGrid[c], ...filler, ...previousGrid[c]];
    }

    // Set final grid data immediately so even when animation finishes, grid has targetGrid
    this.grid = targetGrid;
    this.reelSpinning = [true, true, true, true, true];
    this.refreshView();

    // Staggered stop times matching CSS --spin-dur: (360 + col * 80) ms
    const baseMs = this.quickSpin ? 240 : 360;
    const stepMs = this.quickSpin ? 55 : 80;
    const spinStart = Date.now();

    this.spinTicker = setInterval(() => {
      const elapsed = Date.now() - spinStart;
      let allStopped = true;

      for (let c = 0; c < this.COLS; c++) {
        const colStopTime = baseMs + c * stepMs;
        if (this.reelSpinning[c]) {
          if (elapsed >= colStopTime) {
            const nextSpinning = [...this.reelSpinning];
            nextSpinning[c] = false;
            this.reelSpinning = nextSpinning;
            this.playReelStopSound(c);

            // Check for bells on this column
            for (let r = 0; r < this.ROWS; r++) {
              if (this.grid[c][r].id === 'bell') {
                this.newBellLandedCells[c][r] = true;
                this.spawnSparkleToTurkey(c, r);
                this.playBellChimeSound(c);
              }
            }
          } else {
            allStopped = false;
          }
        }
      }

      if (allStopped || elapsed >= baseMs + 4 * stepMs + 60) {
        this.reelSpinning = [false, false, false, false, false];
        clearInterval(this.spinTicker);
        this.spinTicker = null;
        this.evaluateSpinOutcome();
      }

      this.refreshView();
    }, 30);
  }

  private spawnSparkleToTurkey(col: number, row: number): void {
    const id = ++this.sparkleCounter;
    const startX = 25 + col * 11;
    const startY = 22 + row * 15;
    this.flyingSparkles.push({ id, startX, startY });

    setTimeout(() => {
      this.turkeyExcited = true;
      this.refreshView();
    }, 200);

    setTimeout(() => {
      this.flyingSparkles = this.flyingSparkles.filter(s => s.id !== id);
      this.turkeyExcited = false;
      this.refreshView();
    }, 480);
  }

  private evaluateSpinOutcome(): void {
    this.isSpinning = false;
    const { totalPayout, winLines, bellCount } = this.computeGridPayout(this.grid);

    for (const wl of winLines) {
      for (const [c, r] of wl.cells) {
        this.winningCellMap[c][r] = true;
      }
    }

    this.winningLines = winLines;

    // totalPayout above is cosmetic only (picks which lines light up) - the real amount credited
    // always comes from the server (set in startSpin()'s placeInstantBet response).
    const realWin = +this.pendingWinAmount.toFixed(2);
    this.balance = this.pendingBalance;

    if (realWin > 0) {
      this.lastWin = realWin;

      this.animateWinCounter(realWin);
      this.statusText = `WIN +${this.formatCurrency(realWin)}!`;
      this.mobileStatusText = `WIN +${this.formatCurrency(realWin)}!`;
      this.playWinFanfare(realWin >= this.totalBet * 10);
      this.vaultWin.celebrate(realWin, this.totalBet);

      if (realWin >= this.totalBet * 15 && bellCount < 6) {
        this.triggerWinCelebration(realWin);
      }
    } else {
      this.lastWin = 0;
      this.statusText = 'No win — Spin again';
      this.mobileStatusText = 'No win — Tap spin to play';
    }

    // Hold & Win isn't wired into the real-money engine yet (it currently awards money purely
    // client-side) - disabled regardless of how many bell symbols the cosmetic grid happens to
    // show, so a lucky cosmetic grid can never fabricate an un-governed payout.

    if (this.isAutoPlaying) {
      if (this.autoSpinsRemaining > 0) {
        this.autoSpinsRemaining--;
        if (this.autoSpinsRemaining === 0) {
          this.isAutoPlaying = false;
        }
      }
      if (this.isAutoPlaying) {
        const nextDelay = totalPayout > 0 ? 950 : 500;
        this.autoTimer = setTimeout(() => {
          if (this.isAutoPlaying && !this.inHoldAndWin && !this.showWinCelebration) {
            this.startSpin();
          }
        }, nextDelay);
      }
    }

    this.refreshView();
  }

  private getSymbolLineBasePay(sym: SymbolId, count: number): number {
    switch (sym) {
      case 'cornucopia':
        if (count === 5) return 1000;
        if (count === 4) return 100;
        if (count === 3) return 25;
        if (count === 2) return 10;
        return 0;
      case 'pie':
      case 'jam':
        if (count === 5) return 500;
        if (count === 4) return 75;
        if (count === 3) return 15;
        return 0;
      case 'brandy':
        if (count === 5) return 200;
        if (count === 4) return 50;
        if (count === 3) return 10;
        return 0;
      case 'A':
      case 'K':
        if (count === 5) return 150;
        if (count === 4) return 25;
        if (count === 3) return 5;
        return 0;
      case 'Q':
      case 'J':
        if (count === 5) return 100;
        if (count === 4) return 25;
        if (count === 3) return 5;
        return 0;
      default:
        return 0;
    }
  }

  // ==================== HOLD AND WIN BONUS MODE ====================
  startHoldAndWinBonus(): void {
    this.inHoldAndWin = true;
    this.holdAndWinIntro = true;
    this.holdAndWinSummary = false;
    this.respinsLeft = 3;
    this.bonusTotalWin = 0;

    for (let c = 0; c < this.COLS; c++) {
      for (let r = 0; r < this.ROWS; r++) {
        const isBell = this.grid[c][r].id === 'bell';
        this.lockedBells[c][r] = isBell;
        if (isBell && this.grid[c][r].bellValue) {
          this.bonusTotalWin += this.grid[c][r].bellValue!;
        }
      }
    }

    this.playBonusTriggerFanfare();
    this.statusText = 'HOLD & WIN BONUS! 3 RESPINS';
    this.mobileStatusText = 'HOLD & WIN BONUS!';
    this.refreshView();
  }

  beginHoldAndWinRespins(): void {
    this.holdAndWinIntro = false;
    this.refreshView();
    setTimeout(() => this.runNextHoldAndWinRespin(), 350);
  }

  private runNextHoldAndWinRespin(): void {
    if (!this.inHoldAndWin || this.respinsLeft <= 0) {
      this.finishHoldAndWinBonus();
      return;
    }

    this.respinsLeft--;
    this.statusText = `HOLD & WIN — RESPINS LEFT: ${this.respinsLeft}`;
    this.mobileStatusText = `RESPINS LEFT: ${this.respinsLeft}`;
    this.playSpinStartSound();

    for (let c = 0; c < this.COLS; c++) {
      for (let r = 0; r < this.ROWS; r++) {
        this.cellSpinning[c][r] = !this.lockedBells[c][r];
        this.newBellLandedCells[c][r] = false;
      }
    }
    this.refreshView();

    let newBellsLanded = 0;
    const remainingBonusBudget = Math.max(0, this.currentBonusMaxBudget - this.bonusTotalWin);
    const bellChance = remainingBonusBudget >= this.totalBet * 2 ? 0.16 : 0.0;

    for (let c = 0; c < this.COLS; c++) {
      setTimeout(() => {
        for (let r = 0; r < this.ROWS; r++) {
          if (!this.lockedBells[c][r]) {
            this.cellSpinning[c][r] = false;
            if (Math.random() < bellChance && (this.bonusTotalWin + this.totalBet) <= this.currentBonusMaxBudget * 1.05) {
              const newBell = this.createRandomCell(true, true, 3);
              this.grid[c][r] = newBell;
              this.lockedBells[c][r] = true;
              this.newBellLandedCells[c][r] = true;
              this.bonusTotalWin += newBell.bellValue || 0;
              newBellsLanded++;
              this.spawnSparkleToTurkey(c, r);
              this.playBellChimeSound(c);
            } else {
              this.grid[c][r] = this.createRandomCell(false, false);
            }
          }
        }
        this.playReelStopSound(c);
        this.refreshView();

        if (c === this.COLS - 1) {
          setTimeout(() => {
            const totalLocked = this.countLockedBells();
            if (totalLocked === this.COLS * this.ROWS) {
              this.bonusTotalWin += this.grandJackpot;
              this.finishHoldAndWinBonus(true);
              return;
            }

            if (newBellsLanded > 0) {
              this.respinsLeft = 3;
              this.statusText = `NEW BELLS! RESPINS RESET TO 3`;
              this.mobileStatusText = `RESPINS RESET TO 3!`;
              this.refreshView();
            }

            if (this.respinsLeft > 0) {
              setTimeout(() => this.runNextHoldAndWinRespin(), 550);
            } else {
              setTimeout(() => this.finishHoldAndWinBonus(false), 450);
            }
          }, 220);
        }
      }, 150 + c * 80);
    }
  }

  private countLockedBells(): number {
    let count = 0;
    for (let c = 0; c < this.COLS; c++) {
      for (let r = 0; r < this.ROWS; r++) {
        if (this.lockedBells[c][r]) count++;
      }
    }
    return count;
  }

  private finishHoldAndWinBonus(wonGrand = false): void {
    this.bonusTotalWin = Math.round(this.bonusTotalWin * 100) / 100;
    this.balance = Math.round((this.balance + this.bonusTotalWin) * 100) / 100;
    this.totalDayPaidOut = Math.round((this.totalDayPaidOut + this.bonusTotalWin) * 100) / 100;
    this.saveDailyTableStats();

    this.lastWin = this.bonusTotalWin;
    this.animateWinCounter(this.bonusTotalWin);
    this.holdAndWinSummary = true;
    this.statusText = wonGrand
      ? `GRAND JACKPOT! WON ${this.formatCurrency(this.bonusTotalWin)}!`
      : `HOLD & WIN COMPLETE: ${this.formatCurrency(this.bonusTotalWin)}!`;
    this.mobileStatusText = `BONUS WIN: ${this.formatCurrency(this.bonusTotalWin)}!`;
    this.playWinFanfare(true);
    this.refreshView();
  }

  closeHoldAndWinSummary(): void {
    this.inHoldAndWin = false;
    this.holdAndWinSummary = false;
    this.resetHighlightMaps();
    this.refreshView();
  }

  // Autoplay controls
  toggleAutoModal(): void {
    if (this.inHoldAndWin) return;
    if (this.isAutoPlaying) {
      this.isAutoPlaying = false;
      this.autoSpinsRemaining = 0;
      this.statusText = 'Autoplay stopped';
      this.mobileStatusText = 'Autoplay stopped';
      this.refreshView();
      return;
    }
    this.showAutoModal = !this.showAutoModal;
    this.refreshView();
  }

  startAutoPlay(count: number): void {
    this.showAutoModal = false;
    this.isAutoPlaying = true;
    this.autoSpinsRemaining = count;
    this.startSpin();
  }

  private animateWinCounter(target: number): void {
    if (this.winCountInterval) clearInterval(this.winCountInterval);
    this.displayedWin = 0;
    const steps = 14;
    const inc = target / steps;
    let current = 0;
    this.winCountInterval = setInterval(() => {
      current += inc;
      if (current >= target) {
        this.displayedWin = target;
        clearInterval(this.winCountInterval);
      } else {
        this.displayedWin = Math.round(current * 100) / 100;
      }
      this.refreshView();
    }, 25);
  }

  private triggerWinCelebration(amount: number): void {
    const ratio = amount / this.totalBet;
    if (ratio >= 50) this.celebrationTitle = 'ROYAL FEAST MEGA WIN!';
    else if (ratio >= 25) this.celebrationTitle = 'SUPER LUXURY WIN!';
    else this.celebrationTitle = 'BIG WIN!';

    this.celebrationAmount = amount;
    this.showWinCelebration = true;
    this.refreshView();
  }

  closeWinCelebration(): void {
    this.showWinCelebration = false;
    this.refreshView();
  }

  formatCurrency(val: number | undefined): string {
    if (val === undefined || val === null) return '0.00';
    return val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  private clearSpinTimers(): void {
    if (this.spinTicker) {
      clearInterval(this.spinTicker);
      this.spinTicker = null;
    }
    if (this.autoTimer) {
      clearTimeout(this.autoTimer);
      this.autoTimer = null;
    }
  }

  private generatePaylines(): number[][] {
    const lines: number[][] = [
      [1, 1, 1, 1, 1], [2, 2, 2, 2, 2], [0, 0, 0, 0, 0], [3, 3, 3, 3, 3],
      [0, 1, 2, 1, 0], [3, 2, 1, 2, 3], [1, 0, 1, 2, 1], [2, 3, 2, 1, 2],
      [0, 0, 1, 2, 3], [3, 3, 2, 1, 0], [1, 2, 3, 2, 1], [2, 1, 0, 1, 2],
      [0, 1, 1, 1, 0], [3, 2, 2, 2, 3], [1, 1, 0, 1, 1], [2, 2, 3, 2, 2],
      [1, 1, 2, 1, 1], [2, 2, 1, 2, 2], [0, 2, 0, 2, 0], [3, 1, 3, 1, 3],
      [0, 1, 2, 3, 2], [3, 2, 1, 0, 1], [1, 0, 0, 0, 1], [2, 3, 3, 3, 2],
      [1, 2, 2, 2, 1], [2, 1, 1, 1, 2], [0, 1, 0, 1, 0], [3, 2, 3, 2, 3],
      [1, 0, 1, 0, 1], [2, 3, 2, 3, 2], [1, 2, 1, 2, 1], [2, 1, 2, 1, 2],
      [0, 0, 1, 0, 0], [3, 3, 2, 3, 3], [0, 2, 2, 2, 0], [3, 1, 1, 1, 3],
      [1, 3, 1, 3, 1], [2, 0, 2, 0, 2], [0, 1, 3, 1, 0], [3, 2, 0, 2, 3]
    ];

    for (let i = lines.length; i < 100; i++) {
      const r0 = i % 4;
      const r1 = (i + 1) % 4;
      const r2 = (i + 2) % 4;
      const r3 = (i + 3) % 4;
      const r4 = (i * 2) % 4;
      lines.push([r0, r1, r2, r3, r4]);
    }
    return lines;
  }

  // ==================== WEB AUDIO SYNTHESIZER ====================
  toggleSound(): void {
    this.soundEnabled = !this.soundEnabled;
    if (this.soundEnabled) {
      this.playTone(660, 0.08, 'sine', 0.15);
    }
    this.refreshView();
  }

  private getAudioContext(): AudioContext | null {
    if (!this.soundEnabled) return null;
    if (!this.audioCtx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) this.audioCtx = new AudioCtx();
    }
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      this.audioCtx.resume();
    }
    return this.audioCtx;
  }

  private playTone(freq: number, duration: number, type: OscillatorType = 'sine', volume = 0.15, delay = 0): void {
    const ctx = this.getAudioContext();
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const startTime = ctx.currentTime + delay;
      osc.type = type;
      osc.frequency.setValueAtTime(freq, startTime);
      gain.gain.setValueAtTime(volume, startTime);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startTime);
      osc.stop(startTime + duration);
    } catch {}
  }

  private playSpinStartSound(): void {
    this.playTone(220, 0.06, 'triangle', 0.12, 0);
    this.playTone(310, 0.07, 'triangle', 0.12, 0.04);
  }

  private playReelStopSound(col: number): void {
    this.playTone(130 + col * 18, 0.07, 'triangle', 0.2);
  }

  private playBellChimeSound(col: number): void {
    const base = 880 + col * 110;
    this.playTone(base, 0.22, 'sine', 0.16, 0.01);
  }

  private playWinFanfare(isBig: boolean): void {
    const notes = isBig ? [523.25, 659.25, 783.99, 1046.5, 1318.5] : [523.25, 659.25, 783.99];
    notes.forEach((n, idx) => {
      this.playTone(n, 0.2, 'triangle', 0.18, idx * 0.08);
    });
  }

  private playBonusTriggerFanfare(): void {
    const notes = [440, 554.37, 659.25, 880, 1108.73, 1318.5];
    notes.forEach((n, idx) => {
      this.playTone(n, 0.25, 'sine', 0.22, idx * 0.09);
    });
  }
}
