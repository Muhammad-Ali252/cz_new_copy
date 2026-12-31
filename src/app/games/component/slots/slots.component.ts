import { Component, OnInit, OnDestroy, PLATFORM_ID, ViewChild, inject } from '@angular/core';
import { BetHalfDoubleComponent } from '../../shared/bet-half-double/bet-half-double.component';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { Router } from '@angular/router';
import { gameLobbyUrl } from '../../shared/game-account/game-account.config';
import { Subject, takeUntil } from 'rxjs';
import { ApiCallService } from '../../../Services/api-call-service.service';
import { GAME_EP } from '../../../Services/game-endpoints';
import { ErrorhandlingService } from '../../../Services/error-handling.service';
import { UtilsService } from '../../../Services/utils.service';
import { GameBetLimitsService, BetLimits } from '../../../Services/game-bet-limits.service';
import { GameWalletPanelComponent } from '../../shared/game-wallet-panel/game-wallet-panel.component';
import { VaultWinService } from '../../../Services/vault-win.service';

// Maps the backend's icon names (see BACCHRATServices.PlaySlots ICONS array) to a symbol we can
// render without needing new image assets.
const ICON_SYMBOLS: Record<string, string> = {
  coin: '🪙',
  diamond: '💎',
  money_bag: '💰',
  gold_medal: '🥇',
  crown: '👑',
  orange_diamond: '🔶',
  trophy: '🏆',
  lozenge: '🔷',
  sparkle: '✨',
};

@Component({
  selector: 'app-slots',
  standalone: true,
  imports: [BetHalfDoubleComponent, CommonModule, GameWalletPanelComponent],
  templateUrl: './slots.component.html',
  styleUrl: './slots.component.scss',
})
export class SlotsComponent implements OnInit, OnDestroy {
  private vaultWin = inject(VaultWinService);
  private readonly destroy$ = new Subject<void>();
  private api = inject(ApiCallService);
  private err = inject(ErrorhandlingService);
  private router = inject(Router);
  private platformId = inject(PLATFORM_ID);
  private utils = inject(UtilsService);
  private betLimits = inject(GameBetLimitsService);
  limits: BetLimits = this.betLimits.defaults;

  @ViewChild('walletPanel') walletPanel?: GameWalletPanelComponent;

  customerId: string = '';
  balance = 0;
  betAmount = 1;
  presets: number[] = [1, 5, 10, 15];

  reels: string[] = ['sparkle', 'sparkle', 'sparkle'];
  isSpinning = false;
  resultMessage = 'Place your bet and spin!';
  resultType: 'win' | 'lose' | 'neutral' = 'neutral';
  lastReward = 0;

  ngOnInit() {
    if (isPlatformBrowser(this.platformId)) {
      this.customerId = localStorage.getItem('customerId') || '';
    }
    this.betLimits.load('SLOTS').then(l => {
      this.limits = l;
      this.presets = this.betLimits.presets([1, 5, 10, 15], l);
      if (this.betAmount < l.minBet) this.betAmount = l.minBet;
    });
  }

  ngOnDestroy() {
    this.utils.triggerWalletFunction();
    this.destroy$.next();
    this.destroy$.complete();
  }

  symbolFor(icon: string): string {
    return ICON_SYMBOLS[icon] ?? '❔';
  }

  halveBet() {
    if (!this.isSpinning) this.betAmount = this.betLimits.clamp(this.betAmount / 2, this.limits);
  }

  doubleBet() {
    if (!this.isSpinning) this.betAmount = this.betLimits.clamp(this.betAmount * 2, this.limits);
  }

  // Typed amount: any value is accepted and snapped into the GameEngineConfig min/max
  onBetInput(event: Event) {
    const input = event.target as HTMLInputElement;
    this.betAmount = this.betLimits.clamp(parseFloat(input.value), this.limits);
    input.value = String(this.betAmount);
  }

  setMinus() {
    this.betAmount = this.betLimits.clamp((this.betAmount || 0) - this.betLimits.step(this.limits), this.limits);
  }

  setPlus() {
    this.betAmount = Math.min(this.betLimits.floor(this.balance), this.limits.maxBet, this.betLimits.round((this.betAmount || 0) + this.betLimits.step(this.limits)));
  }

  setPreset(v: number) {
    this.betAmount = Math.min(this.betLimits.floor(this.balance), this.limits.maxBet, Math.max(this.limits.minBet, v));
  }

  spin() {
    if (this.isSpinning) return;
    if (this.betAmount <= 0) {
      this.err.showAlert('error', 'Invalid bet amount');
      return;
    }
    if (this.betAmount < this.limits.minBet || this.betAmount > this.limits.maxBet) {
      this.err.showAlert('error', `Bet must be between $${this.limits.minBet} and $${this.limits.maxBet}`);
      return;
    }
    if (this.betAmount > this.balance) {
      this.err.showAlert('error', 'Insufficient balance');
      return;
    }

    this.isSpinning = true;
    this.resultMessage = 'Spinning...';
    this.resultType = 'neutral';

    const payload = {
      customerId: this.customerId,
      betAmount: Math.floor(this.betAmount * 100) / 100,
    };

    this.api.PostCallWithToken(payload, GAME_EP.slots).pipe(takeUntil(this.destroy$)).subscribe({
      next: (r) => {
        this.isSpinning = false;
        if (r.responseCode === 200) {
          this.reels = r.data.slotIcons ?? r.data.SlotIcons ?? this.reels;
          this.lastReward = r.data.reward ?? r.data.Reward ?? 0;
          const isWinner = r.data.isWinner ?? r.data.IsWinner ?? false;
          this.resultType = isWinner ? 'win' : 'lose';
          if (isWinner) this.vaultWin.celebrate(this.lastReward, payload.betAmount);
          this.resultMessage = isWinner ? `You won $${this.lastReward.toFixed(2)}!` : 'Better luck next time!';
          this.walletPanel?.refresh();
        } else {
          this.err.showAlert('error', r.errorMessage || 'Spin failed.');
          this.resultMessage = 'Place your bet and spin!';
        }
      },
      error: () => {
        this.isSpinning = false;
        this.err.showAlert('error', 'Spin failed.');
        this.resultMessage = 'Place your bet and spin!';
      },
    });
  }

  goBack() {
    this.walletPanel?.refresh();
    this.router.navigateByUrl(gameLobbyUrl('SLOTS'));
  }
}
