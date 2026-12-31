import { BetHalfDoubleComponent } from '../../shared/bet-half-double/bet-half-double.component';
import {
  Component,
  OnInit,
  OnDestroy,
  ViewChild,
  ElementRef,
  PLATFORM_ID,
  inject,
} from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { Router } from '@angular/router';
import { gameLobbyUrl } from '../../shared/game-account/game-account.config';
import { FormsModule } from '@angular/forms';
import { ApiCallService } from '../../../Services/api-call-service.service';
import { GAME_EP } from '../../../Services/game-endpoints';
import { ErrorhandlingService } from '../../../Services/error-handling.service';
import { UtilsService } from '../../../Services/utils.service';
import { GameBetLimitsService, BetLimits } from '../../../Services/game-bet-limits.service';
import { GameWalletPanelComponent } from '../../shared/game-wallet-panel/game-wallet-panel.component';
import { Subject, takeUntil } from 'rxjs';
import { VaultWinService } from '../../../Services/vault-win.service';

export type CoinSide = 'heads' | 'tails';
type ApiCoinSide = 'heads' | 'tails';

export interface FlipRoll {
  side: CoinSide;
}

function toApiSide(side: CoinSide): ApiCoinSide {
  return side === 'heads' ? 'heads' : 'tails';
}

function fromApiSide(side: ApiCoinSide | string): CoinSide {
  return side === 'heads' ? 'heads' : 'tails';
}

const FLIP_DURATION_MS = 2200; // Must match coinFlip animation duration in SCSS (2.2s)
const HEADS_ROTATION = 2160; // 6 full rotations, net 0deg -> Heads
const TAILS_ROTATION = 2340; // 6.5 rotations, net 180deg -> Tails
const COUNTDOWN_DURATION = 7.0;
const RESULT_PHASE_DURATION = 3500;

@Component({
  selector: 'app-coin-flip',
  standalone: true,
  imports: [BetHalfDoubleComponent, CommonModule, FormsModule, GameWalletPanelComponent],
  templateUrl: './coin-flip.component.html',
  styleUrl: './coin-flip.component.scss'
})
export class CoinFlipComponent implements OnInit, OnDestroy {
  private vaultWin = inject(VaultWinService);
  private readonly destroy$ = new Subject<void>();
  private api        = inject(ApiCallService);
  private err        = inject(ErrorhandlingService);
  private router     = inject(Router);
  private platformId = inject(PLATFORM_ID);
  private utils      = inject(UtilsService);
  private betLimits  = inject(GameBetLimitsService);
  limits: BetLimits = this.betLimits.defaults;

  // FIX: template-referenced element instead of document.querySelector.
  // This is always guaranteed to point to THIS instance's coin element,
  // and never returns null/stale due to DOM timing.
  @ViewChild('coinRef') coinRef?: ElementRef<HTMLElement>;
  // The TOSS game wallet balance/deposit/redeem panel - bets are placed against this balance,
  // not the main account Wallet, so it needs a refresh() after every round resolves.
  @ViewChild('walletPanel') walletPanel?: GameWalletPanelComponent;

  // ── State ──────────────────────────────────────────────────────────────────
  balance                = 0;
  betAmount              = 1;
  selectedSide: CoinSide = 'heads';
  isFlipping             = false;
  isWaiting              = false;
  resultMessage          = 'Place your bet!';
  resultType: 'win' | 'lose' | 'neutral' = 'neutral';
  rolls: FlipRoll[]      = [];
  customerId             = '';
  showInsufficientBanner = false;

  // FIX: bound directly via [style.--final-rot.deg]="coinRotation" in the
  // template — Angular keeps this in sync, no manual DOM property needed.
  coinRotation = 0;

  flashWin  = false;
  flashLose = false;

  presets: number[] = [1, 5, 10, 15];

  roundPhase: 'betting' | 'flipping' | 'result' = 'betting';
  countdown  = COUNTDOWN_DURATION;
  betLocked  = false;

