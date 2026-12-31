import { CommonModule } from '@angular/common';
import { BetHalfDoubleComponent } from '../../shared/bet-half-double/bet-half-double.component';
import { Component, inject, OnDestroy, OnInit, ViewChild, ChangeDetectorRef, NgZone } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { KenoService, PaytableEntry } from '../../services/keno.service';
import { ApiCallService } from '../../../Services/api-call-service.service';
import { GAME_EP } from '../../../Services/game-endpoints';
import { ErrorhandlingService } from '../../../Services/error-handling.service';
import { UtilsService } from '../../../Services/utils.service';
import { GameBetLimitsService, BetLimits } from '../../../Services/game-bet-limits.service';
import { GameWalletPanelComponent } from '../../shared/game-wallet-panel/game-wallet-panel.component';
import { firstValueFrom, Subject, takeUntil } from 'rxjs';
import { Location } from '@angular/common';
import { Router } from '@angular/router';
import { gameLobbyUrl } from '../../shared/game-account/game-account.config';
import { VaultWinService } from '../../../Services/vault-win.service';

export type GameStatus = 'idle' | 'drawing' | 'results';

@Component({
  selector: 'app-keno',
  standalone: true,
  imports: [BetHalfDoubleComponent, CommonModule, FormsModule, GameWalletPanelComponent],
  templateUrl: './keno.component.html',
  styleUrl: './keno.component.scss'
})
export class KenoComponent implements OnInit, OnDestroy {
  private vaultWin = inject(VaultWinService);
  private readonly destroy$ = new Subject<void>();
  @ViewChild('walletPanel') walletPanel?: GameWalletPanelComponent;
  showResultToast = false;
  resultToastMessage = '';
  isControlPanelCollapsed = false;

  private readonly kenoService = inject(KenoService);
  private readonly apiCallService = inject(ApiCallService);
  private readonly errorHandling = inject(ErrorhandlingService);
  private readonly utilsService = inject(UtilsService);
  private readonly betLimits = inject(GameBetLimitsService);
  private cdr = inject(ChangeDetectorRef);
  private ngZone = inject(NgZone);

  // ── Loader States ──
  isLoadingAssets = true;
  isLoaderFading = false;
  isReadyToPlay = false;
  loadingProgress = 0;
  loadingStatusText = 'Configuring Keno Matrix...';

  limits: BetLimits = this.betLimits.defaults;
  readonly boardNumbers = this.kenoService.getBoardNumbers();
  readonly maxSpots = 10;
  
  selectedNumbers: number[] = [];
  winningNumbers: number[] = [];
  revealedWinningNumbers: number[] = [];
  matchedNumbers: number[] = [];
  gameStatus: GameStatus = 'idle';
  betAmount = 1;
  currentPayout = 0;
  statusMessage = 'SELECT UP TO 10 SPOTS';
  balance = 1000;
  isAutoPlaying = false;
  currentAutoRound = 0;
  autoPlayRounds = 0;
  autoPlayTotalPayout = 0;
  customerId: string = '';

  constructor(private location: Location, private router: Router) {}

  goBack() {
    this.router.navigateByUrl(gameLobbyUrl('KENO'));
  }

  selectedNumberSet = new Set<number>();
  winningNumberSet = new Set<number>();
  revealedWinningNumberSet = new Set<number>();
  matchedNumberSet = new Set<number>();

  get canPlay(): boolean { return !this.isLoadingAssets && this.selectedNumbers.length > 0 && !this.isInteractionLocked; }
  get isInteractionLocked(): boolean { return this.isLoadingAssets || this.gameStatus === 'drawing' || this.isAutoPlaying; }
  get paytableSpotCount(): number { return this.selectedNumbers.length || 10; }
  get paytableEntries(): PaytableEntry[] { return this.kenoService.getPaytableEntries(this.paytableSpotCount); }

  ngOnInit(): void {
    this.customerId = localStorage.getItem('customerId') || '';
    this.startLoaderFlow();

    this.betLimits.load('KENO').then(l => {
      this.limits = l;
      if (this.betAmount < l.minBet) this.betAmount = l.minBet;
    });
  }

  // ── Loader Flow ──
  private startLoaderFlow(): void {
    let progress = 15;
    this.loadingProgress = progress;
    this.loadingStatusText = 'Loading Keno Numbers 1-80...';

    const interval = setInterval(() => {
      progress += Math.floor(Math.random() * 18) + 12;

      if (progress >= 100) {
        progress = 100;
        clearInterval(interval);

        this.ngZone.run(() => {
          this.loadingProgress = 100;
          this.loadingStatusText = 'Board & Paytables Ready!';
          this.isReadyToPlay = true;
          this.cdr.detectChanges();
        });
      } else {
        if (progress > 55) {
          this.loadingStatusText = 'Calibrating Random Generator...';
        }
        this.loadingProgress = progress;
        this.cdr.detectChanges();
      }
    }, 110);
  }

  enterGameFromLoader(): void {
    this.isLoaderFading = true;
    this.cdr.detectChanges();

    setTimeout(() => {
      this.isLoadingAssets = false;
      this.cdr.detectChanges();
    }, 450);
  }

  private validateBet(): boolean {
    const bet = Number(this.betAmount);
    if (!(bet >= this.limits.minBet && bet <= this.limits.maxBet)) {
      this.errorHandling.showAlert('error', `Bet must be between $${this.limits.minBet} and $${this.limits.maxBet}`);
      return false;
    }
    return true;
  }

