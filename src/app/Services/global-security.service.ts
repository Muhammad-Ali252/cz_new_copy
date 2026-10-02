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

  public isDevToolsCurrentlyOpen = false;
  private overlayElement: HTMLElement | null = null;
  private lastAlertTime = 0;
  private checkInterval: any = null;

  initSecurity(): void {
    if (typeof window === 'undefined') return;

    // 1. Keyboard shortcuts block (F12, Ctrl+Shift+I/J/C, Ctrl+U)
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
          this.triggerViolation();
        }
      },
      true
    );

    // 2. Right click block
    window.addEventListener(
      'contextmenu',
      (e: MouseEvent) => {
        e.preventDefault();
      },
      true
    );

    // 3. Window resize listener (Docked inspection change)
    window.addEventListener('resize', () => {
      this.evaluateDevTools();
    });

    // 4. Background check loop (har 350ms)
    this.checkInterval = setInterval(() => {
      this.evaluateDevTools();
    }, 350);
  }

  public evaluateDevTools(): boolean {
    if (typeof window === 'undefined') return false;

    let detected = false;

    // A. Check window dimensions (Docked DevTools on bottom/right/left)
    const threshold = 160;
    const widthDiff = window.outerWidth - window.innerWidth;
    const heightDiff = window.outerHeight - window.innerHeight;

    if (widthDiff > threshold || heightDiff > threshold) {
      detected = true;
    }

    // B. Check undocked DevTools via timing differential without `debugger`
    // Large arrays/objects serialize slowly when DevTools Console is active
    const start = performance.now();
    console.profile();
    console.profileEnd();
    if (performance.now() - start > 15) {
      detected = true;
    }

    if (detected) {
      this.isDevToolsCurrentlyOpen = true;
      this.triggerViolation();
    } else {
      if (this.isDevToolsCurrentlyOpen) {
        this.isDevToolsCurrentlyOpen = false;
        this.removeLockOverlay();
      }
    }

    return detected;
  }

  // Interceptor aur Components ke check ke liye
  public canProceed(): boolean {
    return !this.evaluateDevTools() && !this.isDevToolsCurrentlyOpen;
  }

  public triggerViolation(): void {
    this.ngZone.run(() => {
      // 1. Session clear karein
      localStorage.clear();
      sessionStorage.clear();
      document.cookie.split(';').forEach((cookie) => {
        document.cookie = cookie
          .replace(/^ +/, '')
          .replace(/=.*/, '=;expires=' + new Date().toUTCString() + ';path=/');
      });

      // 2. Lock screen overlay inject karein
      this.showLockOverlay();

      // 3. Force redirect to login page
      if (!this.router.url.includes('/login') && !this.router.url.includes('/SignUp')) {
        this.router.navigate(['/login'], { replaceUrl: true });
      }

      // 4. English toast alert (rate limited)
      const now = Date.now();
      if (now - this.lastAlertTime > 4000) {
        this.lastAlertTime = now;
        this.toastr.error(
          'Unusual activity detected on your account. Please try again later.',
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
      background: #0a1f33;
      z-index: 2147483647;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      color: #ffffff;
      font-family: "Plus Jakarta Sans", "Helvetica Neue", sans-serif;
      text-align: center;
      padding: 24px;
      user-select: none;
    `;

    this.overlayElement.innerHTML = `
      <div style="max-width: 440px; position: relative; background: linear-gradient(180deg, #0a1f33 0%, #0e2b4d 100%); border: 1px solid rgba(255,255,255,0.08); border-radius: 1rem; padding: 34px 30px; box-shadow: 0 20px 50px rgba(0,0,0,0.7);">
        <div style="position: absolute; top: 0; left: 25%; right: 25%; height: 1px; background: linear-gradient(90deg, transparent, #00b5d8, transparent);"></div>
        <div style="width: 58px; height: 58px; margin: 0 auto 16px; border-radius: 50%; background: linear-gradient(to bottom right, #00b5d8 20%, #023e8a 50%); display: flex; align-items: center; justify-content: center;">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <circle cx="12" cy="12" r="9" stroke="#0a1f33" stroke-width="1.8"/>
            <path d="M9 9l6 6M15 9l-6 6" stroke="#0a1f33" stroke-width="2" stroke-linecap="round"/>
          </svg>
        </div>
        <h2 style="font-size: 22px; font-weight: 800; margin: 0 0 10px; color: #00b5d8; letter-spacing: 0.5px;">Unusual Activity Detected</h2>
        <p style="font-size: 14px; color: rgba(255,255,255,0.75); line-height: 1.6; margin: 0 0 20px;">
          Whoa there, high roller! We caught some unusual activity on this session. Please refresh the page to keep playing.
        </p>
        <span style="display: inline-block; padding: 9px 20px; border-radius: 13px; background: linear-gradient(to bottom right, #00b5d8 0%, #023e8a 30%); color: #ffffff; font-size: 11px; font-weight: 700; letter-spacing: 1px;">
          PLEASE REFRESH THE PAGE
        </span>
      </div>
    `;

    document.body.appendChild(this.overlayElement);

    const btn = document.getElementById('unlock-btn-action');
    if (btn) {
      btn.addEventListener('click', () => {
        if (!this.evaluateDevTools()) {
          this.removeLockOverlay();
        } else {
          this.toastr.warning('Please close Developer Tools window first.', 'Still Open');
        }
      });
    }
  }

  private removeLockOverlay(): void {
    const el = document.getElementById('anti-inspect-lock-screen');
    if (el) {
      el.remove();
      this.overlayElement = null;
    }
  }
}