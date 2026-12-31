import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { gameLobbyUrl } from '../../../shared/game-account/game-account.config';
import { BetHalfDoubleComponent } from '../../../shared/bet-half-double/bet-half-double.component';
import {
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  ViewChild,
  inject,
} from '@angular/core';
import { ToastrModule } from 'ngx-toastr';
import { GameToastService } from '../../../../Services/game-toast.service';
import { Subscription } from 'rxjs';

import { ApiCallService } from '../../../../Services/api-call-service.service';
import { ErrorhandlingService } from '../../../../Services/error-handling.service';
import { GameBetLimitsService, BetLimits } from '../../../../Services/game-bet-limits.service';
import { GameEngineApiService } from '../../../../Services/game-engine-api.service';
import { GameWalletPanelComponent } from '../../../shared/game-wallet-panel/game-wallet-panel.component';
import { UtilsService } from '../../../../Services/utils.service';
import { WebSocketService } from '../../../../Services/web-socket.service';
import { DemoModeService } from '../../../../Services/demo/demo-mode.service';
import { LocalTimePipe } from '../../../../Pipes/local-time.pipe';
import { DemoEngineService } from '../../../../Services/demo/demo-engine.service';
import { VaultWinService } from '../../../../Services/vault-win.service';

type GameState = 'waiting' | 'flying' | 'crashed';

// One of the customer's own bets, as returned by the server (never other players' bets).
interface HistoryRow {
  roundId: number;
  betAmount: number;
  status: 'Active' | 'CashedOut' | 'Busted' | string;
  cashedOutAt: number | null;
  payoutAmount: number;
  crashMultiplier: number | null;
  placedDate: string; // ISO (UTC) - shown in the customer's own time zone
}

@Component({
  selector: 'app-avaiator',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ToastrModule,
    GameWalletPanelComponent,
    BetHalfDoubleComponent,
    LocalTimePipe,
  ],
  templateUrl: './avaitar.component.html',
  styleUrl: './avaitar.component.scss',
})
export class AvaitarComponent implements OnInit, OnDestroy, AfterViewInit {
  private vaultWin = inject(VaultWinService);
  private toastr = inject(GameToastService).forGame('aviator');
  // Loader States
  showLoading: boolean = true;
  loadingProgress: number = 0;
  private targetProgress: number = 0;
  private animationFrameId: number | null = null;
  particles = Array.from({ length: 30 }, () => ({
    left: Math.random() * 100,
    top: Math.random() * 100,
    delay: Math.random() * 3,
    duration: 2 + Math.random() * 3
  }));

  // Game States
  gameState: GameState = 'waiting';
  multiplier: number = 1.0;
  betAmount: number = 10;
  balance: number = 10000;
  hasActiveBet: boolean = false;
  hasCashedOut: boolean = false;
  crashPoint: number = 0;
  gameHistory: HistoryRow[] = [];
  cashedOutAt: number | null = null;
  countdown: number = 0;
  currentBet: number = 0;
  showHistoryModal: boolean = false;

  private tickIntervalId: ReturnType<typeof setInterval> | null = null;
  private countdownIntervalId: ReturnType<typeof setInterval> | null = null;
  private wsSubscription: Subscription | null = null;
  private houseRoundId: number | null = null;
  private flightStartedAt: Date | null = null;
  private roundId: number | null = null;
  customerId: string = '';

  private readonly GROWTH_RATE: number = 0.08;

  @ViewChild('walletPanel') walletPanel?: GameWalletPanelComponent;

  @ViewChild('planeCanvas') planeCanvas!: ElementRef<HTMLCanvasElement>;
  @ViewChild('circleCanvas') circleCanvas!: ElementRef<HTMLCanvasElement>;
  @ViewChild('HUDCanvas') HUDCanvas!: ElementRef<HTMLCanvasElement>;

  private planeAnimFrame: number | null = null;
  private circleAnimFrame: number | null = null;
  sidebarTab: 'history' = 'history';  allRoundsHistory: { id?: string; crashPoint: number }[] = [];

