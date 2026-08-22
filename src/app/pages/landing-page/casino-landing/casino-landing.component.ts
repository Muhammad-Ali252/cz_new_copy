import { CommonModule, isPlatformBrowser } from '@angular/common';
import {
  AfterViewInit,
  Component,
  HostListener,
  Inject,
  OnDestroy,
  OnInit,
  PLATFORM_ID,
  ViewEncapsulation,
  ViewChild,
} from '@angular/core';
import { Router, RouterModule } from '@angular/router';
import { ApiCallService } from '../../../Services/api-call-service.service';
import { ErrorhandlingService } from '../../../Services/error-handling.service';
import { ChangeDetectorRef } from '@angular/core';

import { NgxSkeletonLoaderModule } from 'ngx-skeleton-loader';
import {
  FormBuilder,
  FormGroup,
  FormsModule,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { FontAwesomeModule } from '@fortawesome/angular-fontawesome';
import { ToastrService } from 'ngx-toastr';
import { GameService } from '../../../Services/game.service';
import { LoaderService } from '../../../Services/loader-service.service';
import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import { UtilsService } from '../../../Services/utils.service';
import { Subject, takeUntil } from 'rxjs';
import { faXmark } from '@fortawesome/free-solid-svg-icons';
import { ReferalCtaComponent } from '../../../common/referal-cta/referal-cta.component';

@Component({
  selector: 'app-casino-landing',
  standalone: true,
  imports: [
    CommonModule,
    RouterModule,
    ReactiveFormsModule,
    FontAwesomeModule,
    FormsModule,
    NgxSkeletonLoaderModule,
    ReferalCtaComponent,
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
  ) {}

  get isLoggedIn(): boolean {
    return typeof window !== 'undefined' && !!localStorage.getItem('token');
  }

  @HostListener('window:storage', ['$event'])
  onStorageChange(event: StorageEvent) {
    if (event.key === 'token') {
      this.cdr.markForCheck();
    }
  }

  private destroy$ = new Subject<void>();
  private slideInterval: any;
  private safetyTimeout: any;
  currentSlide: number = 0;
  isTransitionActive: boolean = true;
  cachedDisplaySlides: any[] = [];

  buildDisplaySlides() {
    if (this.testimonialsImages.length > 0) {
      this.cachedDisplaySlides = [...this.testimonialsImages, this.testimonialsImages[0]];
    } else {
      this.cachedDisplaySlides = [];
    }
  }

  get displaySlides(): any[] {
    return this.cachedDisplaySlides;
  }

  signupBonus: number = 0;

  getSignupBonus() {
    try {
      this._apiCall
        .GetCallWithoutToken('TestImonials/GetSignupBonus')
        .subscribe({
          next: (response) => {
            if (response.responseCode === 200) {
              this.signupBonus = response?.data;
            }
          },
          error: (error) => {
            // this.apiCallService.handleError(error);
          },
        });
    } catch (error: any) {
      // this.apiCallService.handleError(error);
    }
  }
  getDeviceOS(): 'iOS' | 'Android' | 'Desktop' {
    if (typeof window === 'undefined') return 'Desktop';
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
    const os = this.getDeviceOS();
    const permission = Notification.permission;
    if ((permission === 'denied' || permission === 'default') && os === 'iOS') {
      this._utilsService.triggerFirebaseFunction(true);
    }
  }

  ngOnInit(): void {
    this.checkAndRequest();
    this.preloadSlideImages();
    this.startAutoSlide();
    this.getSignupBonus();
    this.buildDisplaySlides();
    this.cdr.markForCheck();
    this.startAutoSlide();
  }

  // Warm the browser cache for every slide up front so switching slides
  // never has to wait on a fresh network fetch (banner images can be
  // multiple MB each, which is what caused the blank-box flash).
  private preloadSlideImages(): void {
    if (typeof window === 'undefined') return;
    this.testimonialsImages.forEach((slide) => {
      const img = new Image();
      img.onload = () => {
        slide.loaded = true;
        this.cdr.markForCheck();
      };
      img.onerror = () => {
        slide.failed = true;
        this.cdr.markForCheck();
      };
      img.src = slide.ImageBase64;
    });
  }

  onSlideImageLoad(slide: any): void {
    slide.loaded = true;
  }

  onSlideImageError(slide: any): void {
    slide.failed = true;
  }

  ngOnDestroy() {
    this.stopAutoSlide();
    clearTimeout(this.safetyTimeout);
    this.destroy$.next();
    this.destroy$.complete();
  }

  // Pure CSS Slider Controls
  startAutoSlide() {
    this.stopAutoSlide();
    if (this.testimonialsImages.length <= 1) return;
    this.slideInterval = setInterval(() => {
      this.nextSlide();
    }, 4500);
  }

  stopAutoSlide() {
    if (this.slideInterval) {
      clearInterval(this.slideInterval);
      this.slideInterval = null;
    }
    clearTimeout(this.safetyTimeout);
  }

  nextSlide() {
    if (this.testimonialsImages.length > 0) {
      this.isTransitionActive = true;
      this.currentSlide++;
      this.cdr.markForCheck();

      clearTimeout(this.safetyTimeout);
      this.safetyTimeout = setTimeout(() => {
        this.onSlideTrackTransitionEnd();
      }, 1200);
    }
  }

  onSlideTrackTransitionEnd() {
    clearTimeout(this.safetyTimeout);
    if (this.currentSlide === this.testimonialsImages.length) {
      this.isTransitionActive = false;
      this.currentSlide = 0;
      this.cdr.markForCheck();
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          this.isTransitionActive = true;
          this.cdr.markForCheck();
        });
      });
    }
  }

  prevSlide() {
    if (this.testimonialsImages.length > 0) {
      this.stopAutoSlide();
      this.isTransitionActive = true;
      this.currentSlide =
        (this.currentSlide - 1 + this.testimonialsImages.length) %
        this.testimonialsImages.length;
      this.cdr.markForCheck();
      this.startAutoSlide();
    }
  }

  goToSlide(index: number) {
    this.stopAutoSlide();
    this.isTransitionActive = true;
    this.currentSlide = index;
    this.cdr.markForCheck();
    this.startAutoSlide();
  }

  croswsIcon = faXmark;
  @ViewChild('referalCta') referalCta!: ReferalCtaComponent;

  triggerReferalModal() {
    if (this.referalCta) {
      this.referalCta.openrefral();
    }
  }

  AddPlayerNameModal = false;
  AddPlayerModal = false;
  captchaImages: any;
  captchaCode: any;

  allowedGames: string[] = [];
  gameAccounts: any;
  GameName: any;
  matchedGameDetails: any = null;

  testimonialsImages: any[] = [
    {
      Name: '',
      Description: 'Fly high and cash out big.',
      ImageUrl: 'https://temp-nr1.pages.dev/assets/baccaret.png',
      Route: 'Avaitar',
      ImageBase64: 'https://temp-nr1.pages.dev/assets/baccaret.png',
      lookup: 'aviator',
    },
    {
      Name: '',
      Description: 'Elite card gaming at its best.',
      ImageUrl: 'https://temp-nr1.pages.dev/assets/logo-main.png',
      Route: 'Baccaret',
      ImageBase64: 'https://temp-nr1.pages.dev/assets/logo-main.png',
      lookup: 'bacchrat',
    },
    {
      Name: '',
      Description: 'Pick numbers, win instant prizes.',
      ImageUrl: 'https://temp-nr1.pages.dev/assets/hr-logo.png',
      Route: 'Keno',
      ImageBase64: 'https://temp-nr1.pages.dev/assets/hr-logo.png',
      lookup: 'kino',
    },
    {
      Name: '',
      Description: 'Avoid bombs for massive multipliers.',
      ImageUrl: 'https://temp-nr1.pages.dev/assets/main-banner.png',
      Route: 'Mines',
      ImageBase64: 'https://temp-nr1.pages.dev/assets/main-banner.png',
      lookup: 'Mines',
    },
    // {
    //   Name: '',
    //   Description: 'Drop the ball, win big.',
    //   ImageUrl: 'https://cmaxbanners.pages.dev/assets/plinko.png',
    //   Route: 'Plinko',
    //   ImageBase64: 'https://cmaxbanners.pages.dev/assets/plinko.png',
    //   lookup: 'Plinko',
    // },
    // {
    //   Name: '',
    //   Description: 'Spin the wheel of fortune.',
    //   ImageUrl: 'https://cmaxbanners.pages.dev/assets/roulet.png',
    //   Route: 'Roulette',
    //   ImageBase64: 'https://cmaxbanners.pages.dev/assets/roulet.png',
    //   lookup: 'roulette',
    // },
    // {
    //   Name: '',
    //   Description: 'Scratch and reveal instant wealth.',
    //   ImageUrl: 'https://cmaxbanners.pages.dev/assets/scrach.png',
    //   Route: 'SectrechCards',
    //   ImageBase64: 'https://cmaxbanners.pages.dev/assets/scrach.png',
    //   lookup: 'scratch',
    // },
    // {
    //   Name: '',
    //   Description: 'One spin can change everything.',
    //   ImageUrl: 'https://cmaxbanners.pages.dev/assets/spin.png',
    //   Route: 'spinner',
    //   ImageBase64: 'https://cmaxbanners.pages.dev/assets/spin.png',
    //   lookup: 'spinner',
    // },
    // {
    //   Name: '',
    //   Description: 'Fast-paced action, legendary rewards.',
    //   ImageUrl: 'https://cmaxbanners.pages.dev/assets/traseur.png',
    //   Route: 'TreasurePick',
    //   ImageBase64: 'https://cmaxbanners.pages.dev/assets/traseur.png',
    //   lookup: 'Treasure',
    // },
  ];

  isMobileScreen: boolean = false;

  getTestimonials() {
    const payload = null;
    const apiRoute = 'Public/GetTestImonialsApp';

    this._apiCall
      .PostCallWithToken(payload, apiRoute)
      .pipe(takeUntil(this.destroy$))
      .subscribe(
        (response) => {
          if (response && response.responseCode === 200) {
            this.testimonialsImages.push(...response.data);
            this.testimonialsImages.forEach((testimonial) => {
              testimonial.isLoading = true;
            });
            this.buildDisplaySlides();
            this.cdr.markForCheck();
            this.startAutoSlide();
          } else {
            this.ErroHandling.handleResponseError(response);
          }
        },
        (error) => {
          this.ErroHandling.handleHttpError(error);
        },
      );
  }

  gameOffers: any;
  HotLottery: any;
  HotSctrach: any;
  HotSpinner: any;
  textName: string = '';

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
    try {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) {
      try {
        window.scrollTo(0, 0);
      } catch {}
    }
  }

  isdownloadApps: boolean = false;

  onPlayNow(name: any) {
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

  getTestimonialsImages = [];

  // Referral Bonus
  showRefralModal: boolean = false;
  buttonText = 'COPY LINK';
  private readonly baseUrl = 'https://highrollers.game/SignUp?refral=';

  get referralLink(): string {
    const code = localStorage.getItem('code') || '';
    return `${this.baseUrl}${encodeURIComponent(code)}`;
  }

  copyToClipboard() {
    navigator.clipboard.writeText(this.referralLink).then(() => {
      this.buttonText = 'COPIED!';
      setTimeout(() => (this.buttonText = 'COPY LINK'), 2000);
    });
  }

  closeReferal() {
    this.showRefralModal = false;
  }

  openrefral() {
    this.showRefralModal = true;
  }

  refPercentage: any;
  refCount: any;

  getReferalbonus() {
    this._apiCall.GetCallWithoutToken('User/Getreferralbonus').subscribe({
      next: (response) => {
        if (response.responseCode === 200 && response.data) {
          const data = response.data;
          const percentageObj = data.find(
            (item: any) => item.PaymentName === 'referralpercentage',
          );
          const countObj = data.find(
            (item: any) => item.PaymentName === 'referralcount',
          );
          this.refPercentage = percentageObj ? percentageObj.Bonus : '';
          this.refCount = countObj ? countObj.Bonus : '';
        }
      },
      error: (error) => {
        this.ErroHandling.handleHttpError(error);
      },
    });
  }

  isBannerVisible = true;

  closeBanner(event: Event) {
    event.stopPropagation();
    this.isBannerVisible = false;
  }

  gotoreflist() {
    this.showRefralModal = false;
    this.router.navigate(['dashboard/referallist']);
  }
}
