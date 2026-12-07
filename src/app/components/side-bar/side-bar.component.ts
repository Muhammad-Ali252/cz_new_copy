import {
  Component,
  OnInit,
  OnDestroy,
  HostListener,
  AfterViewInit,
  Input,
  Output,
  EventEmitter,
  Inject,
  PLATFORM_ID,
} from '@angular/core';
import { Router, RouterModule } from '@angular/router';
import { CustomerReviewStateService } from '../../Services/customer-review-state.service';
import { SidebarService } from '../../Services/sidebar-service.service';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { LogoutmodelComponent } from '../header/logoutmodel/logoutmodel.component';
import { UtilsService } from '../../Services/utils.service';
import { HotGamesService } from '../../Services/hot-games.service';
import { faHouse } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeModule } from '@fortawesome/angular-fontawesome';
import { Subscription } from 'rxjs';

@Component({
  selector: 'app-side-bar',
  imports: [
    RouterModule,
    CommonModule,
    LogoutmodelComponent,
    FontAwesomeModule,
  ],
  templateUrl: './side-bar.component.html',
  styleUrl: './side-bar.component.scss',
})
export class SideBarComponent implements OnInit, AfterViewInit, OnDestroy {
  @Input() mode: 'dashboard' | 'landing' = 'dashboard';
  @Output() createAccount = new EventEmitter<void>();
  @Output() signIn = new EventEmitter<void>();

  isSidebarOpen = false;
  isMobile = false;
  faHouse = faHouse;
  profileImage: string = '';
  userName: any;
  email: any;
  isLogoutModalOpen: boolean = false;

  hotCount = 0;
  private hotSub?: Subscription;
  private sidebarSub?: Subscription;
  private profileIntervalId?: any;

  // Hide the review link when the admin has banned / hidden this customer's review section
  isReviewBanned = false;
  private reviewBanSub?: Subscription;

  constructor(
    private reviewState: CustomerReviewStateService,
    private sidebarService: SidebarService,
    private router: Router,
    private utilsService: UtilsService,
    private hotGamesService: HotGamesService,
    @Inject(PLATFORM_ID) private platformId: Object,
  ) {}

  ngOnInit() {
    this.reviewBanSub = this.reviewState.isBanned$.subscribe((banned) => {
      this.isReviewBanned = banned;
    });
    this.reviewState.checkReviewStatus();
    this.checkScreenSize();

    this.sidebarSub = this.sidebarService.sidebarOpen$.subscribe((isOpen) => {
      this.isSidebarOpen = isOpen;
    });

    this.hotSub = this.hotGamesService.hotCount$.subscribe((count) => {
      this.hotCount = count;
    });
  }

  ngAfterViewInit(): void {
    if (isPlatformBrowser(this.platformId)) {
      this.updateUserProfile();
      this.profileIntervalId = setInterval(() => {
        this.updateUserProfile();
      }, 2000);
    }
  }

  ngOnDestroy(): void {
    this.reviewBanSub?.unsubscribe();
    if (this.hotSub) {
      this.hotSub.unsubscribe();
    }
    if (this.sidebarSub) {
      this.sidebarSub.unsubscribe();
    }
    if (this.profileIntervalId) {
      clearInterval(this.profileIntervalId);
    }
  }

  private updateUserProfile() {
    this.profileImage =
      localStorage.getItem('profileImage') ??
      '/remote/cmax-2.pages.dev/assets/icons/profileimage.webp';
    this.userName = localStorage.getItem('userName') ?? '';
    this.email = localStorage.getItem('email') ?? '';
  }

  @HostListener('window:resize', ['$event'])
  onResize(event: Event) {
    this.checkScreenSize();
  }

  checkScreenSize() {
    if (isPlatformBrowser(this.platformId)) {
      const wasMobile = this.isMobile;
      this.isMobile = window.innerWidth <= 768;

      if (this.isMobile && !wasMobile) {
        this.isSidebarOpen = false;
        if (typeof this.sidebarService.setSidebarState === 'function') {
          this.sidebarService.setSidebarState(false);
        }
      } else if (!this.isMobile && wasMobile) {
        this.isSidebarOpen = true;
        if (typeof this.sidebarService.setSidebarState === 'function') {
          this.sidebarService.setSidebarState(true);
        }
      } else if (this.isMobile) {
        this.isSidebarOpen = false;
      } else {
        this.isSidebarOpen = true;
      }
    }
  }

  closeSidebar() {
    if (this.isMobile) {
      this.closeSidebarMobile();
    }
  }