  // Canvas Flight States
  private planeX: number = 65;
  private planeY: number = 350;
  private planeAngle: number = -0.25;
  private engineGlow: number = 0;
  private starsOffset: number = 0;

  // Custom Jet Image Loader
  private jetImage: HTMLImageElement = new Image();
  private isJetLoaded: boolean = false;

  private readonly offset: number = 35;
  private readonly CanW: number = 600;
  private readonly CanH: number = 400;

  autoMode: boolean = false;
  autoCashoutAt: number = 2.0;

  betRoundId: string | null = null;
  limits: BetLimits = { minBet: 1, maxBet: 1000 };
  quickBets: number[] = [10, 25, 50, 100];

  constructor(
    private engine: GameEngineApiService,
    private apiCallService: ApiCallService,
    private errorHandle: ErrorhandlingService,
    private router: Router,
    private utilsService: UtilsService,
    private webSocketService: WebSocketService,
    private demo: DemoModeService,
    private demoEngine: DemoEngineService,
    private betLimits: GameBetLimitsService,
  ) {}

  ngOnInit() {
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }

    // Jet image initialization
    this.jetImage.src = '/remote/imagesdeployed.pages.dev/assets/jet.webp';
    this.jetImage.onload = () => {
      this.isJetLoaded = true;
    };

    this.customerId = localStorage.getItem('customerId') || '';
    this.loadMyHistory();
    this.betLimits.load('AVIATOR').then(l => {
      this.limits = l;
      this.quickBets = this.betLimits.presets([10, 25, 50, 100], l);
      this.betAmount = this.betLimits.clamp(this.betAmount, l);
    });

    if (this.demo.isActive()) {
      // Play Demo: the round runs locally (no WebSocket, no server) - see DemoEngineService.
      this.wsSubscription = this.demoEngine.aviatorEvents.subscribe((msg: any) => this.handleAviatorSocketMessage(msg));
    } else {
      this.webSocketService.connect();
      this.wsSubscription = this.webSocketService.invokeAviatorState.subscribe((msg: any) => this.handleAviatorSocketMessage(msg));
    }
    this.loadInitialRoundState();
    this.tickIntervalId = setInterval(() => {
      this.tickMultiplier();
      this.reconcileWithServer();
    }, 100);

