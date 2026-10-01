import { Injectable, NgZone, inject } from '@angular/core';
import { Router } from '@angular/router';
import { ToastrService } from 'ngx-toastr';

@Injectable({
  providedIn: 'root'
})
export class GlobalSecurityService {
  private router = inject(Router);
  private ngZone = inject(NgZone);
  private toastr = inject(ToastrService);

  private checkInterval: any = null;
  public isDevToolsCurrentlyOpen = false;
  private overlayElement: HTMLElement | null = null;
  private lastAlertTime = 0;

  initSecurity(): void {
    if (typeof window === 'undefined') return;

    // 1. Block Keyboard Shortcuts globally (F12, Ctrl+Shift+I, Ctrl+Shift+J, Ctrl+Shift+C, Ctrl+U)
    window.addEventListener(
      'keydown',
      (e: KeyboardEvent) => {
        const isDevToolsKey =
          e.key === 'F12' ||
          e.keyCode === 123 ||
          ((e.ctrlKey || e.metaKey) && e.shiftKey && ['I', 'i', 'J', 'j', 'C', 'c'].includes(e.key)) ||
          ((e.ctrlKey || e.metaKey) && ['U', 'u'].includes(e.key));

        if (isDevToolsKey) {
          e.preventDefault();
          e.stopPropagation();
          this.handleViolation();
        }
      },
      true
    );

    // 2. Block Right Click Context Menu
    window.addEventListener(
      'contextmenu',
      (e: MouseEvent) => {
        e.preventDefault();
      },
      true
    );

    // 3. Continuous Detection Loop (every 400ms)
    this.checkInterval = setInterval(() => {
      this.checkDevToolsStatus();
    }, 400);
  }

  private checkDevToolsStatus(): void {
    let isOpen = false;

    // Check 1: Docked inspection (window dimensions)
    const widthDiff = window.outerWidth - window.innerWidth > 160;
    const heightDiff = window.outerHeight - window.innerHeight > 160;
    if (widthDiff || heightDiff) {
      isOpen = true;
    }

    // Check 2: Undocked inspection / Console open timing delay
    const startTime = performance.now();
    debugger;
    if (performance.now() - startTime > 100) {
      isOpen = true;
    }

    // Check 3: Console element profile sniff
    const element = new Image();
    Object.defineProperty(element, 'id', {
      get: () => {
        isOpen = true;
      }
    });
    console.log('%c', element);

    if (isOpen) {
      this.isDevToolsCurrentlyOpen = true;
      this.handleViolation();
    } else {
      if (this.isDevToolsCurrentlyOpen) {
        this.isDevToolsCurrentlyOpen = false;
        this.removeLockOverlay();
      }
    }
  }

  private handleViolation(): void {
    this.ngZone.run(() => {
      // 1. Clear session storage, local storage, and cookies
      localStorage.clear();
      sessionStorage.clear();
      document.cookie.split(';').forEach((cookie) => {
        document.cookie = cookie
          .replace(/^ +/, '')
          .replace(/=.*/, '=;expires=' + new Date().toUTCString() + ';path=/');
      });

      // 2. Show full-screen blocker overlay
      this.showLockOverlay();

      // 3. Redirect to login route if not already on login/signup
      if (!this.router.url.includes('/login') && !this.router.url.includes('/SignUp')) {
        this.router.navigate(['/login'], { replaceUrl: true });
      }

      // 4. English Toast Alert (rate-limited)
      const now = Date.now();
      if (now - this.lastAlertTime > 4000) {
        this.lastAlertTime = now;
        this.toastr.error(
          'Developer Tools / Inspection detected. Please close Developer Tools to continue.',
          'Access Denied!',
          {
            timeOut: 4000,
            closeButton: true,
            positionClass: 'toast-top-center'
          }
        );
      }
    });
  }

  private showLockOverlay(): void {
    if (document.getElementById('anti-inspect-lock-screen')) return;

    this.overlayElement = document.createElement('div');
    this.overlayElement.id = 'anti-inspect-lock-screen';
    this.overlayElement.style.cssText = `
      position: fixed;
      inset: 0;
      width: 100vw;
      height: 100vh;
      background: rgba(4, 7, 20, 0.96);
      backdrop-filter: blur(16px);
      z-index: 2147483647;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      color: #ffffff;
      font-family: system-ui, sans-serif;
      text-align: center;
      padding: 24px;
      user-select: none;
    `;

    this.overlayElement.innerHTML = `
      <div style="max-width: 440px; background: rgba(15, 23, 42, 0.9); border: 2px solid #ef4444; border-radius: 24px; padding: 32px; box-shadow: 0 0 50px rgba(239, 68, 68, 0.35);">
        <div style="font-size: 50px; margin-bottom: 12px;">🚫</div>
        <h2 style="font-size: 24px; font-weight: 900; color: #ef4444; margin: 0 0 8px;">INSPECTION DETECTED</h2>
        <p style="font-size: 14px; color: #cbd5e1; line-height: 1.5; margin: 0 0 16px;">
          Developer tools are active in your browser. You cannot log in or use this application until you completely close the Developer Tools window.
        </p>
        <span style="display: inline-block; padding: 6px 14px; border-radius: 999px; background: rgba(239, 68, 68, 0.15); border: 1px solid rgba(239, 68, 68, 0.4); color: #f87171; font-size: 11px; font-weight: 800; letter-spacing: 1px;">
          CLOSE DEVTOOLS TO UNLOCK
        </span>
      </div>
    `;

    document.body.appendChild(this.overlayElement);
  }

  private removeLockOverlay(): void {
    const el = document.getElementById('anti-inspect-lock-screen');
    if (el) {
      el.remove();
      this.overlayElement = null;
    }
  }

  public canProceed(): boolean {
    return !this.isDevToolsCurrentlyOpen;
  }
}