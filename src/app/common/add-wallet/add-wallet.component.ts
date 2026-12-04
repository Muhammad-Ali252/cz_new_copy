import {
  Component,
  OnInit,
  ElementRef,
  ViewChild,
  AfterViewInit,
  ChangeDetectorRef,
  HostListener,
  input,
  Input,
  signal,
} from '@angular/core';
import {
  FormControl,
  FormsModule,
  ReactiveFormsModule,
  FormBuilder,
  FormGroup,
  Validators,
} from '@angular/forms';
import { debounceTime, distinctUntilChanged, Subject, takeUntil } from 'rxjs';
import { Transaction } from '../../Interfaces/interfaces';
import { CommonModule } from '@angular/common';
import { ApiCallService } from '../../Services/api-call-service.service';
import { LoaderComponent } from '../../components/loader/loader.component';
import { LoaderService } from '../../Services/loader-service.service';
import { FontAwesomeModule } from '@fortawesome/angular-fontawesome';
import { ToastrService } from 'ngx-toastr';
import { GameService } from '../../Services/game.service';
import { UtilsService } from '../../Services/utils.service';
import { LocalTimePipe } from '../../Pipes/local-time.pipe';

import { loadStripe } from '@stripe/stripe-js/pure'; // 'pure' loads Stripe.js only when loadStripe() is called
import type { Stripe, StripeElements } from '@stripe/stripe-js';
import {
  faCheck,
  faCircleInfo,
  faEye,
  faEyeSlash,
  faSackDollar,
  faSurprise,
} from '@fortawesome/free-solid-svg-icons';
import { ErrorhandlingService } from '../../Services/error-handling.service';
import { paymentTypes } from '../../constants/PaymentTypes';
import { debug } from 'console';
import { KycPopupComponent } from '../kyc-popup/kyc-popup.component';
import { Router } from '@angular/router';

declare var Square: any;

// Backend deposit-Source strings (TapTapUpServices.NewTapTapUpSources) that are never a tile's
// own ApiName in PaymentTypes.ts - a SupportedPaymentTypes row mistakenly added with one of
// these as PaymentName must never render as its own tile.
const BACKEND_ONLY_SOURCE_VALUES = new Set(['taptap,paypal', 'cashtap,card']);

@Component({
  selector: 'app-add-wallet',
  imports: [
    FormsModule,
    CommonModule,
    ReactiveFormsModule,
    LoaderComponent,
    FontAwesomeModule,
    KycPopupComponent,
  ],
  templateUrl: './add-wallet.component.html',
  styleUrl: './add-wallet.component.scss',
})
export class AddWalletComponent implements OnInit, AfterViewInit {

  stripe: Stripe | null = null;
  elements: StripeElements | null = null;
  infoIcon = faCircleInfo;
  surpriseIcon = faSurprise;
  sackDollarIcon = faSackDollar;
  faCheck = faCheck;
  hasSpecificAccount(accounts: string[]): boolean {
    return this.AccountType?.some((a: any) => accounts.includes(a.name)) ?? false;
  }
  hasExcludedAccounts(excludedAccounts: string[]): boolean {
    return this.AccountType?.some((a: any) => !excludedAccounts.includes(a.name)) ?? false;
  }
  get instantAccountsSortedByBonus(): any[] {
    const excluded = ['redeemmultiplier', 'Crypto', 'Chime', 'Zelle'];
    if (this.showDisputePopup) {
      excluded.push('GooglePay', 'ApplePay');
    }
    if (!this.showPaypalTile) {
      excluded.push('Paypal');
    }
    if (!this.showCard2Tile) {
      excluded.push('Card2');
    }
    if (!this.showTapTapUpCardTile) {
      excluded.push('TapTapUpCard');
    }
    if (!this.showLightningCashAppTile) {
      excluded.push('LightningCashApp');
    }
    return (this.AccountType ?? [])
      .filter((a: any) => !excluded.includes(a.name))
      .slice()
      .sort((a: any, b: any) => (b.Bonus || 0) - (a.Bonus || 0));
  }
  get hasPromoAvailable(): boolean {
    return this.AccountType?.some((a: any) => a.IsPromoAvailable) ?? false;
  }
  promoCode: string = '';
  isPromoApplying: boolean = false;
  promoApplied: boolean = false;
  applyPromoCode() {
    const code = this.promoCode?.trim();
    if (!code) {
      this.toastr.warning('Please enter a promo code.');
      return;
    }
    this.isPromoApplying = true;
    this.getActivePaymentMethods(code);
  }
  showDateFilter: boolean = false;
  startDate: string | null = null;
  endDate: string | null = null;
  paymentForm: FormGroup;
  paymentFormSquare: FormGroup;
  cashappForm: FormGroup;
  squareForm: FormGroup;
  CashApp2Form: FormGroup;
  squarecashForm: FormGroup;
  showKycPopup: boolean = false;
  showDisputePopup: boolean = false;
  private payments: any;
  private cashAppPay: any;

  constructor(
    private apiCallService: ApiCallService,
    private loaderService: LoaderService,
    private toastr: ToastrService,
    private handleError: ErrorhandlingService,
    private GameService: GameService,
    private utilsService: UtilsService,
    private cdr: ChangeDetectorRef,
    private fb: FormBuilder,
    private _errorHandleService: ErrorhandlingService,
    private router: Router
  ) {

    this.paymentForm = this.fb.group({
      cardNumber: [
        '',
        [
          Validators.required,
          Validators.pattern(/^\d{13,16}$/), // Basic pattern for 13-16 digits
        ],
      ],
      month: [
        '',
        [
          Validators.required,
          Validators.min(1),
          Validators.max(12),
          Validators.pattern(/^\d{1,2}$/),
        ],
      ],
      year: [
        '',
        [
          Validators.required,
          Validators.min(new Date().getFullYear()), // Min year is current year
          Validators.max(2099),
          Validators.pattern(/^\d{4}$/), // Enforce 4-digit year
        ],
      ],
      cvv: ['', [Validators.required, Validators.pattern(/^\d{3,4}$/)]],
      amount: [
        '',
        [
          Validators.required,
          Validators.min(1),
        ],
      ],
      // Naye Billing Fields yahan add ho gaye hain
      firstName: ['', [Validators.required]],
      lastName: ['', [Validators.required]],
      address: ['', [Validators.required]],
      city: ['', [Validators.required]],
      state: ['', [Validators.required]],
      country: ['US', [Validators.required]], // Default 'US' rakha hai
      zipCode: ['', [Validators.required, Validators.pattern(/^\d+$/)]],
      phoneNumber: ['', [Validators.required]],
      email: ['', [Validators.required, Validators.email]]
    });

    this.paymentFormSquare = this.fb.group({
      amount: ['', [Validators.required, Validators.min(1)]],
      fullName: ['', Validators.required],
      streetAddress: ['', Validators.required],
      city: ['', Validators.required],
      state: ['', Validators.required],
      zip: ['', Validators.required],
      country: ['United States', Validators.required]
    });

    this.cashappForm = this.fb.group({
      amount: ['', [Validators.required, Validators.min(1)]],
    });

    this.squareForm = this.fb.group({
      amount: ['', [Validators.required, Validators.min(1)]],
      email: ['', [Validators.required, Validators.email]],
      billerName: ['', Validators.required],
      addressLine1: ['', Validators.required],
      addressLine2: [''],
      city: ['', Validators.required],
      state: ['', Validators.required],
      zip: ['', Validators.required],
      postalCode: ['', Validators.required],
      country: ['', Validators.required],
    });
    this.CashApp2Form = this.fb.group({
      amount: ['', [Validators.required, Validators.min(1)]],
    });
    this.squarecashForm = this.fb.group({
      amount: ['', [Validators.required, Validators.min(1)]],
    });
  }

  private destroy$ = new Subject<void>();
  ngAfterViewInit() {
    this.cdr.detectChanges();
  }

  closeKycPopup() {
    this.showKycPopup = false;
    // this.loaderService?.triggerWalletFunction();
    // this.router.navigate(['dashboard/wallet']);

    if (this.popupRedirect) {
      setTimeout(() => {
        this.router.navigate([this.popupRedirect]);
      });
    }
  }

  ngOnDestroy() {
    this.destroy$.next();
    this.destroy$.complete();

    try {
      if (this.cashAppPay && typeof this.cashAppPay.destroy === 'function')
        this.cashAppPay.destroy();
    } catch (e) {
      /* ignore */
    }
  }
  @ViewChild('transactionTable', { static: false })
  transactionTable!: ElementRef;

  currentSearchTerm: string = '';

  onScroll(): void {
    const element = this.transactionTable.nativeElement;
    if (element.offsetHeight + element.scrollTop + 1 >= element.scrollHeight) {
      this.currentPage++;

      this.getWalletBalance(this.currentPage, this.currentSearchTerm);
    }
  }

  onMobileScroll(event: any) {
    const element = event.target;
    if (element.scrollHeight - element.scrollTop === element.clientHeight) {
      this.currentPage++;

      this.getWalletBalance(this.currentPage, this.currentSearchTerm);
    }
  }

  onScrollTop(): void { }

  onScrollBottom(): void { }

  dropdownOpen = false;
  selectedFilter = 'All Redeem';

  selectFilter(filter: string, event: Event) {
    event.preventDefault();
    this.selectedFilter = filter;
    this.dropdownOpen = false;

    //  console.log('Filter selected:', filter);
  }

  public totalBalance = 0;

  get privateValue(): number {
    return this.totalBalance;
  }
  transactions: any[] = [];
  Debittransactions: any[] = [];
  selectedTab: string = 'credit';
  searchControl: string = '';
  @Input() showModal = false;
  showwithdrawModal = false;
  newBalance = 0;
  email = '';

  cashAppDropdownOpen = false;
  googleApplePayDropdownOpen = false;
  cardAmountDropdownOpen = false;
  paypalAmountDropdownOpen = false;

  showicon = faEye;
  hideicon = faEyeSlash;

  toggleData(bar: string) {
    this.selectedTab = bar;
  }