  toggleNumber(value: number): void {
    if (this.isInteractionLocked) return;
    this.resetRoundState();
    if (this.selectedNumberSet.has(value)) {
      this.selectedNumbers = this.selectedNumbers.filter(n => n !== value);
    } else if (this.selectedNumbers.length < this.maxSpots) {
      this.selectedNumbers = [...this.selectedNumbers, value].sort((a,b) => a-b);
    }
    this.selectedNumberSet = new Set(this.selectedNumbers);
    this.statusMessage = `${this.selectedNumbers.length} SPOTS ACTIVE`;
  }

  quickPick(): void {
    if (this.isInteractionLocked) return;
    this.resetRoundState();
    this.selectedNumbers = this.kenoService.quickPick(this.maxSpots);
    this.selectedNumberSet = new Set(this.selectedNumbers);
  }

  clearBoard(): void {
    if (this.isInteractionLocked) return;
    this.selectedNumbers = [];
    this.selectedNumberSet.clear();
    this.resetRoundState();
    this.statusMessage = 'SELECT UP TO 10 SPOTS';
  }

  async play(): Promise<void> {
    if (!this.canPlay || !this.validateBet()) return;
    this.isAutoPlaying = false;
    await this.runRound();
  }

  async startAutoPlay(rounds: number): Promise<void> {
    if (!this.canPlay || !this.validateBet()) return;
    this.isAutoPlaying = true;
    this.autoPlayRounds = rounds;
    for (let i = 1; i <= rounds; i++) {
      this.currentAutoRound = i;
      await this.runRound(i, rounds);
      if (i < rounds) await new Promise(r => setTimeout(r, 400));
    }
    this.isAutoPlaying = false;
  }

  private async runRound(current?: number, total?: number): Promise<void> {
    this.gameStatus = 'drawing';
    const payload = {
      betAmount: this.betAmount,
      customerId: this.customerId,
      playerNumbers: this.selectedNumbers
    };

    try {
      const response = await firstValueFrom(
        this.apiCallService.PostCallWithToken(payload, GAME_EP.keno)
      );

      if (!(response && response.responseCode === 200)) {
        this.gameStatus = 'idle';
        this.errorHandling.handleResponseError(response);
        return;
      }

      this.winningNumbers = response.data?.winningNumbers ?? [];
      this.matchedNumbers = response.data?.matches ?? [];
      this.currentPayout = Number(response.data?.rewardAmount ?? 0);
      this.walletPanel?.refresh();
    } catch (error) {
      this.gameStatus = 'idle';
      this.errorHandling.handleResponseError(error);
      return;
    }

    this.winningNumberSet = new Set(this.winningNumbers);
    this.revealedWinningNumbers = [];
    this.revealedWinningNumberSet.clear();
    this.matchedNumberSet.clear();

    for (const num of this.winningNumbers) {
      this.revealedWinningNumbers.push(num);
      this.revealedWinningNumberSet.add(num);
      const revealedMatches = this.matchedNumbers.filter((match) => this.revealedWinningNumberSet.has(match));
      this.matchedNumberSet = new Set(revealedMatches);
      await new Promise(r => setTimeout(r, 80));
    }

    this.matchedNumberSet = new Set(this.matchedNumbers);
    this.gameStatus = 'results';
    this.vaultWin.celebrate(this.currentPayout, this.betAmount);
    this.statusMessage = this.currentPayout > 0 ? `WIN: $${this.currentPayout.toFixed(2)}` : `NO MATCH`;

    this.resultToastMessage = this.currentPayout > 0 ? `🎉 WIN: $${this.currentPayout.toFixed(2)}` : 'No Match. Try Again!';
    this.showResultToast = true;
    setTimeout(() => { this.showResultToast = false; }, 2600);

    this.walletPanel?.refresh();
  }

  private resetRoundState() {
    this.gameStatus = 'idle';
    this.winningNumbers = [];
    this.revealedWinningNumbers = [];
    this.matchedNumbers = [];
    this.winningNumberSet.clear();
    this.revealedWinningNumberSet.clear();
    this.matchedNumberSet.clear();
  }

  getTileClasses(value: number) {
    const isSelected = this.selectedNumberSet.has(value);
    const isRevealed = this.revealedWinningNumberSet.has(value);
    const isMatched = isSelected && isRevealed;
    return {
      'tile-selected': isSelected && !isRevealed,
      'tile-drawing': isRevealed && !isSelected,
      'tile-hit': isMatched,
      'tile-miss': this.gameStatus === 'results' && isRevealed && !isSelected
    };
  }

  trackByNumber(index: number, value: number) { return value; }
  trackByMatches(index: number, row: PaytableEntry) { return row.matches; }
  isPaytableHit(matchCount: number): boolean {
    return this.gameStatus === 'results' && this.matchedNumbers.length === matchCount;
  }

  halveBet(): void {
    this.betAmount = this.betLimits.clamp(Number(this.betAmount) / 2, this.limits);
  }

  doubleBet(): void {
    this.betAmount = this.betLimits.clamp(Number(this.betAmount) * 2, this.limits);
  }

  snapBet(): void {
    this.betAmount = this.betLimits.clamp(Number(this.betAmount), this.limits);
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }
}