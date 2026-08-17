import { Component, OnInit, HostListener, AfterViewInit, Input, Output, EventEmitter, Inject, PLATFORM_ID } from '@angular/core';
import { Router, RouterModule } from '@angular/router';
import { SidebarService } from '../../Services/sidebar-service.service';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { LogoutmodelComponent } from '../header/logoutmodel/logoutmodel.component';
import { UtilsService } from '../../Services/utils.service';
import { faHouse } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeModule } from '@fortawesome/angular-fontawesome';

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
export class SideBarComponent implements OnInit, AfterViewInit {
  @Input() mode: 'dashboard' | 'landing' = 'dashboard';
  @Output() createAccount = new EventEmitter<void>();
  @Output() signIn = new EventEmitter<void>();

  isSidebarOpen = false; // Initial load par closed rahega mobile par
  isMobile = false;
  faHouse = faHouse;
  profileImage: string = '';
  userName: any;
  email: any;
  isLogoutModalOpen: boolean = false;

  constructor(
    private sidebarService: SidebarService,
    private router: Router,
    private utilsService: UtilsService,
    @Inject(PLATFORM_ID) private platformId: Object
  ) { }

  ngOnInit() {
    this.checkScreenSize();
    this.sidebarService.sidebarOpen$.subscribe((isOpen) => {
      this.isSidebarOpen = isOpen;
    });
  }

  ngAfterViewInit(): void {
    if (isPlatformBrowser(this.platformId)) {
      setInterval(() => {
        this.profileImage = localStorage.getItem('profileImage') ?? 'https://cmax-2.pages.dev/assets/icons/profileimage.png';
        this.userName = localStorage.getItem('userName') ?? '';
        this.email = localStorage.getItem('email') ?? '';
      }, 2000);
    }
  }

  @HostListener('window:resize', ['$event'])
  onResize(event: Event) {
    this.checkScreenSize();
  }

  checkScreenSize() {
    if (isPlatformBrowser(this.platformId)) {
      const wasMobile = this.isMobile;
      this.isMobile = window.innerWidth <= 768;

      // Agar desktop par shift ho to default open, mobile par initial closed
      if (!this.isMobile && wasMobile) {
        this.isSidebarOpen = true;
      } else if (this.isMobile && !wasMobile) {
        this.isSidebarOpen = false;
      } else if (!this.isMobile) {
        this.isSidebarOpen = true;
      }
    }
  }

  closeSidebar() {
    if (this.isMobile) {
      this.isSidebarOpen = false;
      this.sidebarService.toggleSidebar();
    }
  }

  closeSidebarMobile() {
    this.isSidebarOpen = false;
    this.sidebarService.toggleSidebar();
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
      this.isSidebarOpen = false;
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
    return current === '/dashboard/TreasurePick' || 
           current === '/dashboard/StackBuilder' || 
           current === '/dashboard/Avatar' || 
           current === '/dashboard/Baccaret' || 
           current === '/dashboard/Keno' || 
           current === '/dashboard/Roulette' || 
           current === '/dashboard/Mines' || 
           current === '/dashboard/Plinko';
  }

  isLandingSectionActive(section: 'dashboard' | 'trending' | 'privacy' | 'terms'): boolean {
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