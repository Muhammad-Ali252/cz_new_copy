import { inject, 
  Component, 
  ChangeDetectorRef, 
  NgZone, 
  OnDestroy, 
  OnInit, 
  ElementRef, 
  ViewChild, 
  AfterViewInit, 
  HostListener 
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { firstValueFrom } from 'rxjs';
import { GameEngineApiService } from '../../../Services/game-engine-api.service';
import { GameBetLimitsService, BetLimits } from '../../../Services/game-bet-limits.service';
import { GameWalletPanelComponent } from '../../shared/game-wallet-panel/game-wallet-panel.component';
import { GameBackButtonComponent } from '../../shared/game-back-button/game-back-button.component';
import { BetHalfDoubleComponent } from '../../shared/bet-half-double/bet-half-double.component';
import { VaultWinService } from '../../../Services/vault-win.service';

export type SymbolType = 'bar1' | 'bar2' | '7bar' | 'wild' | 'joker';

interface SingleReel {
  visibleSymbols: [SymbolType, SymbolType, SymbolType];
  offsetY: number;
  speed: number;
  state: 'idle' | 'spinning' | 'stopping' | 'bouncing';
  targetSymbol: SymbolType;
  bounceProgress: number;
}

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, GameWalletPanelComponent, GameBackButtonComponent, BetHalfDoubleComponent],
  templateUrl: './joker777.component.html',
  styleUrls: ['./joker777.component.scss']
})
export class AppComponent implements OnInit, AfterViewInit, OnDestroy {
  private vaultWin = inject(VaultWinService);
  @ViewChild('reelsContainer') reelsContainerRef!: ElementRef<HTMLDivElement>;

  isLoading: boolean = true;
  loadingProgress: number = 0;
  isReadyToStart: boolean = false;
  private loadingInterval: any = null;

  // Real money: the JOKER777 game wallet (wallet panel in the corner), bets go through
  // InstantGame/PlaceBet and the server decides every spin - the reels only animate its verdict.
  balance: number = 0;
  bet: number = 1;
  customerId: string = '';
  limits: BetLimits = { minBet: 0.09, maxBet: 9 };
  private pendingResult: { winAmount: number; balance: number } | null = null;
  @ViewChild('walletPanel') walletPanel?: GameWalletPanelComponent;
  statusText: string = 'GOOD LUCK';
  isSpinning: boolean = false;
  winLineActive: boolean = false;

  // Paytable / Game Info Modal State
  showInfoModal: boolean = false;

  // Security Flags
  isDevToolsOpen: boolean = false;
  showDevToolsWarningModal: boolean = false;
  showInspectClosedModal: boolean = false;
  private devToolsCheckInterval: any = null;

  itemHeightPx: number = 75;

  readonly ALL_SYMBOLS: SymbolType[] = ['bar1', 'bar2', '7bar', 'wild', 'joker'];

  readonly WEIGHTED_POOL: SymbolType[] = [
    'joker', 'joker', 'joker',
    'bar1', 'bar1', 'bar1', 'bar1',
    'bar2', 'bar2', 'bar2',
    '7bar', '7bar',
    'wild'
  ];

  payMap: Record<string, number> = {
    wild: 5.00,
    '7bar': 3.00,
    bar2: 1.50,
    bar1: 0.75
  };

  reels: SingleReel[] = [
    { visibleSymbols: ['bar1', '7bar', 'wild'], offsetY: 0, speed: 0, state: 'idle', targetSymbol: '7bar', bounceProgress: 0 },
    { visibleSymbols: ['bar2', '7bar', 'bar1'], offsetY: 0, speed: 0, state: 'idle', targetSymbol: '7bar', bounceProgress: 0 },
    { visibleSymbols: ['joker', '7bar', 'bar2'], offsetY: 0, speed: 0, state: 'idle', targetSymbol: '7bar', bounceProgress: 0 }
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
    this.betLimits.load('JOKER777').then(l => {
      this.limits = l;
      this.bet = +this.betLimits.clamp(this.bet, l).toFixed(2);
      this.cdr.detectChanges();
    });
    this.startLoadingScreen();
    // This game is landscape-only on mobile - lock the real <body> so nothing can ever make the
    // whole page scroll. The component's own `html, body { overflow: hidden }` rule in its scoped
    // stylesheet never actually reaches the real <html>/<body> elements (Angular's view
    // encapsulation only scopes to elements it renders), so this has to be done from the class.
    document.body.classList.add('game-body-lock');
  }

  ngAfterViewInit(): void {
    setTimeout(() => this.updateDimensions(), 50);
  }

  @HostListener('window:resize')
  onResize(): void {
    this.updateDimensions();
  }

  // Inspect guard: none in this component - GameGuardService guards every game page from one place.

  // Reload / Reopen Game Handler
  restartGameAfterInspect(): void {
    window.location.reload();
  }

  // Info Modal Controls
  toggleInfoModal(): void {
    this.showInfoModal = !this.showInfoModal;
    this.cdr.detectChanges();
  }

  openInfoModal(): void {
    this.showInfoModal = true;
    this.cdr.detectChanges();
  }

  closeInfoModal(): void {
    this.showInfoModal = false;
    this.cdr.detectChanges();
  }

  // Helper to calculate exact payout for current bet
  getCalculatedPayout(basePay: number): string {
    const betMultiplier = this.bet / 0.09;
    return (basePay * betMultiplier).toFixed(2);
  }

  private updateDimensions(): void {
    if (this.reelsContainerRef && this.reelsContainerRef.nativeElement) {
      const totalH = this.reelsContainerRef.nativeElement.clientHeight;
      if (totalH > 0) {
        this.itemHeightPx = totalH / 3;
        this.cdr.detectChanges();
      }
    }
  }