  closeSidebarMobile() {
    this.isSidebarOpen = false;
    if (typeof this.sidebarService.setSidebarState === 'function') {
      this.sidebarService.setSidebarState(false);
    }
  }

  closeLogoutModal() {
    this.isLogoutModalOpen = false;
  }

  logout() {
    this.utilsService.triggerLogoutFunction();
  }

  showLogoutModal() {
    this.isLogoutModalOpen = true;
    if (this.isMobile) {
      this.closeSidebarMobile();
    }
  }

  redirectTo(path: string) {
    this.router.navigate([path]);
    this.utilsService.toggleComponentVisibility(false);
    this.closeSidebarMobile();
  }

  isActive(path: string): boolean {
    return this.router.url === path;
  }

  RedirectToWallet() {
    this.router.navigate(['/dashboard/wallet']);
    this.closeSidebarMobile();
  }

  RedirectToScratchCard() {
    this.utilsService.toggleComponentVisibility(false);
    this.closeSidebarMobile();
  }

  redirectToGame(path: string) {
    this.router.navigate([path]);
    this.utilsService.toggleComponentVisibility(false);
    this.closeSidebarMobile();
  }

  isTreasurePickRoute(): boolean {
    const current = this.router.url;
    return (
      current === '/dashboard/treasure-pick' ||
      current === '/dashboard/stack-builder' ||
      current === '/dashboard/ace-win' ||
      current === '/dashboard/card-brag-3' ||
      current === '/dashboard/lucky-trigger' ||
      current === '/dashboard/sum-dice' ||
      current === '/dashboard/cashbull' ||
      current === '/dashboard/slot-777' ||
      current === '/dashboard/joker-777' ||
      current === '/dashboard/space-hunt' ||
      current === '/dashboard/aviator' ||
      current === '/dashboard/StackBuilder' ||
      current === '/dashboard/baccarat' ||
      current === '/dashboard/roulette' ||
      current === '/dashboard/mines' ||
      current === '/dashboard/plinko' ||
      current === '/dashboard/keno' ||
      current === '/dashboard/double' ||
      current === '/dashboard/toss' ||
      current === '/dashboard/slots' ||
      current === '/dashboard/diamonds-and-mines' ||
      current === '/dashboard/european-roulette' ||
      current === '/dashboard/sugar-plinko' ||
      current === '/dashboard/rocket-dice' ||
      current === '/dashboard/dark-castle' ||
      current === '/dashboard/lucky-duck' ||
      current === '/dashboard/luxury-slots' ||
      current === '/dashboard/hexa-keno' ||
      current === '/dashboard/prism-dash' ||
      current === '/dashboard/shining-diamond' ||
      current === '/dashboard/luxury-feast'
    );
  }

  isLandingSectionActive(
    section: 'dashboard' | 'trending' | 'privacy' | 'terms',
  ): boolean {
    const url = this.router.url;
    switch (section) {
      case 'dashboard':
        return url === '/' || url === '';
      case 'trending':
        return url === '/dashboard/quick-games';
      case 'privacy':
        return url === '/PrivacyPolicy';
      case 'terms':
        return url === '/Terms&Conditions' || url === '/Terms&Condition';
      default:
        return false;
    }
  }

  goToLandingDashboard() {
    this.router.navigate(['/']);
    this.closeSidebarMobile();
  }

  goToTrendingGames() {
    if (this.router.url === '/' && isPlatformBrowser(this.platformId)) {
      const el = document.getElementById('gameScrollSection');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth' });
      }
    } else {
      this.router.navigate(['/']);
    }
    this.closeSidebarMobile();
  }

  goToHotGames() {
    this.hotGamesService.scrollToHotGames();
  }

  goToPrivacyPolicy() {
    this.router.navigate(['/PrivacyPolicy']);
    this.closeSidebarMobile();
  }

  goToTermsAndConditions() {
    this.router.navigate(['/Terms&Conditions']);
    this.closeSidebarMobile();
  }

  onCreateAccount() {
    this.closeSidebarMobile();
    if (this.createAccount.observed) {
      this.createAccount.emit();
    } else {
      this.router.navigate(['/SignUp']);
    }
  }

  onSignIn() {
    this.closeSidebarMobile();
    if (this.signIn.observed) {
      this.signIn.emit();
    } else {
      this.router.navigate(['/login']);
    }
  }

  isLandingMode(): boolean {
    const currentUrl = this.router.url.split('?')[0];
    return this.mode === 'landing' || currentUrl === '/' || currentUrl === '';
  }
}
