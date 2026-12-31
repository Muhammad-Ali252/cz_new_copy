import { Component, OnDestroy, OnInit, ViewChild, ChangeDetectorRef, NgZone, inject } from '@angular/core';
import { Router } from '@angular/router';
import { gameLobbyUrl } from '../../shared/game-account/game-account.config';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { GameHeaderComponent } from './game-header/game-header.component';
import { ControlPanelComponent, GameState } from './control-panel/control-panel.component';
import { GameStatusComponent } from './game-status/game-status.component';
import { GameGridComponent, Tile } from './game-grid/game-grid.component';
import { GameBetLimitsService } from '../../../Services/game-bet-limits.service';
import { GameEngineApiService } from '../../../Services/game-engine-api.service';
import { GameWalletPanelComponent } from '../../shared/game-wallet-panel/game-wallet-panel.component';
import { GameToastService } from '../../../Services/game-toast.service';
import { ErrorhandlingService } from '../../../Services/error-handling.service';
import { Subject, takeUntil } from 'rxjs';
import { VaultWinService } from '../../../Services/vault-win.service';

const GRID_SIZE = 5;

@Component({
  selector: 'app-mines',
  standalone: true,
  imports: [ CommonModule, FormsModule, GameHeaderComponent, ControlPanelComponent, GameStatusComponent, GameGridComponent, GameWalletPanelComponent],
  templateUrl: './mines.component.html',
  styleUrl: './mines.component.scss'
})
export class MinesComponent implements OnInit, OnDestroy {
  private vaultWin = inject(VaultWinService);
  private readonly destroy$ = new Subject<void>();
  title = 'Mines';

  @ViewChild('walletPanel') walletPanel?: GameWalletPanelComponent;

  // ── Loader States ──
  isLoadingAssets = true;
  isLoaderFading = false;
  isReadyToPlay = false;
  loadingProgress = 0;
  loadingStatusText = 'Configuring Minefield...';

  // Game settings
  balance = 0;
  betAmount = 1;
  minBet = 1;
  maxBet = 1000;
  numberOfMines = 3;
  gridSize = GRID_SIZE;
  customerId: string = '';
  private roundId: number | null = null;
  private toastr = inject(GameToastService).forGame('mines');
  private cdr = inject(ChangeDetectorRef);
  private ngZone = inject(NgZone);

  constructor(
    private engine: GameEngineApiService,
    private errorHandling: ErrorhandlingService,
    private router: Router,
    private betLimits: GameBetLimitsService,
  ) {
    this.customerId = localStorage.getItem('customerId') || '';
  }

  ngOnInit() {
    this.startLoaderFlow();

    this.betLimits.load('MINES').then(l => {
      this.minBet = l.minBet;
      this.maxBet = l.maxBet;
      this.betAmount = this.betLimits.clamp(this.betAmount, { minBet: this.minBet, maxBet: this.maxBet });
    });
    this.initializeGrid();
  }

