import { AfterViewInit, ChangeDetectorRef, Component, ElementRef, EventEmitter, Input, OnDestroy, OnInit, Output, Renderer2, ViewChild, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Subject, takeUntil } from 'rxjs';
import { GameEngineApiService } from '../../../Services/game-engine-api.service';
import { ErrorhandlingService } from '../../../Services/error-handling.service';
import { UtilsService } from '../../../Services/utils.service';

// Drop this into any game's template to get: the customer's balance INSIDE that game,
// a Deposit flow (move money from Wallet/BonusWallet into the game), and a Redeem flow
// (move money back out). Every instant game reads this component's `balance` output
// instead of the old global Wallet/GetWalletBalance call for bet validation, because bets
// are now placed against the game wallet, not the main wallet.
//
// The deposit/redeem cards below intentionally reuse the same `wallet-modal-*`/`wallet-form-*`/
// `wallet-btn-*` global classes (and --modal-* CSS vars) that the "Add Score"/"Redeem" cards use
// for the Juwa/GameVault-style external games (see add-redeem.component.html), instead of a
// one-off Tailwind palette, so this reads as the same product everywhere. z-[99999] beats every
// other overlay in the app (some game pages stack their own as high as z-index 10000+).
//
// The two modal roots below are moved to document.body in ngAfterViewInit (see moveModalsToBody)
// instead of staying nested wherever this component happens to sit. Several games' own wrapper
// elements (e.g. Aviator's .header has `backdrop-filter: blur(20px)`) create a new CSS containing
// block for any descendant `position: fixed` element - so without this, "fixed inset-0" sizes and
// centers itself against that small ancestor box instead of the actual viewport, silently pushing
// half the modal's content off-screen. Visibility is toggled with [style.display] rather than
// *ngIf so the DOM nodes persist across open/close instead of being destroyed and re-inserted back
// at their original (wrong) template position every time.
@Component({
  selector: 'app-game-wallet-panel',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="game-wallet-panel flex items-center gap-2" *ngIf="!hideControls">
      <div class="balance-pill flex items-center gap-1.5 whitespace-nowrap bg-cyan-500/10 border border-cyan-500/20 px-3 py-1.5 rounded-xl">
        <span class="text-[10px] font-bold uppercase tracking-wider text-slate-400 whitespace-nowrap">Balance:</span>
        <span class="text-sm font-black text-[#00f2fe] whitespace-nowrap">\${{ balance.toFixed(2) }}</span>
      </div>
      <button type="button" *ngIf="!balanceOnly"
              class="bg-white/5 border border-white/10 text-slate-200 hover:text-white px-3 py-1.5 rounded-xl text-xs font-bold transition-all active:scale-95"
              (click)="openDeposit()">Deposit</button>
      <button type="button" *ngIf="!balanceOnly"
              class="bg-white/5 border border-white/10 text-slate-200 hover:text-white px-3 py-1.5 rounded-xl text-xs font-bold transition-all active:scale-95"
              [disabled]="balance <= 0"
              (click)="openRedeem()">Redeem</button>
    </div>

    <!-- Deposit modal - moved to document.body in ngAfterViewInit, see class-level comment -->
    <div #depositModalRoot [style.display]="showDeposit ? 'flex' : 'none'"
         class="fixed inset-0 wallet-modal-backdrop items-center justify-center z-[99999] px-3 sm:px-4"
         (click)="closeModals()">
      <div class="wallet-modal-shell w-full max-w-md" (click)="$event.stopPropagation()">
        <div class="flex items-center justify-between mb-5">
          <h2 class="wallet-modal-title">Deposit into {{ gameName }}</h2>
          <button (click)="closeModals()" class="wallet-modal-close" aria-label="Close">
            <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" viewBox="0 0 24 24" fill="none"
                 stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <div class="relative text-left mb-5">
          <label class="wallet-form-label">Source</label>
          <div class="wallet-form-input cursor-pointer flex justify-between items-center"
               (click)="sourceDropdownOpen = !sourceDropdownOpen">
            <span>{{ fundingSource === 'BonusWallet' ? 'Bonus Wallet' : 'Wallet' }}</span>
            <svg class="h-4 w-4 text-[var(--modal-text-muted)] transition-transform" [class.rotate-180]="sourceDropdownOpen"
                 fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
            </svg>
          </div>
          <ul *ngIf="sourceDropdownOpen"
              class="absolute mt-1 bg-[var(--modal-bg-secondary)] text-white border border-[var(--modal-text-purple)]/50 shadow-lg rounded-lg w-full z-10 overflow-hidden">
            <li>
              <a class="block px-4 py-2 hover:bg-[var(--modal-text-purple)]/20 cursor-pointer text-sm"
                 (click)="selectFundingSource('Wallet')">Wallet</a>
            </li>
            <li>
              <a class="block px-4 py-2 hover:bg-[var(--modal-text-purple)]/20 cursor-pointer text-sm"
                 (click)="selectFundingSource('BonusWallet')">Bonus Wallet</a>
            </li>
          </ul>
        </div>

        <div class="wallet-stat-card mb-5">
          <span class="label">Current Score</span>
          <span class="value-cyan">{{ balance.toFixed(2) }}</span>
        </div>

        <div class="mb-5 text-left">
          <label class="wallet-form-label">Amount</label>
          <input type="number" min="0" step="0.01" [(ngModel)]="depositAmount" class="wallet-form-input" />
          <p *ngIf="bonusPercent > 0" class="mt-2 text-[var(--modal-text-yellow)] font-extrabold text-xs">
            {{ bonusPercent }}% bonus: +{{ depositBonus.toFixed(2) }} &mdash; you will get {{ (depositAmount + depositBonus).toFixed(2) }}
          </p>
        </div>

        <div class="flex flex-col sm:flex-row gap-3">
          <button type="button" (click)="closeModals()" class="wallet-btn-cancel">Cancel</button>
          <button type="button"
                  [disabled]="isBusy || depositAmount <= 0"
                  (click)="confirmDeposit()"
                  class="wallet-btn-action disabled:opacity-40 disabled:cursor-not-allowed">
            <span *ngIf="isBusy" class="wallet-btn-spinner" aria-hidden="true"></span>
            {{ isBusy ? 'Processing...' : 'Confirm Deposit' }}
          </button>
        </div>
      </div>
    </div>

    <!-- Redeem modal - moved to document.body in ngAfterViewInit, see class-level comment -->
    <div #redeemModalRoot [style.display]="showRedeem ? 'flex' : 'none'"
         class="fixed inset-0 wallet-modal-backdrop items-center justify-center z-[99999] px-3 sm:px-4"
         (click)="closeModals()">
      <div class="wallet-modal-shell w-full max-w-md" (click)="$event.stopPropagation()">
        <div class="flex items-center justify-between mb-5">
          <h2 class="wallet-modal-title">Redeem from {{ gameName }}</h2>
          <div class="flex items-center gap-3">
            <button type="button" (click)="goToLevelScreen()" class="wallet-level-badge">
              <span class="level-title">LEVEL UP</span>
              <span class="level-subtitle">Increase Limit!</span>
            </button>
            <button (click)="closeModals()" class="wallet-modal-close" aria-label="Close">
              <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" viewBox="0 0 24 24" fill="none"
                   stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>
        </div>

        <!-- Current balance / max redeem cap - matches the legacy Add Score/Redeem card layout
             (see add-redeem.component.html) so every game's Redeem screen reads the same. -->
        <div class="rounded-xl p-3 sm:p-4 bg-white/5 border border-white/10 mb-5">
          <div class="grid grid-cols-2 gap-3 sm:gap-4">
            <div class="text-left">
              <span class="text-xs text-[var(--modal-text-muted)] block mb-1">Current Score</span>
              <div class="flex items-center h-10 sm:h-12 rounded-lg bg-black/25 border border-white/10 px-2">
                <button type="button"
                        class="w-9 h-9 rounded bg-white/10 hover:bg-white/20 transition flex items-center justify-center shrink-0"
                        (click)="loadRedeemLimitInfo()" aria-label="Refresh balance">
                  <svg class="h-4 w-4 text-white" [class.animate-spin]="isLoadingRedeemInfo" viewBox="0 0 24 24"
                       fill="none" stroke="currentColor" stroke-width="2">
                    <path stroke-linecap="round" stroke-linejoin="round"
                          d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                  </svg>
                </button>
                <div class="flex-1 text-center font-bold text-white text-base pr-9">
                  {{ balance.toFixed(2) }}
                </div>
              </div>
            </div>

            <div class="text-left">
              <span class="text-xs text-[var(--modal-text-muted)] block mb-1">Max Redeem Amount</span>
              <div class="flex items-center justify-center h-10 sm:h-12 rounded-lg bg-black/25 border border-white/10 px-2">
                <span *ngIf="!isLoadingRedeemInfo; else loadingLimit" class="font-bold text-white text-sm text-center">
                  {{ maxRedeemDisplayText }}
                </span>
                <ng-template #loadingLimit><span class="text-white/50 text-sm">...</span></ng-template>
              </div>
            </div>
          </div>

          <div class="mt-3 space-y-1" *ngIf="!isLoadingRedeemInfo">
            <p class="text-[var(--modal-text-yellow)] font-extrabold text-[11px] tracking-tight">
              {{ '$' + actualRedeemAmount.toFixed(2) }} will be added to your {{ bonusFundedBalance > 0 ? 'Bonus Wallet' : 'Wallet' }}
            </p>
          </div>
        </div>

        <div class="mb-2 text-left">
          <label class="wallet-form-label">Amount</label>
          <input type="number" min="0" [max]="balance" step="0.01" [(ngModel)]="redeemAmount" readonly
                 class="wallet-form-input opacity-70 cursor-not-allowed" />
        </div>

        <div class="h-6 mb-3 text-left" *ngIf="lastRedeemNote">
          <p class="text-[var(--modal-text-yellow)] text-xs">{{ lastRedeemNote }}</p>
        </div>

        <div class="flex flex-col sm:flex-row gap-3">
          <button type="button" (click)="closeModals()" class="wallet-btn-cancel">Cancel</button>
          <button type="button"
                  [disabled]="isBusy || redeemAmount <= 0 || redeemAmount > balance"
                  (click)="confirmRedeem()"
                  class="wallet-btn-action disabled:opacity-40 disabled:cursor-not-allowed">
            <span *ngIf="isBusy" class="wallet-btn-spinner" aria-hidden="true"></span>
            {{ isBusy ? 'Processing...' : 'Confirm Redeem' }}
          </button>
        </div>
      </div>
    </div>
  `,
})
export class GameWalletPanelComponent implements OnInit, AfterViewInit, OnDestroy {
  @Input({ required: true }) gameCode!: string;
  @Input() gameName = '';
  // Hides the inline balance/Deposit/Redeem strip but keeps the modals (opened via openDeposit()/
  // openRedeem()), for pages that trigger them from their own buttons.
  @Input() hideControls = false;
  // Shows only the balance pill inside a game; Deposit/Redeem live on the game's account page.
  @Input() balanceOnly = false;
  @Input({ required: true }) customerId!: string;

  // Fires whenever the in-game balance changes (after load/deposit/redeem) - the parent game
  // component should assign this to whatever field it uses for bet validation.
  @Output() balanceChanged = new EventEmitter<number>();

  @ViewChild('depositModalRoot') private depositModalRoot?: ElementRef<HTMLElement>;
  @ViewChild('redeemModalRoot') private redeemModalRoot?: ElementRef<HTMLElement>;

  private readonly destroy$ = new Subject<void>();
  private cdr = inject(ChangeDetectorRef);

  // The app's HTTP layer doesn't trigger change detection on its own, and an OnPush ancestor (or a
  // page with no timers/animation loop, like the Scratch card list) never re-renders this panel
  // after a response - a finished deposit would leave "Processing..." on screen forever. Every
  // server callback below ends with this.
  private repaint(): void {
    this.cdr.detectChanges();
  }
  private engine = inject(GameEngineApiService);
  private err = inject(ErrorhandlingService);
  private utils = inject(UtilsService);
  private renderer = inject(Renderer2);
  private router = inject(Router);

  balance = 0;

  showDeposit = false;
  showRedeem = false;
  isBusy = false;
  sourceDropdownOpen = false;
  fundingSource: 'Wallet' | 'BonusWallet' = 'Wallet';
  depositAmount = 5;
  redeemAmount = 0;
  lastRedeemNote = '';

  // Redeem cap preview (GameEngine/GetRedeemLimitInfo) - see loadRedeemLimitInfo.
  isLoadingRedeemInfo = false;
  bonusFundedBalance = 0;
  redeemMultiplier = 1;
  maxRealRedeemAmount: number | null = null;
  actualRedeemAmount = 0;

  // Add Score bonus set by staff in the game's config (percent); 0 = none.
  bonusPercent = 0;

  get depositBonus(): number {
    const amount = Number(this.depositAmount) || 0;
    return this.bonusPercent > 0 && amount > 0 ? Math.round(amount * this.bonusPercent) / 100 : 0;
  }

  private loadBonus() {
    if (!this.gameCode) return;
    this.engine.getPlayableInfo(this.gameCode).pipe(takeUntil(this.destroy$)).subscribe({
      next: (r) => {
        // GetPlayableInfo returns the info object itself (not wrapped in { data }).
        const info = r?.data ?? r;
        this.bonusPercent = Number(info?.bonusPercentage ?? info?.BonusPercentage ?? 0) || 0;
        this.repaint();
      },
      error: () => { /* no bonus line shown */ },
    });
  }

  get maxRedeemDisplayText(): string {
    // Nothing in the game wallet right now - the deposit-based ceiling is still computed off
    // history, but showing a dollar figure for it would be misleading when there's nothing to
    // redeem. Just show the level multiplier itself.
    if (this.balance <= 0) return `${this.redeemMultiplier}X of Deposit`;
    const amount = this.maxRealRedeemAmount === null ? 'No limit' : `$${this.maxRealRedeemAmount.toFixed(2)}`;
    return `${amount} (${this.redeemMultiplier}X of Deposit)`;
  }

  ngOnInit() {
    this.refresh();
  }

  ngAfterViewInit() {
    // See the class-level comment - re-parents both modals under document.body so they're
    // never clipped/mis-centered by whichever game's own ancestor markup this panel is dropped
    // into. Angular's change detection tracks bindings by component, not DOM parentage, so
    // moving the already-rendered nodes here is safe.
    if (this.depositModalRoot) this.renderer.appendChild(document.body, this.depositModalRoot.nativeElement);
    if (this.redeemModalRoot) this.renderer.appendChild(document.body, this.redeemModalRoot.nativeElement);
  }

  ngOnDestroy() {
    this.destroy$.next();
    this.destroy$.complete();
    this.depositModalRoot?.nativeElement.remove();
    this.redeemModalRoot?.nativeElement.remove();
  }

  refresh() {
    if (!this.customerId || !this.gameCode) return;
    this.engine.getGameWalletBalance(this.customerId, this.gameCode).pipe(takeUntil(this.destroy$)).subscribe({
      next: (r) => {
        if (r.responseCode === 200 && r.data) {
          this.balance = r.data.balance ?? 0;
          this.balanceChanged.emit(this.balance);
        }
        this.repaint();
      },
      error: () => { /* balance just stays at its last known value */ },
    });
  }

  // Inside a game (balanceOnly / hideControls) depositing is not allowed - it only happens from the
  // game's account page, which passes force=true. Games that call this on a low balance just get
  // the message instead of a popup.
  openDeposit(force = false) {
    if (!force && (this.balanceOnly || this.hideControls)) {
      this.err.showAlert('error', 'Insufficient balance. Add score from the game page.');
      return;
    }
    this.showRedeem = false;
    this.showDeposit = true;
    this.sourceDropdownOpen = false;
    this.fundingSource = 'Wallet';
    this.depositAmount = 5;
    this.refresh();
    this.loadBonus();
  }

  openRedeem() {
    this.showDeposit = false;
    this.showRedeem = true;
    this.redeemAmount = this.balance;
    this.lastRedeemNote = '';
    this.loadRedeemLimitInfo();
  }

  loadRedeemLimitInfo() {
    if (!this.customerId || !this.gameCode) return;
    this.isLoadingRedeemInfo = true;
    this.engine.getRedeemLimitInfo(this.customerId, this.gameCode).pipe(takeUntil(this.destroy$)).subscribe({
      next: (r) => {
        this.isLoadingRedeemInfo = false;
        if (r.responseCode === 200 && r.data) {
          this.balance = r.data.currentBalance ?? this.balance;
          this.bonusFundedBalance = r.data.bonusFundedBalance ?? 0;
          this.redeemMultiplier = r.data.redeemMultiplier ?? 1;
          this.maxRealRedeemAmount = r.data.maxRealRedeemAmount ?? null;
          this.actualRedeemAmount = r.data.actualRedeemAmount ?? this.balance;
          // Redeem is always full-balance, non-editable - keep it in sync with whatever the
          // freshest balance turns out to be (it may have moved since openRedeem() first set it).
          this.redeemAmount = this.balance;
        }
        this.repaint();
      },
      error: () => { this.isLoadingRedeemInfo = false; this.repaint(); },
    });
  }

  goToLevelScreen() {
    this.closeModals();
    this.router.navigate(['/dashboard/player-level']);
  }

  selectFundingSource(source: 'Wallet' | 'BonusWallet') {
    this.fundingSource = source;
    this.sourceDropdownOpen = false;
  }

  closeModals() {
    this.showDeposit = false;
    this.showRedeem = false;
    this.sourceDropdownOpen = false;
  }

  confirmDeposit() {
    if (this.depositAmount <= 0 || this.isBusy) return;
    this.isBusy = true;
    this.engine.depositToGame(this.customerId, this.gameCode, this.depositAmount, this.fundingSource)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (r) => {
          this.isBusy = false;
          if (r.responseCode === 200) {
            this.balance = r.data?.gameWalletBalance ?? this.balance;
            this.balanceChanged.emit(this.balance);
            this.utils.triggerWalletFunction();
            const bonus = Number(r.data?.bonusAmount ?? 0);
            this.err.showAlert('success', `Deposited $${this.depositAmount.toFixed(2)}${bonus > 0 ? ` + $${bonus.toFixed(2)} bonus` : ''} into ${this.gameName || this.gameCode}.`);
            this.closeModals();
          } else {
            this.err.showAlert('error', r.errorMessage || 'Deposit failed.');
          }
          this.repaint();
        },
        error: (e) => {
          this.isBusy = false;
          this.err.showAlert('error', 'Deposit failed.');
          this.repaint();
        },
      });
  }

  confirmRedeem() {
    if (this.redeemAmount <= 0 || this.redeemAmount > this.balance || this.isBusy) return;
    this.isBusy = true;
    this.engine.redeemFromGame(this.customerId, this.gameCode, this.redeemAmount)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (r) => {
          this.isBusy = false;
          if (r.responseCode === 200) {
            this.balance = r.data?.gameWalletBalance ?? this.balance;
            this.balanceChanged.emit(this.balance);
            this.utils.triggerWalletFunction();
            const forfeited = r.data?.forfeitedAmount ?? 0;
            const redeemedAmount = this.redeemAmount - forfeited;
            this.err.showAlert('success', `Redeemed $${redeemedAmount.toFixed(2)} from ${this.gameName || this.gameCode}.`);
            this.redeemAmount = this.balance;
            this.closeModals();
          } else {
            this.err.showAlert('error', r.errorMessage || 'Redeem failed.');
          }
          this.repaint();
        },
        error: (e) => {
          this.isBusy = false;
          this.err.showAlert('error', 'Redeem failed.');
          this.repaint();
        },
      });
  }
}
