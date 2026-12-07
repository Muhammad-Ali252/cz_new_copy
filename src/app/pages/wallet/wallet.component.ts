import {
  Component,
  OnInit,
  ElementRef,
  ViewChild,
  AfterViewInit,
  ChangeDetectorRef,
  HostListener,
  OnDestroy,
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

import {
  faCircleInfo,
  faEye,
  faEyeSlash,
  faSurprise,
  faSackDollar,
  faEdit,
  faTrash,
  faCheck,
  faChevronRight,
} from '@fortawesome/free-solid-svg-icons';
import { ErrorhandlingService } from '../../Services/error-handling.service';
import { AuthorizeNetService } from '../../Services/authorize-net.service';
import { paymentTypes } from '../../constants/PaymentTypes';
import Swal from 'sweetalert2';
import { WithdrawTagComponent } from './withdraw-tag/withdraw-tag.component';

@Component({
  selector: 'app-wallet',
  standalone: true,
  imports: [
    FormsModule,
    CommonModule,
    ReactiveFormsModule,
    LoaderComponent,
    FontAwesomeModule,
    LocalTimePipe,
    WithdrawTagComponent,
  ],
  templateUrl: './wallet.component.html',
  styleUrl: './wallet.component.scss',
})
export class WalletComponent implements OnInit, AfterViewInit, OnDestroy {
  infoIcon = faCircleInfo;
  surpriseIcon = faSurprise;
  sackDollarIcon = faSackDollar;
  faCheck = faCheck;
  faChevronRight = faChevronRight;

  faEdit = faEdit;
  faTrash = faTrash;

  withdrawStep: 'methods' | 'form' = 'methods';
  selectedWithdrawMethod: any = null;
  withdrawLimit = 100;
  minWithdraw = 30;
  quickWithdrawAmounts = [30, 50, 100, 200];
  showDateFilter: boolean = false;
  startDate: string | null = null;
  endDate: string | null = null;

  paymentForm: FormGroup;
  cashappForm: FormGroup;

  constructor(
    private apiCallService: ApiCallService,
    private loaderService: LoaderService,
    private toastr: ToastrService,
    private handleError: ErrorhandlingService,
    private GameService: GameService,
    private utilsService: UtilsService,
    private cdr: ChangeDetectorRef,
    private authorizeService: AuthorizeNetService,
    private fb: FormBuilder,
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
          // Amount is now dynamic with a default value
          Validators.required,
          Validators.min(1),
        ],
      ],
    });

    this.cashappForm = this.fb.group({
      amount: ['', [Validators.required, Validators.min(1)]],
    });
  }

  private destroy$ = new Subject<void>();
  ngAfterViewInit() {
    this.cdr.detectChanges();
  }
  ngOnDestroy() {
    this.destroy$.next();
    this.destroy$.complete();
  }
  @ViewChild('transactionTable', { static: false })
  transactionTable!: ElementRef;

  // Add property to track current search term
  currentSearchTerm: string = '';

  onScroll(): void {
    // console.log('scrolling');
    const element = this.transactionTable.nativeElement;
    if (element.offsetHeight + element.scrollTop + 1 >= element.scrollHeight) {
      this.currentPage++;
      // console.log('Scrolled to the bottom');
      this.getWalletBalance(this.currentPage, this.currentSearchTerm);
    }
  }

  onMobileScroll(event: any) {
    const element = event.target;
    if (element.scrollHeight - element.scrollTop === element.clientHeight) {
      //  alert('scrolled to the bottom');
      this.currentPage++;
      // console.log('Scrolled to the bottom');
      this.getWalletBalance(this.currentPage, this.currentSearchTerm);
    }
  }

  onScrollTop(): void {
    // console.log('Scrolled to the top');
  }

  onScrollBottom(): void {
    // console.log('Scrolled to the bottom');
  }

  dropdownOpen = false;
  selectedFilter = 'All';

  requestTypeDropdownOpen = false;
  selectedRequestType = 'All';
  requestTypeOptions = ['All', 'Balance', 'Bonus'];

  selectFilter(filter: string, event: Event) {
    event.preventDefault();
    this.selectedFilter = filter;
    this.dropdownOpen = false;
  }

  selectRequestType(type: string, event: Event) {
    event.preventDefault();
    this.selectedRequestType = type;
    this.requestTypeDropdownOpen = false;
    this.performSearch();
  }

  public totalBalance = 0;
  public totalBonusBalance = 0;

  // Move bonus balance to main wallet
  showMoveToWalletModal = false;
  showMoveToWalletConfirmModal = false;
  isMovingBonusBalance = false;

  // Customer level based withdraw limit / reset
  customerWithdrawLimit: number | null = null;
  thirtyPercentLimit: number | null = null;
  redeemPercentageOnBonusWallet: number = 0;
  showResetLimitModal: boolean = false;
  resetFeePercentage: number = 0;
  alreadyResetTime: number = 0;
  maxResetCount: number = 0;
  isResetLimitReached: boolean = false;

  get privateValue(): number {
    return this.totalBalance;
  }
  transactions: any[] = [];
  Debittransactions: any[] = [];
  selectedTab: string = 'current';
  searchControl: string = '';
  showModal = false;
  showwithdrawModal = false;
  newBalance = 0;

  showicon = faEye;
  hideicon = faEyeSlash;

  toggleData(bar: string) {
    this.selectedTab = bar;
  }
  WalletPayload(searchText: string) {
    return {
      customerId: localStorage.getItem('customerId'),
      pageNumber: this.currentPage,
      pageSize: 10,
      searchText:
        this.currentSearchTerm != ''
          ? this.currentSearchTerm
          : searchText || '',
      startDate: this.startDate || '',
      endDate: this.endDate || '',
    };
  }
  getWalletBalance(pageNumber: number = 1, searchText: string = '') {
    this.loaderService.show();
    const CustomerID = localStorage.getItem('customerId');
    // let payload = `Wallet/GetWalletBalance?CustomerId=${CustomerID}&PageNumber=${pageNumber}&PageSize=${10}`;
    let payload = this.WalletPayload(searchText);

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
            this.totalBonusBalance =
              response.data.totalBonusBalance === ''
                ? this.totalBonusBalance
                : parseFloat(response.data.totalBonusBalance);

            // Combine and transform creditWallets and debitWallets
            const creditTransactions = response.data.creditWallets.map(
              (transaction: any) => ({
                ...transaction,
                type: 'credit',
                balance: transaction.creditBalance,
                time: transaction.creditTime,
                typesofRequest: transaction.typesofRequest || '',
              }),
            );

            const debitTransactions = response.data.debitWallets.map(
              (transaction: any) => ({
                ...transaction,
                type: 'debit',
                balance: transaction.debitAmount,
                time: transaction.debitDate,
                typesofRequest: transaction.typesofRequest || '',
              }),
            );

            // Combine and sort by time in descending order
            const newTransactions = [
              ...creditTransactions,
              ...debitTransactions,
            ].sort(
              (a, b) => new Date(b.time).getTime() - new Date(a.time).getTime(),
            );

            // Reset transactions for new search or append for pagination
            if (pageNumber === 1) {
              this.transactions = newTransactions;
            } else {
              this.transactions = [...this.transactions, ...newTransactions];
            }

            this.loaderService.hide();
          } else {
            // console.log('Data fetch failed', response);
            // this.loaderService.hide();
            this.handleError.handleResponseError(response);
          }
        },
        (error) => {
          // console.error('Data fetch error', error);
          // this.loaderService.hide();
          this.handleError.handleHttpError(error);
        },
      );
  }

  updateBalance(newBalance: number): void {
    this.GameService.balance = newBalance;
  }

  get filteredTransactions() {
    let allTransactions = this.transactions;

    // Filter by dropdown selection only
    switch (this.selectedFilter) {
      case 'Credited':
        allTransactions = allTransactions.filter(
          (transaction) => transaction.type === 'credit',
        );
        break;
      case 'Debited':
        allTransactions = allTransactions.filter(
          (transaction) => transaction.type === 'debit',
        );
        break;
      case 'All':
      default:
        // Show all transactions
        break;
    }

    return allTransactions;
  }

  // Search method to handle search button click
  performSearch() {
    this.currentSearchTerm =
      this.selectedRequestType !== 'All'
        ? this.selectedRequestType
        : this.searchControl;
    this.currentPage = 1; // Reset to first page for new search
    this.getWalletBalance(1, this.currentSearchTerm);
  }

  // Handle search input changes
  onSearchInputChange(event: any) {
    // Only handle if it's not the Enter key (Enter key is handled separately)
    if (event.key !== 'Enter') {
      // If search input is empty, automatically show all data
      if (!this.searchControl || this.searchControl.trim() === '') {
        this.clearSearch();
      }
    }
  }

  // Clear search and reset to show all transactions
  clearSearch() {
    this.searchControl = '';
    this.currentSearchTerm = '';
    this.currentPage = 1;
    this.getWalletBalance(1, '');
  }

  resetFilters() {
    this.searchControl = '';
    this.currentSearchTerm = '';
    this.startDate = null;
    this.endDate = null;
    this.selectedFilter = 'All';
    this.selectedRequestType = 'All';
    this.currentPage = 1;
    this.getWalletBalance(1, '');
  }

  ngOnInit() {
    this.getWalletBalance();
    this.utilsService
      .getTriggerWalletObservable()
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => {
        this.getWalletBalance();
      });
  }

  onStartDateChange(date: string | null) {
    if (this.endDate && date && new Date(this.endDate) < new Date(date)) {
      this.endDate = null;
    }
    this.performSearch();
  }

  resetDates() {
    this.startDate = null;
    this.endDate = null;
  }

  openAddBalanceModal() {
    this.handleError.showModalSubject.next(true);
    // this.showModal = true;
    // this.showcard=true;
    // this.paymentForm.reset();
    // this.showcashApp=false;
    // this.cashappForm.reset();
    // this.getAccountsDropdown();
    // this.isAcountDropDownSelected = true;
    // this.newBalance = 0;
    // this.selectedAccount = 'Manual';
    // this.selectedAccounttitle = '';
  }

  openWithdrawBalanceModal() {
    this.clearSelection();
    this.selectedAccountType = '';
    this.selectedWithdrawMethod = null;
    this.withdrawStep = 'methods';
    this.getActivePaymentMethods();
    this.showwithdrawModal = true;
    this.amouttowithdraw = 0;
    this.tipAmount = 0;
    this.accountInfo = '';
    this.Customertag = '';
    this.verifiedWithdrawTag = null;
    this.showResetLimitModal = false;
    this.getCustomerLevelLimits();
    this.getTransactionFee();
  }

  // Fetches the customer's active level to derive their withdraw limit,
  // the reset fee % (and reset cooldown time) to reset that limit, and their bonus->wallet redeem rate.
  getCustomerLevelLimits() {
    const customerId = localStorage.getItem('customerId');
    if (!customerId) {
      return;
    }

    this.apiCallService
      .GetCallWithToken(`WalletRequest/GetRestLimitfee?customerid=${customerId}`)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (response: any) => {
          if (response && response.responseCode === 200 && response.data) {
            this.resetFeePercentage = +response.data.resetFee || 0;
            this.alreadyResetTime = +response.data.alreadyResetTime || 0;
            this.maxResetCount = +response.data.maxResetCount || 0;
            this.isResetLimitReached = !!response.data.isLimitReached;

            if (this.customerWithdrawLimit) {
              this.thirtyPercentLimit = this.resetFeePercentage;
            }
          }
        },
        error: (error: any) => {
          this.handleError.handleHttpError(error);
        },
      });

    this.apiCallService
      .GetCallWithToken(`Customer/GetCustomerLevel?CustomerId=${customerId}`)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (response: any) => {
          if (response && response.responseCode === 200 && response.data) {
            const data = response.data;
            const playerLevel = data.playerLevel;

            if (playerLevel && data.levels) {
              const activeLevel = data.levels.find(
                (l: any) =>
                  l.LevelName?.trim().toLowerCase() ===
                  playerLevel.trim().toLowerCase(),
              );

              if (activeLevel) {
                this.customerWithdrawLimit = activeLevel.WithdrawLimit;
                this.thirtyPercentLimit = this.resetFeePercentage;
                this.redeemPercentageOnBonusWallet =
                  +(
                    activeLevel.RedeemPercentageOnBonusWallet ??
                    activeLevel.redeemPercentageOnBonusWallet
                  ) || 0;
              }
            }
          }
        },
        error: (error: any) => {
          this.handleError.handleHttpError(error);
        },
      });
  }

  // ==================== Move Bonus to Wallet ====================
  openMoveToWalletModal() {
    this.showMoveToWalletModal = true;
    this.getCustomerLevelLimits();
  }

  closeMoveToWalletModal() {
    this.showMoveToWalletModal = false;
  }

  // Step from the details modal into the "are you sure" confirmation modal
  openMoveToWalletConfirm() {
    this.showMoveToWalletModal = false;
    this.showMoveToWalletConfirmModal = true;
  }

  closeMoveToWalletConfirmModal() {
    this.showMoveToWalletConfirmModal = false;
  }

  get bonusRedeemableAmount(): string {
    if (!this.redeemPercentageOnBonusWallet || this.totalBonusBalance <= 0) {
      return '0';
    }
    return (
      (this.totalBonusBalance * this.redeemPercentageOnBonusWallet) /
      100
    ).toFixed(2);
  }

  moveBonusToWallet() {
    const customerId = this.getCustomerID();

    if (!customerId) {
      this.toastr.error(
        'Customer ID not found. Please log in again.',
        'Error',
      );
      return;
    }

    if (this.totalBonusBalance <= 0) {
      this.toastr.info(
        'You have no bonus balance to move.',
        'Insufficient Bonus Balance',
      );
      return;
    }

    this.isMovingBonusBalance = true;
    this.loaderService.show();

    const apiUrl = `Wallet/TransferBonusBalanceToTotalBalance?CustomerID=${customerId}`;

    this.apiCallService
      .PostCallWithToken({}, apiUrl)
      .subscribe({
        next: (response: any) => {
          this.isMovingBonusBalance = false;
          this.loaderService.hide();

          if (response && response.responseCode === 200) {
            this.toastr.success(
              response.responseMessage ||
                'Bonus balance moved to your wallet successfully!',
              'Success',
            );
            this.showMoveToWalletModal = false;
            this.showMoveToWalletConfirmModal = false;
            this.getWalletBalance();
            this.loaderService?.triggerWalletFunction();
          } else {
            this.handleError.handleResponseError(response);
          }
        },
        error: (error: any) => {
          this.isMovingBonusBalance = false;
          this.loaderService.hide();
          this.handleError.handleHttpError(error);
        },
      });
  }

  // ==================== Reset Withdraw Limit ====================
  handleResetLimitProceed() {
    const customerId = localStorage.getItem('customerId');

    if (!customerId) {
      this.toastr.error(
        'Customer ID not found. Please log in again.',
        'Error',
      );
      return;
    }

    this.loaderService.show();

    const apiUrl = `WalletRequest/ProcessLimitResetAsync?CustomerId=${customerId}`;

    this.apiCallService
      .PostCallWithToken({}, apiUrl)
      .subscribe({
        next: (response: any) => {
          this.loaderService.hide();

          if (response && response.responseCode === 200) {
            this.toastr.success(
              response.responseMessage ||
                'Limit reset request processed successfully!',
              'Success',
            );
            this.showResetLimitModal = false;
            this.getCustomerLevelLimits();
            this.getWalletBalance();
          } else {
            this.handleError.handleResponseError(response);
          }
        },
        error: (error: any) => {
          this.loaderService.hide();
          this.handleError.handleHttpError(error);
        },
      });
  }

  selectWithdrawMethod(method: any) {
    if (!method || !method.isActive) {
      return;
    }
    this.selectedWithdrawMethod = method;
    this.selectedAccountType = method.name;
    this.withdrawStep = 'form';
    this.verifiedWithdrawTag = null;
  }

  backToWithdrawMethods() {
    this.withdrawStep = 'methods';
    this.selectedWithdrawMethod = null;
    this.selectedAccountType = '';
  }

  setWithdrawAmount(amount: number) {
    this.amouttowithdraw = amount;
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
      } else {
        // window.open(
        //   `http://5.189.131.230:8079/?amount=${
        //     this.newBalance
        //   }&userid=${this.getCustomerID()}&token=${this.getToken()}`,
        //   '_blank'
        // );

        this.loaderService.show();
        // const posturl = `Wallet/CreateWhopPayment?Payment=${
        //   this.newBalance
        // }&JToken=${this.getToken()}`;

        // // Open a new blank tab immediately to prevent browser pop-up blockers
        // const newTab = window.open('', '_blank');

        // this.apiCallService.PostCallWithToken(null, posturl).subscribe({
        //   next: (response) => {
        //     if (response && response.responseCode === 200) {
        //       this.toastr.success(response.responseMessage, 'Success');
        //       if (newTab) {
        //         newTab.location.href = response.data.purchaseURL; // Redirect the blank tab
        //       } else {
        //         window.open(response.data.purchaseURL, '_blank'); // Fallback in case tab is blocked
        //       }
        //     } else {
        //       this.handleError.handleResponseError(response);
        //       if (newTab) newTab.close(); // Close the tab if API fails
        //     }
        //     this.loaderService.hide();
        //     this.hideWalletModal();
        //   },
        //   error: (error) => {
        //     this.handleError.handleHttpError(error);
        //     if (newTab) newTab.close(); // Close the tab on error
        //     this.loaderService.hide();
        //     this.hideWalletModal();
        //   },
        // });

        // coral payment
        const apiurl = `Wallet/CreateCoralPayment?Payment=${
          this.newBalance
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
  showBalance: boolean = true;

  addWalletRequestPayload() {
    return {
      customerId: this.getCustomerID(),
      balance: this.newBalance || 0,
      type: 'Credit',
      status: 'Pending',
      source: this.selectedAccount || '',
      accountTitle: this.selectedAccounttitle || '',
      imageUrl: this.uploadProfileImage || '',
    };
  }
  addWalletRequest() {
    const payload = this.addWalletRequestPayload();
    if (
      payload.imageUrl != '' &&
      payload.source != '' &&
      payload.accountTitle != ''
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
        'Please Select Account Details and Upload image',
        'Validation',
      );
    }
  }

  toggleBalance() {
    this.showBalance = !this.showBalance; // Toggle the visibility state
    const balanceElement = document.getElementById('balance');
    balanceElement!.textContent = this.showBalance
      ? `$${this.totalBalance.toLocaleString()}`
      : '•••••';
  }

  // filter section

  viewMode: 'grid' | 'table' = 'grid';

  toggleView() {
    this.viewMode = this.viewMode === 'grid' ? 'table' : 'grid';
  }

  // filter section

  currentPage: number = 1;

  // TS Code for Pagination Start
  // pages: (number | string)[] = [];

  // totalRecords: number = 0;
  // itemsPerPage: number = 10;
  // maxVisiblePages: number = 1;

  // calculatePages(): void {
  //   const totalPages = Math.ceil(this.totalRecords / this.itemsPerPage);
  //   this.pages = [];
  //   if (totalPages <= this.maxVisiblePages) {
  //     this.pages = Array.from({ length: totalPages }, (_, i) => i + 1);
  //   } else {
  //     const startPage = Math.max(
  //       this.currentPage - Math.floor(this.maxVisiblePages / 2),
  //       1
  //     );
  //     const endPage = Math.min(
  //       startPage + this.maxVisiblePages - 1,
  //       totalPages
  //     );

  //     if (startPage > 1) {
  //       this.pages.push(1);
  //       if (startPage > 2) {
  //         this.pages.push('...');
  //       }
  //     }

  //     for (let i = startPage; i <= endPage; i++) {
  //       this.pages.push(i);
  //     }

  //     if (endPage < totalPages) {
  //       if (endPage < totalPages - 1) {
  //         this.pages.push('...');
  //       }
  //       this.pages.push(totalPages);
  //     }
  //   }
  // }

  // navigateToPage(page: any): void {
  //   if (
  //     (page >= 1 && page <= this.pages.length) ||
  //     (page >= 1 && page >= this.pages.length)
  //   ) {
  //     this.currentPage = page;
  //     this.filteredTransactions;
  //   }
  // }

  // navigatePage(direction: 'prev' | 'next'): void {
  //   if (direction === 'prev' && this.currentPage > 1) {
  //     this.currentPage--;
  //   } else if (
  //     direction === 'next' &&
  //     this.currentPage < Math.ceil(this.totalRecords / this.itemsPerPage)
  //   ) {
  //     this.currentPage++;
  //   }
  //   this.filteredTransactions;
  // }

  // getDisplayRange(): string {
  //   const start = (this.currentPage - 1) * this.itemsPerPage + 1;
  //   const end = Math.min(start + this.itemsPerPage - 1, this.totalRecords);
  //   return `${start} – ${end}`;
  // }
  // TS Code for Pagination End
  isAccountSelected: boolean = false;
  isShowManualEntry: boolean = true;
  isAcountDropDownSelected: boolean = false;
  onAccountChange(selectedValue: any): void {
    this.isAcountDropDownSelected = true;
    this.selectedAccounttitle = '';
    this.selectedAccount = selectedValue?.name || '';
    this.accountsTitle = selectedValue?.accounts || [];
    this.isAccountSelected = true;
    // if (selectedValue === 'Chime') {
    //   this.accountsTitle = this.ChimeAccounts;
    // } else if (selectedValue === 'CashApp') {
    //   this.accountsTitle = this.CashtagAccounts;
    // } else if (selectedValue === 'Zelle') {
    //   this.accountsTitle = this.ZelleAccounts;
    // }
  }
  onAccountTypesChange(selectedValue: string): void {
    this.isAcountDropDownSelected = false;
    this.selectedAccountType = selectedValue;

    // if (selectedValue === 'Chime') {
    //   this.accountsTitle = this.ChimeAccounts;
    // } else if (selectedValue === 'CashApp') {
    //   this.accountsTitle = this.CashtagAccounts;
    // } else if (selectedValue === 'Zelle') {
    //   this.accountsTitle = this.ZelleAccounts;
    // }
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
    this.dropdownOpen = false;
    this.requestTypeDropdownOpen = false;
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

  selectedAccountType: string = 'Manual';
  selectedAccounttitle: string = '';
  CashtagAccounts: any;
  ChimeAccounts: any;
  ZelleAccounts: any;
  Customertag: any = '';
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
            this.CashtagAccounts =
              response.data.cashApp.length > 0
                ? response.data.cashApp
                : [{ accountDetail: 'No data found' }];
            this.ZelleAccounts =
              response.data.zelle.length > 0
                ? response.data.zelle
                : [{ accountDetail: 'No data found' }];
          } else {
            // this.handleError.handleResponseError(response);
            // this.hideWalletModal();

            this.ChimeAccounts = [{ accountDetail: 'No data found' }];
            this.CashtagAccounts = [{ accountDetail: 'No data found' }];
          }
        },
        error: (error) => {
          // this.handleError.handleHttpError(error);
          // this.hideWalletModal();
        },
      });
  }
  AccountType = [
    // {
    //   id: 0,
    //   name: 'Manual',
    //   bg_image: '/payments/manual.png',
    // },
    {
      id: 3,
      name: 'Card',
      bg_image: '/remote/cmax-2.pages.dev/assets/payments/master.webp',
    },
    {
      id: 1,
      name: 'CashApp',
      bg_image: '/remote/cmax-2.pages.dev/assets/payments/cashapp.webp',
    },
    {
      id: 2,
      name: 'Chime',
      bg_image: '/remote/cmax-2.pages.dev/assets/payments/chime.webp',
    },
    {
      id: 3,
      name: 'Zelle',
      bg_image: '/remote/cmax-2.pages.dev/assets/payments/zelle.webp',
    },
    {
      id: 3,
      name: 'Paypal',
      bg_image: 'https://cmax-2.pages.dev/assets/payments/paypal.svg',
    },
  ];

  withdrawPaymentMethods: any = [
    {
      id: 1,
      name: 'Chime',
      bg_image: '/remote/cmax-2.pages.dev/assets/payments/chime.webp',
      isActive: true,
    },
    {
      id: 2,
      name: 'Zelle',
      bg_image: '/remote/cmax-2.pages.dev/assets/payments/zelle.webp',
      isActive: true,
    },
    {
      id: 3,
      name: 'CashApp',
      bg_image: '/remote/cmax-2.pages.dev/assets/payments/cashapp.webp',
      isActive: true,
    },
    {
      id: 6,
      bg_image: '/venmo-logo.webp',
      name: 'Venmo',
      isActive: true,
    },
    {
      id: 5,
      name: 'Paypal',
      bg_image: 'https://cmax-2.pages.dev/assets/payments/paypal.svg',
      isActive: true,
    },
  ];

  accountsTitle: any;
  accountTitleDropdownOpen = false;
  selectAccountTitle(accountDetail: string) {
    this.selectedAccounttitle = accountDetail;
    this.accountTitleDropdownOpen = false;
  }
  removeZero(event: any) {
    this.utilsService.removeLeadingZero(event);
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
  //       this.withdrawImage = base64Image;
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
        this.withdrawImage = base64Image;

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

          // Keep original dimensions
          canvas.width = img.width;
          canvas.height = img.height;

          ctx?.drawImage(img, 0, 0);

          // Compress quality (0.1 - 1)
          const compressedBase64 = canvas.toDataURL('image/jpeg', 0.6);

          // Logs
          console.log('Original Size:', (file.size / 1024).toFixed(2), 'KB');

          const byteString = atob(compressedBase64.split(',')[1]);

          console.log(
            'Compressed Size:',
            (byteString.length / 1024).toFixed(2),
            'KB',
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
    this.withdrawImage = '';
  }
  hideWalletModal() {
    this.showModal = false;
    // this.isShowManualEntry = false;
    this.uploadProfileImage = '';
    this.selectedAccount = '';
    this.selectedAccounttitle = '';
  }

  hideWithdrawModal() {
    this.showwithdrawModal = false;
  }

  accountTypeDropdownOpen = false;
  sourceAccount: string = '';
  isAccountTypeSelected: boolean = false;

  selectAccountType(name: string, isWithdrawActive: boolean, event: Event) {
    event.stopPropagation();
    if (!isWithdrawActive) {
      return;
    }
    this.selectedAccountType = name;
    this.accountInfo = '';
    this.Customertag = '';
    // Clear fields when switching payment method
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
  tipAmount: number = 0;
  accountInfo: string = '';
  platformFeePercentage: number = 0;
  private readonly emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  private isEmailFormat(value: string): boolean {
    return !!value && this.emailPattern.test(value.trim());
  }

  get isPaypalMethod(): boolean {
    return this.selectedWithdrawMethod?.name === 'Paypal';
  }

  get isTaggedMethod(): boolean {
    return (
      this.selectedWithdrawMethod?.name === 'Chime' ||
      this.selectedWithdrawMethod?.name === 'Paypal'
    );
  }

  verifiedWithdrawTag: { tag: string; accountTitle: string } | null = null;
  onWithdrawTagVerified(tag: { tag: string; accountTitle: string } | null) {
    this.verifiedWithdrawTag = tag;
  }

  get currentCustomerId(): string {
    return localStorage.getItem('customerId') || '';
  }

  get accountTitleHasEmailError(): boolean {
    return !this.isPaypalMethod && this.isEmailFormat(this.accountInfo);
  }

  get accountNameHasEmailError(): boolean {
    return !this.isPaypalMethod && this.isEmailFormat(this.Customertag);
  }

  get hasWithdrawEmailError(): boolean {
    return this.accountTitleHasEmailError || this.accountNameHasEmailError;
  }

  getTransactionFee() {
    this.apiCallService
      .GetCallWithToken(`WalletRequest/GetTransactionfee`)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (response: any) => {
          if (response && response.responseCode === 200) {
            this.platformFeePercentage = +response.data || 0;
            this.cdr.detectChanges();
            this.cdr.markForCheck();
          }
        },
        error: (error: any) => {
          this.handleError.handleHttpError(error);
        },
      });
  }

  get withdrawFeeAmount(): number {
    if (!this.amouttowithdraw || !this.platformFeePercentage) {
      return 0;
    }
    return +(
      (this.amouttowithdraw * this.platformFeePercentage) /
      100
    ).toFixed(2);
  }

  get withdrawAmountAfterFee(): number {
    if (!this.amouttowithdraw) {
      return 0;
    }
    return +(this.amouttowithdraw - this.withdrawFeeAmount).toFixed(2);
  }
  createWithdrawRequest() {
    if (this.amouttowithdraw > this.totalBalance) {
      this.toastr.error(
        'Withdraw amount cannot be greater than available balance.',
        'Insufficient Balance',
      );
      return;
    }
    if (
      !this.amouttowithdraw ||
      this.amouttowithdraw <= 0 ||
      !this.selectedAccountType ||
      (!this.isTaggedMethod && (!this.accountInfo || !this.Customertag))
    ) {
      this.toastr.info(
        'Please enter a valid amount and provide account details.',
        'Validation',
      );
      return;
    }

    if (this.isTaggedMethod && !this.verifiedWithdrawTag) {
      this.toastr.info(
        `Please save and verify your ${this.selectedWithdrawMethod?.name} tag before withdrawing.`,
        'Validation',
      );
      return;
    }

    if (!this.isTaggedMethod && this.hasWithdrawEmailError) {
      this.toastr.error(
        'Email address is not allowed in this field.',
        'Validation',
      );
      return;
    }

    const payload = {
      customerId: localStorage.getItem('customerId'),
      balance: this.amouttowithdraw,
      source: this.selectedAccountType,
      accountTitle: this.isTaggedMethod ? '' : this.accountInfo,
      requestType: 'Withdraw',
      accountInfo: this.isTaggedMethod ? '' : this.Customertag,
      imageUrl: this.withdrawImage,
      tipAmount: this.tipAmount,
    };

    this.loaderService.show();
    this.apiCallService
      .PostCallWithToken(payload, 'WalletRequest/CreateWalletWithdrawRequest')
      .subscribe({
        next: (response) => {
          if (response && response.responseCode === 200) {
            this.toastr.success(response.responseMessage, 'Success');
            this.showwithdrawModal = false;
            this.selectedAccountType = '';
            this.getWalletBalance();
            this.loaderService.hide();
            this.loaderService?.triggerWalletFunction();
          } else {
            if (
              response &&
              response.errorMessage &&
              response.errorMessage.toLowerCase().includes('withdrawal limit')
            ) {
              this.toastr.warning(
                // 'Please reset your level limits to withdraw more.',
                'Today Withdraw Limit Reached',
                'Limit Reached',
              );
              this.showwithdrawModal = false;
              this.getCustomerLevelLimits();
              this.showResetLimitModal = true;
            } else {
              this.handleError.handleResponseError(response);
            }
            this.loaderService.hide();
          }
        },
        error: (error) => {
          this.handleError.handleHttpError(error);
          this.loaderService.hide();
        },
      });
  }
  withdrawImage: string = '';
  // Authorize.Net Payment Integration Start
  async pay() {
    this.loaderService.show();
    if (this.paymentForm.invalid) {
      this.paymentForm.markAllAsTouched();
      this.loaderService.hide();
      return;
    }

    try {
      const formValue = this.paymentForm.value;
      const cardData = {
        cardNumber: formValue.cardNumber.toString(),
        month: formValue.month.toString(),
        year: formValue.year.toString().slice(-2),
        cardCode: formValue.cvv.toString(),
      };
      // These come from Authorize.Net merchant account (client key + login ID)
      const authData = {
        clientKey:
          '8CRkkTs9N2M69SY6p6XMen7mk5xKP4khDmVwu2jTun93F3rK7VTqyq3kGZybTBC9',
        apiLoginID: '2aUJ4fF7U',
      };

      const opaqueData = await this.getPaymentNonce(cardData, authData);
      console.log('Opaque Data Genrated:', opaqueData);
    } catch (err) {
      console.error('Error generating token:', err);
      this.loaderService.hide();
    }
  }

  opaquePayload: any;
  getPaymentNonce(cardData: any, authData: any): Promise<any> {
    return new Promise((resolve, reject) => {
      if (!(window as any).Accept) {
        console.error('Authorize.Net Accept.js library not loaded.');
        this.loaderService.hide();
        return;
      }
      (window as any).Accept.dispatchData(
        {
          authData,
          cardData,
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
              source: 'Card',
              opaqueData: {
                dataDescriptor: response.opaqueData.dataDescriptor,
                dataValue: response.opaqueData.dataValue,
              },
            };

            console.log('Payment nonce (opaqueData):', this.opaquePayload);
            this.sendDatatoApi();
          }
        },
      );
    });
  }

  sendDatatoApi() {
    this.apiCallService
      .PostCallWithToken(
        this.opaquePayload,
        'CashAppPayment/AuthorizeCardPaymentProcessor',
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

  // Cash aApp Payment Integration Start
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
    const posturl = `PaymentIntent/CreatePaymentIntent?amount=${amount}&CustomerId=${customerId}`;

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

  // Cash aApp Payment Integration end

  // toogles payment buttons

  togglePayment(name: string, isActive: boolean, event: any = null) {
    if (!isActive) {
      return;
    }
    this.selectedAccountType = name;
    event.preventDefault();
    if (name == 'Card') {
      this.showcardForm();
    } else if (name == 'CashApp') {
      this.showcashAppForm();
    } else {
      return;
    }
  }

  showcard: boolean = false;
  showcardForm() {
    this.showcard = true;
    this.showcashApp = false;
  }
  showcashApp: boolean = false;
  showcashAppForm() {
    this.showcashApp = true;
    this.showcard = false;
  }

  // Helper to keep the template clean
  get integerBalance(): string {
    return Math.floor(this.totalBalance).toLocaleString();
  }
  get integerBonusBalance(): string {
    return Math.floor(this.totalBonusBalance).toLocaleString();
  }
  getAccount(acc: any) {
    const types = paymentTypes;
    const match = Object.values(types).find(
      (type: any) =>
        type.ApiName.toLowerCase() === acc.Value.toLowerCase() ||
        (acc.Value.toLowerCase() === 'stripe,cashapp' &&
          type.name === 'CashApp'),
    );
    return match;
  }

  getActivePaymentMethods() {
    this.loaderService.show();
    this.apiCallService
      .GetCallWithToken('PaymentMethod/GetAllActivePaymentMethods')
      .subscribe(
        (res) => {
          if (res && res.responseCode == 200) {
            this.loaderService.hide();
            // res.data.forEach((accType: any) => {
            //   const account = this.getAccount(accType);
            //   if (account) {
            //     const matchedType = this.withdrawPaymentMethods.find(
            //       (method: any) => method.name === account.name,
            //     );

            //     if (matchedType) {
            //       matchedType.isActive = accType.IsWithdrawActive;
            //     }
            //   }
            // });
            // Pehle saare local methods ko false kar dete hain taake sirf API wale active hon
            this.withdrawPaymentMethods.forEach(
              (method: any) => (method.isActive = false),
            );

            res.data.forEach((accType: any) => {
              // Check karein ke API ki 'Value' mein humare kisi local method ka naam aata hai
              this.withdrawPaymentMethods.forEach((method: any) => {
                // Case-insensitive check lagate hain aur comma-separated check bhi handle ho jayega
                if (
                  accType.Value &&
                  accType.Value.toLowerCase().includes(
                    method.name.toLowerCase(),
                  )
                ) {
                  // Agar API mein 'IsWithdrawActive' true hai, toh hi isko true karein
                  if (accType.IsWithdrawActive) {
                    method.isActive = true;
                  }
                }
              });
            });
          } else {
            this.loaderService.hide();
            this.withdrawPaymentMethods = [];
            this.handleError.handleResponseError(res);
          }
          this.loaderService.hide();
        },
        (error) => {
          this.loaderService.hide();
          this.handleError.handleHttpError(error);
          this.loaderService.hide();
        },
      );
  }

  loadFirstPaymentMethod() {
    const FirstMethod = this.withdrawPaymentMethods?.find(
      (acc: any) => acc.IsWithdrawActive,
    );
    this.selectedAccountType = FirstMethod.name;
    this.togglePayment(FirstMethod.name, FirstMethod.isActive);
  }

  RejectPaymentRequest(walletRequest: any, isApproved: boolean) {
    this.loaderService.show();
    const payload = {
      requestId: walletRequest.orderID,
      customerId: this.getCustomerId(),
      balance: walletRequest.balance,
      source: walletRequest.source ?? 'Withdraw',
      status: 'Decline',
      comment: this.rejectionReason,
      requestType: walletRequest.type,
    };

    this.apiCallService
      .PostCallWithToken(payload, 'WalletRequest/ApproveWalletWithdrawRequest')
      .subscribe(
        (response) => {
          if (response.responseCode === 200) {
            this.loaderService.hide();
            this.getWalletBalance(1);
            this.toastr.success(response.responseMessage, 'Success');
            this.closeRejectionModal();
          } else {
            this.loaderService.hide();
            this.handleError.handleResponseError(response);
          }
        },
        (error) => {
          this.loaderService.hide();
          this.handleError.handleHttpError(error);
        },
      );
  }

  showRejectionModal = false;
  rejectionReason = '';
  selectedRequestForRejection: any = null;

  openRejectionModal(transaction: any) {
    this.selectedRequestForRejection = transaction;
    this.rejectionReason = '';
    this.showRejectionModal = true;
  }

  closeRejectionModal() {
    this.showRejectionModal = false;
    this.selectedRequestForRejection = null;
    this.rejectionReason = '';
  }

  confirmRejection() {
    if (!this.rejectionReason.trim()) {
      this.toastr.warning('Please enter a reason for cancellation', 'Required');
      return;
    }
    this.RejectPaymentRequest(this.selectedRequestForRejection, false);
  }

  // ==================== Revert Bonus Wallet Transfer ====================
  showRevertModal = false;
  selectedTransactionForRevert: any = null;
  isRevertingBonusTransfer = false;

  openRevertModal(transaction: any) {
    this.selectedTransactionForRevert = transaction;
    this.showRevertModal = true;
  }

  closeRevertModal() {
    this.showRevertModal = false;
    this.selectedTransactionForRevert = null;
  }

  confirmRevertBonusTransfer() {
    const customerId = this.getCustomerID();

    if (!customerId) {
      this.toastr.error(
        'Customer ID not found. Please log in again.',
        'Error',
      );
      return;
    }

    this.isRevertingBonusTransfer = true;
    this.loaderService.show();

    const apiUrl = `Wallet/RevertBonusBalanceTransfer?CustomerID=${customerId}`;

    this.apiCallService.PostCallWithToken({}, apiUrl).subscribe({
      next: (response: any) => {
        this.isRevertingBonusTransfer = false;
        this.loaderService.hide();

        if (response && response.responseCode === 200) {
          this.toastr.success(
            response.responseMessage ||
              'Bonus wallet transfer reverted successfully!',
            'Success',
          );
          this.closeRevertModal();
          this.getWalletBalance();
          this.loaderService?.triggerWalletFunction();
        } else {
          this.handleError.handleResponseError(response);
        }
      },
      error: (error: any) => {
        this.isRevertingBonusTransfer = false;
        this.loaderService.hide();
        this.handleError.handleHttpError(error);
      },
    });
  }

  editingTransactionId: number | null = null;
  editWithdrawTransaction(transaction: any, event: Event) {
    event.stopPropagation();
    this.editingTransactionId = transaction.id || transaction.orderID || null;
    this.showwithdrawModal = true;
    this.getAccountsDropdown();
    const methodName = transaction.accountType || transaction.source || '';
    this.selectedAccountType = methodName;
    this.selectedWithdrawMethod = this.withdrawPaymentMethods.find(
      (m: any) => m.name === methodName,
    ) || {
      name: methodName,
      bg_image: '',
    };
    this.withdrawStep = 'form';
    this.accountInfo = transaction.accountTitle || '';
    this.Customertag = transaction.accountInfo || '';
    this.amouttowithdraw = transaction.balance;
    this.tipAmount = transaction.tip || 0;

    // // Mapping back based on create payload format
    // this.accountInfo = transaction.accountTitle || '';
    // this.Customertag = transaction.accountInfo || '';
  }

  deleteWithdrawTransaction(transaction: any, event: Event) {
    event.stopPropagation();
    const transId = transaction.id || transaction.orderID;

    Swal.fire({
      title: 'Are you sure?',
      text: 'You want to delete this withdraw request?',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#F3A630',
      cancelButtonColor: '#d33',
      confirmButtonText: 'Yes, delete it!',
    }).then((result) => {
      if (result.isConfirmed) {
        this.loaderService.show();
        this.apiCallService
          .PostCallWithToken(
            {},
            `WalletRequest/DeleteWalletWithdrawRequest?RequestId=${transId}`,
          )
          .subscribe({
            next: (response) => {
              if (response && response.responseCode === 200) {
                this.toastr.success(response.responseMessage, 'Success');
                this.getWalletBalance();
              } else {
                this.handleError.handleResponseError(response);
              }
              this.loaderService.hide();
            },
            error: (error) => {
              this.handleError.handleHttpError(error);
              this.loaderService.hide();
            },
          });
      }
    });
  }
}