  WalletPayload() {
    return {
      customerId: localStorage.getItem('customerId'),
      pageNumber: this.currentPage,
      pageSize: 10,
      searchText: this.currentSearchTerm || '',
      startDate: this.startDate || '',
      endDate: this.endDate || '',
    };
  }
  getWalletBalance(pageNumber: number = 1, searchText: string = '') {
    this.loaderService.show();
    const CustomerID = localStorage.getItem('customerId');
    // let payload = `Wallet/GetWalletBalance?CustomerId=${CustomerID}&PageNumber=${pageNumber}&PageSize=${10}`;
    let payload = this.WalletPayload();

    // if (searchText.trim()) {
    //   payload += `&SearchText=${encodeURIComponent(searchText.trim())}`;
    // }

    this.apiCallService
      .PostCallWithToken(payload, 'Wallet/GetWalletBalance')
      .subscribe(
        (response) => {
          if (response && response.responseCode == 200) {
            this.loaderService?.triggerWalletFunction();
            this.updateBalance(response.data.totalBalance);
            this.totalBalance =
              response.data.totalBalance === ''
                ? this.totalBalance
                : parseFloat(response.data.totalBalance);

            const creditTransactions = response.data.creditWallets.map(
              (transaction: any) => ({
                ...transaction,
                type: 'credit',
                balance: transaction.creditBalance,
                time: transaction.creditTime,
              })
            );

            const debitTransactions = response.data.debitWallets.map(
              (transaction: any) => ({
                ...transaction,
                type: 'debit',
                balance: transaction.debitAmount,
                time: transaction.debitDate,
              })
            );

            const newTransactions = [
              ...creditTransactions,
              ...debitTransactions,
            ].sort(
              (a, b) => new Date(b.time).getTime() - new Date(a.time).getTime()
            );

            if (pageNumber === 1) {
              this.transactions = newTransactions;
            } else {
              this.transactions = [...this.transactions, ...newTransactions];
            }

            this.loaderService.hide();
          } else {
            this.handleError.handleResponseError(response);
          }
        },
        (error) => {
          this.handleError.handleHttpError(error);
        }
      );
  }

  updateBalance(newBalance: number): void {
    this.GameService.balance = newBalance;
  }

  get filteredTransactions() {
    let allTransactions = this.transactions;

    switch (this.selectedFilter) {
      case 'Credited':
        allTransactions = allTransactions.filter(
          (transaction) => transaction.type === 'credit'
        );
        break;
      case 'Debited':
        allTransactions = allTransactions.filter(
          (transaction) => transaction.type === 'debit'
        );
        break;
      case 'All Redeem':
      default:
        break;
    }

    return allTransactions;
  }

  performSearch() {
    this.currentSearchTerm = this.searchControl;
    this.currentPage = 1; //
    this.getWalletBalance(1, this.currentSearchTerm);
  }

  onSearchInputChange(event: any) {
    if (event.key !== 'Enter') {
      if (!this.searchControl || this.searchControl.trim() === '') {
        this.clearSearch();
      }
    }
  }
  removeLeadingZero(event: any) {
    this.utilsService.removeLeadingZero(event);
  }

  clearSearch() {
    this.searchControl = '';
    this.currentSearchTerm = '';
    this.currentPage = 1;
    this.getWalletBalance(1, '');
  }
  card: any;
  cardSourceId: any;

  // Whether the pre-existing Paypal/CashTap(Card2) buttons should use the automatic TapTapUp
  // flow or fall back to their original request-base/manual flow. IsUsingCashtapp is Card2's
  // own bit (kept under its original name for compatibility); TapTapUpCard and LightningCashApp
  // now have their own independent bits too, plus 4 independent visibility bits deciding
  // whether each tile appears at all - set from the backend so the modal always matches
  // InfinitePay:* in appsettings.
  automaticMethodFlags: {
    IsUsingPaypal: boolean;
    IsUsingCashtapp: boolean;
    IsUsingTapTapUpCard: boolean;
    IsUsingLightningCashApp: boolean;
    EnablePaypal: boolean;
    EnableCard: boolean;
    EnableCard2: boolean;
    EnableCashApp: boolean;
  } = {
    IsUsingPaypal: false,
    IsUsingCashtapp: false,
    IsUsingTapTapUpCard: false,
    IsUsingLightningCashApp: false,
    EnablePaypal: true,
    EnableCard: true,
    EnableCard2: true,
    EnableCashApp: true,
  };

  get isAutomaticPaypalActive(): boolean {
    return this.selectedAccountType === 'Paypal' && this.automaticMethodFlags.IsUsingPaypal;
  }

  get isAutomaticCard2Active(): boolean {
    return this.selectedAccountType === 'Card2' && this.automaticMethodFlags.IsUsingCashtapp;
  }

  // Tile visibility: the 4 Enable bits are independent of mode. TapTapUpCard and
  // LightningCashApp have no manual flow of their own, so each additionally only shows while
  // its own mode bit is on - they no longer collapse together with Card2/CashTap.
  get showPaypalTile(): boolean {
    return this.automaticMethodFlags.EnablePaypal;
  }
  get showCard2Tile(): boolean {
    return this.automaticMethodFlags.EnableCard2;
  }
  get showTapTapUpCardTile(): boolean {
    return this.automaticMethodFlags.EnableCard && this.automaticMethodFlags.IsUsingTapTapUpCard;
  }
  get showLightningCashAppTile(): boolean {
    return this.automaticMethodFlags.EnableCashApp && this.automaticMethodFlags.IsUsingLightningCashApp;
  }

  private loadAutomaticMethodFlags(): void {
    this.apiCallService.GetCallWithToken('TapTapup/GetAutomaticMethodFlags').subscribe({
      next: (response: any) => {
        if (response?.responseCode === 200 && response.data) {
          const d = response.data;
          this.automaticMethodFlags = {
            IsUsingPaypal: !!(d.isUsingPaypal ?? d.IsUsingPaypal),
            IsUsingCashtapp: !!(d.isUsingCashtapp ?? d.IsUsingCashtapp),
            IsUsingTapTapUpCard: !!(d.isUsingTapTapUpCard ?? d.IsUsingTapTapUpCard),
            IsUsingLightningCashApp: !!(d.isUsingLightningCashApp ?? d.IsUsingLightningCashApp),
            EnablePaypal: !!(d.enablePaypal ?? d.EnablePaypal ?? true),
            EnableCard: !!(d.enableCard ?? d.EnableCard ?? true),
            EnableCard2: !!(d.enableCard2 ?? d.EnableCard2 ?? true),
            EnableCashApp: !!(d.enableCashApp ?? d.EnableCashApp ?? true),
          };
        }
      },
      // API not reachable / not deployed yet -> keep the request-base/manual defaults above.
      error: () => {},
    });
  }

  async ngOnInit() {
    // this.openAddBalanceModal();
    this.GetSquareAvilableAccount('Card');

    this.getActivePaymentMethods();
    this.loadDynamicPaymentAmounts();
    this.loadAutomaticMethodFlags();

    // const payments = Square.payments(this?.SquareApiToken, this?.SquareProductId);
    // this.card = await payments.card();
    // await this.card.attach('#card-container');
  }
  // Square integration Start
  // square.js is no longer in index.html (it slowed the first page load); load it here,
  // once, the first time a Square payment needs it.
  private static squareJsPromise: Promise<void> | null = null;
  private loadSquareJs(): Promise<void> {
    if (typeof window === 'undefined' || (window as any).Square) return Promise.resolve();
    if (!AddWalletComponent.squareJsPromise) {
      AddWalletComponent.squareJsPromise = new Promise<void>((resolve, reject) => {
        const s = document.createElement('script');
        s.src = 'https://web.squarecdn.com/v1/square.js';
        s.onload = () => resolve();
        s.onerror = () => { AddWalletComponent.squareJsPromise = null; reject(new Error('square.js failed to load')); };
        document.head.appendChild(s);
      });
    }
    return AddWalletComponent.squareJsPromise;
  }
  async initializeSquareCard() {
    if (!this.SquareApiToken || !this.SquareProductId) {
      console.error('Square keys missing');
      return;
    }
    if (this.card) {
      return;
    }
    if (!document.getElementById('card-container')) {
      // Modal/card form isn't rendered yet; retry once it's opened.
      return;
    }

    await this.loadSquareJs();
    const payments = Square.payments(this.SquareApiToken, this.SquareProductId);

    this.card = await payments.card();
    await this.card.attach('#card-container');
  }

  tryInitializeSquareCard() {
    setTimeout(() => {
      this.initializeSquareCard();
    });
  }
  // async initializeSquareCard() {
  //   if (!this.SquareApiToken || !this.SquareProductId) {
  //     console.error('Square keys missing');
  //     return;
  //   }

  //   const payments = Square.payments(this.SquareApiToken, this.SquareProductId);

