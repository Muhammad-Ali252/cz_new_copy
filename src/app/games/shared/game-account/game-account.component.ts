import { ChangeDetectorRef, Component, OnDestroy, OnInit, ViewChild, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { FontAwesomeModule } from '@fortawesome/angular-fontawesome';
import { faEye, faEyeSlash, faRefresh } from '@fortawesome/free-solid-svg-icons';
import { Subject, takeUntil } from 'rxjs';
import { GameEngineApiService } from '../../../Services/game-engine-api.service';
import { DemoModeService } from '../../../Services/demo/demo-mode.service';
import { LocalTimePipe } from '../../../Pipes/local-time.pipe';
import { GameWalletPanelComponent } from '../game-wallet-panel/game-wallet-panel.component';
import { GAME_ACCOUNT_BY_ROUTE, GameAccountInfo } from './game-account.config';
import { AutoTransparentImgComponent } from '../../../shared/auto-transparent-img/auto-transparent-img.component';
import { isWideLogo } from '../../../shared/auto-transparent-img/wide-logo-urls';

interface HistoryRow {
  ActionType: string;
  TotalScore: number;
  RequestId: string;
  AddedDate: string;
}

type HistoryFilter = '24h' | '7d' | '30d' | '12m';

// The screen shown when "Play Now" is clicked on an instant game. Same markup/styles as the
// Juwa-style credentials page (components/credentials), minus username/password/Change Password:
// hidden Score (fetched on click), Redeem, Add Score, Play Game and the Score/Redeem history.
// Add Score / Redeem open the shared wallet panel's deposit/redeem modals.
@Component({
  selector: 'app-game-account',
  standalone: true,
  imports: [CommonModule, FontAwesomeModule, LocalTimePipe, GameWalletPanelComponent, AutoTransparentImgComponent],
  templateUrl: './game-account.component.html',
  styleUrls: ['./game-account.component.scss'],
})
export class GameAccountComponent implements OnInit, OnDestroy {
  readonly isWideLogo = isWideLogo;
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private engine = inject(GameEngineApiService);
  private demo = inject(DemoModeService);
  private cdr = inject(ChangeDetectorRef);
  private destroy$ = new Subject<void>();

  @ViewChild('panel') panel!: GameWalletPanelComponent;

  info: GameAccountInfo = { gameCode: '', gameName: '', image: '', route: '', bgclr: '#00B5D8', description: '' };
  customerId = localStorage.getItem('customerId') || '';

  showicon = faEye;
  hideicon = faEyeSlash;
  refresh = faRefresh;

  scoreValue = 0;
  showBalance = false;
  isGetScoreLoading = false;
  isGetScoreFailed = false;
  ScoreHistory: HistoryRow[] = [];
  private firstBalance = true;

  // The percentage bonus this game credits on top of a deposit (GameEngineConfig.BonusPercentage) -
  // shown in the OFFER pill, same spot the old panel games' credentials page shows their offer %.
  offerOnGame = 0;

  historyTabs: { label: string; value: HistoryFilter }[] = [
    { label: '24H', value: '24h' },
    { label: '7 DAYS', value: '7d' },
    { label: '30 DAYS', value: '30d' },
    { label: '12 MO', value: '12m' },
  ];
  historyFilter: HistoryFilter = '24h';

  get cardBackground(): string {
    return `linear-gradient(180deg, ${this.info.bgclr || '#00B5D8'} 0%, #0e2b4d 60%, #0a1f33 100%)`;
  }

  get filteredScoreHistory(): HistoryRow[] {
    const now = Date.now();
    const msByFilter: Record<HistoryFilter, number> = {
      '24h': 24 * 60 * 60 * 1000,
      '7d': 7 * 24 * 60 * 60 * 1000,
      '30d': 30 * 24 * 60 * 60 * 1000,
      '12m': 365 * 24 * 60 * 60 * 1000,
    };
    const ms = msByFilter[this.historyFilter];
    return this.ScoreHistory.filter((entry) => now - new Date(entry.AddedDate).getTime() <= ms);
  }

  ngOnInit() {
    const code = (this.route.snapshot.paramMap.get('gameCode') || '').toUpperCase();
    const info = Object.values(GAME_ACCOUNT_BY_ROUTE).find((v) => v.gameCode === code);
    if (!info) {
      this.router.navigate(['/dashboard/home']);
      return;
    }
    this.info = info;
    this.loadHistory();

    this.engine.getPlayableInfo(this.info.gameCode).pipe(takeUntil(this.destroy$)).subscribe({
      next: (r: any) => { this.offerOnGame = r?.data?.bonusPercentage ?? r?.data?.BonusPercentage ?? 0; this.cdr.detectChanges(); },
      error: () => { /* offer pill just stays at 0 */ },
    });
  }

  ngOnDestroy() {
    this.destroy$.next();
    this.destroy$.complete();
  }

  backToGames() {
    this.router.navigate(['/dashboard/home']);
  }

  playGame() {
    this.demo.stop(); // real play - never carry a demo session into it
    this.router.navigate(['/dashboard', this.info.route]);
  }

  // Play Demo: the same game with $100 of play money, played entirely on this device (no API calls).
  playDemo() {
    this.demo.start(this.info.gameCode);
    this.router.navigate(['/dashboard', this.info.route]);
  }

  openRedeem() {
    this.panel.openRedeem();
  }

  openAddScore() {
    this.panel.openDeposit(true);
  }

  scrollToHistory() {
    document.getElementById('gameHistorySection')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // Hidden until clicked; the click fetches this customer's balance for this game.
  showScore() {
    if (this.showBalance) {
      this.showBalance = false;
      return;
    }
    this.isGetScoreLoading = true;
    this.isGetScoreFailed = false;
    this.engine.getGameWalletBalance(this.customerId, this.info.gameCode).pipe(takeUntil(this.destroy$)).subscribe({
      next: (r) => {
        this.isGetScoreLoading = false;
        if (r.responseCode === 200 && r.data) {
          this.scoreValue = r.data.balance ?? 0;
          this.showBalance = true;
        } else {
          this.isGetScoreFailed = true;
        }
        this.cdr.detectChanges();
      },
      error: () => { this.isGetScoreLoading = false; this.isGetScoreFailed = true; this.cdr.detectChanges(); },
    });
  }

  // The panel emits after its own first load and after every deposit/redeem: keep a revealed
  // score current, and refresh history once money has actually moved.
  onBalance(balance: number) {
    if (this.showBalance) this.scoreValue = balance;
    if (this.firstBalance) {
      this.firstBalance = false;
      return;
    }
    this.loadHistory();
  }

  private loadHistory() {
    this.engine.getGameWalletHistory(this.customerId, this.info.gameCode).pipe(takeUntil(this.destroy$)).subscribe({
      next: (r) => {
        if (r.responseCode === 200 && Array.isArray(r.data)) {
          this.ScoreHistory = r.data.map((x: any) => ({
            ActionType: x.action, TotalScore: x.score, RequestId: x.requestId, AddedDate: x.date,
          }));
        }
        this.cdr.detectChanges();
      },
      error: () => this.cdr.detectChanges(),
    });
  }
}
