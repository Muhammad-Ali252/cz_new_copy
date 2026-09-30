import { Component, OnInit, OnDestroy, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { ApiCallService } from '../../Services/api-call-service.service';
import { ErrorhandlingService } from '../../Services/error-handling.service';

interface LevelData {
  Id: number;
  LevelName: string;
  MinDepositRange: number;
  MaxDepositRange: number;
  MinWithdrawRange: number;
  MaxWithdrawRange: number;
  DepositVolume: number;
  WithdrawVolume: number;
  WithdrawLimit: number;
  DepositBonus: number;
  maxredeemlimit: string;
  maxredeemamount: string;
  LevelProgressPercentage?: number;
  RedeemPercentageOnBonusWallet?: number;
  // Withdraw limit reset fee % per attempt, set per level in admin
  ResetFees?: { AttemptNumber: number; LimitResetFee: number }[];
  LimitResetText?: string;

  // UI-only fields mapped by index
  Icon?: string;
  CardClass?: string;
  WithdrawFee?: string;

  // Dynamic payment fields coming from the API
  Zelle: number;
  Chime: number;
  Paypal: number;
  Venmo: number;
  GooglePay: number;
  ApplePay: number;
  TapTapCashApp: number;
  CashTap: number;
  AuthorizeNet?: number;
}

interface ApiResponse {
  responseCode: number;
  errorMessage: string;
  responseMessage: string;
  data: {
    playerLevel: string;
    customerTotalDeposit: number;
    levels: LevelData[];
  };
}

@Component({
  selector: 'app-playerlevel',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './playerlevel.component.html',
  styleUrl: './playerlevel.component.scss'
})
export class PlayerlevelComponent implements OnInit, OnDestroy {
  private destroy$ = new Subject<void>();

  // Reactive state
  currentLevelName = signal<string>('');
  totalDeposit = signal<number>(0);
  levels = signal<LevelData[]>([]);
  isLoading = signal<boolean>(true);

  // Tier icon / theme pools, distributed round-robin across the levels
  private readonly gamingIcons = ['🥚', '🥉', '🥈', '🥇', '🛡️', '💎', '⚔️', '🔮', '🏆', '👑', '⭐️', '⚡️', '🔥', '🌀'];
  private readonly themeClasses = [
    'tier-bronze',
    'tier-silver',
    'tier-gold',
    'tier-platinum',
    'tier-diamond',
    'tier-legend',
    'tier-vip'
  ];

  currentLevelIndex = computed(() =>
    this.levels().findIndex(
      l => l.LevelName.trim().toLowerCase() === this.currentLevelName().trim().toLowerCase()
    )
  );

  currentLevelData = computed(() => {
    const idx = this.currentLevelIndex();
    return idx !== -1 ? this.levels()[idx] : undefined;
  });

  nextLevelData = computed(() => {
    const idx = this.currentLevelIndex();
    const allLevels = this.levels();
    return idx !== -1 && idx + 1 < allLevels.length ? allLevels[idx + 1] : null;
  });

  // Progress toward the next tier, based on total deposit vs the current/next deposit range
  progressPercentage = computed(() => {
    const current = this.currentLevelData();
    const next = this.nextLevelData();
    if (!current || !next) return 100;

    const span = next.MinDepositRange - current.MinDepositRange;
    if (span <= 0) return 100;

    const gained = this.totalDeposit() - current.MinDepositRange;
    return Math.max(0, Math.min(100, Math.round((gained / span) * 100)));
  });

  constructor(
    private apiCallService: ApiCallService,
    private handleError: ErrorhandlingService
  ) {}

  ngOnInit(): void {
    this.getCustomerLevel();
  }

  getPaymentBonuses(level: LevelData) {
    return [
      { key: 'Zelle', value: level.Zelle },
      { key: 'Chime', value: level.Chime },
      { key: 'PayPal', value: level.Paypal },
      { key: 'Venmo', value: level.Venmo },
      { key: 'Google Pay', value: level.GooglePay },
      { key: 'Apple Pay', value: level.ApplePay },
      { key: 'CashApp', value: level.TapTapCashApp },
      { key: 'CashTap', value: level.CashTap }
    ].filter(b => b.value);
  }

  // Subtle cursor-follow glare — updates CSS custom props read by the card's ::before highlight
  onCardMove(event: MouseEvent): void {
    const card = event.currentTarget as HTMLElement;
    const rect = card.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * 100;
    const y = ((event.clientY - rect.top) / rect.height) * 100;
    card.style.setProperty('--mx', `${x}%`);
    card.style.setProperty('--my', `${y}%`);
    card.style.setProperty('--rx', `${(y / 100 - 0.5) * -10}deg`);
    card.style.setProperty('--ry', `${(x / 100 - 0.5) * 10}deg`);
  }

  onCardLeave(event: MouseEvent): void {
    const card = event.currentTarget as HTMLElement;
    card.style.setProperty('--rx', `0deg`);
    card.style.setProperty('--ry', `0deg`);
  }

  // Same rule as Gilded: top level 0%, the two levels below it 1%, every other level 3%
  private computeWithdrawFee(index: number, totalLevels: number): string {
    if (index === totalLevels - 1) return '0%';
    if (index === totalLevels - 2 || index === totalLevels - 3) return '1%';
    return '3%';
  }

  private getCustomerLevel(): void {
    this.isLoading.set(true);
    const customerId = localStorage.getItem('customerId');

    if (!customerId) {
      this.isLoading.set(false);
      return;
    }

    this.apiCallService
      .GetCallWithToken(`Customer/GetCustomerLevel?CustomerId=${customerId}`)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (response: ApiResponse) => {
          if (response && response.responseCode === 200 && response.data) {
            const data = response.data;

            this.currentLevelName.set(data.playerLevel);
            this.totalDeposit.set(data.customerTotalDeposit);

            const mappedLevels = data.levels.map((level, index) => ({
              ...level,
              Icon: this.gamingIcons[index % this.gamingIcons.length],
              CardClass: this.themeClasses[index % this.themeClasses.length],
              WithdrawFee: this.computeWithdrawFee(index, data.levels.length),
              // e.g. "15/25/30%"; default rule (15% x reset number, max 3) when the level has no fees set
              LimitResetText: level.ResetFees?.length
                ? level.ResetFees.map((f) => f.LimitResetFee).join('/') + '%'
                : '15/30/45%'
            }));

            this.levels.set(mappedLevels);
          } else {
            this.handleError.handleResponseError(response);
          }
          this.isLoading.set(false);
        },
        error: (error: any) => {
          this.handleError.handleHttpError(error);
          this.isLoading.set(false);
        }
      });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }
}