  //   this.card = await payments.card();
  //   await this.card.attach('#card-container');
  // }
  // whopPayment('whop,card')
  isProcessingPayment = false;
  async handlePaymentSquare() {
    // 1. Extract the amount from the form
    const amount = this.paymentFormSquare.get('amount')?.value;
    // 2. Basic check: Ensure the form is valid and amount is provided
    if (this.paymentFormSquare.invalid) {
      this.paymentFormSquare.markAllAsTouched();
      this.toastr.error('Please Fill All Fields', 'Form Error');
      return;
    }

    // 1. Locate the CashApp record from your data array
    const cardInfo = this.AccountType.find((account: any) => account.name === 'Card');
    if (cardInfo) {
      const min = cardInfo.MinDepositLimit;
      const max = cardInfo.MaxDepositLimit;
      // 2. Validate Minimum Limit
      if (amount < min) {
        this.loaderService.hide();
        this.toastr.warning(`Error: Min Deposit for Card is ${min}`, 'Invalid Amount');
        return
      }
      // 3. Validate Maximum Limit (only if MaxDepositLimit is greater than 0)
      if (max > 0 && amount > max) {
        this.loaderService.hide();
        this.toastr.warning(`Error: Max Deposit for Card is ${max}`, 'Invalid Amount');
        return
      }
    }

    this.loaderService.show();
    this.isProcessingPayment = true;
    const result = await this.card.tokenize();
    if (result.status === 'OK') {
      //  console.log('Token created:', result.token);
      // this.cardSourceId = result.token;
      // Send result.token to your .NET Backend
      // this.sendTokenToBackend(result.token);
      this.loaderService.hide();
      this.PostSquarePayment(result.token);
    }
    else {
      this.isProcessingPayment = false;
      this.loaderService.hide()
        ;
    }
  }
  PostSquarePayment(token: string) {
    // this.squareForm.markAllAsTouched();
    // if (this.squareForm.invalid) {
    //   this.loaderService.hide();
    //   return;
    // }
    this.loaderService.show();
    const formValue = this.paymentFormSquare.value;
    // const payload = {
    //   customerId: Number(localStorage.getItem('customerId')),
    //   amount: this.squareForm.value.amount,
    //   accountId: this.SquareAvailableAccounts?.Id,
    //   source: 'square,card',
    //   cardSourceId: token,
    // };
    const payload = {
      customerId: localStorage.getItem('customerId'),
      amount: Number(formValue.amount),
      source: 'square,card',
      accountId: this.SquareAvailableAccounts?.Id,
      cardSourceId: token,
      email: localStorage.getItem('email') || '',
      addressLine1: formValue.streetAddress,
      city: formValue.city,
      zip: formValue.zip,
      state: formValue.state,
      promocode: this.promoCode?.trim() || ''
    };

    this.apiCallService
      .PostCallWithToken(payload, 'SquarePayment/CreateSquarePayment')
      .subscribe({
        next: (response) => {
          this.isProcessingPayment = false;
          if (response && response.responseCode === 200) {
            this.toastr.success(response.responseMessage, 'Success');
            this.paymentFormSquare.reset({ country: 'United States' });
            this.loaderService.hide();
            this.hideWalletModal();
          } else {
            this.handleError.handleResponseError(response);
            this.loaderService.hide();
            this.hideWalletModal();
          }
        },
        error: (error) => {
          this.isProcessingPayment = false;
          this.handleError.handleHttpError(error);
          this.loaderService.hide();
          this.hideWalletModal();
        },
      });
  }


  // Get Square account

  SquareAvailableAccounts: any;
  SquareApiToken: any = '';
  SquareProductId: any = '';