    this.runSimulatedLoader();
  }

  private runSimulatedLoader(): void {
    const loadingStages = [
      { target: 35, delay: 300 },
      { target: 70, delay: 400 },
      { target: 100, delay: 400 }
    ];

    let stageIndex = 0;
    const progressToNextStage = () => {
      if (stageIndex < loadingStages.length) {
        this.targetProgress = loadingStages[stageIndex].target;
        setTimeout(() => {
          stageIndex++;
          if (stageIndex < loadingStages.length) {
            progressToNextStage();
          }
        }, loadingStages[stageIndex].delay);
      }
    };

    const animate = () => {
      const diff = this.targetProgress - this.loadingProgress;
      this.loadingProgress += diff * 0.08;
      if (Math.abs(diff) < 0.2) {
        this.loadingProgress = this.targetProgress;
      }
      if (this.loadingProgress < 100) {
        this.animationFrameId = requestAnimationFrame(animate);
      }
    };

    this.animationFrameId = requestAnimationFrame(animate);
    progressToNextStage();
  }

  startGame(): void {
    this.showLoading = false;
  }

  // `reconcile` = the periodic safety check below (not the first load): it must not re-anchor a
  // flight the client is already animating, it only catches a missed WebSocket push.
  private loadInitialRoundState(reconcile = false): void {
    this.engine.getCurrentAviatorRound().subscribe({
      next: (r: any) => {
        if (r.responseCode !== 200 || !r.data) return;
        const data = r.data;

        const serverRoundId = data.houseRoundId ?? data.HouseRoundId ?? null;
        const status: string = data.status ?? data.Status ?? 'Betting';
        const flightStartedDate = data.flightStartedDate ?? data.FlightStartedDate ?? null;
        const crashMultiplier = data.crashMultiplier ?? data.CrashMultiplier ?? null;

        if (reconcile) {
          const serverState: GameState = status === 'Flying' ? 'flying' : status === 'Crashed' ? 'crashed' : 'waiting';
          // Same round, same state - nothing was missed. Otherwise fall through and take the
          // server's state below.
          if (serverRoundId === this.houseRoundId && serverState === this.gameState) return;
        }

        this.houseRoundId = serverRoundId;
        this.flightStartedAt = flightStartedDate ? new Date(this.asUtcIso(flightStartedDate)) : null;
        if (crashMultiplier != null) {
          this.crashPoint = parseFloat(crashMultiplier);
        }

        const previousState = this.gameState;
        this.gameState = status === 'Flying' ? 'flying' : status === 'Crashed' ? 'crashed' : 'waiting';
        if (previousState !== this.gameState) {
          this.onGameStateChange(previousState, this.gameState);
        }

        this.reconcileFailures = 0;
        this.connectionLost = false;
        this.tickMultiplier();
      },
      error: () => {
        if (reconcile) this.onReconcileFailed();
      },
    });
  }

  // The server can't be reached (or keeps erroring): stop counting up locally. Without this the
  // multiplier just keeps growing on the client's own clock while no crash can ever arrive.
  connectionLost = false;
  private reconcileFailures = 0;
  private onReconcileFailed(): void {
    this.reconcileFailures++;
    if (this.reconcileFailures >= 2 && !this.connectionLost) {
      this.connectionLost = true;
      this.showToast('Connection to the game server lost. Reconnecting...', 'error');
    }
  }

  private handleAviatorSocketMessage(msg: any): void {
    const type = msg?.Type ?? msg?.type;
    const previousState = this.gameState;

    if (type === 'AviatorBettingOpen') {
      this.houseRoundId = msg.HouseRoundId ?? msg.houseRoundId ?? null;
      this.gameState = 'waiting';
      this.flightStartedAt = null;
      this.startBettingCountdown(msg.BettingWindowSeconds ?? msg.bettingWindowSeconds ?? 0);
    } else if (type === 'AviatorFlightStarted') {
      this.houseRoundId = msg.HouseRoundId ?? msg.houseRoundId ?? this.houseRoundId;
      this.flightStartedAt = new Date();
      this.gameState = 'flying';
      this.clearBettingCountdown();
    } else if (type === 'AviatorCrashed') {
      const crashMultiplier = msg.CrashMultiplier ?? msg.crashMultiplier ?? null;
      if (crashMultiplier != null) {
        this.crashPoint = parseFloat(crashMultiplier);
      }
      this.gameState = 'crashed';
    } else {
      return;
    }

    if (previousState !== this.gameState) {
      this.onGameStateChange(previousState, this.gameState);
    }
    this.tickMultiplier();
  }

  // Safety net for a lost WebSocket push (the crash/next-round messages are the only thing that
  // moves the client out of "flying"; if one is dropped the plane would otherwise fly forever).
  // Asks the server for the real round state every 2s while flying, every 5s otherwise - a tiny
  // GET, and it changes nothing when the client already agrees with the server.
  private reconcileTicks = 0;
  private reconcileWithServer(): void {
    this.reconcileTicks++;
    const every = this.gameState === 'flying' ? 20 : 50;
    if (this.reconcileTicks < every) return;
    this.reconcileTicks = 0;
    this.loadInitialRoundState(true);
  }

  private startBettingCountdown(seconds: number): void {
    this.clearBettingCountdown();
    this.countdown = Math.max(0, Math.round(seconds));
    if (this.countdown <= 0) return;
    this.countdownIntervalId = setInterval(() => {
      this.countdown = Math.max(0, this.countdown - 1);
      if (this.countdown <= 0) this.clearBettingCountdown();
    }, 1000);
  }

  private clearBettingCountdown(): void {
    if (this.countdownIntervalId) {
      clearInterval(this.countdownIntervalId);
      this.countdownIntervalId = null;
    }
    this.countdown = 0;
  }

  private asUtcIso(dateLike: string): string {
    return /[zZ]|[+-]\d\d:\d\d$/.test(dateLike) ? dateLike : `${dateLike}Z`;
  }

  private tickMultiplier(): void {
    if (this.gameState !== 'flying' || !this.flightStartedAt || this.connectionLost) return;
    const elapsedSeconds = (Date.now() - this.flightStartedAt.getTime()) / 1000;
    this.multiplier = Math.min(1_000_000, Math.max(1, Math.exp(this.GROWTH_RATE * Math.max(0, elapsedSeconds))));

    if (
      this.autoMode &&
      this.hasActiveBet &&
      !this.hasCashedOut &&
      this.multiplier >= this.autoCashoutAt
    ) {
      this.cashOut();
    }
  }

  private onGameStateChange(previousState: GameState, newState: GameState) {
    switch (newState) {
      case 'waiting':
        this.resetForNewRound();
        break;
      case 'flying':
        if (previousState === 'waiting') {
          this.onGameStart();
        }
        break;
      case 'crashed':
        this.onGameCrash();
        break;
    }
  }

  private resetForNewRound() {
    this.resetPlanePosition();

    if (this.hasActiveBet && !this.hasCashedOut) {
      this.finishBetRecord();
    }

    this.hasActiveBet = false;
    this.hasCashedOut = false;
    this.cashedOutAt = null;
    this.currentBet = 0;
    this.roundId = null;
    this.multiplier = 1.0;
  }

  private onGameStart() {}

  private onGameCrash() {
    if (this.hasActiveBet && !this.hasCashedOut) {
      // read the stake before finishBetRecord() clears the live bet state
      const lostStake = this.currentBet;
      this.finishBetRecord();
      this.showToast(
        `Crashed at ${this.multiplier.toFixed(2)}x! You lost $${lostStake}`,
        'error'
      );
    }

    this.allRoundsHistory.unshift({ crashPoint: this.crashPoint, id: String(Date.now()) });
    if (this.allRoundsHistory.length > 20) {
      this.allRoundsHistory = this.allRoundsHistory.slice(0, 20);
    }
  }

  private updatePlaneAnimation() {
    if (this.gameState === 'flying' && this.flightStartedAt) {
      const elapsedSeconds = Math.max(0, (Date.now() - this.flightStartedAt.getTime()) / 1000);
      const normalizedProgress = 1 - Math.exp(-elapsedSeconds / 5.5);

      const startX = this.offset + 25;
      const startY = this.CanH - this.offset;
      const endX = this.CanW - 85;
      const endY = 45;

      const easedProgress = 1 - Math.pow(1 - normalizedProgress, 4);

      const controlPointX = startX + (endX - startX) * 0.35;
      const controlPointY = startY - 75;

      const t = easedProgress;
      const t2 = t * t;
      const mt = 1 - t;
      const mt2 = mt * mt;

      const prevX = this.planeX;
      const prevY = this.planeY;

      this.planeX = mt2 * startX + 2 * mt * t * controlPointX + t2 * endX;
      this.planeY = mt2 * startY + 2 * mt * t * controlPointY + t2 * endY;

      const dx = this.planeX - prevX;
      const dy = this.planeY - prevY;
      if (Math.hypot(dx, dy) > 0.05) {
        this.planeAngle = Math.atan2(dy, dx);
      }
      // the trail is drawn up to here; on a crash it stays put while only the jet flies off
      this.trailX = this.planeX;
      this.trailY = this.planeY;
    } else if (this.gameState === 'crashed') {
      // FLEW AWAY: the jet keeps its heading and accelerates off the top-right of the screen.
      if (this.flyAwaySpeed === 0) {
        this.flyAwaySpeed = 5;
        this.planeAngle = Math.min(this.planeAngle, -0.35); // always leave upwards, never sink
      }
      this.flyAwaySpeed = Math.min(60, this.flyAwaySpeed * 1.06);
      this.planeX += Math.cos(this.planeAngle) * this.flyAwaySpeed;
      this.planeY += Math.sin(this.planeAngle) * this.flyAwaySpeed;
    } else if (this.gameState === 'waiting') {
      this.resetPlanePosition();
      this.planeAngle = -0.22;
      this.flyAwaySpeed = 0;
      this.trailX = this.planeX;
      this.trailY = this.planeY;
    }
  }

  private flyAwaySpeed = 0;
  private trailFade = 1;
  private trailX = 65;
  private trailY = 350;

  private resetPlanePosition() {
    this.planeX = this.offset + 30;
    this.planeY = this.CanH - this.offset - 10;
  }

  ngAfterViewInit() {
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
    setTimeout(() => {
      this.initAnimation();
      this.startCircleAnimation();
    }, 100);
  }

  ngOnDestroy() {
    if (this.planeAnimFrame) cancelAnimationFrame(this.planeAnimFrame);
    if (this.circleAnimFrame) cancelAnimationFrame(this.circleAnimFrame);
    if (this.animationFrameId) cancelAnimationFrame(this.animationFrameId);

    this.wsSubscription?.unsubscribe();
    this.clearBettingCountdown();
    if (this.tickIntervalId) clearInterval(this.tickIntervalId);
  }

  placeBet() {
    if (this.gameState !== 'waiting') {
      this.showToast('You can only bet before the round starts.', 'error');
      return;
    }
    if (this.betAmount < this.limits.minBet || this.betAmount > this.limits.maxBet) {
      this.showToast(`Bet must be between $${this.limits.minBet} and $${this.limits.maxBet}`, 'error');
      return;
    }
    if (this.balance < this.betAmount) {
      this.showToast('Insufficient balance!', 'error');
      this.walletPanel?.openDeposit();
      return;
    }

    this.hasActiveBet = true;
    this.hasCashedOut = false;
    this.currentBet = this.betAmount;

    this.engine.placeAviatorBet(this.customerId, this.betAmount).subscribe({
      next: (response) => {
        if (response && response.responseCode === 200) {
          this.roundId = response.data?.roundId ?? null;
          this.betRoundId = String(this.roundId ?? Date.now());
          this.loadMyHistory();
          this.showToast(`Bet placed: $${this.currentBet}`, 'success');
          this.walletPanel?.refresh();
        } else {
          this.hasActiveBet = false;
          this.hasCashedOut = false;
          this.currentBet = 0;
          this.errorHandle.handleResponseError(response);
        }
      },
      error: (error) => {
        this.hasActiveBet = false;
        this.hasCashedOut = false;
        this.currentBet = 0;
        this.errorHandle.handleHttpError(error);
        this.showToast('Failed to place bet. Please try again.', 'error');
      },
    });
  }

  cashOut() {
    if (!this.hasActiveBet || this.hasCashedOut || this.gameState !== 'flying' || !this.roundId)
      return;

    const wasActiveBet = this.hasActiveBet;
    this.hasCashedOut = true;
    this.cashedOutAt = this.multiplier;
    this.triggerCashoutCelebration();

    this.engine.cashOutAviator(this.customerId, this.roundId).subscribe({
      next: (response) => {
        if (response && response.responseCode === 200) {
          const payoutAmount = response.data?.payoutAmount ?? 0;
          const actualMultiplier = response.data?.multiplier ?? this.multiplier;
          this.cashedOutAt = actualMultiplier;
          // profit only: the payout includes the stake, so take it off (currentBet is cleared just below)
          const profit = Math.max(0, payoutAmount - this.currentBet);
          this.vaultWin.celebrate(payoutAmount, this.currentBet);
          this.showToast(
            `Cashed out at ${actualMultiplier.toFixed(2)}x! Won $${profit.toFixed(2)}`,
            'success'
          );
          this.finishBetRecord();
          this.roundId = null;
          this.walletPanel?.refresh();
        } else {
          this.hasActiveBet = wasActiveBet;
          this.hasCashedOut = false;
          this.cashedOutAt = null;
          this.errorHandle.handleResponseError(response);
        }
      },
      error: (error) => {
        this.hasActiveBet = wasActiveBet;
        this.hasCashedOut = false;
        this.cashedOutAt = null;
        this.errorHandle.handleHttpError(error);
        this.showToast('Failed to cash out. Please try again.', 'error');
      },
    });
  }

  private triggerCashoutCelebration() {
    const celebrationContainer = document.querySelector('.radar-monitor-box');
    const multiplierDisplay = document.querySelector('.center-multiplier-display');

    if (!celebrationContainer) return;

    if (multiplierDisplay) {
      multiplierDisplay.classList.add('celebrating');
      setTimeout(() => {
        multiplierDisplay.classList.remove('celebrating');
      }, 800);
    }

    celebrationContainer.classList.add('win-flash');
    setTimeout(() => {
      celebrationContainer.classList.remove('win-flash');
    }, 2000);
  }

  // A bet has finished (cashed out or crashed): clear the live bet state and reload the customer's
  // real history from the server so the new row shows up with its result.
  finishBetRecord() {
    this.betRoundId = null;
    this.cashedOutAt = null;
    this.currentBet = 0;
    this.loadMyHistory();
  }

  // The customer's own recent bets (server-side, so it survives a refresh). In a demo the same call
  // is answered on the device with the demo session's bets.
  loadMyHistory() {
    if (!this.customerId) return;
    this.engine.getAviatorHistory(this.customerId).subscribe({
      next: (r: any) => {
        if (r?.responseCode === 200 && Array.isArray(r.data)) {
          this.gameHistory = r.data as HistoryRow[];
        }
      },
      error: () => { /* keep the list as it is */ },
    });
  }

  showToast(message: string, type: 'success' | 'error') {
    if (type === 'success') {
      this.toastr.success(message);
    } else {
      this.toastr.error(message);
    }
  }

  setBetAmount(amount: number) {
    if (this.hasActiveBet || this.gameState === 'flying') return;
    if (this.balance < amount) {
      this.showToast('Insufficient balance!', 'error');
      return;
    }
    this.betAmount = amount;
  }

  getMultiplierClass(): string {
    if (this.gameState === 'flying') {
      if (this.multiplier >= 10.0) return 'text-neon-cyan animate-pulse';
      if (this.multiplier >= 5.0) return 'text-neon-gold animate-pulse';
      if (this.multiplier >= 2.0) return 'text-neon-green animate-glow';
      return 'text-white';
    }
    if (this.gameState === 'crashed') return 'text-neon-red animate-shake';
    return 'text-dim';
  }

  getCrashColor(crashPoint: number): string {
    if (crashPoint < 2) return 'red';
    if (crashPoint < 5) return 'yellow';
    return 'green';
  }

  onBetAmountInput(event: any) {
    const rawValue = Number(event.target.value);
    // any amount inside the GameEngineConfig range is allowed (up to 2 decimals)
    const integerValue = this.betLimits.round(rawValue);

    if (integerValue > this.balance) {
      this.betAmount = Math.max(this.limits.minBet, this.balance);
      this.showToast('Insufficient balance!', 'error');
      event.target.value = this.betAmount;
      return;
    }

    this.betAmount = Math.min(this.limits.maxBet, Math.max(this.limits.minBet, integerValue));
    if (rawValue !== integerValue) {
      event.target.value = this.betAmount;
    }
  }

  halveBet() {
    if (this.hasActiveBet || this.gameState === 'flying') return;
    this.betAmount = this.betLimits.clamp(this.betAmount / 2, this.limits);
  }

  doubleBet() {
    if (this.hasActiveBet || this.gameState === 'flying') return;
    this.betAmount = this.betLimits.clamp(this.betAmount * 2, this.limits);
  }

  adjustBet(amount: number) {
    if (this.hasActiveBet || this.gameState === 'flying') return;
    const newAmount = this.betAmount + amount;
    if (newAmount > this.balance) {
      this.betAmount = Math.max(this.limits.minBet, this.balance);
      this.showToast('Insufficient balance!', 'error');
      return;
    }
    this.betAmount = Math.min(this.limits.maxBet, Math.max(this.limits.minBet, newAmount));
  }

  // ========================================================
  // CANVAS RENDERING ENGINE
  // ========================================================
  private initAnimation() {
    this.resetPlanePosition();
    this.startPlaneAnimation();
  }

  private startPlaneAnimation() {
    if (this.planeAnimFrame) cancelAnimationFrame(this.planeAnimFrame);
    this.loop();
  }

  private loop = () => {
    const canvas = this.planeCanvas?.nativeElement;
    if (!canvas) {
      this.planeAnimFrame = requestAnimationFrame(this.loop);
      return;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      this.planeAnimFrame = requestAnimationFrame(this.loop);
      return;
    }

    // clear the WHOLE canvas (it is 700px wide, CanW is only the 600px layout width) - clearing
    // less left the jet's tail and the trail's glow smeared in the right strip forever
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    this.updatePlaneAnimation();
    this.drawCinematicTrajectory(ctx);
    this.drawCustomJetImage(ctx);

    this.planeAnimFrame = requestAnimationFrame(this.loop);
  };

  private drawCinematicTrajectory(ctx: CanvasRenderingContext2D) {
    const startX = this.offset + 25;
    const startY = this.CanH - this.offset;
    // While the jet flies off after a crash the trail stays where the plane left the graph;
    // drawing it to the (off-screen) jet stretched into a huge distorted shape.
    const endX = this.gameState === 'crashed' && this.flyAwaySpeed > 0 ? this.trailX : this.planeX;
    const endY = this.gameState === 'crashed' && this.flyAwaySpeed > 0 ? this.trailY : this.planeY;
    const cp1X = startX + (endX - startX) * 0.35;
    const cp1Y = startY - 75;

    ctx.save();
    // once the jet has flown away the trail fades out with it (gone within ~1s)
    if (this.gameState === 'crashed' && this.flyAwaySpeed > 0) {
      this.trailFade = Math.max(0, this.trailFade - 0.03);
    } else if (this.gameState !== 'crashed') {
      this.trailFade = 1;
    }
    ctx.globalAlpha = this.trailFade;

    // Core glowing trajectory curve
    ctx.beginPath();
    ctx.strokeStyle = this.gameState === 'crashed' ? '#ff113a' : '#ff0037';
    ctx.lineWidth = 3.5;
    ctx.shadowColor = this.gameState === 'crashed' ? '#ff113a' : '#ff334b';
    ctx.shadowBlur = 22;
    ctx.moveTo(startX, startY);
    ctx.quadraticCurveTo(cp1X, cp1Y, endX, endY);
    ctx.stroke();

    // Hot central bright line
    ctx.beginPath();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1;
    ctx.shadowBlur = 4;
    ctx.shadowColor = '#ffffff';
    ctx.moveTo(startX, startY);
    ctx.quadraticCurveTo(cp1X, cp1Y, endX, endY);
    ctx.stroke();

    // Red volumetric atmosphere fill below curve
    ctx.beginPath();
    const grad = ctx.createLinearGradient(0, endY, 0, startY);
    if (this.gameState === 'crashed') {
      grad.addColorStop(0, 'rgba(255, 17, 58, 0.4)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    } else {
      grad.addColorStop(0, 'rgba(230, 28, 56, 0.32)');
      grad.addColorStop(0.5, 'rgba(255, 107, 0, 0.12)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    }
    ctx.fillStyle = grad;
    ctx.moveTo(startX, startY);
    ctx.quadraticCurveTo(cp1X, cp1Y, endX, endY);
    ctx.lineTo(endX, startY);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  private drawCustomJetImage(ctx: CanvasRenderingContext2D) {
    ctx.save();
    ctx.translate(this.planeX, this.planeY);
    ctx.rotate(this.planeAngle);

    const isCrashed = this.gameState === 'crashed';
    this.engineGlow += 0.35;

    // 1. DYNAMIC PLASMA EXHAUST (Tail se nikalne wali flame)
    if (this.gameState === 'flying' || (isCrashed && this.flyAwaySpeed > 0)) {
      const pulse = 32 + Math.sin(this.engineGlow) * 10;
      ctx.save();

      // Outer Red/Orange Plasma Flame
      ctx.beginPath();
      ctx.fillStyle = 'rgba(255, 32, 68, 0.9)';
      ctx.shadowColor = '#ff2044';
      ctx.shadowBlur = 24;
      ctx.moveTo(-58, -6);
      ctx.lineTo(-58 - pulse, 0);
      ctx.lineTo(-58, 6);
      ctx.closePath();
      ctx.fill();

      // Inner Laser Core
      ctx.beginPath();
      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = '#ffbe0b';
      ctx.shadowBlur = 12;
      ctx.moveTo(-58, -2.5);
      ctx.lineTo(-58 - (pulse * 0.65), 0);
      ctx.lineTo(-58, 2.5);
      ctx.closePath();
      ctx.fill();

      ctx.restore();
    }

    // 2. ENLARGED PROMINENT JET RENDER (135x76px)
    if (this.isJetLoaded && this.jetImage.complete) {
      const targetWidth = 135;
      const targetHeight = 76;

      ctx.shadowColor = isCrashed ? '#ff113a' : 'rgba(255, 32, 68, 0.75)';
      ctx.shadowBlur = isCrashed ? 30 : 18;

      if (isCrashed) {
        ctx.filter = 'hue-rotate(330deg) saturate(220%) brightness(120%)';
      }

      ctx.drawImage(
        this.jetImage,
        -targetWidth / 2,
        -targetHeight / 2,
        targetWidth,
        targetHeight
      );
    }

    ctx.restore();
  }

  // Tactical Radar Grid & Axis Background
  private startCircleAnimation() {
    if (this.circleAnimFrame) cancelAnimationFrame(this.circleAnimFrame);
    this.drawDeepSpaceHorizon();
  }

  private drawDeepSpaceHorizon = () => {
    const canvas = this.circleCanvas?.nativeElement;
    if (!canvas) {
      this.circleAnimFrame = requestAnimationFrame(this.drawDeepSpaceHorizon);
      return;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      this.circleAnimFrame = requestAnimationFrame(this.drawDeepSpaceHorizon);
      return;
    }

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const speed = this.gameState === 'flying' ? 3.5 : 0.6;
    this.starsOffset = (this.starsOffset + speed) % this.CanW;

    ctx.save();

    // Atmospheric Horizon Glow
    const horizonGrad = ctx.createRadialGradient(
      this.offset + 25, this.CanH - this.offset, 40,
      this.offset + 25, this.CanH - this.offset, 550
    );
    horizonGrad.addColorStop(0, 'rgba(230, 28, 56, 0.16)');
    horizonGrad.addColorStop(0.4, 'rgba(245, 158, 11, 0.05)');
    horizonGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = horizonGrad;
    ctx.fillRect(0, 0, this.CanW, this.CanH);

    // Dynamic Speed Lines
    ctx.lineWidth = 1;
    for (let i = 0; i < 7; i++) {
      const lineX = ((i * 90) - this.starsOffset + this.CanW) % this.CanW;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
      ctx.beginPath();
      ctx.moveTo(lineX, 30);
      ctx.lineTo(lineX - 40, this.CanH - 40);
      ctx.stroke();
    }

    // Horizontal Base Runway Axis
    const baseY = this.CanH - this.offset;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(this.offset, baseY);
    ctx.lineTo(this.CanW - 20, baseY);
    ctx.stroke();

    // Left Y-Axis Multiplier Scale
    ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.font = 'bold 9px "JetBrains Mono", monospace';
    const steps = [
      { yRatio: 1.0, label: '0.0x' },
      { yRatio: 0.8, label: '2.0x' },
      { yRatio: 0.6, label: '4.0x' },
      { yRatio: 0.4, label: '6.0x' },
      { yRatio: 0.2, label: '8.0x' },
      { yRatio: 0.05, label: '10.0x' },
    ];

    for (const step of steps) {
      const y = baseY - (baseY - 40) * (1 - step.yRatio);
      ctx.fillRect(this.offset - 4, y, 6, 1);
      ctx.fillText(step.label, this.offset - 30, y + 3);
    }

    ctx.restore();
    this.circleAnimFrame = requestAnimationFrame(this.drawDeepSpaceHorizon);
  };

  goBack() {
    this.router.navigateByUrl(gameLobbyUrl('AVIATOR'));
  }

  trackByIndex(index: number): number {
    return index;
  }

  trackByRoundId(index: number, round: any): any {
    return round?.roundId ?? round?.id ?? index;
  }
}