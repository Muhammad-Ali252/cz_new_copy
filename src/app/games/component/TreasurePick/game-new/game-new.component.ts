import { CommonModule } from '@angular/common';
import { BetHalfDoubleComponent } from '../../../shared/bet-half-double/bet-half-double.component';
import { Component, OnDestroy, OnInit, ViewChild, inject } from '@angular/core';
import { GameToastService } from '../../../../Services/game-toast.service';
import { SoundService } from '../../../services/sound.service';
import { RulesComponent } from '../rules/rules.component';
import { ToastrModule } from 'ngx-toastr';
import { ApiCallService } from '../../../../Services/api-call-service.service';
import { GAME_EP } from '../../../../Services/game-endpoints';
import { Location } from '@angular/common';
import { ErrorhandlingService } from '../../../../Services/error-handling.service';
import { LoaderService } from '../../../../Services/loader-service.service';
import { GameEngineApiService } from '../../../../Services/game-engine-api.service';
import { GameBetLimitsService, BetLimits } from '../../../../Services/game-bet-limits.service';
import { GameWalletPanelComponent } from '../../../shared/game-wallet-panel/game-wallet-panel.component';
import { Router } from '@angular/router';
import { gameLobbyUrl } from '../../../shared/game-account/game-account.config';
import { Subject, takeUntil } from 'rxjs';
import { VaultWinService } from '../../../../Services/vault-win.service';

interface Reward {
  type: 'coins' | 'empty';
  amount?: number;
}

interface ChestState {
  id: number;
  opened: boolean;
  reward: Reward;
}

@Component({
  selector: 'app-game-new',
  standalone: true,
  imports: [BetHalfDoubleComponent, CommonModule, RulesComponent, ToastrModule, GameWalletPanelComponent],
  templateUrl: './game-new.component.html',
  styleUrls: ['./game-new.component.scss']
})
export class GameNewComponent implements OnInit, OnDestroy {
  private vaultWin = inject(VaultWinService);
  private toastr = inject(GameToastService).forGame('treasure');
  private readonly destroy$ = new Subject<void>();
  @ViewChild('walletPanel') walletPanel?: GameWalletPanelComponent;
  customerId: string = '';

  // 3D Fullscreen Loader States
  isLoading: boolean = true;
  loadingProgress: number = 0;

  constructor(
    private soundService: SoundService,
    private apiCallService: ApiCallService,
    private location: Location,
    private errorHandle: ErrorhandlingService,
    private loaderService: LoaderService,
    private engine: GameEngineApiService,
    private betLimits: GameBetLimitsService,
    private router: Router
  ) { }

  chests: ChestState[] = [];
  gameActive = false;
  selectedChestId: number | null = null;
  gamePhase: 'select' | 'reveal' | 'finished' = 'select';
  walletSparkle = false;
  selectedChestAnimation: 'none' | 'shake' | 'opened' = 'none';

  // Bet ladder
  allowedBets: number[] = [5, 10, 15, 20];
  limits: BetLimits = { minBet: 1, maxBet: 1000 };
  private _betAmount: number = 1;
  get betAmount(): number {
    return this._betAmount;
  }
  set betAmount(value: number) {
    // any amount is accepted, snapped into the GameEngineConfig min/max
    this._betAmount = this.betLimits.clamp(value, this.limits);
    this.updateGameSettings();
  }

