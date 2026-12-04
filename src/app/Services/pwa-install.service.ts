import { Injectable, Inject, PLATFORM_ID, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { ApiCallService } from './api-call-service.service';

@Injectable({
  providedIn: 'root',
})
export class PwaInstallService {
  private deferredPrompt: any = null;
  canInstall = signal<boolean>(false);
  isInstalled = signal<boolean>(false);

  private api = inject(ApiCallService);
  private installBonusClaimed = false;

  constructor(@Inject(PLATFORM_ID) private platformId: Object) {
    if (isPlatformBrowser(this.platformId)) {
      this.init();
    }
  }

 private init(): void {
  if (window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as any).standalone) {
    this.isInstalled.set(true);
    this.maybeClaimInstallBonus();
    return;
  }

  // ✅ Pick up the event if it already fired before Angular bootstrapped
  if ((window as any).__pwaInstallPrompt) {
    this.deferredPrompt = (window as any).__pwaInstallPrompt;
    this.canInstall.set(true);
    console.log('✅ Recovered early PWA prompt');
  }

  // ✅ Also listen for future fires (e.g., user dismissed once, then revisits)
  window.addEventListener('beforeinstallprompt', (event: any) => {
    event.preventDefault();
    this.deferredPrompt = event;
    (window as any).__pwaInstallPrompt = event;
    this.canInstall.set(true);
    console.log('✅ PWA prompt captured by service');
  });

  window.addEventListener('appinstalled', () => {
    this.deferredPrompt = null;
    (window as any).__pwaInstallPrompt = null;
    this.canInstall.set(false);
    this.isInstalled.set(true);
    this.maybeClaimInstallBonus();
  });
}

  // Credits the one-time app-install free-play bonus, for any device (mobile or desktop) that
  // installs and opens the app - and only once the customer is actually logged in. Called both
  // from here (app already running in standalone mode) and from header.component.ts's
  // constructor (first screen guaranteed to run once logged in), since whichever happens first
  // may fire before a token exists yet. The backend (Wallet/ClaimInstallBonus) is the real guard
  // against duplicate credit - this is just a local cache to skip the network call on every
  // later app launch.
  maybeClaimInstallBonus(): void {
    if (typeof localStorage === 'undefined') return; // server pre-render: no storage
    if (this.installBonusClaimed || localStorage.getItem('install_bonus_claimed') === '1') return;
    if (!localStorage.getItem('token')) return;

    this.api.PostCallWithToken({}, 'Wallet/ClaimInstallBonus').subscribe({
      next: (response: any) => {
        if (response?.responseCode === 200) {
          this.installBonusClaimed = true;
          localStorage.setItem('install_bonus_claimed', '1');
        }
      },
      error: () => {},
    });
  }

  async promptInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
    if (!this.deferredPrompt) {
      return 'unavailable';
    }

    this.deferredPrompt.prompt();
    const { outcome } = await this.deferredPrompt.userChoice;

    if (outcome === 'accepted') {
      this.deferredPrompt = null;
      this.canInstall.set(false);
    }
    return outcome as 'accepted' | 'dismissed';
  }
}