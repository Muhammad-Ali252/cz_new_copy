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
      background: rgba(4, 7, 20, 0.98);
      backdrop-filter: blur(16px);
      z-index: 2147483647;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      color: #ffffff;
      font-family: system-ui, -apple-system, sans-serif;
      text-align: center;
      padding: 24px;
      user-select: none;
    `;

    this.overlayElement.innerHTML = `
      <div style="max-width: 440px; background: rgba(15, 23, 42, 0.95); border: 2px solid #ef4444; border-radius: 24px; padding: 32px; box-shadow: 0 0 50px rgba(239, 68, 68, 0.35);">
        <div style="font-size: 50px; margin-bottom: 12px;">🚫</div>
        <h2 style="font-size: 24px; font-weight: 900; color: #ef4444; margin: 0 0 8px;">UNUSUAL ACTIVITY DETECTED</h2>
        <p style="font-size: 14px; color: #cbd5e1; line-height: 1.5; margin: 0 0 16px;">
          We've detected unusual activity on your account. For your security, you cannot log in or use this application right now.
        </p>
        <span style="display: inline-block; padding: 6px 14px; border-radius: 999px; background: rgba(239, 68, 68, 0.15); border: 1px solid rgba(239, 68, 68, 0.4); color: #f87171; font-size: 11px; font-weight: 800; letter-spacing: 1px;">
          ACCESS RESTRICTED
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