  // Typed amount from the stake box
  onBetInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.betAmount = parseFloat(input.value);
    input.value = String(this.betAmount);
  }

  incrementBetAmount(): void {
    const next = this.allowedBets.find(v => v > this.betAmount + 1e-9);
    if (next !== undefined) {
      if (typeof this.currency === 'number' && next > this.currency) {
        this.toastr.error('Insufficient balance!');
        return;
      }
      this.betAmount = next;
    }
  }
  decrementBetAmount(): void {
    const prev = [...this.allowedBets].reverse().find(v => v < this.betAmount - 1e-9);
    if (prev !== undefined) {
      this.betAmount = prev;
    }
  }

  // Wallet balance management
  private updateBalance: any;
  get walletBalance(): any {
    return this.updateBalance;
  }
  isBalanceSufficient: boolean = false;
  isGameAllowed: boolean = false;

  gameHost = '/remote/treasure-box.pages.dev/houseOfLuck/host.webp';
  treasureChest = '/remote/treasure-box.pages.dev/houseOfLuck/treasure1.webp';
  goldCoins = '/remote/treasure-box.pages.dev/houseOfLuck/coin1.webp';
  currency = 0;
  displayedCurrency = 0;

  chestDropStates: boolean[] = [];
  shelfBounceIn = false;
  showChests = false;
  flyingReward: { type: string, amount?: number, icon: string, start: DOMRect, end: { x: number, y: number, width: number, height: number } } | null = null;
  rewardAnimationInProgress = false;

  get selectedChest(): ChestState | undefined {
    return this.chests.find(c => c.id === this.selectedChestId);
  }

  async ngOnInit() {
    this.startLoaderSimulation();
    this.customerId = localStorage.getItem('customerId') || '';

    await this.loadBetLimits();
    await this.getWalletBalance();
    await this.updateGameSettings();
    this.initializeGame();
  }

  startLoaderSimulation(): void {
    this.isLoading = true;
    this.loadingProgress = 0;
    const interval = setInterval(() => {
      if (this.loadingProgress >= 100) {
        this.loadingProgress = 100;
        clearInterval(interval);
      } else {
        this.loadingProgress += 5;
      }
    }, 40);
  }

  startGame(): void {
    this.isLoading = false;
  }

  private async loadBetLimits(): Promise<void> {
    const l = await this.betLimits.load('TREASUREPICK');
    this.limits = l;
    this.allowedBets = this.betLimits.presets([5, 10, 15, 20], l);
    this._betAmount = this.betLimits.clamp(this._betAmount, l);
  }

  private async updateGameSettings(): Promise<void> {
    const selectedAmount = this.betAmount;

    if (this.updateBalance === undefined || this.updateBalance === null) {
      await this.getWalletBalance();
    }

    const bal = this.walletBalance;
    if (typeof bal === 'number') {
      this.isBalanceSufficient = selectedAmount <= bal;
      this.isGameAllowed = this.isBalanceSufficient;
    } else {
      this.isBalanceSufficient = true;
      this.isGameAllowed = true;
    }
  }

  private getWalletBalance(): Promise<void> {
    return new Promise((resolve) => {
      if (!this.customerId) { resolve(); return; }

      this.engine.getGameWalletBalance(this.customerId, 'TREASUREPICK').pipe(takeUntil(this.destroy$)).subscribe({
        next: (response) => {
          if (response && response.responseCode === 200) {
            const bal = Number(response.data?.balance) || 0;
            this.updateBalance = bal;
            this.currency = bal;
            this.displayedCurrency = bal;
          }
          resolve();
        },
        error: () => resolve()
      });
    });
  }

  onGameWalletBalanceChanged(balance: number): void {
    this.updateBalance = balance;
    this.currency = balance;
    this.displayedCurrency = balance;
  }

  triggerChestDropIn() {
    this.chestDropStates = Array(9).fill(false);
    for (let i = 0; i < this.chests.length; i++) {
      setTimeout(() => {
        this.chestDropStates[i] = true;
        this.soundService.playSound('boxdrop');
      }, i * 180);
    }
  }

  initializeGame() {
    this.showChests = false;
    this.selectedChestId = null;
    this.selectedChestAnimation = 'none';

    const prizes = this.getPrizeListForBet(this.betAmount);
    const shuffledPrizes = prizes
      .map(value => ({ value, sort: Math.random() }))
      .sort((a, b) => a.sort - b.sort)
      .map(({ value }) => value);

    this.chests = Array.from({ length: 9 }, (_, i) => ({
      id: i,
      opened: false,
      reward: { type: 'coins', amount: shuffledPrizes[i] }
    }));

    this.gamePhase = 'select';
    this.gameActive = true;

    this.shelfBounceIn = false;
    this.chestDropStates = Array(9).fill(false);

    setTimeout(() => {
      this.shelfBounceIn = true;
      setTimeout(() => {
        this.showChests = true;
        setTimeout(() => {
          this.triggerChestDropIn();
        }, 150);
      }, 1100);
    }, 100);
  }

  isChestOpening: boolean = false;

  handleChestClick(chestId: number) {
    if (
      !this.gameActive ||
      this.gamePhase !== 'select' ||
      this.selectedChestId !== null ||
      this.isChestOpening
    ) return;

    this.isChestOpening = true;
    this.selectedChestId = chestId;
    this.selectedChestAnimation = 'shake';

    const chest = this.chests.find(c => c.id === chestId);
    if (!chest || chest.opened) {
      this.isChestOpening = false;
      this.selectedChestId = null;
      this.selectedChestAnimation = 'none';
      return;
    }

    if (typeof this.walletBalance === 'number' && this.betAmount > this.walletBalance) {
      this.isBalanceSufficient = false;
      this.isChestOpening = false;
      this.selectedChestId = null;
      this.selectedChestAnimation = 'none';
      this.toastr.error('Insufficient balance!');
      return;
    }

    this.currency = Math.max(0, this.currency - this.betAmount);
    this.displayedCurrency = this.currency;
    this.updateBalance = this.currency;

    const payload = {
      customerId: this.customerId,
      betAmount: this.betAmount,
      chestId,
    };

    this.apiCallService.PostCallWithToken(payload, GAME_EP.treasurePick).pipe(takeUntil(this.destroy$)).subscribe({
      next: (response) => {
        if (response && response.responseCode === 200) {
          const rewardAmount = Number(response.data?.rewardAmount) || 0;
          chest.reward = rewardAmount > 0 ? { type: 'coins', amount: rewardAmount } : { type: 'empty' };

          this.gamePhase = 'reveal';

          if (chest.reward.type === 'coins') {
            this.soundService.playSound('reward');
            this.vaultWin.celebrate(rewardAmount, this.betAmount);
          } else {
            this.soundService.playSound('lose');
          }
          this.walletPanel?.refresh();

          setTimeout(() => {
            this.selectedChestAnimation = 'opened';
            chest.opened = true;
            setTimeout(() => {
              this.removeSelectedChestAndRevealOthers(chest);
              this.isChestOpening = false;
            }, 400);
          }, 600);

        } else {
          this.errorHandle.handleResponseError(response);
          this.isChestOpening = false;
          this.selectedChestId = null;
          this.selectedChestAnimation = 'none';
          this.currency += this.betAmount;
          this.displayedCurrency = this.currency;
          this.updateBalance = this.currency;
        }
      },
      error: (error) => {
        this.loaderService.hide();
        this.errorHandle.handleHttpError(error);
        this.isChestOpening = false;
        this.selectedChestId = null;
        this.selectedChestAnimation = 'none';
        this.currency += this.betAmount;
        this.displayedCurrency = this.currency;
        this.updateBalance = this.currency;
      }
    });
  }

  private removeSelectedChestAndRevealOthers(chest: ChestState) {
    if (chest.reward.type === 'coins') {
      this.startFlyingRewardAnimation(chest);
    }

    setTimeout(() => {
      this.selectedChestId = null;
      this.selectedChestAnimation = 'none';
    }, 1000);

    setTimeout(() => {
      this.revealRemainingChests();
    }, chest.reward.type === 'coins' ? 1000 : 500);
  }

  private revealRemainingChests() {
    const remainingChests = this.chests.filter(c => c.id !== this.selectedChestId);

    remainingChests.forEach((chest, index) => {
      setTimeout(() => {
        chest.opened = true;
        this.soundService.playSound('boxdrop');
      }, index * 200);
    });

    setTimeout(() => {
      this.finishGame();
    }, remainingChests.length * 200 + 1000);
  }

  private startFlyingRewardAnimation(chest: ChestState) {
    const selectedChestElem = document.querySelector('.selected-chest-container');
    const walletElem = document.querySelector('.wallet-bar');

    if (selectedChestElem && walletElem) {
      const start = selectedChestElem.getBoundingClientRect();
      const end = walletElem.getBoundingClientRect();

      let icon = this.goldCoins;

      this.flyingReward = {
        type: chest.reward.type,
        amount: chest.reward.amount,
        icon,
        start,
        end: {
          x: end.left - start.left,
          y: end.top - start.top,
          width: end.width,
          height: end.height
        }
      };

      this.rewardAnimationInProgress = true;

      setTimeout(() => {
        this.flyingReward = null;
        this.rewardAnimationInProgress = false;
        this.walletSparkle = true;
        this.soundService.playSound('boxdrop');

        setTimeout(() => {
          this.walletSparkle = false;
        }, 900);

        this.updateCurrency(chest);
      }, 3000);
    }
  }

  private updateCurrency(chest: ChestState) {
    let prize = 0;
    if (chest.reward.type === 'coins' && chest.reward.amount) {
      prize = chest.reward.amount;
    }

    if (prize > 0) {
      const startValue = this.currency;
      const endValue = startValue + prize;
      const duration = 800;
      const frameRate = 30;
      const totalFrames = Math.round(duration / (1000 / frameRate));
      let frame = 0;

      const animateCurrency = () => {
        frame++;
        const progress = Math.min(frame / totalFrames, 1);
        this.displayedCurrency = Math.floor(startValue + (endValue - startValue) * progress);

        if (progress < 1) {
          setTimeout(animateCurrency, 1000 / frameRate);
        } else {
          this.currency = endValue;
          this.displayedCurrency = endValue;
          this.updateBalance = endValue;
          setTimeout(() => {
            this.finishGame();
            this.getWalletBalance();
          }, 800);
        }
      };

      animateCurrency();
    } else {
      setTimeout(() => {
        this.finishGame();
        this.getWalletBalance();
      }, 800);
    }
  }

  private finishGame() {
    setTimeout(() => {
      this.selectedChestId = null;
      this.selectedChestAnimation = 'none';
      this.gamePhase = 'finished';
      this.gameActive = false;
    }, 1000);
  }

  showRules = false;

  onInfoClick() {
    this.showRules = true;
  }

  onRulesClosed() {
    this.showRules = false;
  }

  goBack() {
    this.router.navigateByUrl(gameLobbyUrl('TREASUREPICK'));
  }

  retryGame() {
    this.initializeGame();
  }

  private getPrizeListForBet(bet: number): number[] {
    const step = bet / 5;
    return Array.from({ length: 9 }, (_, i) => Math.round((i + 1) * step * 100) / 100);
  }

  trackByChestId(index: number, chest: ChestState): number {
    return chest.id;
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }
}