  // ── Loader Flow ──
  private startLoaderFlow(): void {
    let progress = 15;
    this.loadingProgress = progress;
    this.loadingStatusText = 'Scanning Minefield Grids...';

    const interval = setInterval(() => {
      progress += Math.floor(Math.random() * 18) + 12;

      if (progress >= 100) {
        progress = 100;
        clearInterval(interval);

        this.ngZone.run(() => {
          this.loadingProgress = 100;
          this.loadingStatusText = 'Minefield Ready!';
          this.isReadyToPlay = true;
          this.cdr.detectChanges();
        });
      } else {
        if (progress > 55) {
          this.loadingStatusText = 'Securing Underground Vaults...';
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

  goBack() {
    this.walletPanel?.refresh();
    this.router.navigateByUrl(gameLobbyUrl('MINES'));
  }

  // Game state
  gameState: GameState = {
    isPlaying: false,
    gameOver: false,
    won: false,
    revealedTiles: 0,
    currentMultiplier: 0,
    potentialPayout: 0,
    picksMade: 0,
    selectionLimit: 0
  };

  tiles: Tile[] = [];

  // UI state
  soundEnabled = true;
  musicEnabled = true;

  gridSizes = [GRID_SIZE];
  mineOptions = [1, 2, 3, 5, 10];

  initializeGrid() {
    this.tiles = [];
    for (let row = 0; row < this.gridSize; row++) {
      for (let col = 0; col < this.gridSize; col++) {
        this.tiles.push({
          id: row * this.gridSize + col,
          revealed: false,
          isMine: false,
          row,
          col
        });
      }
    }
  }

  startGame() {
    this.betAmount = this.betLimits.round(this.betAmount);
    if (this.betAmount < this.minBet) {
      this.toastr.warning(`Bet must be at least ${this.minBet}`);
      return;
    }
    if (this.betAmount > this.maxBet) {
      this.toastr.warning(`Bet can't exceed ${this.maxBet}`);
      return;
    }
    if (this.betAmount > this.balance) {
      this.toastr.error('Insufficient balance!');
      this.walletPanel?.openDeposit();
      return;
    }

    this.engine.startRound(this.customerId, 'MINES', this.betAmount, this.numberOfMines)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (response) => {
          if (response.responseCode === 200) {
            const data = response.data;
            this.roundId = data.roundId;

            this.gameState = {
              isPlaying: true,
              gameOver: false,
              won: false,
              revealedTiles: 0,
              currentMultiplier: data.currentMultiplier ?? 1,
              potentialPayout: this.betAmount,
              picksMade: 0,
              selectionLimit: 0
            };

            this.initializeGrid();
            this.walletPanel?.refresh();
          } else {
            this.toastr.error(response.errorMessage || 'Failed to start game');
          }
        },
        error: () => {
          this.toastr.error('Failed to start game. Please try again.');
        }
      });
  }

  revealTile(tile: Tile) {
    if (!this.gameState.isPlaying || tile.revealed || this.gameState.gameOver) {
      return;
    }
    if (!this.roundId) {
      this.toastr.warning('Start a game first.', 'No active round');
      return;
    }

    this.engine.revealTile(this.customerId, this.roundId, tile.id)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (response) => {
          if (response.responseCode !== 200) {
            this.toastr.error(response.errorMessage || 'Reveal failed');
            return;
          }

          const data = response.data;
          tile.revealed = true;

          if (data.status === 'Busted') {
            tile.isMine = true;
            this.gameState.gameOver = true;
            this.gameState.isPlaying = false;
            const minePositions: number[] = data.minePositions ?? [];
            this.tiles.forEach(t => {
              if (minePositions.includes(t.id)) {
                t.isMine = true;
                t.revealed = true;
              }
            });
            this.roundId = null;
          } else {
            tile.isMine = false;
            this.gameState.revealedTiles = data.revealedCount ?? (this.gameState.revealedTiles + 1);
            this.gameState.currentMultiplier = data.currentMultiplier ?? this.gameState.currentMultiplier;
            this.gameState.potentialPayout = data.potentialPayout ?? this.gameState.potentialPayout;

            const totalSafeTiles = (this.gridSize * this.gridSize) - this.numberOfMines;
            if (this.gameState.revealedTiles === totalSafeTiles) {
              this.cashOut();
            }
          }
        },
        error: () => {
          this.toastr.error('Failed to reveal tile. Please try again.');
        }
      });
  }

  cashOut() {
    if (!this.gameState.isPlaying || !this.roundId) return;

    this.engine.cashOutRound(this.customerId, this.roundId)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (response) => {
          if (response.responseCode === 200) {
            this.gameState.isPlaying = false;
            this.gameState.won = true;
            this.gameState.potentialPayout = response.data?.payoutAmount ?? this.gameState.potentialPayout;
            this.vaultWin.celebrate(this.gameState.potentialPayout, this.betAmount);
            this.roundId = null;
            this.walletPanel?.refresh();
          } else {
            this.toastr.error(response.errorMessage || 'Checkout failed');
          }
        },
        error: () => {
          this.toastr.error('Failed to cash out. Please try again.');
        }
      });
  }

  resetGame() {
    this.roundId = null;
    this.gameState = {
      isPlaying: false,
      gameOver: false,
      won: false,
      revealedTiles: 0,
      currentMultiplier: 0,
      potentialPayout: 0,
      picksMade: 0,
      selectionLimit: 0
    };
    this.initializeGrid();
  }

  setTypedBet(amount: number) {
    if (this.gameState.isPlaying) return;
    this.betAmount = this.betLimits.clamp(amount, { minBet: this.minBet, maxBet: this.maxBet });
  }

  adjustBet(amount: number) {
    const limits = { minBet: this.minBet, maxBet: this.maxBet };
    const newBet = this.betAmount + Math.sign(amount) * this.betLimits.step(limits);
    const clamped = this.betLimits.clamp(newBet, limits);
    if (clamped > this.balance) {
      this.toastr.error('Insufficient balance!');
      this.walletPanel?.openDeposit();
      return;
    }
    this.betAmount = clamped;
  }

  setGridSize(size: number) {}

  setMineCount(count: number) {
    if (!this.gameState.isPlaying) {
      const intCount = Math.floor(count);
      const totalTiles = this.gridSize * this.gridSize;
      const maxMines = Math.max(1, totalTiles - 1);
      if (intCount < 1) {
        this.toastr.warning('Mines must be at least 1', 'Invalid mine count');
        return;
      }
      if (intCount > maxMines) {
        this.toastr.warning(`Too many mines for a ${this.gridSize}x${this.gridSize} grid. Max is ${maxMines}.`, 'Invalid mine count');
        return;
      }
      this.numberOfMines = intCount;
    }
  }

  setSelectionLimit(count: number) {}

  toggleSound() {
    this.soundEnabled = !this.soundEnabled;
  }

  toggleMusic() {
    this.musicEnabled = !this.musicEnabled;
  }

  getMultiplierDisplay(): string[] {
    const totalTiles = this.gridSize * this.gridSize;
    const safeTiles = totalTiles - this.numberOfMines;
    const fairMultiplier = (revealed: number) => {
      let m = 1;
      for (let i = 0; i < revealed; i++) {
        const remainingTiles = totalTiles - i;
        const remainingSafe = safeTiles - i;
        if (remainingSafe <= 0) return m;
        m *= remainingTiles / remainingSafe;
      }
      return m;
    };
    return [1, 2, 3, 4, 5].map(n => fairMultiplier(n).toFixed(2) + 'x');
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }
}