  GetSquareAvilableAccount(Accountname: string) {
    if (Accountname != 'Card') {
      return;
    }
    this.apiCallService
      .GetCallWithToken('SquarePayment/GetSquareAvilableAccount')
      .subscribe({
        next: async (response) => {
          if (response && response.responseCode === 200) {
            this.SquareAvailableAccounts = response.data[0];
            this.SquareApiToken = this.SquareAvailableAccounts?.ApiToken;
            this.SquareProductId = this.SquareAvailableAccounts?.ProductId;

            //  console.log('Square Accounts:', response.data);

            this.tryInitializeSquareCard();
          }
        },
        error: (error) => {
          this.handleError.handleHttpError(error);
        },
      });
  }
  // whopPayment('whop,cashapp')
  // Add this near the top of the class
  cashAppPayInitialized = false;
  // ...existing code...
  async initializeCashAppPay(amount: number, containerId: string = 'cash-app-pay-container') {
    // 1. Locate the CashApp record from your data array
    const cashAppInfo = this.AccountType.find((account: any) => account.name === 'CashApp1');
    if (cashAppInfo) {
      const min = cashAppInfo.MinDepositLimit;
      const max = cashAppInfo.MaxDepositLimit;
      // 2. Validate Minimum Limit
      if (amount < min) {
        this.loaderService.hide();
        this.toastr.warning(`Error: Min Deposit for CashApp is ${min}`, 'Invalid Amount');
        return
      }
      // 3. Validate Maximum Limit (only if MaxDepositLimit is greater than 0)
      if (max > 0 && amount > max) {
        this.loaderService.hide();
        this.toastr.warning(`Error: Max Deposit for CashApp is ${max}`, 'Invalid Amount');
        return
      }
    }

    this.loaderService.show();
    if (!this.SquareAvailableAccounts) {
      console.error('SquareAvailableAccounts not loaded');
      this.toastr.error('Configuration missing', 'Error');
      this.loaderService.hide();
      return;
    }

    // derive client-side values (inspect your backend response for exact field names)
    const applicationId =
      this.SquareAvailableAccounts?.ApplicationId ||
      this.SquareAvailableAccounts?.AppId ||
      this.SquareAvailableAccounts?.ClientApplicationId ||
      this.SquareApiToken; // fallback for debugging only (DO NOT use server secret in production)

    const locationId =
      this.SquareAvailableAccounts?.LocationId ||
      this.SquareAvailableAccounts?.ProductId ||
      this.SquareProductId;

    // console.log('Square init values:', { applicationId, locationId, envScriptLoaded: !!(window as any).Square });

    if (!applicationId || !locationId) {
      this.toastr.error(
        'Missing Application ID or Location ID for Square',
        'Configuration'
      );
      this.loaderService.hide();
      return;
    }

    try {
      // make sure SDK loaded
      try { await this.loadSquareJs(); } catch { /* handled by the check below */ }
      if (!(window as any).Square) {
        throw new Error(
          'Square.js library not loaded. Use sandbox or production script in index.html'
        );
      }

      // use public applicationId and locationId
      this.payments = (window as any).Square.payments(
        applicationId,
        locationId
      );

      if (!this.payments) throw new Error('Square.payments() returned falsy');

      const paymentRequest = this.payments.paymentRequest({
        countryCode: 'US',
        currencyCode: 'USD',
        total: {
          amount: (amount && amount > 0 ? amount : 5).toFixed(2),
          label: 'Total',
        },
      });

      // destroy previous instance if exists
      try {
        if (this.cashAppPay && typeof this.cashAppPay.destroy === 'function')
          this.cashAppPay.destroy();
      } catch (e) {
        /* ignore */
      }

      this.cashAppPay = await this.payments.cashAppPay(paymentRequest, {
        redirectURL: window.location.href,
        referenceId: `wallet-${Date.now()}`,
      });

      const container = document.getElementById(containerId);
      if (!container) throw new Error(`${containerId} not found`);
      this.loaderService.hide();
      await this.cashAppPay.attach(`#${containerId}`);
      this.cashAppPayInitialized = true;

      // Use addEventListener instead of .on()
      this.cashAppPay.addEventListener('ontokenization', (event: any) => {
        // Note: event.detail is where Square stores the result
        const tokenResult = event.detail.tokenResult;

        if (tokenResult.status === 'OK') {
          const token = tokenResult.token;
          // console.log('Cash App tokenization successful, token:', token);
          // this.handleCashAppToken(token); // Send to your .NET backend
          this.PostSquareCashAppPayment(token);
        } else {
          console.error('Cash App tokenization failed:', tokenResult.errors);
          this.toastr.error('Tokenization failed', 'Payment Error');
        }
      });
    } catch (err: any) {
      console.error(
        'Initializing Cash App Pay failed:',
        err,
        err?.errors || err?.detail
      );
      this.toastr.error(
        err?.message || 'Failed to initialize Cash App Pay',
        'Error'
      );
      this.loaderService.hide();
    }
  }
  // ...existing code...
  PostSquareCashAppPayment(token: string) {
    // this.squareForm.markAllAsTouched();
    // if (this.squareForm.invalid) {
    //   this.loaderService.hide();
    //   return;
    // }
    this.loaderService.show();
    const payload = {
      customerId: localStorage.getItem('customerId'),
      amount: this.squarecashForm.value.amount || this.squareForm.value.amount || this.newBalance,
      accountId: this.SquareAvailableAccounts?.Id,
      source: 'square,cashapp',
      cardSourceId: token,
      promocode: this.promoCode?.trim() || ''
    };
    this.apiCallService
      .PostCallWithToken(payload, 'SquarePayment/CreateSquarePayment')
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (response) => {
          ;
          if (response && response.responseCode === 200) {
            this.toastr.success(response.responseMessage, 'Success');
            this.squareForm.reset();
            this.squarecashForm.reset();
            this.loaderService.hide();
            this.hideWalletModal();
          } else {
            this.handleError.handleResponseError(response);
            this.loaderService.hide();
            this.hideWalletModal();
          }
        },
        error: (error) => {
          this.handleError.handleHttpError(error);
          this.loaderService.hide();
          this.hideWalletModal();
        },
      });
  }
  // Square integration end
  openAddBalanceModal() {
    this.showModal = true;
    this.showcard = true;
    this.paymentForm.reset();
    this.showcashApp = false;
    this.showChimeZelle = false;
    this.cashappForm.reset();
    this.getAccountsDropdown();
    this.newBalance = 0;
    this.email = ''
    this.selectedAccount = 'Manual';
    this.selectedAccounttitle = '';
    this.selectedAccountType = 'Card';
    this.promoCode = '';
    this.promoApplied = false;
    this.tryInitializeSquareCard();
    this.getDisputeNotification();
  }

  getDisputeNotification() {
    const customerId = this.getCustomerID();
    if (!customerId) {
      return;
    }
    this.apiCallService
      .GetCallWithToken(`Customer/GetDisputeNotification?CustomerId=${customerId}`)
      .subscribe({
        next: (response) => {
          if (response && response.responseCode === 200) {
            this.showDisputePopup = !!response.data?.showDisputePopup;
          }
        },
        error: (error) => {
          this.handleError.handleHttpError(error);
        },
      });
  }

  getCustomerID(): string | null {
    return localStorage.getItem('customerId');
  }
  getToken(): string | null {
    return localStorage.getItem('token');
  }
  getUsername(): string | null {
    return localStorage.getItem('userName');
  }
  addBalance() {
    if (this.newBalance > 0 && this.newBalance >= 1 && this.newBalance <= 300) {
      if (this.isShowManualEntry) {
        this.addWalletRequest();
      }
      else {
        this.loaderService.show();

        const apiurl = `Wallet/CreateCoralPayment?Payment=${this.newBalance
          }&Username=${this.getUsername()}`;

        // Open a new blank tab immediately to prevent browser pop-up blockers
        const newTab = window.open('', '_blank');

        this.apiCallService.GetCallWithToken(apiurl).subscribe({
          next: (response) => {
            if (response && response.responseCode === 200) {
              this.toastr.success(response.responseMessage, 'Success');
              if (newTab) {
                newTab.location.href = response.data.purchaseURL; // Redirect the blank tab
              } else {
                window.open(response.data.purchaseURL, '_blank'); // Fallback in case tab is blocked
              }
            } else {
              this.handleError.handleResponseError(response);
              if (newTab) newTab.close(); // Close the tab if API fails
            }
            this.loaderService.hide();
            this.hideWalletModal();
          },
          error: (error) => {
            this.handleError.handleHttpError(error);
            if (newTab) newTab.close(); // Close the tab on error
            this.loaderService.hide();
            this.hideWalletModal();
          },
        });
      }
    } else {
      this.toastr.info('Amount must be within 1 to 300', 'Invalid Amount');
    }
  }
  showBalance: boolean = false;

  addWalletRequestPayload() {
    return {
      customerId: this.getCustomerID(),
      balance: this.newBalance || 0,
      email: this.email || '',
      type: 'Credit',
      status: 'Pending',
      source: this.selectedAccount || '',
      accountTitle: this.selectedAccounttitle || '',
      imageUrl: this.uploadProfileImage || '',
      accountInfo: this.CustomerTag || '',
      promocode: this.promoCode?.trim() || '',
    };
  }
  addWalletRequest() {
    this.loaderService.show();
    // 1. Find the selected account details from the AccountType list
    const selectedAccountDetails = this.AccountType.find(
      (account: any) => account.name === this.selectedAccount
    );

    if (selectedAccountDetails) {
      const amount = this.newBalance || 0;
      const min = selectedAccountDetails.MinDepositLimit;
      const max = selectedAccountDetails.MaxDepositLimit;

      // 2. Perform the limit checks
      if (amount < min) {
        this.toastr.warning(`Error: Min Deposit for ${this.selectedAccount} is ${min}`, 'Invalid Amount');
        this.loaderService.hide();
        return
      }

      if (max > 0 && amount > max) {
        this.toastr.warning(`Error: Max Deposit for ${this.selectedAccount} is ${max}`, 'Invalid Amount');
        this.loaderService.hide();
        return
      }
    }

    const payload = this.addWalletRequestPayload();
    if (
      payload.imageUrl != '' &&
      payload.source != '' &&
      payload.accountTitle != '' &&
      payload.email != ''
    ) {
      // this.loaderService.show();
      this.apiCallService
        .PostCallWithToken(payload, 'Wallet/CreateWalletPaymentRequest')
        .subscribe({
          next: (response) => {
            if (response && response.responseCode === 200) {
              this.toastr.success(response.responseMessage, 'Success');
              this.getWalletBalance();
              this.loaderService.hide();
              this.hideWalletModal();
            } else {
              this.handleError.handleResponseError(response);
              // this.loaderService.hide();
              this.hideWalletModal();
            }
          },
          error: (error) => {
            this.handleError.handleHttpError(error);
            // this.loaderService.hide();
            this.hideWalletModal();
          },
        });
    } else {
      this.toastr.info(
        'Please Select Account Details, Upload image and Add Email',
        'Validation'
      );
      this.loaderService.hide();
    }
  }

  // filter section

  currentPage: number = 1;

  // TS Code for Pagination End
  isAccountSelected: boolean = false;
  isShowManualEntry: boolean = true;
  onAccountChange(selectedValue: any): void {
    this.selectedAccounttitle = '';
    this.isAccountSelected = true;
  }
  onAccountTypesChange(selectedValue: string): void {
    this.selectedAccountType = selectedValue;
  }

  accountDropdownOpen = false;
  selectedAccount: string = '';
  selectAccount(account: any, event: Event) {
    event.preventDefault();
    this.selectedAccount = account?.name || '';
    this.accountDropdownOpen = false;
    this.onAccountChange(account || '');
  }
  selectAccountTypes(name: string, event: Event) {
    event.preventDefault();
    this.selectedAccountType = name;
    if (name == 'Manual') {
      this.accountDropdownOpen = true;
    }
    // this.onAccountChange(name);
  }

  @HostListener('document:click')
  closeDropdown() {
    this.accountDropdownOpen = false;
    this.cashAppDropdownOpen = false;
    this.googleApplePayDropdownOpen = false;
    this.cardAmountDropdownOpen = false;
    this.paypalAmountDropdownOpen = false;
  }

  toggleManualEntry() {
    this.isShowManualEntry = !this.isShowManualEntry;
  }
  manualEntry(event: Event) {
    event.stopPropagation();
    this.isShowManualEntry = true;
    this.selectedAccountType = '';
    this.selectedAccounttitle = '';
    this.uploadProfileImage = '';
  }

  autoEntry(event: Event) {
    event.stopPropagation();
    this.isShowManualEntry = false;
  }

  selectedAccountType: string = '';
  selectedAccounttitle: string = '';
  PaypalAccounts: any;
  ChimeAccounts: any;
  ZelleAccounts: any;
  // api/

  manualAccounts: any = [];
  getAccountsDropdown() {
    this.apiCallService
      .GetCallWithToken('CashTag/GetAccountsDropdown')
      .subscribe({
        next: (response) => {
          if (response && response.responseCode === 200) {
            // this.ChimeAccounts = response.data.chime;
            // this.CashtagAccounts = response.data.cashApp;
            this.manualAccounts = Object.keys(response.data).map((key) => ({
              name: key,
              accounts: response.data[key],
            }));
            this.ChimeAccounts =
              response.data.chime.length > 0
                ? response.data.chime
                : [{ accountDetail: 'No data found' }];
            this.PaypalAccounts =
              response.data.cashApp.length > 0
                ? response.data.payalApp
                : [{ accountDetail: 'No data found' }];
            this.ZelleAccounts =
              response.data.zelle.length > 0
                ? response.data.zelle
                : [{ accountDetail: 'No data found' }];
          } else {
            // this.handleError.handleResponseError(response);
            // this.hideWalletModal();

            this.ChimeAccounts = [{ accountDetail: 'No data found' }];
            this.PaypalAccounts = [{ accountDetail: 'No data found' }];
            this.ZelleAccounts = [{ accountDetail: 'No data found' }];
          }
        },
        error: (error) => {
          // this.handleError.handleHttpError(error);
          // this.hideWalletModal();
        },
      });
  }

  AccountType: any = [];
  // real
  // getActivePaymentMethods() {
  //   this.loaderService.show();
  //   this.apiCallService
  //     .GetCallWithToken('PaymentMethod/GetAllActivePaymentMethods')
  //     .subscribe(
  //       (res) => {
  //         if (res && res.responseCode == 200) {
  //           this.AccountType = res.data.map((accType: any) => {
  //             const matchedType = this.getAccount(accType);
  //             //  ;
  //             return {
  //               id: accType.Id,
  //               name: matchedType?.name || accType.Value,
  //               isActive: accType.IsActive,
  //               Bonus: accType.Bonus,
  //               bg_image: matchedType?.bg_image,
  //               kycStatus: accType.kycStatus,
  //             };
  //           });
  //           this.loadFirstPaymentMethod();
  //           console.log('Active Payment Methods:', this.AccountType);
  //         } else {
  //           this.AccountType = [];
  //           this.handleError.handleResponseError(res);
  //         }
  //         this.loaderService.hide();
  //       },
  //       (error) => {
  //         this.handleError.handleHttpError(error);
  //         this.loaderService.hide();
  //       }
  //     );
  // }

  // Sorting
  //   getActivePaymentMethods() {
  //   this.loaderService.show();
  //   this.apiCallService
  //     .GetCallWithToken('PaymentMethod/GetAllActivePaymentMethods')
  //     .subscribe(
  //       (res) => {
  //         if (res && res.responseCode == 200) {
  //           // 1. Map the data as you were doing
  //           const mappedData = res.data.map((accType: any) => {
  //             const matchedType = this.getAccount(accType);
  //             return {
  //               id: accType.Id,
  //               name: matchedType?.name || accType.Value,
  //               isActive: accType.IsActive,
  //               Bonus: accType.Bonus,
  //               bg_image: matchedType?.bg_image,
  //               kycStatus: accType.kycStatus,
  //               MinDepositLimit: accType.MinDepositLimit,
  //               MaxDepositLimit: accType.MaxDepositLimit
  //             };
  //           });

  //           // 2. Sort the array so CashApp is always at the end
  //           this.AccountType = mappedData.sort((a: any, b: any) => {
  //             const isACashApp = a.name.toLowerCase().includes('cashapp');
  //             const isBCashApp = b.name.toLowerCase().includes('cashapp');

  //             if (isACashApp && !isBCashApp) return 1;  // Move 'a' (CashApp) to the end
  //             if (!isACashApp && isBCashApp) return -1; // Keep 'b' (CashApp) at the end
  //             return 0; // Maintain original order for everything else
  //           });

  //           this.loadFirstPaymentMethod();
  //           console.log('Sorted Payment Methods:', this.AccountType);
  //         } else {
  //           this.AccountType = [];
  //           this.handleError.handleResponseError(res);
  //         }
  //         this.loaderService.hide();
  //       },
  //       (error) => {
  //         this.handleError.handleHttpError(error);
  //         this.loaderService.hide();
  //       }
  //     );
  // }

  getActivePaymentMethods(promoCode?: string) {
    this.loaderService.show();
    const trimmedCode = (promoCode || '').trim();
    const apiRoute = trimmedCode
      ? `PaymentMethod/GetAllActivePaymentMethods?promocode=${encodeURIComponent(trimmedCode)}`
      : 'PaymentMethod/GetAllActivePaymentMethods';
    this.apiCallService
      .GetCallWithToken(apiRoute)
      .subscribe(
        (res) => {
          if (res && res.responseCode == 200) {
            // 1. Map the data and then Filter immediately
            this.AccountType = res.data
              // Backend-only deposit Source strings (TapTapUpServices.NewTapTapUpSources) that
              // are never a tile's own ApiName - 'taptapup,card'/'lightining cashtap,cashapp'
              // ARE legitimate ApiNames and stay. If a SupportedPaymentTypes row is ever added
              // with one of these PaymentNames by mistake, it must not render as its own
              // (unmatched, broken-icon) tile.
              .filter((accType: any) => !BACKEND_ONLY_SOURCE_VALUES.has((accType.Value || '').toLowerCase()))
              .map((accType: any) => {
                const matchedType = this.getAccount(accType);
                return {
                  id: accType.Id,
                  name: matchedType?.name || accType.Value,
                  isActive: accType.IsActive,
                  Bonus: accType.Bonus,
                  bg_image: matchedType?.bg_image,
                  kycStatus: accType.kycStatus,
                  MinDepositLimit: accType.MinDepositLimit,
                  MaxDepositLimit: accType.MaxDepositLimit,
                  IsPromoAvailable: accType.IsPromoAvailable
                };
              })
              // 2. Only keep items where isActive is true
              .filter((acc: any) => acc.isActive === true || acc.isActive === 1);

            this.loadFirstPaymentMethod();
            if (trimmedCode) {
              const message = res.responseMessage ? res.responseMessage.toLowerCase() : '';
              const errorKeywords = ['invalid', 'not eligible', 'already used', 'expired'];
              const isPromoError = errorKeywords.some((keyword) => message.includes(keyword));
              if (isPromoError) {
                this.promoApplied = false;
                this.toastr.error(res.responseMessage);
              } else {
                this.promoApplied = true;
                this.toastr.success('Promo code applied successfully.');
              }
            }
            console.log('Filtered Active Payment Methods:', this.AccountType);
          } else {
            this.AccountType = [];
            this.handleError.handleResponseError(res);
          }
          this.isPromoApplying = false;
          this.loaderService.hide();
        },
        (error) => {
          this.isPromoApplying = false;
          this.handleError.handleHttpError(error);
          this.loaderService.hide();
        }
      );
  }

  getAccount(acc: any) {
    const types = paymentTypes;
    const match = Object.values(types).find(
      (type: any) => type.ApiName.toLowerCase() === acc.Value.toLowerCase()
    );
    return match;
  }

  loadFirstPaymentMethod() {
    const FirstMethod = this.AccountType[0];
    // this.selectedAccountType = FirstMethod.name;
    // this.togglePayment(
    //   FirstMethod.name,
    //   FirstMethod.isActive,
    //   FirstMethod.kycStatus
    // );
  }
  accountsTitle: any;
  accountTitleDropdownOpen = false;
  showPayPalFields: boolean = false;
  payPalDetails: any;
  CustomerTag: any = '';
  qrCodeImage: string = '';
  selectAccountTitle(accountDetail: any) {
    this.qrCodeImage = '';
    this.selectedAccounttitle = accountDetail.AccountTitle;
    this.accountTitleDropdownOpen = false;

    if (this.selectedAccountType == 'Paypal') {

      this.showPayPalFields = true;
      this.payPalDetails = accountDetail;
      this.qrCodeImage = accountDetail.ImageUrl;
    } else if (this.selectedAccountType == 'Chime') {
      this.CustomerTag = accountDetail.CustomerTag;
      this.qrCodeImage = accountDetail.ImageUrl;
      this.showPayPalFields = false;
      this.payPalDetails = null;
    } else if (this.selectedAccountType == 'Venmo') {
      this.CustomerTag = accountDetail.CustomerTag;
      this.qrCodeImage = accountDetail.ImageUrl;
      this.showPayPalFields = false;
      this.payPalDetails = null;
    } else if (this.selectedAccountType == 'Zelle') {
      this.CustomerTag = accountDetail.CustomerTag;
      this.qrCodeImage = accountDetail.ImageUrl;
      this.showPayPalFields = false;
      this.payPalDetails = null;
    } else {
      this.showPayPalFields = false;
      this.payPalDetails = null;
      this.qrCodeImage = accountDetail.ImageUrl;
    }
  }

  selectCashAppAmount(amt: number) {
    this.newBalance = amt;
    this.cashAppDropdownOpen = false;

    if (this.selectedAccountType === 'CashApp2') {
      this.cashAppPayInitialized = false;
      try {
        if (this.cashAppPay && typeof this.cashAppPay.destroy === 'function') {
          this.cashAppPay.destroy();
        }
      } catch (e) {
        /* ignore */
      }
    }
  }

  selectGoogleApplePayAmount(amt: number) {
    this.newBalance = amt;
    this.googleApplePayDropdownOpen = false;
  }

  selectCardAmount(amt: number) {
    this.newBalance = amt;
    this.cardAmountDropdownOpen = false;
  }

  selectPaypalAmount(amt: number) {
    this.newBalance = amt;
    this.paypalAmountDropdownOpen = false;
  }

  // uploadProfileImage: string = '';
  // async onFileSelected(event: Event) {
  //   const file = (event.target as HTMLInputElement)?.files?.[0];

  //   if (file) {
  //     try {
  //       //? Show loader while processing
  //       this.loaderService.show();

  //       //? Convert the file to a base64 string
  //       const base64Image = await this.convertFileToBase64(file);

  //       //? Create the API payload
  //       const payload: any = {
  //         base64Image: base64Image,
  //       };
  //       this.uploadProfileImage = base64Image;
  //       this.loaderService.hide();
  //     } catch {}
  //   }
  // }
  // private convertFileToBase64(file: File): Promise<string> {
  //   return new Promise((resolve, reject) => {
  //     const reader = new FileReader();
  //     reader.onload = () => resolve(reader.result as string);
  //     reader.onerror = (error) => reject(error);
  //     reader.readAsDataURL(file);
  //   });
  // }


  uploadProfileImage: string = '';
  async onFileSelected(event: Event) {
    const file = (event.target as HTMLInputElement)?.files?.[0];

    if (file) {
      try {
        this.loaderService.show();

        const base64Image = await this.convertFileToBase64(file);

        const payload: any = {
          base64Image: base64Image,
        };

        this.uploadProfileImage = base64Image;

        this.loaderService.hide();
      } catch (error) {
        this.loaderService.hide();
        console.error(error);
      }
    }
  }


  private convertFileToBase64(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();

      reader.onload = (e: any) => {
        const img = new Image();

        img.onload = () => {
          const canvas = document.createElement('canvas');
          const ctx = canvas.getContext('2d');

          canvas.width = img.width;
          canvas.height = img.height;

          ctx?.drawImage(img, 0, 0);

          const compressedBase64 = canvas.toDataURL('image/jpeg', 0.6);

          // LOGS HERE
          console.log(
            'Original Size:',
            (file.size / 1024).toFixed(2),
            'KB'
          );

          console.log(
            'Compressed Size:',
            ((compressedBase64.length * 3) / 4 / 1024).toFixed(2),
            'KB'
          );

          resolve(compressedBase64);
        };

        img.onerror = reject;
        img.src = e.target.result;
      };

      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }
  clearSelection() {
    this.uploadProfileImage = '';
  }
  hideWalletModal() {
    this.showModal = false;
    this.handleError.showModalSubject.next(false);
    // this.isShowManualEntry = false;
    this.uploadProfileImage = '';
    this.selectedAccount = '';
    this.selectedAccounttitle = '';
    this.newBalance = 0;
    this.cashAppPayInitialized = false;
    this.promoApplied = false;
    this.promoCode = '';
    try {
      if (this.cashAppPay && typeof this.cashAppPay.destroy === 'function')
        this.cashAppPay.destroy();
    } catch (e) {
      /* ignore */
    }
  }

  accountTypeDropdownOpen = false;
  sourceAccount: string = '';
  isAccountTypeSelected: boolean = false;

  selectAccountType(name: string, event: Event) {
    event.stopPropagation();
    this.sourceAccount = name;
    this.accountTypeDropdownOpen = false;
    this.onAccountTypeChange({ target: { value: name } } as any);
  }

  onAccountTypeChange(event: Event) {
    this.isAccountTypeSelected = true;
    this.sourceAccount = (event.target as HTMLSelectElement).value;
  }
  accountTypeData: any = [
    {
      id: 1,
      name: 'CashApp',
    },
    {
      id: 2,
      name: 'Chime',
    },
    {
      id: 3,
      name: 'Zelle',
    },
    // {
    //   id: 4,
    //   name: 'Transic (payment link)',
    // },
  ];

  amouttowithdraw: number = 0;
  accountInfo: string = '';

  // Authorize.Net Payment Integration Start
  payCard() {
    this.loaderService.show();
    if (this.paymentForm.invalid) {
      this.paymentForm.markAllAsTouched();
      this.loaderService.hide();
      return;
    }

    // 1. Card account ki details nikalen
    const cardDetails = this.AccountType.find((account: any) => account.name === 'Card');
    const amount = Number(this.paymentForm.value.amount) || 0;

    if (cardDetails) {
      const min = cardDetails.MinDepositLimit;
      const max = cardDetails.MaxDepositLimit;

      // 2. Min limit check
      if (amount < min) {
        this.toastr.warning(`Error: Min Deposit for Card is ${min}`, 'Invalid Amount');
        this.loaderService.hide();
        return;
      }

      // 3. Max limit check
      if (max > 0 && amount > max) {
        this.toastr.warning(`Error: Max Deposit for Card is ${max}`, 'Invalid Amount');
        this.loaderService.hide();
        return;
      }
    }


    const apiurl = `CashAppPayment/GetAuthorizeAccountInfo?Amount=${this.paymentForm.value.amount}&Source=AuthorizeNet`;
    this.apiCallService.GetCallWithToken(apiurl).subscribe({
      next: (response) => {
        if (response && response.responseCode === 200) {
          this.loaderService.hide();
          this.pay(
            response.data.clientKey,
            response.data.apiLoginID,
            response.data.id
          );
        } else {
          this.handleError.handleResponseError(response);
          this.loaderService.hide();
        }
      },
      error: (error) => {
        this.handleError.handleHttpError(error);
        this.loaderService.hide();
      },
    });
  }
  async pay(clientKey?: string, apiLoginID?: string, accountid?: number) {
    this.loaderService.show();
    // if (this.paymentForm.invalid) {
    //   this.paymentForm.markAllAsTouched();
    //   this.loaderService.hide();
    //   return;
    // }

    try {
      const formValue = this.paymentForm.value;
      const cardData = {
        cardNumber: formValue.cardNumber.toString(),
        month: formValue.month.toString(),
        year: formValue.year.toString().slice(-2),
        cardCode: formValue.cvv.toString(),
      };
      // These come from Authorize.Net merchant account (client key + login ID)
      // const authData = {
      //   clientKey: '8CRkkTs9N2M69SY6p6XMen7mk5xKP4khDmVwu2jTun93F3rK7VTqyq3kGZybTBC9',
      //   apiLoginID: '2aUJ4fF7U'
      // };
      // Form se naye fields extract karein
      const billingData = {
        firstName: formValue.firstName || '',
        lastName: formValue.lastName || '',
        address: formValue.address || '',
        city: formValue.city || '',
        state: formValue.state || '',
        country: formValue.country || 'US',
        phoneNumber: formValue.phoneNumber || '',
        email: formValue.email || '',
        zipCode: formValue.zipCode?.toString() || ''
      };

      const authData = {
        clientKey: clientKey,
        apiLoginID: apiLoginID,
      };

      const opaqueData = await this.getPaymentNonce(
        cardData,
        authData,
        accountid,
        billingData
      );
      // console.log('Opaque Data Genrated:', opaqueData);
    } catch (err) {
      console.error('Error generating token:', err);
      this.loaderService.hide();
    }
  }

  opaquePayload: any;
  getPaymentNonce(cardData: any, authData: any, accountid: any, billingData: any): Promise<any> {
    return new Promise((resolve, reject) => {
      if (!(window as any).Accept) {
        console.error('Authorize.Net Accept.js library not loaded.');
        this.loaderService.hide();
        return;
      }
      // Accept.js ke standard format me billingData pass kiya
      const acceptBillingData = {
        firstName: billingData.firstName,
        lastName: billingData.lastName,
        address: billingData.address,
        city: billingData.city,
        state: billingData.state,
        zip: billingData.zipCode, // Accept.js expects 'zip' keyword internally
        country: billingData.country
      };

      (window as any).Accept.dispatchData(
        {
          authData,
          cardData,
          billingData: acceptBillingData
        },
        (response: any) => {
          if (response.messages.resultCode === 'Error') {
            reject(response.messages.message[0].text);
            this.loaderService.hide();
          } else {
            resolve(response.opaqueData);
            // this.opaquePayload = { opaqueData: response.opaqueData };
            this.opaquePayload = {
              customerId: localStorage.getItem('customerId'),
              amount: this.paymentForm.value.amount,
              source: 'AuthorizeNet',
              accountId: accountid,
              opaqueData: {
                dataDescriptor: response.opaqueData.dataDescriptor,
                dataValue: response.opaqueData.dataValue,
              },
              billingDetails: {
                firstName: billingData.firstName,
                lastName: billingData.lastName,
                address: billingData.address,
                city: billingData.city,
                state: billingData.state,
                country: billingData.country,
                phoneNumber: billingData.phoneNumber,
                email: billingData.email,
                zipCode: billingData.zipCode
              }
            };

            // console.log('Payment nonce (opaqueData):', this.opaquePayload);
            this.sendDatatoApi();
          }
        }
      );
    });
  }

  sendDatatoApi() {
    this.apiCallService
      .PostCallWithToken(
        this.opaquePayload,
        'CashAppPayment/AuthorizeCardPaymentProcessor'
      )
      .subscribe({
        next: (response) => {
          if (response && response.responseCode === 200) {
            this.toastr.success(response.responseMessage, 'Success');
            this.paymentForm.reset();
            this.loaderService.hide();
          } else {
            this.handleError.handleResponseError(response);
            this.loaderService.hide();
          }
        },
        error: (error) => {
          this.handleError.handleHttpError(error);
          this.loaderService.hide();
        },
      });
  }
  // Authorize.Net Payment Integration End

  // Stripe Cash App Payment Integration Start
  getCustomerId(): string | null {
    return localStorage.getItem('customerId');
  }
  paycashApp() {
    this.loaderService.show();

    if (this.cashappForm.invalid) {
      this.cashappForm.markAllAsTouched();
      this.loaderService.hide();
      return;
    }
    // Open a new blank tab immediately to prevent browser pop-up blockers
    const newTab = window.open('', '_blank');
    // const amount = this.cashappForm.get('amount')?.value;
    const amount = this.cashappForm.get('amount')?.value * 100;
    const customerId = this.getCustomerId();
    const promoCode = this.promoCode?.trim() || '';
    const posturl = `PaymentIntent/CreatePaymentIntent?amount=${amount}&CustomerId=${customerId}&Source=stripe,cashapp&promocode=${encodeURIComponent(promoCode)}`;

    this.apiCallService.PostCallWithToken(null, posturl).subscribe({
      next: (response) => {
        if (response && response.responseCode === 200) {
          this.toastr.success(response.responseMessage, 'Success');
          if (newTab) {
            newTab.location.href = response.data.mobile_auth_url; // Redirect the blank tab
          } else {
            window.open(response.data.mobile_auth_url, '_blank'); // Fallback in case tab is blocked
          }
        } else {
          this.handleError.handleResponseError(response);
          if (newTab) newTab.close(); // Close the tab if API fails
        }
        this.loaderService.hide();
        this.hideWalletModal();
      },
      error: (error) => {
        this.handleError.handleHttpError(error);
        if (newTab) newTab.close(); // Close the tab on error
        this.loaderService.hide();
        this.hideWalletModal();
      },
    });
  }
  // Stripe cash app integration end

  // KYC for NotSubmited Popup Texts

  popupTitle = '';
  popupMessage = '';
  popupButtonText = '';
  popupRedirect: string | null = null;

  Ntitlekyc: string = 'KYC Required';
  Nmessagekyc: string = 'Please complete KYC Form for Payments.';
  Nbuttontextkyc: string = 'KYC Form';
  NredirecttoKYCform: string = '/dashboard/KYCform';
  // KYC for pending Popup Texts
  ptitlekyc: string = 'KYC Verification';
  pmessagekyc: string =
    'Your verification is currently in process. Please wait while we complete the review.';
  pbuttontextkyc: string = 'Got it';

  // toogles payment buttons
  showSquare: boolean = false;
  togglePayment(
    name: string,
    active?: boolean,
    kycCompleted?: boolean,
    event?: Event
  ) {
    if (kycCompleted === true) {
      const kyc = localStorage.getItem('KYC');
      if (kyc === 'Pending') {
        this.popupTitle = this.ptitlekyc;
        this.popupMessage = this.pmessagekyc;
        this.popupButtonText = this.pbuttontextkyc;
        this.popupRedirect = null;
        this.showKycPopup = true;

        return;
      } else if (kyc === 'Not Submitted') {
        this.popupTitle = this.Ntitlekyc;
        this.popupMessage = this.Nmessagekyc;
        this.popupButtonText = this.Nbuttontextkyc;
        this.popupRedirect = this.NredirecttoKYCform;
        this.showKycPopup = true;

        return;
      }
    }
    if (active === false) {
      return;
    } else {
      this.qrCodeImage = '';
      this.selectedAccountType = name;
      if (event) {
        event.preventDefault();
      }
      if (name == 'Card') {
        this.showcardForm();
      }
      else if (name == 'CashApp1') {
        this.showcashAppForm();
        this.cashAppPayInitialized = false;
        try {
          if (this.cashAppPay && typeof this.cashAppPay.destroy === 'function')
            this.cashAppPay.destroy();
        } catch (e) {
          /* ignore */
        }
      }
      else if (name == 'Chime') {
        this.showChimeZelleForm();
        this.selectedAccount = 'Chime';
        // this.accountsTitle = this.ChimeAccounts;
        this.loadDropDownValues();
      }
      else if (name == 'Zelle') {
        this.showChimeZelleForm();
        this.selectedAccount = 'Zelle';
        // this.accountsTitle = this.ZelleAccounts;
        this.loadDropDownValues();
      }
      else if (name == 'Paypal') {
        if (this.automaticMethodFlags.IsUsingPaypal) {
          // Automatic TapTapUp flow - same as the new TapTapUpCard/LightningCashApp buttons.
          this.newBalance = 0;
          this.email = '';
          this.showChimeZelle = false;
          this.showcashApp = false;
          this.showcard = false;
          this.selectedAccount = 'Paypal';
        } else {
          // Pre-existing request-base/manual flow, unchanged.
          this.showChimeZelleForm();
          this.selectedAccount = 'Paypal';
          this.loadDropDownValues();
        }
      }
      else if (name == 'Venmo') {
        this.showChimeZelleForm();
        this.selectedAccount = 'Venmo';
        this.loadDropDownValues();
      }
      else if (name == 'GooglePay') {
        // this.showChimeZelleForm();
        this.newBalance = 0;
        this.email = ''
        this.showChimeZelle = false;
        this.showcashApp = false;
        this.showcard = false
        this.selectedAccount = 'GooglePay';
        this.loadDropDownValues();
      }
      else if (name == 'ApplePay') {
        // this.showChimeZelleForm();
        this.newBalance = 0;
        this.email = ''
        this.showChimeZelle = false;
        this.showcashApp = false;
        this.showcard = false;
        this.selectedAccount = 'ApplePay';
        this.loadDropDownValues();
      }
      else if (name == 'Card2') {
        this.newBalance = 0;
        this.email = '';
        if (this.automaticMethodFlags.IsUsingCashtapp) {
          // Automatic TapTapUp flow (source 'cashtap,card'), same as TapTapUpCard.
          this.showChimeZelle = false;
          this.showcashApp = false;
          this.showcard = false;
          this.selectedAccount = 'Card2';
        } else {
          // Pre-existing request-base/manual flow, unchanged.
          this.showChimeZelleForm();
          // this.showChimeZelle=false;
          // this.showcashApp=false;
          // this.showcard=false
          this.selectedAccount = 'Card2';
          this.loadDropDownValues();
        }
      }
      else if (name == 'CashApp2') {
        // this.showChimeZelleForm();
        this.newBalance = 0;
        this.email = ''
        this.showChimeZelle = false;
        this.showcashApp = false;
        this.showcard = false
        this.selectedAccount = 'CashApp2';
        this.loadDropDownValues();
      }
      else if (name == 'TapTapUpCard' || name == 'TapTapPaypal' || name == 'LightningCashApp') {
        // New TapTapUp automatic methods (card, paypal, cashtapp) - no manual account-title
        // picker/receipt-upload needed, same as CashApp2/GooglePay/ApplePay above.
        this.newBalance = 0;
        this.email = '';
        this.showChimeZelle = false;
        this.showcashApp = false;
        this.showcard = false;
        this.selectedAccount = name;
      }
      else {
        return;
      }
    }
  }

  showcard: boolean = false;
  showcardForm() {
    this.showSquare = true;
    this.showcard = true;
    this.showcashApp = false;
    this.showChimeZelle = false;
    this.stripeCardUi = false;
    this.StripeCardAccountID = '';
    this.StripeCardPublishKey = '';
    this.StripeCardSecret = '';
    this.tryInitializeSquareCard();
  }
  showcashApp: boolean = false;
  showcashAppForm() {
    this.showcashApp = true;
    this.showcard = false;
    this.showChimeZelle = false;
  }
  showChimeZelle: boolean = false;
  showChimeZelleForm() {
    this.newBalance = 0;
    this.email = ''
    this.selectedAccounttitle = '';
    this.showChimeZelle = true;
    this.showcashApp = false;
    this.showcard = false;
  }

  loadDropDownValues() {
    this.accountsTitle = [];
    const paylaod = {
      paymentName: this.selectedAccountType,
    };
    this.loaderService.show();
    this.apiCallService
      .PostCallWithToken(paylaod, 'PaymentMethod/GetManuallPaymentsAccountInfo')
      .subscribe(
        (res) => {
          if (res && res.responseCode == 200) {
            this.loaderService.hide();
            if (this.selectedAccountType == 'Paypal') {
              this.accountsTitle = res.data.map((acc: any) => ({
                id: acc.id,
                Value: acc.Value,
                Email: acc.Email,
                AccountTitle: acc.AccTitle,
                Link: acc.Link,
                Bonus: acc.Bonus,
                ImageUrl: acc.ImageUrl,
              }));
            } else {
              this.accountsTitle = res.data;
            }
          } else {
            this.handleError.handleResponseError(res);
          }
          this.loaderService.hide();
        },
        (error) => {
          this.handleError.handleHttpError(error);
          this.loaderService.hide();
        }
      );
  }

  isCopied = signal(false);
  CopyToClipBoard(text: string) {
    if (text != '') {
      navigator.clipboard.writeText(text);
      this.isCopied.set(true);
      setTimeout(() => {
        this.isCopied.set(false);
      }, 2000);
    }
  }

  RedirectToLink(link: string) {
    window.open(link, '_blank');
  }



  // Post call to Square Payment API

  //   {
  //   "customerId": 0,
  //   "amount": 0,
  //   "source": "string",
  //   "accountId": 0,
  //   "cardSourceId": "string"
  // }

  // Whop payment integration start

  whopPayment(token: string) {
    this.squareForm.markAllAsTouched();
    if (this.squareForm.invalid) {
      this.loaderService.hide();
      return;
    }
    this.loaderService.show();
    const payload = {
      payment: this.squareForm.value.amount?.toString(),
      source: token,
    };
    this.apiCallService
      .PostCallWithToken(payload, 'whop/webhook/CreateWhopPayment')
      .subscribe({
        next: (response) => {
          if (response && response.responseCode === 200) {
            const newTab = window.open('', '_blank');
            this.toastr.success(response.responseMessage, 'Success');
            this.squareForm.reset();
            this.loaderService.hide();
            if (newTab) {
              newTab.location.href = response.data?.purchaseURL; // Redirect the blank tab
            } else {
              window.open(response.data?.purchaseURL, '_blank'); // Fallback in case tab is blocked
            }
            this.hideWalletModal();
          } else {
            this.handleError.handleResponseError(response);
            this.loaderService.hide();
            this.hideWalletModal();
          }
        },
        error: (error) => {
          this.handleError.handleHttpError(error);
          this.loaderService.hide();
          this.hideWalletModal();
        },
      });
  }

  // whop payment integration end


  // Stripe Card Payment Integration Start
  stripeCardUi: boolean = false;
  StripeCardAccountID: any
  StripeCardPublishKey: any
  StripeCardSecret: any
  StripeCardPaymentIntentId: any

  createStripeCardPayment() {

    this.squareForm.markAllAsTouched();
    if (this.squareForm.invalid) {
      return;
    }
    this.isProcessingPayment = true;
    const formValue = this.squareForm.value;
    const payload = {
      customerId: localStorage.getItem('customerId'),
      amount: formValue.amount,
      source: 'stripe,card',
      accountId: 0,
      cardSourceId: '',
      email: formValue.email,
      addressLine1: formValue.addressLine1,
      addressLine2: formValue.addressLine2,
      city: formValue.city,
      zip: Number(formValue.zip),
      state: formValue.state,
      postalCode: formValue.postalCode,
      country: formValue.country,
      billerName: formValue.billerName,
      promocode: this.promoCode?.trim() || '',
    }
    this.apiCallService
      .PostCallWithToken(
        payload,
        'PaymentIntent/CreateStripeCardPayment'
      )
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (response) => {
          if (response && response.responseCode === 200) {
            this.toastr.success(response.responseMessage, 'Success');
            // this.paymentForm.reset();
            this.StripeCardAccountID = response?.data?.accountid;
            this.StripeCardPublishKey = response?.data?.publishKey;
            this.StripeCardSecret = response?.data?.clientSecret;
            this.StripeCardPaymentIntentId = response?.data?.paymentIntentId;
            this.stripeCardUi = true;
            this.loadCardUiStripe();
            this.isProcessingPayment = false;
          } else {
            this.handleError.handleResponseError(response);
            this.isProcessingPayment = false;
          }
        },
        error: (error) => {
          this.handleError.handleHttpError(error);
          this.isProcessingPayment = false;
        },
      });
  }

  async loadCardUiStripe() {
    this.stripe = await loadStripe(this.StripeCardPublishKey);
    // Check if stripe initialized successfully
    if (this.stripe) {
      this.elements = this.stripe.elements();
      // Create and mount the card
      this.card = this.elements.create('card');
      this.card.mount('#card-element');
      this.loaderService.hide();
    } else {
      console.error('Stripe failed to load');
      this.loaderService.hide();
    }
  }


  async stripeCardAuthenticate() {
    this.loaderService.show();
    const clientSecret = this.StripeCardSecret.toString();

    const result = await this.stripe!.confirmCardPayment(clientSecret, {
      payment_method: {
        card: this.card
      }
    });

    if (result.error) {
      this.toastr.warning(result.error.message, 'Warning');
      this.loaderService.hide();
    } else if (result.paymentIntent && result.paymentIntent.status === 'succeeded') {
      // alert("Payment Successful!");
      this.verifyStripeCardPayment();
      this.loaderService.hide();
    }
  }

  verifyStripeCardPayment() {
    this.loaderService.show();
    this.apiCallService
      .PostCallWithToken(null, `PaymentIntent/VerifyStripeCardPayment?accountid=${this.StripeCardAccountID}&intentid=${this.StripeCardPaymentIntentId}`).subscribe({
        next: (response) => {
          if (response && response.responseCode === 200) {
            this.toastr.success(response.responseMessage, 'Success');
            this.showcardForm();
            this.hideWalletModal();
            this.loaderService.hide();
          } else {
            this.handleError.handleResponseError(response);
            this.loaderService.hide();
          }
        },
        error: (error) => {
          this.handleError.handleHttpError(error);
          this.loaderService.hide();
        },
      });

  }

  // Stripe Card Payment Integration End

  showQrPopup = false;

  openQrPopup(): void {
    this.showQrPopup = true;
  }

  closeQrPopup(): void {
    this.showQrPopup = false;
  }


  // Google and Apple pay and casapp link pay
  getPaymentLink(): string {
    if (this.newBalance >= 10) {
      return 'https://taptapup.com/cashme/bill-mate-ultra/';
    } else if (this.newBalance >= 5 && this.newBalance <= 9) {
      return 'https://taptapup.com/cashme/bill-mate-777';
    }
    return '';
  }

  amountOptions: number[] = [9.99, 14.99, 17.99, 19.99, 24.99, 29.99, 30.99, 39.99, 49.99, 59.99, 99.99]
  // .map(amt => Math.floor(amt));

  AddAppleGooglePayPayload() {
    return {
      customerId: this.getCustomerID(),
      balance: this.newBalance || 0,
      email: this.email || '',
      type: 'Credit',
      status: 'Pending',
      source: this.selectedAccount || '',
      accountTitle: '',
      imageUrl: this.uploadProfileImage || '',
      accountInfo: '',
    };
  }



  AddAppleGoogleCashApp2Pay() {
    const payload = this.AddAppleGooglePayPayload();
    //  if (!payload.balance || payload.balance < 5 || payload.balance > 300) {
    //   this.toastr.info('Amount must be within 5 to 300', 'Invalid Amount');
    //     return;
    // }
    // 1. Find the selected account details from the AccountType list
    const selectedAccountDetails = this.AccountType.find(
      (account: any) => account.name === this.selectedAccount
    );

    if (selectedAccountDetails) {
      const amount = this.newBalance || 0;
      const min = selectedAccountDetails.MinDepositLimit;
      const max = selectedAccountDetails.MaxDepositLimit;

      // 2. Perform the limit checks
      if (amount < min) {
        this.toastr.warning(`Error: Min Deposit for ${this.selectedAccount} is ${min}`, 'Invalid Amount');
        this.loaderService.hide();
        return
      }

      if (max > 0 && amount > max) {
        this.toastr.warning(`Error: Max Deposit for ${this.selectedAccount} is ${max}`, 'Invalid Amount');
        this.loaderService.hide();
        return
      }
    }

    if (payload.source === 'CashApp2') {
      payload.source = 'TapTap,CashApp';
    }
    if (payload.source === 'Card2') {
      payload.source = 'CashTap';
    }

    if (
      payload.imageUrl != '' &&
      payload.source != '' &&
      payload.email != ''
    ) {
      this.loaderService.show();
      this.apiCallService
        .PostCallWithToken(payload, 'Wallet/CreateWalletPaymentRequest')
        .subscribe({
          next: (response) => {
            if (response && response.responseCode === 200) {
              this.toastr.success(response.responseMessage, 'Success');
              this.getWalletBalance();
              this.loaderService.hide();
              this.hideWalletModal();
            } else {
              this.handleError.handleResponseError(response);
              // this.loaderService.hide();
              this.hideWalletModal();
            }
          },
          error: (error) => {
            this.handleError.handleHttpError(error);
            // this.loaderService.hide();
            this.hideWalletModal();
          },
        });
    } else {
      this.toastr.info(
        'Please Enter Amount, Upload image and Add Email',
        'Validation'
      );
    }
  }

  // Tap Tap Cash App auto methord
  // ShowCashapp2:boolean= false;
  // createTapTapPaylaod(){
  // const localEmail = localStorage.getItem('email') || '';
  // const localCustomerId = parseInt(localStorage.getItem('customerId') || '0', 10);
  // return {
  //   amount:  this.newBalance = 0,
  //   source: "",
  //   paymentProvider: "",
  //   email: localEmail,
  //   customerId: localCustomerId
  // };
  // }
  createTapTapPayload() {
    const localEmail = localStorage.getItem('email') || '';
    const localCustomerId = localStorage.getItem('customerId') || '';

    // Logic for Source
    // This function only runs from AddTapTapCashApp(), which is only reachable for Paypal/Card2
    // when their automaticMethodFlags are already true - so the mapping below is unconditional.
    const NEW_METHOD_SOURCES: Record<string, string> = {
      TapTapUpCard: 'taptapup,card',
      LightningCashApp: 'lightining cashtap,cashapp',
      Paypal: 'taptap,paypal',
      Card2: 'cashtap,card',
    };
    const source = this.selectedAccountType === 'CashApp2'
      ? 'TapTap,CashApp'
      : NEW_METHOD_SOURCES[this.selectedAccountType] ?? this.selectedAccountType;

    // Logic for Payment Provider
    let paymentProvider = "";
    const typeLower = this.selectedAccountType?.toLowerCase();

    if (typeLower === 'googlepay' || typeLower === 'applepay') {
      paymentProvider = typeLower;
    }

    return {
      amount: this.newBalance,
      source: source,
      paymentProvider: paymentProvider,
      email: localEmail,
      customerId: localCustomerId,
      promocode: this.promoCode?.trim() || ''
    };
  }

  // Automatic-mode amount limits for the 4 TapTapUp tiles - NOT the selected AccountType row's
  // MinDepositLimit/MaxDepositLimit, which belong to the manual/request-base flow (Paypal/Card2
  // share one AccountType row across both modes, carrying only the manual-flow's limits).
  private getTapTapAmountLimits(): { min: number; max: number } {
    switch (this.selectedAccountType) {
      case 'Paypal':
        return { min: Math.min(...this.paypalAmounts), max: Math.max(...this.paypalAmounts) };
      case 'TapTapUpCard':
      case 'Card2':
        return { min: Math.min(...this.cardAmounts), max: Math.max(...this.cardAmounts) };
      case 'LightningCashApp':
        return { min: this.lightningCashAppMin, max: this.lightningCashAppMax };
      default:
        // Shouldn't happen - AddTapTapCashApp() is only reachable for the 4 tiles above.
        return { min: 0, max: 0 };
    }
  }

  AddTapTapCashApp() {
    this.loaderService.show();
    const amount = this.newBalance || 0;
    const { min, max } = this.getTapTapAmountLimits();

    if (amount < min) {
      this.toastr.warning(`Error: Min Deposit for ${this.selectedAccount} is ${min}`, 'Invalid Amount');
      this.loaderService.hide();
      return
    }

    if (max > 0 && amount > max) {
      this.toastr.warning(`Error: Max Deposit for ${this.selectedAccount} is ${max}`, 'Invalid Amount');
      this.loaderService.hide();
      return
    }
    const payload = this.createTapTapPayload();
    // Open a new blank tab immediately to prevent browser pop-up blockers
    const newTab = window.open('', '_blank');
    this.apiCallService.PostCallWithToken(payload, 'TapTapup/CreateTapTapPayment').subscribe({
      next: (response) => {
        if (response && response.responseCode === 200) {
          this.toastr.success(response.responseMessage, 'Success');
          if (newTab) {
            newTab.location.href = response.data.redirect_url; // Redirect the blank tab
          } else {
            window.open(response.data.redirect_url, '_blank'); // Fallback in case tab is blocked
          }
        } else {
          this.handleError.handleResponseError(response);
          if (newTab) newTab.close(); // Close the tab if API fails
        }
        this.loaderService.hide();
      },
      error: (error) => {
        this.handleError.handleHttpError(error);
        if (newTab) newTab.close(); // Close the tab on error
        this.loaderService.hide();
      },
    });
  }


  // Fallback amounts, used until PaymentValues/GetPaymentValueByMethodName returns
  // something usable (API not deployed yet, no rows for that name, or a 0/empty result).
  cashAppAmounts: number[] = [
   5,10, 15, 18, 20, 25, 30, 31, 40, 50, 60, 100, 125, 130, 150, 200, 300, 400, 500
  ];

  // Apple Pay and Google Pay share the same amount list.
  googleApplePayAmounts: number[] = [
    5, 10, 15, 18, 20, 25, 30, 31, 40, 50, 60, 100, 125, 130, 150, 200, 300, 400, 500
  ];

  // TapTapUp card/paypal fallbacks - mirrors InfaStructure/Services/TapTapUpServices/TapTapUpServices.cs
  // CardAmounts/PaypalAmounts until PaymentValues/GetPaymentValueByMethodName has rows for them.
  cardAmounts: number[] = [
    5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 20, 22, 25, 30, 31, 35, 40, 42, 50, 55, 60, 70, 80, 100
  ];
  paypalAmounts: number[] = [
    2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 20, 22, 25, 30, 31, 35, 40, 42, 50, 55, 60, 70, 80, 100
  ];
  // Lightning CashTap/CashApp takes any whole dollar amount in this range instead of a fixed list.
  // Hardcoded fallback, used until PaymentValues/GetPaymentValueByMethodName returns something
  // usable for LIGHTNING_CASHAPP_PAYMENT_METHOD_NAME.
  lightningCashAppMin = 1;
  lightningCashAppMax = 10000;

  // PaymentMethodName values to look up in the PaymentValues table. Update these if the
  // rows are added under different names.
  private readonly CASH_APP_PAYMENT_METHOD_NAME = 'CashApp';
  private readonly GOOGLE_APPLE_PAY_PAYMENT_METHOD_NAME = 'GooglePay';
  private readonly CARD_PAYMENT_METHOD_NAME = 'Card';
  private readonly PAYPAL_PAYMENT_METHOD_NAME = 'Paypal';
  private readonly LIGHTNING_CASHAPP_PAYMENT_METHOD_NAME = 'LightningCashApp';

  // Pulls cashAppAmounts / googleApplePayAmounts / cardAmounts / paypalAmounts /
  // lightningCashAppMin+Max from the backend, falling back to the hardcoded defaults above
  // whenever the API isn't reachable yet or returns nothing usable.
  private loadDynamicPaymentAmounts() {
    this.fetchPaymentAmounts(this.CASH_APP_PAYMENT_METHOD_NAME, (amounts) => {
      this.cashAppAmounts = amounts;
    });
    this.fetchPaymentAmounts(this.GOOGLE_APPLE_PAY_PAYMENT_METHOD_NAME, (amounts) => {
      this.googleApplePayAmounts = amounts;
    });
    this.fetchPaymentAmounts(this.CARD_PAYMENT_METHOD_NAME, (amounts) => {
      this.cardAmounts = amounts;
    });
    this.fetchPaymentAmounts(this.PAYPAL_PAYMENT_METHOD_NAME, (amounts) => {
      this.paypalAmounts = amounts;
    });
    // Lightning CashApp stores a range, not a fixed list - PaymentValues rows for this name are
    // treated as [min, max] bounds (lowest and highest seeded value) rather than selectable chips.
    this.fetchPaymentAmounts(this.LIGHTNING_CASHAPP_PAYMENT_METHOD_NAME, (amounts) => {
      this.lightningCashAppMin = Math.min(...amounts);
      this.lightningCashAppMax = Math.max(...amounts);
    });
  }

  private fetchPaymentAmounts(
    paymentMethodName: string,
    applyAmounts: (amounts: number[]) => void,
  ) {
    this.apiCallService
      .GetCallWithToken(
        `PaymentValues/GetPaymentValueByMethodName?paymentMethodName=${encodeURIComponent(paymentMethodName)}`,
      )
      .subscribe({
        next: (response: any) => {
          const rows = response?.responseCode === 200 ? response.data : [];
          const amounts = (Array.isArray(rows) ? rows : [])
            .map((row: any) => Number(row?.values ?? row?.Values))
            .filter((amount: number) => !isNaN(amount) && amount > 0);

          // Empty / all-zero / not-found result -> keep the hardcoded defaults.
          if (amounts.length) {
            applyAmounts(amounts);
          }
        },
        // API not deployed yet or errored -> keep the hardcoded defaults.
        error: () => {},
      });
  }
}
