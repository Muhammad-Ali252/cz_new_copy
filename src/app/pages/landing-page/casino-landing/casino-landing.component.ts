import { CommonModule, isPlatformBrowser } from '@angular/common';
import {
  Component,
  HostListener,
  Inject,
  OnDestroy,
  OnInit,
  PLATFORM_ID,
  ViewChild,
  ChangeDetectorRef,
} from '@angular/core';
import { Router, RouterModule } from '@angular/router';
import { CarouselModule, OwlOptions } from 'ngx-owl-carousel-o';
import { ApiCallService } from '../../../Services/api-call-service.service';
import { ErrorhandlingService } from '../../../Services/error-handling.service';
import { NgxSkeletonLoaderModule } from 'ngx-skeleton-loader';
import { FormBuilder, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { FontAwesomeModule } from '@fortawesome/angular-fontawesome';
import { ToastrService } from 'ngx-toastr';
import { GameService } from '../../../Services/game.service';
import { LoaderService } from '../../../Services/loader-service.service';
import { BreakpointObserver } from '@angular/cdk/layout';
import { UtilsService } from '../../../Services/utils.service';
import { Subject, takeUntil } from 'rxjs';
import { faXmark } from '@fortawesome/free-solid-svg-icons';
import { ReferalCtaComponent } from '../../../common/referal-cta/referal-cta.component';
import { SignupComponent } from '../../signup/signup.component';

@Component({
  selector: 'app-casino-landing',
  standalone: true,
  imports: [
    CommonModule,
    RouterModule,
    ReactiveFormsModule,
    CarouselModule,
    FontAwesomeModule,
    FormsModule,
    NgxSkeletonLoaderModule,
    ReferalCtaComponent,
    SignupComponent,
  ],
  templateUrl: './casino-landing.component.html',
  styleUrl: './casino-landing.component.scss',
})
export class CasinoLandingComponent implements OnInit, OnDestroy {
  constructor(
    private _apiCall: ApiCallService,
    private router: Router,
    private toastr: ToastrService,
    private gameService: GameService,
    private fb: FormBuilder,
    private ErroHandling: ErrorhandlingService,
    private _loaderService: LoaderService,
    private breakpointObserver: BreakpointObserver,
    private _utilsService: UtilsService,
    private cdr: ChangeDetectorRef,
    @Inject(PLATFORM_ID) private platformId: Object,
  ) {}

  private destroy$ = new Subject<void>();

  croswsIcon = faXmark;
  AddPlayerNameModal = false;
  AddPlayerModal = false;
  captchaImages: any;
  captchaCode: any;
  allowedGames: string[] = [];
  gameAccounts: any;
  GameName: any;
  matchedGameDetails: any = null;
  signupBonus: number = 0;
  refPercentage: any = '';
  refCount: any = '';

  @ViewChild('referalCta') referalCta!: ReferalCtaComponent;

  // Exact Owl Carousel setup matching previous logic
  customOptions: OwlOptions = {
    loop: true,
    autoplay: true,
    autoplayTimeout: 5000,
    autoplayHoverPause: true,
    mouseDrag: true,
    touchDrag: true,
    pullDrag: true,
    dots: false,
    navSpeed: 700,
    navText: [
      '<span class="sr-only">Previous</span>',
      '<span class="sr-only">Next</span>',
    ],
    margin: 0,
    stagePadding: 0,
    responsive: {
      0: { items: 1, stagePadding: 0, margin: 0 },
      480: { items: 1, stagePadding: 0, margin: 0 },
      640: { items: 1, stagePadding: 0, margin: 0 },
      768: { items: 1, stagePadding: 0, margin: 0 },
      1024: { items: 1, stagePadding: 0, margin: 0 },
    },
    nav: false,
  };

  testimonialsImages: any[] = [
    {
      Name: '',
      Description: 'Fly high and cash out big.',
      ImageUrl: 'https://temp-nr1.pages.dev/assets/bnr1.png',
      Route: 'Avaitar',
      ImageBase64: 'https://temp-nr1.pages.dev/assets/bnr1.png',
      lookup: 'aviator',
    },
    {
      Name: '',
      Description: 'Elite card gaming at its best.',
      ImageUrl: 'https://temp-nr1.pages.dev/assets/bnr2.png',
      Route: 'Baccaret',
      ImageBase64: 'https://temp-nr1.pages.dev/assets/bnr2.png',
      lookup: 'bacchrat',
    },
    // {
    //   Name: '',
    //   Description: 'Pick numbers, win instant prizes.',
    //   ImageUrl: 'https://temp-nr1.pages.dev/assets/bnr3.png',
    //   Route: 'Keno',
    //   ImageBase64: 'https://temp-nr1.pages.dev/assets/bnr3.png',
    //   lookup: 'kino',
    // },
    {
      Name: '',
      Description: 'Avoid bombs for massive multipliers.',
      ImageUrl: 'https://temp-nr1.pages.dev/assets/bnr4.png',
      Route: 'Mines',
      ImageBase64: 'https://temp-nr1.pages.dev/assets/bnr4.png',
      lookup: 'Mines',
    },
    {
      Name: '',
      Description: 'Avoid bombs for massive multipliers.',
      ImageUrl: 'https://temp-nr1.pages.dev/assets/bnr5.png',
      Route: 'Mines',
      ImageBase64: 'https://temp-nr1.pages.dev/assets/bnr5.png',
      lookup: 'Mines',
    },
  ];

  get isLoggedIn(): boolean {
    return (
      isPlatformBrowser(this.platformId) && !!localStorage.getItem('token')
    );
  }

  @HostListener('window:storage', ['$event'])
  onStorageChange(event: StorageEvent) {
    if (event.key === 'token') {
      this.cdr.markForCheck();
    }
  }

  showcaseGames: any[] = [];
  marqueeGames: any[] = [];

  taglines: { top: string; bottom: string }[] = [
    { top: 'Craving', bottom: 'Action?' },
    { top: 'Feeling', bottom: 'Lucky?' },
    { top: 'Ready To', bottom: 'Win Big?' },
    { top: 'Non-Stop', bottom: 'Thrills!' },
  ];
  currentTaglineIndex = 0;
  private taglineTimer: any;

  ngOnInit(): void {
    this.checkAndRequest();
    this.getSignupBonus();
    this.getReferalbonus();
    this.checkDirectCreditPromo();
    this.buildShowcaseGames();
    this.startTaglineRotation();
    this.checkExistingReview();
    // this.getTestimonials();
  }

  // Hides the "Write a Review" banner once the customer already has one -
  // only one review is allowed per customer.
  hasReviewed = false;

  private checkExistingReview(): void {
    if (!this.isLoggedIn) return;
    this._apiCall.PostCallWithToken({ PageNumber: 1, PageSize: 1 }, 'CustomerReview/GetMyReviews').subscribe({
      next: (res: any) => {
        if (res?.responseCode === 200) this.hasReviewed = (res.data?.Items ?? []).length > 0;
      },
      error: () => {
        /* keep the banner visible on failure */
      },
    });
  }

  directCreditAvailable = false;
  showPromoClaimModal = false;
  promoCodeInput = '';
  isClaimingPromo = false;

  checkDirectCreditPromo(): void {
    this._apiCall
      .GetCallWithToken('PaymentMethod/GetDirectCreditPromoAvailability')
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (response) => {
          if (response.responseCode === 200) {
            this.directCreditAvailable = !!response.data?.hasDirectCredit;
            this.cdr.markForCheck();
          }
        },
        error: () => {
          this.directCreditAvailable = false;
        },
      });
  }

  openPromoClaim(): void {
    this.promoCodeInput = '';
    this.showPromoClaimModal = true;
  }

  closePromoClaim(): void {
    this.showPromoClaimModal = false;
  }

  claimPromoCredit(): void {
    const code = this.promoCodeInput.trim();
    if (!code) {
      this.toastr.warning('Please enter a promo code.', 'Promo Code');
      return;
    }
    this.isClaimingPromo = true;
    this._apiCall
      .PostCallWithToken({ promocode: code }, 'PaymentMethod/ClaimPromoCredit')
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (response) => {
          this.isClaimingPromo = false;
          if (response.responseCode === 200) {
            this.toastr.success(response.responseMessage || 'Promo credit added to your main wallet.', 'Success');
            this.directCreditAvailable = false;
            this.showPromoClaimModal = false;
            this._loaderService.triggerWalletFunction();
          } else {
            this.toastr.error(response.errorMessage || 'Could not claim this promo code.', 'Promo Code');
          }
          this.cdr.markForCheck();
        },
        error: (error) => {
          this.isClaimingPromo = false;
          this._apiCall.handleError(error);
          this.cdr.markForCheck();
        },
      });
  }

  ngOnDestroy() {
    this.destroy$.next();
    this.destroy$.complete();
    if (this.taglineTimer) {
      clearInterval(this.taglineTimer);
    }
  }

  private startTaglineRotation(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    this.taglineTimer = setInterval(() => {
      this.currentTaglineIndex =
        (this.currentTaglineIndex + 1) % this.taglines.length;
      this.cdr.markForCheck();
    }, 2800);
  }

  getSignupBonus() {
    this._apiCall
      .GetCallWithoutToken('TestImonials/GetSignupBonus')
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (response) => {
          if (response && response.responseCode === 200) {
            this.signupBonus = response?.data;
            this.cdr.markForCheck();
          }
        },
        error: (error) => {
          this.ErroHandling.handleHttpError(error);
        },
      });
  }

  getReferalbonus() {
    this._apiCall
      .GetCallWithoutToken('User/Getreferralbonus')
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (response) => {
          if (response && response.responseCode === 200 && response.data) {
            const data = response.data;
            const percentageObj = data.find(
              (item: any) => item.PaymentName === 'referralpercentage',
            );
            const countObj = data.find(
              (item: any) => item.PaymentName === 'referralcount',
            );
            this.refPercentage = percentageObj ? percentageObj.Bonus : '';
            this.refCount = countObj ? countObj.Bonus : '';
            this.cdr.markForCheck();
          }
        },
        error: (error) => {
          this.ErroHandling.handleHttpError(error);
        },
      });
  }

  getTestimonials() {
    const payload = null;
    const apiRoute = 'Public/GetTestImonialsApp';

    this._apiCall
      .PostCallWithToken(payload, apiRoute)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (response) => {
          if (response && response.responseCode === 200) {
            this.testimonialsImages.push(...response.data);
            this.cdr.markForCheck();
          } else {
            this.ErroHandling.handleResponseError(response);
          }
        },
        error: (error) => {
          this.ErroHandling.handleHttpError(error);
        },
      });
  }

  getDeviceOS(): 'iOS' | 'Android' | 'Desktop' {
    if (!isPlatformBrowser(this.platformId)) return 'Desktop';
    const ua = navigator.userAgent || navigator.vendor;
    if (/android/i.test(ua)) return 'Android';
    if (
      /iPad|iPhone|iPod/i.test(ua) ||
      (ua.includes('Mac') && navigator.maxTouchPoints > 1)
    ) {
      return 'iOS';
    }
    return 'Desktop';
  }

  async checkAndRequest() {
    if (!isPlatformBrowser(this.platformId)) return;
    const os = this.getDeviceOS();
    if (typeof Notification !== 'undefined') {
      const permission = Notification.permission;
      if (
        (permission === 'denied' || permission === 'default') &&
        os === 'iOS'
      ) {
        this._utilsService.triggerFirebaseFunction(true);
      }
    }
  }

  triggerReferalModal() {
    if (this.referalCta) {
      this.referalCta.openrefral();
    }
  }

  goToWriteReview() {
    this.router.navigate(['/dashboard/write-review']);
  }

  private buildShowcaseGames(): void {
    this.showcaseGames = this.gameService.getGames();
    // Duplicated once for a seamless, continuously looping marquee.
    this.marqueeGames = [...this.showcaseGames, ...this.showcaseGames];
  }

  trackByIndex(index: number): number {
    return index;
  }

  onGameCardClick(game: any): void {
    if (!this.isLoggedIn) {
      this.router.navigate(['/login']);
      return;
    }

    if (!isPlatformBrowser(this.platformId)) return;

    localStorage.setItem('GN', game.name);

    const offerData = JSON.parse(localStorage.getItem('bis_offer') || '[]');
    const matchedOffer = offerData.find(
      (g: any) => g.GameName === game.name,
    );

    if (matchedOffer?.IsOnUpdate === 'True') {
      this.toastr.warning(
        'warning',
        'Game is under update!. Please try again later.',
      );
      return;
    }

    this.gameService.setGameData({
      GameName: game.name,
      GameId: game.id,
      IsOnUpdate: matchedOffer?.IsOnUpdate || 'False',
    });

    this.navigateAndScroll('/dashboard/credentials');
  }

  onPlayNow(name: any) {
    if (!isPlatformBrowser(this.platformId)) return;
    const storedGames = JSON.parse(localStorage.getItem('bis_offer') || '[]');
    const gameStatus = storedGames.find((g: any) => g.GameName === name.lookup);

    if (gameStatus && gameStatus.IsOnUpdate === 'True') {
      this.toastr.warning(
        'warning',
        'Game is under update!. Please try again later.',
      );
      return;
    }

    const targetRoute = name.Route || '';
    if (targetRoute !== '') {
      this.navigateAndScroll(`/dashboard/${targetRoute}`);
    } else {
      console.warn('[openModule] Unknown module key:', targetRoute);
    }
  }

  private navigateAndScroll(path: string) {
    this.router
      .navigate([path])
      .then((navigated) => {
        if (navigated) {
          this.scrollToTopSmooth();
        }
      })
      .catch(() => {
        this.scrollToTopSmooth();
      });
  }

  private scrollToTopSmooth(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    try {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      // Fallback
    }
  }

  trackByLookup(index: number, testimonial: any): any {
    return testimonial.lookup || index;
  }

  RedirectToRegister(): void {
    this.activeAuthModal = 'signup';
  }
  NavigateToHome() {
    this.router.navigate(['/']);
  }

  activeAuthModal: 'login' | 'signup' | 'forgot' | null = null;
  openAuthModal(type: 'login' | 'signup' | 'forgot'): void {
    this.activeAuthModal = type;
  }

  closeAuthModal(): void {
    this.activeAuthModal = null;
  }
}