  ngOnDestroy(): void {
    if (this.loadingInterval) clearInterval(this.loadingInterval);
    if (this.devToolsCheckInterval) clearInterval(this.devToolsCheckInterval);
    if (this.animFrameId !== null) cancelAnimationFrame(this.animFrameId);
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
    setTimeout(() => this.updateDimensions(), 50);
    this.cdr.detectChanges();
  }

  private triggerFullscreen(): void {
    const elem = document.documentElement as any;
    if (elem.requestFullscreen) {
      elem.requestFullscreen().catch(() => {});
    } else if (elem.webkitRequestFullscreen) {
      elem.webkitRequestFullscreen().catch(() => {});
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
    this.updateDimensions();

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
    const result = firstValueFrom(this.engine.placeInstantBet(this.customerId, 'JOKER777', bet))
      .then(r => (r?.responseCode === 200 && r.data ? r.data : { error: r?.errorMessage || 'SPIN FAILED' }))
      .catch(() => ({ error: 'SPIN FAILED' }));

    result.then((data: any) => {
      if (data.error) {
        this.abortSpin(bet, data.error);
        return;
      }
      const targets = this.buildOutcome(data.isWin ? data.outcomeKey : null);
      this.reels.forEach((reel, i) => (reel.targetSymbol = targets[i]));
      this.pendingResult = { winAmount: Number(data.winAmount) || 0, balance: Number(data.currentBalance) };
    });

    [1500, 2100, 2700].forEach((delay, i) => {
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
      const stepHeight = this.itemHeightPx || 75;

      this.reels.forEach((reel, rIdx) => {
        if (reel.state === 'spinning') {
          stillMoving = true;
          reel.offsetY += reel.speed;

          if (reel.offsetY >= stepHeight) {
            reel.offsetY -= stepHeight;
            reel.visibleSymbols[2] = reel.visibleSymbols[1];
            reel.visibleSymbols[1] = reel.visibleSymbols[0];
            reel.visibleSymbols[0] = this.getRandomSym();
          }
        } 
        else if (reel.state === 'stopping') {
          stillMoving = true;
          reel.speed = Math.max(reel.speed * 0.88, 4);
          reel.offsetY += reel.speed;

          if (reel.offsetY >= stepHeight) {
            reel.offsetY -= stepHeight;
            reel.visibleSymbols[2] = reel.visibleSymbols[1];
            reel.visibleSymbols[1] = reel.visibleSymbols[0];
            reel.visibleSymbols[0] = this.getRandomSym();
          }

          if (reel.speed <= 6) {
            const topFillers: SymbolType[] = ['bar1', 'bar2', 'joker'];
            const botFillers: SymbolType[] = ['7bar', 'wild', 'bar1'];

            reel.visibleSymbols = [
              topFillers[rIdx],
              reel.targetSymbol,
              botFillers[rIdx]
            ];
            reel.offsetY = 0;
            reel.speed = 0;
            reel.state = 'bouncing';
            reel.bounceProgress = 0;
          }
        } 
        else if (reel.state === 'bouncing') {
          stillMoving = true;
          reel.bounceProgress += 0.14;
          reel.offsetY = Math.sin(reel.bounceProgress * Math.PI) * 7 * Math.exp(-reel.bounceProgress * 1.5);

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

  // Would these three center symbols pay under the game's rules (wild substitutes, no joker)?
  private looksLikeWin(s1: SymbolType, s2: SymbolType, s3: SymbolType): boolean {
    if (s1 === 'joker' || s2 === 'joker' || s3 === 'joker') return false;
    const is3Match = (s1 === s2 && s2 === s3) ||
                     (s1 === 'wild' && s2 === s3) ||
                     (s2 === 'wild' && s1 === s3) ||
                     (s3 === 'wild' && s1 === s2);
    return is3Match || (this.isBar(s1) && this.isBar(s2) && this.isBar(s3));
  }

  // Reels for the server's verdict: winKey is the winning symbol id ("anybar" for a mixed-bar
  // win), or null for a loss. A loss is regenerated until it can't be read as a win on screen.
  private buildOutcome(winKey: string | null): [SymbolType, SymbolType, SymbolType] {
    if (winKey === 'anybar') {
      const bars: SymbolType[] = ['bar1', 'bar2', '7bar'];
      let t: [SymbolType, SymbolType, SymbolType];
      do {
        t = [
          bars[Math.floor(Math.random() * 3)],
          bars[Math.floor(Math.random() * 3)],
          bars[Math.floor(Math.random() * 3)]
        ];
      } while (t[0] === t[1] && t[1] === t[2]);
      return t;
    }
    if (winKey) {
      const s = winKey as SymbolType;
      return [s, s, s];
    }

    for (let attempt = 0; attempt < 100; attempt++) {
      const a = this.getRandomWeightedSym();
      const t: [SymbolType, SymbolType, SymbolType] = Math.random() < 0.65
        ? [a, a, 'joker']
        : [a, this.getRandomWeightedSym(), this.getRandomWeightedSym()];
      if (!this.looksLikeWin(t[0], t[1], t[2])) return t;
    }
    return ['bar1', 'joker', 'bar2'];
  }

  private isBar(s: SymbolType): boolean {
    return s === 'bar1' || s === 'bar2' || s === '7bar';
  }

  private getRandomSym(): SymbolType {
    return this.ALL_SYMBOLS[Math.floor(Math.random() * this.ALL_SYMBOLS.length)];
  }

  private getRandomWeightedSym(): SymbolType {
    return this.WEIGHTED_POOL[Math.floor(Math.random() * this.WEIGHTED_POOL.length)];
  }
}