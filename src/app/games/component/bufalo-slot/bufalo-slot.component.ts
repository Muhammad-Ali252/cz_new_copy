import { inject, Component, ChangeDetectorRef, NgZone, OnDestroy, OnInit, AfterViewInit, HostListener, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { firstValueFrom } from 'rxjs';
import { GameEngineApiService } from '../../../Services/game-engine-api.service';
import { GameBetLimitsService, BetLimits } from '../../../Services/game-bet-limits.service';
import { GameWalletPanelComponent } from '../../shared/game-wallet-panel/game-wallet-panel.component';
import { GameBackButtonComponent } from '../../shared/game-back-button/game-back-button.component';
import { BetHalfDoubleComponent } from '../../shared/bet-half-double/bet-half-double.component';
import { VaultWinService } from '../../../Services/vault-win.service';

export type SymbolType = 'bar3' | 'bags' | 'coin' | 'buffalo' | 'bar1' | 'bar2' | 'Q' | 'K' | 'A' | 'J' | '10';

interface SingleReel {
  visibleSymbols: SymbolType[];
  offsetY: number;
  speed: number;
  state: 'idle' | 'spinning' | 'stopping' | 'bouncing';
  targetSymbols: SymbolType[];
  bounceProgress: number;
}

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, GameWalletPanelComponent, GameBackButtonComponent, BetHalfDoubleComponent],
  templateUrl: './bufalo-slot.component.html',
  styleUrl: './bufalo-slot.component.scss'
})
export class AppComponent implements OnInit, AfterViewInit, OnDestroy {
  private vaultWin = inject(VaultWinService);
  isLoading: boolean = true;
  loadingProgress: number = 0;
  isReadyToStart: boolean = false;
  private loadingInterval: any = null;

  // Real money: the CASHBULL game wallet (wallet panel in the corner), bets go through
  // InstantGame/PlaceBet and the server decides every spin - the reels only animate its verdict.
  balance: number = 0;
  bet: number = 1;
  customerId: string = '';
  limits: BetLimits = { minBet: 0.10, maxBet: 10 };
  private pendingResult: { winAmount: number; balance: number } | null = null;
  @ViewChild('walletPanel') walletPanel?: GameWalletPanelComponent;
  statusText: string = 'GOOD LUCK';
  isSpinning: boolean = false;
  winLineActive: boolean = false;

  // Game Info / Paytable Modal Flag
  showInfoModal: boolean = false;

  // Anti-Inspect Security Flags
  isDevToolsOpen: boolean = false;
  showDevToolsWarningModal: boolean = false;
  showInspectClosedModal: boolean = false;
  private devToolsCheckInterval: any = null;

  itemHeight: number = 220;
  private resizeObserver: ResizeObserver | null = null;

  readonly ALL_SYMBOLS: SymbolType[] = [
    'bar3', 'bags', 'coin', 'buffalo', 'bar1', 'bar2', 'Q', 'K', 'A', 'J', '10'
  ];

  readonly WEIGHTED_POOL: SymbolType[] = [
    '10', '10', '10', '10',
    'J', 'J', 'J', 'J',
    'Q', 'Q', 'Q', 'Q',
    'K', 'K', 'K',
    'A', 'A', 'A',
    'bar1', 'bar1', 'bar1',
    'bar2', 'bar2',
    'bar3', 'bar3',
    'buffalo', 'buffalo',
    'bags',
    'coin'
  ];

  payMap: Record<string, number> = {
    coin: 2.50,
    bags: 2.50,
    bar3: 1.00,
    bar2: 0.75,
    bar1: 0.50,
    buffalo: 0.10,
    A: 0.05,
    K: 0.04,
    Q: 0.03,
    J: 0.02,
    10: 0.01
  };

  reels: SingleReel[] = [
    { visibleSymbols: ['K', 'bar3', 'bags', 'coin', '10'], offsetY: 0, speed: 0, state: 'idle', targetSymbols: ['bar3', 'bags', 'coin'], bounceProgress: 0 },
    { visibleSymbols: ['A', 'buffalo', 'bar1', 'bar2', 'J'], offsetY: 0, speed: 0, state: 'idle', targetSymbols: ['buffalo', 'bar1', 'bar2'], bounceProgress: 0 },
    { visibleSymbols: ['bar1', 'Q', 'K', 'A', 'Q'], offsetY: 0, speed: 0, state: 'idle', targetSymbols: ['Q', 'K', 'A'], bounceProgress: 0 }
  ];