  private countdownInterval: ReturnType<typeof setInterval> | null = null;
  private pendingResult: { side: CoinSide; winAmount: number; currentBalance: number } | null = null;
  private pendingSide: CoinSide | null = null;
  private animationEndListener: (() => void) | null = null;
  private fallbackTimer: ReturnType<typeof setTimeout> | null = null;

  // ── Lifecycle ──────────────────────────────────────────────────────────────

  ngOnInit() {
    if (isPlatformBrowser(this.platformId)) {
      this.customerId = localStorage.getItem('customerId') || '';
    }
    this.betLimits.load('TOSS').then(l => {
      this.limits = l;
      this.presets = this.betLimits.presets([1, 5, 10, 15], l);
      if (this.betAmount < l.minBet) this.betAmount = l.minBet;
    });
    this.startBettingPhase();
  }

  ngOnDestroy() {
    this.stopCountdown();
    this.removeAnimationListener();
    if (this.fallbackTimer) clearTimeout(this.fallbackTimer);
    this.utils.triggerWalletFunction();
    this.destroy$.next();
    this.destroy$.complete();
  }

  // ── Round Management ───────────────────────────────────────────────────────

  private startBettingPhase() {
    this.roundPhase    = 'betting';
    this.countdown     = COUNTDOWN_DURATION;
    this.betLocked     = false;
    this.pendingSide   = null;
    this.pendingResult = null;
    this.resultType    = 'neutral';
    this.resultMessage = `Rolling In ${this.countdown.toFixed(1)}s`;
    this.isFlipping    = false;
    this.flashWin      = false;
    this.flashLose     = false;
    this.coinRotation  = 0; // resting Heads position — Angular binding handles the DOM update

    this.startCountdown();
  }

  private startCountdown() {
    this.stopCountdown();
    this.countdownInterval = setInterval(() => {
      this.countdown = Math.max(0, parseFloat((this.countdown - 0.1).toFixed(1)));
      this.resultMessage = `Rolling In ${this.countdown.toFixed(1)}s`;
      if (this.countdown <= 0) {
        this.stopCountdown();
        this.triggerFlip();
      }
    }, 100);
  }

  private stopCountdown() {
    if (this.countdownInterval) {
      clearInterval(this.countdownInterval);
      this.countdownInterval = null;
    }
  }

  private resumeCountdown() {
    if (this.countdownInterval) return;
    if (this.roundPhase !== 'betting') return;
    this.startCountdown();
  }

  private triggerFlip() {
    this.roundPhase    = 'flipping';
    this.resultType    = 'neutral';
    this.resultMessage = 'Flipping...';
    this.stopCountdown();

    const landingSide: CoinSide = this.pendingSide ?? this.getRandomSide();
    this.runCoinAnimation(landingSide);
  }

  private getRandomSide(): CoinSide {
    return Math.random() < 0.5 ? 'heads' : 'tails';
  }

