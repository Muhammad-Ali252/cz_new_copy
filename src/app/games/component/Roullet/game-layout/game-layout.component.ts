import { Component, inject, OnDestroy, OnInit, ViewChild, ChangeDetectorRef, NgZone } from '@angular/core';
import { CommonModule } from '@angular/common';
import { GameService } from '../../../services/game.service';
import { ChipSelectorComponent } from '../chip-selector/chip-selector.component';
import { RouletteTableComponent } from '../roulette-table/roulette-table.component';
import { RouletteWheelComponent } from '../roulette-wheel/roulette-wheel.component';
import { BetHistoryComponent } from '../bet-history/bet-history.component';
import { SpinResult } from '../../Baccaret/models/spin-result.model';
import { ResultPopupComponent } from '../result-popup/result-popup.component';
import { ApiCallService } from '../../../../Services/api-call-service.service';
import { LoaderService } from '../../../../Services/loader-service.service';
import { ErrorhandlingService } from '../../../../Services/error-handling.service';
import { GameWalletPanelComponent } from '../../../shared/game-wallet-panel/game-wallet-panel.component';
import { Router } from '@angular/router';
import { gameLobbyUrl } from '../../../shared/game-account/game-account.config';
import { Subject } from 'rxjs';
import { VaultWinService } from '../../../../Services/vault-win.service';

@Component({
  selector: 'app-game-layout',
  standalone: true,
  imports: [
    CommonModule,
    ChipSelectorComponent,
    RouletteTableComponent,
    RouletteWheelComponent,
    BetHistoryComponent,
    ResultPopupComponent,
    GameWalletPanelComponent,
  ],
  templateUrl: './game-layout.component.html',
  styleUrls: ['./game-layout.component.scss']
})
export class GameLayoutComponent implements OnInit, OnDestroy {
  private vaultWin = inject(VaultWinService);
  private readonly destroy$ = new Subject<void>();
  gameService = inject(GameService);
  private apiCallService = inject(ApiCallService);
  private loaderService = inject(LoaderService);
  private _errorHandleService = inject(ErrorhandlingService);
  private router = inject(Router);
  private cdr = inject(ChangeDetectorRef);
  private ngZone = inject(NgZone);

  customerId = localStorage.getItem('customerId') || '';
  @ViewChild('walletPanel') walletPanel?: GameWalletPanelComponent;

  // ── Loader States ──
  isLoadingAssets = true;
  isLoaderFading = false;
  isReadyToPlay = false;
  loadingProgress = 0;
  loadingStatusText = 'Configuring Roulette Table...';

  showWheel = false;
  lastSpinResult: SpinResult | null = null;
  showResultPopup: boolean = false;
  responseMessageToShow: string | null = null;
  highlightedNumber: number | null = null;
  private spinningPromise: Promise<SpinResult> | null = null;

  private balanceBeforeSpin: number = 0;
  balanceDelta: number | null = null;
  showBalanceDelta: boolean = false;

  ngOnInit(): void {
    this.gameService.loadLimits();
    this.startLoaderFlow();
  }

  // ── Loader Flow ──
  private startLoaderFlow(): void {
    let progress = 15;
    this.loadingProgress = progress;
    this.loadingStatusText = 'Setting Up Casino Stage...';

    const interval = setInterval(() => {
      progress += Math.floor(Math.random() * 18) + 12;

      if (progress >= 100) {
        progress = 100;
        clearInterval(interval);

        this.ngZone.run(() => {
          this.loadingProgress = 100;
          this.loadingStatusText = 'Roulette Table Ready!';
          this.isReadyToPlay = true;
          this.cdr.detectChanges();
        });
      } else {
        if (progress > 55) {
          this.loadingStatusText = 'Polishing the Golden Wheel...';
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

  goBack(): void {
    this.router.navigateByUrl(gameLobbyUrl('ROULETTE'));
  }

  onGameWalletBalance(amount: number): void {
    this.gameService.setBalance(amount);
  }

  async onSpin(): Promise<void> {
    if (this.isLoadingAssets || !this.gameService.canSpin()) {
      return;
    }

    this.showWheel = true;
    this.highlightedNumber = null;
    this.balanceBeforeSpin = this.gameService.balance();

    try {
      this.spinningPromise = this.gameService.spin();
      const result = await this.spinningPromise;
      this.lastSpinResult = result;
      this.showResultPopup = true;
      this.vaultWin.celebrate(result.totalPayout, result.totalPayout - result.netProfit);

      const newBal = this.gameService.balance();
      this.balanceDelta = newBal - this.balanceBeforeSpin;
      if (this.balanceDelta !== 0) {
        this.showBalanceDelta = true;
        setTimeout(() => {
          this.showBalanceDelta = false;
          this.balanceDelta = null;
        }, 4000);
      }
      this.highlightedNumber = result.number;
      this.showWheel = false;
      setTimeout(() => {
        this.highlightedNumber = null;
      }, 4000);
    } catch (error) {
      console.error('Spin failed:', error);
      this.showWheel = false;
    } finally {
      this.spinningPromise = null;
    }
  }

  handleResultPopupClose(): void {
    this.showResultPopup = false;
    if (this.lastSpinResult && (this.lastSpinResult as any).responseMessage) {
      this.responseMessageToShow = (this.lastSpinResult as any).responseMessage;
      setTimeout(() => (this.responseMessageToShow = null), 5000);
    }
    this.lastSpinResult = null;
  }

  onClearBets(): void {
    if (this.isLoadingAssets) return;
    this.gameService.clearBets();
  }

  onWheelSpinComplete(finalNumber: number | null): void {
    this.highlightedNumber = finalNumber;
  }

  get canClearBets(): boolean {
    return !this.isLoadingAssets && this.gameService.currentBets().length > 0 && !this.gameService.isSpinning();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }
}