  private animFrameId: number | null = null;

  constructor(
    private cdr: ChangeDetectorRef,
    private ngZone: NgZone,
    private engine: GameEngineApiService,
    private betLimits: GameBetLimitsService,
  ) {}

  ngOnInit(): void {
    this.customerId = localStorage.getItem('customerId') || '';
    this.betLimits.load('CASHBULL').then(l => {
      this.limits = l;
      this.bet = +this.betLimits.clamp(this.bet, l).toFixed(2);
      this.cdr.detectChanges();
    });
    this.startLoadingScreen();
    // This game is landscape-only on mobile - lock the real <body> so nothing (fixed-position
    // overlays, a squeeze that doesn't quite fit a very short landscape viewport, etc.) can ever
    // make the whole page scroll. The component's own `html, body { overflow: hidden }` rule in
    // its scoped stylesheet never actually reaches the real <html>/<body> elements (Angular's view
    // encapsulation only scopes to elements it renders), so this has to be done from the component
    // class instead.
    document.body.classList.add('game-body-lock');
  }

  ngAfterViewInit(): void {
    this.updateDimensions();

    const stage = document.querySelector('.reels-stage-wrapper');
    if (stage && typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        this.ngZone.run(() => {
          this.updateDimensions();
        });
      });
      this.resizeObserver.observe(stage);
    }
  }

  @HostListener('window:resize')
  onResize(): void {
    this.updateDimensions();
  }

  // Inspect guard: none in this component - GameGuardService guards every game page from one place.

  restartGameAfterInspect(): void {
    window.location.reload();
  }

  // --- INFO MODAL CONTROLS ---
  toggleInfoModal(): void {
    this.showInfoModal = !this.showInfoModal;
    this.cdr.detectChanges();
  }

  closeInfoModal(): void {
    this.showInfoModal = false;
    this.cdr.detectChanges();
  }

  updateDimensions(): void {
    const reelBox = document.querySelector('.reel-box') as HTMLElement;
    if (reelBox && reelBox.clientHeight > 0) {
      this.itemHeight = reelBox.clientHeight / 3;
      this.cdr.detectChanges();
    }
  }

  ngOnDestroy(): void {
    if (this.loadingInterval) clearInterval(this.loadingInterval);
    if (this.devToolsCheckInterval) clearInterval(this.devToolsCheckInterval);
    if (this.animFrameId !== null) cancelAnimationFrame(this.animFrameId);
    if (this.resizeObserver) this.resizeObserver.disconnect();
    document.body.classList.remove('game-body-lock');
  }

  private startLoadingScreen(): void {
    this.loadingProgress = 0;
    this.isLoading = true;
    this.isReadyToStart = false;

    this.loadingInterval = setInterval(() => {
      const increment = Math.floor(Math.random() * 4) + 2;
      this.loadingProgress = Math.min(this.loadingProgress + increment, 100);
      this.cdr.detectChanges();

      if (this.loadingProgress >= 100) {
        clearInterval(this.loadingInterval);
        this.isReadyToStart = true;
        this.cdr.detectChanges();
      }
    }, 45);
  }

  enterGame(): void {
    this.triggerFullscreen();
    this.isLoading = false;
    setTimeout(() => {
      this.updateDimensions();
    }, 150);
    this.cdr.detectChanges();
  }

  private triggerFullscreen(): void {
    const elem = document.documentElement as any;
    if (elem.requestFullscreen) {
      elem.requestFullscreen().catch(() => {});
    } else if (elem.webkitRequestFullscreen) {
      elem.webkitRequestFullscreen().catch(() => {});
    } else if (elem.msRequestFullscreen) {
      elem.msRequestFullscreen().catch(() => {});
    }
  }

  halveBet(): void {
    if (this.isSpinning || this.isDevToolsOpen) return;
    this.bet = +this.betLimits.clamp(this.bet / 2, this.limits).toFixed(2);
    this.cdr.detectChanges();
  }

  doubleBet(): void {
    if (this.isSpinning || this.isDevToolsOpen) return;
    this.bet = +this.betLimits.clamp(this.bet * 2, this.limits).toFixed(2);
    this.cdr.detectChanges();
  }

  // Typed amount: any value is accepted and snapped into the GameEngineConfig min/max
  onBetInput(event: Event): void {
    if (this.isSpinning || this.isDevToolsOpen) return;
    const input = event.target as HTMLInputElement;
    this.bet = +this.betLimits.clamp(parseFloat(input.value), this.limits).toFixed(2);
    input.value = this.bet.toFixed(2);
    this.cdr.detectChanges();
  }

  increaseBet(): void {
    if (this.isSpinning || this.isDevToolsOpen) return;
    const cap = Math.min(this.limits.maxBet, this.balance);
    if (this.bet + 1 > cap + 1e-9) return;
    this.bet = +(this.bet + 1).toFixed(2);
    this.cdr.detectChanges();
  }

  decreaseBet(): void {
    if (this.isSpinning || this.isDevToolsOpen || this.bet - 1 < this.limits.minBet - 1e-9) return;
    this.bet = +(this.bet - 1).toFixed(2);
    this.cdr.detectChanges();
  }

  spin(): void {
    if (this.isSpinning) return;
    if (this.balance < this.bet) {
      this.walletPanel?.openDeposit();
      return;
    }
    if (!this.customerId) {
      this.statusText = 'PLEASE LOG IN AGAIN';
      this.cdr.detectChanges();
      return;
    }

    this.triggerFullscreen();

    const bet = this.bet;
    this.balance = +(this.balance - bet).toFixed(2);
    this.isSpinning = true;
    this.winLineActive = false;
    this.pendingResult = null;
    this.statusText = 'SPINNING...';
    this.cdr.detectChanges();

    this.reels.forEach((reel, i) => {
      reel.state = 'spinning';
      reel.speed = 34 + i * 4;
      reel.bounceProgress = 0;
    });
    this.startPhysicsLoop();

    // The server debits the bet and decides the result in this single call; reels keep spinning
    // until it answers, then land on symbols that match its verdict.
    const result = firstValueFrom(this.engine.placeInstantBet(this.customerId, 'CASHBULL', bet))
      .then(r => (r?.responseCode === 200 && r.data ? r.data : { error: r?.errorMessage || 'SPIN FAILED' }))
      .catch(() => ({ error: 'SPIN FAILED' }));

    result.then((data: any) => {
      if (data.error) {
        this.abortSpin(bet, data.error);
        return;
      }
      const outcome = this.buildOutcome(data.isWin ? data.outcomeKey : null);
      this.reels.forEach((reel, i) => (reel.targetSymbols = outcome[i]));
      this.pendingResult = { winAmount: Number(data.winAmount) || 0, balance: Number(data.currentBalance) };
    });

    [1600, 2300, 3000].forEach((delay, i) => {
      setTimeout(() => {
        result.then((data: any) => {
          if (!data.error) this.reels[i].state = 'stopping';
        });
      }, delay);
    });
  }

  private abortSpin(bet: number, message: string): void {
    this.balance = +(this.balance + bet).toFixed(2);
    this.reels.forEach(reel => { reel.state = 'idle'; reel.speed = 0; reel.offsetY = 0; });
    this.pendingResult = null;
    this.statusText = String(message).toUpperCase();
    this.winLineActive = false;
    this.isSpinning = false;
    this.walletPanel?.refresh();
    this.cdr.detectChanges();
  }

  private startPhysicsLoop(): void {
    if (this.animFrameId !== null) return;

    const updatePhysics = () => {
      let stillMoving = false;

      this.reels.forEach(reel => {
        if (reel.state === 'spinning') {
          stillMoving = true;
          reel.offsetY += reel.speed;

          if (reel.offsetY >= this.itemHeight) {
            reel.offsetY -= this.itemHeight;
            reel.visibleSymbols.pop();
            reel.visibleSymbols.unshift(this.getRandomSym());
          }
        } 
        else if (reel.state === 'stopping') {
          stillMoving = true;
          reel.speed = Math.max(reel.speed * 0.90, 4);
          reel.offsetY += reel.speed;

          if (reel.offsetY >= this.itemHeight) {
            reel.offsetY -= this.itemHeight;
            reel.visibleSymbols.pop();
            reel.visibleSymbols.unshift(this.getRandomSym());
          }

          if (reel.speed <= 6) {
            reel.visibleSymbols = [
              this.getRandomSym(),
              reel.targetSymbols[0],
              reel.targetSymbols[1],
              reel.targetSymbols[2],
              this.getRandomSym()
            ];
            reel.offsetY = 0;
            reel.speed = 0;
            reel.state = 'bouncing';
            reel.bounceProgress = 0;
          }
        } 
        else if (reel.state === 'bouncing') {
          stillMoving = true;
          reel.bounceProgress += 0.12;
          reel.offsetY = Math.sin(reel.bounceProgress * Math.PI) * 14 * Math.exp(-reel.bounceProgress * 1.5);

          if (reel.bounceProgress >= 1.5) {
            reel.offsetY = 0;
            reel.state = 'idle';
          }
        }
      });

      this.cdr.detectChanges();

      if (stillMoving) {
        this.animFrameId = requestAnimationFrame(updatePhysics);
      } else {
        this.animFrameId = null;
        this.finishSpin();
      }
    };

    this.animFrameId = requestAnimationFrame(updatePhysics);
  }

  private finishSpin(): void {
    const res = this.pendingResult;
    this.pendingResult = null;

    if (res) {
      if (res.winAmount > 0) {
        this.statusText = `WIN $${res.winAmount.toFixed(2)}`;
        this.vaultWin.celebrate(res.winAmount, this.bet);
        this.winLineActive = true;
      } else {
        this.statusText = 'GOOD LUCK';
        this.winLineActive = false;
      }
      if (Number.isFinite(res.balance)) this.balance = res.balance;
      this.walletPanel?.refresh();
    }

    this.isSpinning = false;
    this.cdr.detectChanges();
  }

  // Reels for the server's verdict: winKey is the winning symbol id ("anybar" for a mixed-bar
  // win), or null for a loss. Only the middle row is the pay line; the rows above/below are filler.
  private buildOutcome(winKey: string | null): SymbolType[][] {
    let center: [SymbolType, SymbolType, SymbolType];

    if (winKey === 'anybar') {
      const bars: SymbolType[] = ['bar1', 'bar2', 'bar3'];
      do {
        center = [
          bars[Math.floor(Math.random() * 3)],
          bars[Math.floor(Math.random() * 3)],
          bars[Math.floor(Math.random() * 3)]
        ];
      } while (center[0] === center[1] && center[1] === center[2]);
    } else if (winKey) {
      const s = winKey as SymbolType;
      center = [s, s, s];
    } else {
      const a = this.getRandomWeightedSym();
      const b = this.getRandomWeightedSym();
      let c = this.getRandomWeightedSym();

      while ((a === b && b === c) || (this.isBar(a) && this.isBar(b) && this.isBar(c))) {
        c = this.getRandomWeightedSym();
      }

      if (Math.random() < 0.40) {
        let diffSym = this.getRandomWeightedSym();
        while (diffSym === a || (this.isBar(a) && this.isBar(diffSym))) {
          diffSym = this.getRandomWeightedSym();
        }
        center = [a, a, diffSym];
      } else {
        center = [a, b, c];
      }
    }

    return [
      [this.getRandomSym(), center[0], this.getRandomSym()],
      [this.getRandomSym(), center[1], this.getRandomSym()],
      [this.getRandomSym(), center[2], this.getRandomSym()]
    ];
  }

  private isBar(s: SymbolType): boolean {
    return s === 'bar1' || s === 'bar2' || s === 'bar3';
  }

  private getRandomSym(): SymbolType {
    return this.ALL_SYMBOLS[Math.floor(Math.random() * this.ALL_SYMBOLS.length)];
  }

  private getRandomWeightedSym(): SymbolType {
    return this.WEIGHTED_POOL[Math.floor(Math.random() * this.WEIGHTED_POOL.length)];
  }
}