  // ── Coin Animation ─────────────────────────────────────────────────────────
  // FIX: no more document.querySelector / manual style.setProperty.
  // 1. coinRotation is set FIRST — Angular's [style.--final-rot.deg] binding
  //    updates the real DOM element on the very next change-detection tick,
  //    guaranteed (no race, no "element not found" silent failure).
  // 2. isFlipping is toggled false -> (2x rAF) -> true, so the browser
  //    actually repaints in between, which restarts the CSS animation
  //    cleanly every round (equivalent to the old classList reflow trick,
  //    but done the Angular-safe way).
  // 3. A fallback timer guarantees finalize() runs even if 'animationend'
  //    somehow doesn't fire (tab backgrounded, browser quirk, etc.).
  private runCoinAnimation(landingSide: CoinSide) {
    this.removeAnimationListener();
    if (this.fallbackTimer) clearTimeout(this.fallbackTimer);

    const finalRotation = landingSide === 'heads' ? HEADS_ROTATION : TAILS_ROTATION;
    this.coinRotation = finalRotation;

    if (!isPlatformBrowser(this.platformId)) {
      this.isFlipping = true;
      setTimeout(() => this.onAnimationComplete(landingSide), FLIP_DURATION_MS);
      return;
    }

    this.isFlipping = false;

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        this.isFlipping = true;

        const el = this.coinRef?.nativeElement ?? null;
        if (el) {
          this.animationEndListener = () => this.onAnimationComplete(landingSide);
          el.addEventListener('animationend', this.animationEndListener, { once: true });
        }

        // Safety net in case animationend never fires
        this.fallbackTimer = setTimeout(() => {
          if (this.isFlipping) this.onAnimationComplete(landingSide);
        }, FLIP_DURATION_MS + 400);
      });
    });
  }

  private onAnimationComplete(landingSide: CoinSide) {
    this.removeAnimationListener();
    if (this.fallbackTimer) {
      clearTimeout(this.fallbackTimer);
      this.fallbackTimer = null;
    }
    this.isFlipping = false;
    this.finalize(landingSide);
  }

  private removeAnimationListener() {
    if (this.animationEndListener && isPlatformBrowser(this.platformId)) {
      const el = this.coinRef?.nativeElement;
      if (el) {
        el.removeEventListener('animationend', this.animationEndListener);
      }
      this.animationEndListener = null;
    }
  }

  // ── Finalize Round ─────────────────────────────────────────────────────────

  private finalize(landingSide: CoinSide) {
    this.rolls.unshift({ side: landingSide });
    if (this.rolls.length > 30) this.rolls.pop();

    const sideLabel = landingSide === 'heads' ? 'Heads' : 'Tails';

    if (this.betLocked && this.pendingResult) {
      const { winAmount } = this.pendingResult;
      if (winAmount > 0) {
        this.resultType    = 'win';
        this.resultMessage = `${sideLabel}! You Won $${winAmount.toFixed(2)}!`;
        this.vaultWin.celebrate(winAmount, this.betAmount);
      } else {
        this.resultType    = 'lose';
        this.resultMessage = `${sideLabel}! Better Luck Next Time`;
      }
    } else if (this.betLocked) {
      const won          = landingSide === this.selectedSide;
      this.resultType    = won ? 'win' : 'lose';
      this.resultMessage = won
        ? `${sideLabel}! You Won $${(this.betAmount * 2).toFixed(2)}!`
        : `${sideLabel}! Better Luck Next Time`;
    } else {
      this.resultType    = 'neutral';
      this.resultMessage = `${sideLabel}!`;
    }

    this.roundPhase = 'result';

    this.flashWin  = false;
    this.flashLose = false;
    if (this.resultType === 'win') {
      this.flashWin = true;
      setTimeout(() => (this.flashWin = false), 800);
    } else if (this.resultType === 'lose') {
      this.flashLose = true;
      setTimeout(() => (this.flashLose = false), 800);
    }

    this.pendingResult = null;
    this.isWaiting     = false;

    setTimeout(() => {
      this.utils.triggerWalletFunction();
      this.walletPanel?.refresh();
      this.startBettingPhase();
    }, RESULT_PHASE_DURATION);
  }

  // ── Bet Placement ──────────────────────────────────────────────────────────

  placeBet() {
    if (this.isBetDisabled()) return;
    if (!this.validateBetAmount()) return;

    const isDemo = this.betAmount === 0;

    if (!isDemo && this.betAmount > this.balance) {
      this.err.showAlert('error', 'Insufficient balance');
      return;
    }

    this.betLocked = true;
    this.stopCountdown();

    if (isDemo) {
      this.pendingSide = this.getRandomSide();
      this.resultMessage = `Bet Placed! Rolling In ${this.countdown.toFixed(1)}s`;
      return;
    }

    this.isWaiting = true;
    this.resultMessage = 'Confirming...';

    const payload = {
      customerId:   this.customerId,
      betAmount:    Math.floor(this.betAmount * 100) / 100,
      selectedSide: toApiSide(this.selectedSide),
    };

    this.api
      .PostCallWithToken(payload, GAME_EP.coin)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (r) => {
          if (r.responseCode === 200) {
            const resultSide   = fromApiSide(r.data.result);
            this.pendingSide   = resultSide;
            this.pendingResult = {
              side:           resultSide,
              winAmount:      r.data.winAmount ?? 0,
              currentBalance: r.data.currentBalance ?? this.balance,
            };
            this.isWaiting     = false;
            this.resultMessage = `Bet Placed! Rolling In ${this.countdown.toFixed(1)}s`;
            this.resumeCountdown();
          } else {
            this.handleBetError();
            this.err.handleResponseError(r);
          }
        },
        error: (e) => {
          this.handleBetError();
          const msg = e?.message ?? '';
          if (typeof msg === 'string' && msg.toLowerCase().includes('insufficient')) {
            this.showInsufficientBanner = true;
            setTimeout(() => (this.showInsufficientBanner = false), 6000);
          } else {
            this.api.handleError(e);
          }
        },
      });
  }

  private handleBetError() {
    this.betLocked     = false;
    this.pendingSide   = null;
    this.isWaiting     = false;
    this.resultMessage = `Rolling In ${this.countdown.toFixed(1)}s`;
    this.resumeCountdown();
  }

  private validateBetAmount(): boolean {
    const amount = this.betAmount;
    if (isNaN(amount) || amount < 0) {
      this.err.showAlert('error', 'Invalid bet amount');
      return false;
    }
    if (amount !== 0 && (amount < this.limits.minBet || amount > this.limits.maxBet)) {
      this.err.showAlert('error', `Bet must be between $${this.limits.minBet} and $${this.limits.maxBet}`);
      return false;
    }
    return true;
  }

  // ── Bet Helpers ────────────────────────────────────────────────────────────

  halveBet() {
    this.betAmount = this.betLimits.clamp((this.betAmount || 0) / 2, this.limits);
  }

  doubleBet() {
    this.betAmount = this.betLimits.clamp((this.betAmount || 0) * 2, this.limits);
  }

  // typed amount is snapped into the GameEngineConfig min/max when the field is committed
  snapBet() {
    this.betAmount = this.betLimits.clamp(Number(this.betAmount), this.limits);
  }

  setMinus() {
    this.betAmount = this.betLimits.clamp((this.betAmount || 0) - this.betLimits.step(this.limits), this.limits);
  }

  setPlus() {
    const increased = this.betLimits.round((this.betAmount || 0) + this.betLimits.step(this.limits));
    this.betAmount = Math.min(this.betLimits.floor(this.balance), this.limits.maxBet, increased);
  }

  setPreset(v: number) {
    this.betAmount = Math.min(this.betLimits.floor(this.balance), this.limits.maxBet, Math.max(this.limits.minBet, v));
  }

  selectSide(s: CoinSide) {
    if (!this.isBetDisabled()) {
      this.selectedSide = s;
    }
  }

  // ── Navigation ─────────────────────────────────────────────────────────────

  goBack() {
    this.stopCountdown();
    this.walletPanel?.refresh();
    this.router.navigateByUrl(gameLobbyUrl('TOSS'));
  }

  // ── Template Helpers ───────────────────────────────────────────────────────

  get floorBalance(): string {
    return (Math.floor(this.balance * 100) / 100).toFixed(2);
  }
  get winAmount(): number {
    return this.pendingResult?.winAmount ?? 0;
  }

  getBetButtonLabel(): string {
    if (this.isWaiting)                 return 'Confirming...';
    if (this.betLocked)                 return 'Bet Placed ✓';
    if (this.roundPhase === 'flipping') return 'Flipping...';
    if (this.roundPhase === 'result')   return 'Next Round...';
    return 'Flip Coin';
  }

  isBetDisabled(): boolean {
    return (
      this.isFlipping ||
      this.isWaiting  ||
      this.betLocked  ||
      this.roundPhase !== 'betting'
    );
  }

  get countdownFraction(): number {
    return this.countdown / COUNTDOWN_DURATION;
  }

  trackByIndex(index: number): number {
    return index;
  }
}