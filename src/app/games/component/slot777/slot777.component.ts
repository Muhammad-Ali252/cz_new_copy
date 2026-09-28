import { Component, signal, computed, OnDestroy, OnInit, HostListener, NgZone, ChangeDetectorRef, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { GameEngineApiService } from '../../../Services/game-engine-api.service';
import { GameBetLimitsService, BetLimits } from '../../../Services/game-bet-limits.service';
import { GameWalletPanelComponent } from '../../shared/game-wallet-panel/game-wallet-panel.component';
import { GameBackButtonComponent } from '../../shared/game-back-button/game-back-button.component';
import { BetHalfDoubleComponent } from '../../shared/bet-half-double/bet-half-double.component';

export interface SymbolDef {
  id: string;
  name: string;
  icon: string;
  multiplier: number;
}

export interface Payline {
  name: string;
  coords: [number, number][];
}

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, GameWalletPanelComponent, GameBackButtonComponent, BetHalfDoubleComponent],
 templateUrl: './slot777.component.html',
  styleUrl: './slot777.component.scss'
})
export class AppComponent implements OnInit, OnDestroy {
  // Loader Signals & Timer
  isLoading = signal<boolean>(true);
  loadingProgress = signal<number>(0);
  private loaderInterval: any = null;

  readonly SYMBOLS: SymbolDef[] = [
    { id: 'seven', name: 'SEVEN', icon: '7️⃣', multiplier: 10 },
    { id: 'jackpot', name: 'JACKPOT', icon: '🎰', multiplier: 50 },
    { id: 'diamond', name: 'DIAMOND', icon: '💎', multiplier: 7 },
    { id: 'crown', name: 'CROWN', icon: '👑', multiplier: 6 },
    { id: 'star', name: 'STAR', icon: '⭐', multiplier: 5 },
    { id: 'bell', name: 'BELL', icon: '🔔', multiplier: 4 },
    { id: 'cherry', name: 'CHERRY', icon: '🍒', multiplier: 3 },
    { id: 'lemon', name: 'LEMON', icon: '🍋', multiplier: 2 }
  ];

  readonly PAYLINES: Payline[] = [
    { name: 'Center Line', coords: [[0, 1], [1, 1], [2, 1]] },
    { name: 'Top Line', coords: [[0, 0], [1, 0], [2, 0]] },
    { name: 'Bottom Line', coords: [[0, 2], [1, 2], [2, 2]] },
    { name: 'Diagonal ↘', coords: [[0, 0], [1, 1], [2, 2]] },
    { name: 'Diagonal ↗', coords: [[0, 2], [1, 1], [2, 0]] }
  ];

  // Bet steps come from the game's GameEngineConfig min/max (ngOnInit) - these are just the
  // preferred steps, trimmed to whatever range the config allows.
  private readonly BET_TIER_PRESETS = [1, 2, 5, 10, 20, 50, 100];
  private readonly betTiersSignal = signal<number[]>(this.BET_TIER_PRESETS);
  get BET_TIERS(): number[] { return this.betTiersSignal(); }

  // Real money now: this is the SLOT777 game wallet balance (see the wallet panel in the header),
  // not a local demo balance. The server decides every spin's result (InstantGame/PlaceBet).
  customerId: string = '';
  @ViewChild('walletPanel') walletPanel?: GameWalletPanelComponent;

  // Core Reactive Signals
  balance = signal<number>(0);
  limits = signal<BetLimits>({ minBet: 1, maxBet: 100 });
  bet = signal<number>(5);
  lastWinAmount = signal<number>(0);
  statusMessage = signal<string>('READY TO SPIN');
  
  isSpinning = signal<boolean>(false);
  soundEnabled = signal<boolean>(true);
  showPaytable = signal<boolean>(false);
  infoTab = signal<'payouts' | 'paylines'>('payouts');
  autoSpinActive = signal<boolean>(false);

  showJackpotModal = signal<boolean>(false);
  showWinModal = signal<boolean>(false);
  showLoseModal = signal<boolean>(false);

  // Security Signals & Properties
  isDevToolsOpen = signal<boolean>(false);
  showDevToolsWarningModal = signal<boolean>(false);
  showInspectClosedModal = signal<boolean>(false);
  private devToolsCheckInterval: any = null;

  // 3 Reels Spin State Signals
  reel1Rolling = signal<boolean>(false);
  reel2Rolling = signal<boolean>(false);
  reel3Rolling = signal<boolean>(false);

  winningCells = signal<Set<string>>(new Set<string>());

  // Visible Grid Layout
  grid = signal<SymbolDef[][]>([
    [this.SYMBOLS[2], this.SYMBOLS[0], this.SYMBOLS[4]],
    [this.SYMBOLS[0], this.SYMBOLS[0], this.SYMBOLS[0]],
    [this.SYMBOLS[5], this.SYMBOLS[6], this.SYMBOLS[7]]
  ]);

  currentBet = computed(() => this.bet());

  private autoSpinTimer: any = null;

  constructor(
    private ngZone: NgZone,
    private cdr: ChangeDetectorRef,
    private engine: GameEngineApiService,
    private betLimits: GameBetLimitsService,
  ) {}

  ngOnInit(): void {
    this.runInitialLoader();
    this.customerId = localStorage.getItem('customerId') || '';
    this.betLimits.load('SLOT777').then(l => {
      this.limits.set(l);
      this.betTiersSignal.set(this.betLimits.presets(this.BET_TIER_PRESETS, l));
      this.bet.set(this.betLimits.clamp(this.bet(), l));
    });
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

  startGame(): void {
    this.playSound('click');
    this.isLoading.set(false);
    this.cdr.detectChanges();
  }

  restartGameAfterInspect(): void {
    window.location.reload();
  }

  ngOnDestroy(): void {
    this.stopAutoSpin();
    if (this.devToolsCheckInterval) {
      clearInterval(this.devToolsCheckInterval);
    }
    if (this.loaderInterval) {
      clearInterval(this.loaderInterval);
    }
  }

  isLineCell(line: Payline, col: number, row: number): boolean {
    return line.coords.some(([c, r]) => c === col && r === row);
  }

  private playSound(type: 'click' | 'stop' | 'win' | 'jackpot' | 'lose'): void {
    if (!this.soundEnabled() || typeof window === 'undefined') return;
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);

      if (type === 'click') {
        osc.frequency.setValueAtTime(450, ctx.currentTime);
        gain.gain.setValueAtTime(0.08, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.05);
        osc.start();
        osc.stop(ctx.currentTime + 0.05);
      } else if (type === 'stop') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(160, ctx.currentTime);
        gain.gain.setValueAtTime(0.2, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.08);
        osc.start();
        osc.stop(ctx.currentTime + 0.08);
      } else if (type === 'win') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(523.25, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.35);
        gain.gain.setValueAtTime(0.18, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
        osc.start();
        osc.stop(ctx.currentTime + 0.35);
      } else if (type === 'jackpot') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(440, ctx.currentTime);
        osc.frequency.linearRampToValueAtTime(880, ctx.currentTime + 0.8);
        gain.gain.setValueAtTime(0.25, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 1.0);
        osc.start();
        osc.stop(ctx.currentTime + 1.0);
      } else if (type === 'lose') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(200, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(100, ctx.currentTime + 0.25);
        gain.gain.setValueAtTime(0.1, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
        osc.start();
        osc.stop(ctx.currentTime + 0.25);
      }
    } catch {}
  }

  increaseBet(): void {
    if (this.isSpinning() || this.isDevToolsOpen()) return;
    this.playSound('click');
    const next = this.BET_TIERS.find(t => t > this.bet() + 1e-9);
    if (next !== undefined) this.bet.set(next);
  }

  decreaseBet(): void {
    if (this.isSpinning() || this.isDevToolsOpen()) return;
    this.playSound('click');
    const prev = [...this.BET_TIERS].reverse().find(t => t < this.bet() - 1e-9);
    if (prev !== undefined) this.bet.set(prev);
  }

  setMaxBet(): void {
    if (this.isSpinning() || this.isDevToolsOpen()) return;
    this.playSound('click');
    const l = this.limits();
    this.bet.set(Math.max(l.minBet, Math.min(l.maxBet, this.betLimits.floor(this.balance()))));
  }

  halveBet(): void {
    if (this.isSpinning() || this.isDevToolsOpen()) return;
    this.bet.set(this.betLimits.clamp(this.bet() / 2, this.limits()));
  }

  doubleBet(): void {
    if (this.isSpinning() || this.isDevToolsOpen()) return;
    this.bet.set(this.betLimits.clamp(this.bet() * 2, this.limits()));
  }

  // Typed amount: any value is accepted and snapped into the GameEngineConfig min/max
  onBetInput(event: Event): void {
    if (this.isSpinning() || this.isDevToolsOpen()) return;
    const input = event.target as HTMLInputElement;
    this.bet.set(this.betLimits.clamp(parseFloat(input.value), this.limits()));
    input.value = String(this.bet());
  }

  toggleSound(): void {
    this.soundEnabled.update(s => !s);
    this.playSound('click');
  }

  togglePaytable(): void {
    this.showPaytable.update(p => !p);
    this.playSound('click');
  }

  toggleAutoSpin(): void {
    if (this.isDevToolsOpen()) return;
    this.playSound('click');
    this.autoSpinActive.update(a => !a);
    if (this.autoSpinActive() && !this.isSpinning()) {
      this.spin();
    } else if (!this.autoSpinActive()) {
      this.stopAutoSpin();
    }
  }

  private stopAutoSpin(): void {
    this.autoSpinActive.set(false);
    if (this.autoSpinTimer) {
      clearTimeout(this.autoSpinTimer);
      this.autoSpinTimer = null;
    }
  }

  spin(): void {
    if (this.isSpinning()) return;
    const bet = this.currentBet();
    if (this.balance() < bet) {
      this.statusMessage.set('INSUFFICIENT CREDITS!');
      this.stopAutoSpin();
      this.walletPanel?.openDeposit();
      return;
    }
    if (!this.customerId) {
      this.statusMessage.set('PLEASE LOG IN AGAIN');
      this.stopAutoSpin();
      return;
    }

    this.closeModals();
    this.balance.update(b => b - bet);
    this.isSpinning.set(true);
    this.winningCells.set(new Set());
    this.lastWinAmount.set(0);
    this.statusMessage.set('ROLLING...');
    this.playSound('click');

    this.reel1Rolling.set(true);
    this.reel2Rolling.set(true);
    this.reel3Rolling.set(true);

    // The server debits the bet and decides the result in this one call; the reels below just
    // animate to a grid that matches its verdict.
    this.engine.placeInstantBet(this.customerId, 'SLOT777', bet).subscribe({
      next: r => {
        if (r?.responseCode === 200 && r.data) {
          this.playOutcome(r.data);
        } else {
          this.abortSpin(bet, r?.errorMessage);
        }
      },
      error: () => this.abortSpin(bet)
    });
  }

  private abortSpin(bet: number, message?: string): void {
    this.balance.update(b => b + bet);
    this.reel1Rolling.set(false);
    this.reel2Rolling.set(false);
    this.reel3Rolling.set(false);
    this.isSpinning.set(false);
    this.stopAutoSpin();
    this.statusMessage.set(String(message || 'SPIN FAILED').toUpperCase());
    this.walletPanel?.refresh();
  }

  private playOutcome(data: any): void {
    const outcome = this.buildGrid(data.isWin ? data.outcomeKey : null);
    const serverWin = Number(data.winAmount) || 0;
    const serverBalance = Number(data.currentBalance);

    setTimeout(() => {
      this.grid.update(g => [outcome[0], g[1], g[2]]);
      this.reel1Rolling.set(false);
      this.playSound('stop');
    }, 900);

    setTimeout(() => {
      this.grid.update(g => [g[0], outcome[1], g[2]]);
      this.reel2Rolling.set(false);
      this.playSound('stop');
    }, 1500);

    setTimeout(() => {
      this.grid.update(g => [g[0], g[1], outcome[2]]);
      this.reel3Rolling.set(false);
      this.playSound('stop');

      this.evaluateSpin(outcome, serverWin, serverBalance);
    }, 2100);
  }

  // A grid whose ONLY winning payline is a triple of `winKey` (or no winning payline at all when
  // winKey is null) - so what the reels show always agrees with the server's verdict.
  private buildGrid(winKey: string | null): SymbolDef[][] {
    const pick = () => this.SYMBOLS[Math.floor(Math.random() * this.SYMBOLS.length)];
    const winSymbol = winKey ? this.SYMBOLS.find(s => s.id === winKey) : undefined;
    let grid: SymbolDef[][] = [];

    for (let attempt = 0; attempt < 300; attempt++) {
      grid = [0, 1, 2].map(() => [pick(), pick(), pick()]);
      if (winSymbol) {
        const line = this.PAYLINES[Math.floor(Math.random() * this.PAYLINES.length)];
        line.coords.forEach(([reel, row]) => (grid[reel][row] = winSymbol));
      }
      const matching = this.PAYLINES.filter(l => {
        const [a, b, c] = l.coords.map(([reel, row]) => grid[reel][row].id);
        return a === b && b === c;
      }).length;
      if (winSymbol ? matching === 1 : matching === 0) break;
    }
    return grid;
  }

  private evaluateSpin(finalGrid: SymbolDef[][], serverWin: number, serverBalance: number): void {
    let totalWin = 0;
    let jackpotHit = false;
    const wins = new Set<string>();

    for (const line of this.PAYLINES) {
      const s0 = finalGrid[line.coords[0][0]][line.coords[0][1]];
      const s1 = finalGrid[line.coords[1][0]][line.coords[1][1]];
      const s2 = finalGrid[line.coords[2][0]][line.coords[2][1]];

      if (s0.id === s1.id && s1.id === s2.id) {
        line.coords.forEach(coord => {
          wins.add(`${coord[0]}-${coord[1]}`);
        });

        if (s0.id === 'jackpot') {
          jackpotHit = true;
        }
      }
    }

    totalWin = serverWin;
    this.winningCells.set(wins);
    this.lastWinAmount.set(totalWin);
    if (Number.isFinite(serverBalance)) this.balance.set(serverBalance);
    this.walletPanel?.refresh();

    if (jackpotHit) {
      this.statusMessage.set('🎉 GRAND JACKPOT! 🎉');
      this.playSound('jackpot');
    } else if (totalWin > 0) {
      this.statusMessage.set(`WINNER! +${totalWin.toFixed(2)}`);
      this.playSound('win');
    } else {
      this.statusMessage.set('NO MATCH!');
      this.playSound('lose');
    }

    setTimeout(() => {
      this.isSpinning.set(false);

      if (!this.isDevToolsOpen()) {
        if (jackpotHit) {
          this.showJackpotModal.set(true);
        } else if (totalWin > 0) {
          this.showWinModal.set(true);
        } else {
          this.showLoseModal.set(true);
        }
      }

      if (this.autoSpinActive()) {
        if (this.balance() < this.currentBet()) {
          this.stopAutoSpin();
          this.statusMessage.set('OUT OF CREDITS');
        } else {
          this.autoSpinTimer = setTimeout(() => {
            if (this.autoSpinActive() && !this.isDevToolsOpen()) {
              this.spin();
            }
          }, 2000);
        }
      }
    }, 1800);
  }

  isWinning(reelIdx: number, rowIdx: number): boolean {
    return this.winningCells().has(`${reelIdx}-${rowIdx}`);
  }

  closeModals(): void {
    this.showJackpotModal.set(false);
    this.showWinModal.set(false);
    this.showLoseModal.set(false);
  }
}