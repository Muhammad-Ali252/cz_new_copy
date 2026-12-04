import { Component, ElementRef, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { NavigationEnd, Router } from '@angular/router';
import { Subject, filter, takeUntil } from 'rxjs';
import { ApiCallService } from '../../Services/api-call-service.service';

// Self-contained: checks for an unseen active marketing popup once per app
// session (covers a fresh login and an already-logged-in customer reopening
// the app). A plain ngOnInit check alone isn't enough - this component is
// created once at AppComponent bootstrap, before the customer has logged in,
// so a one-time check there only ever sees "no token" and never re-fires
// (login navigates within the same SPA instance, no page reload, so ngOnInit
// never runs again - it used to only show up after a manual refresh). Also
// re-checking on every route change, gated by `checked`, catches that.
@Component({
  selector: 'app-marketing-popup',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './marketing-popup.component.html',
  styleUrls: ['./marketing-popup.component.scss'],
})
export class MarketingPopupComponent implements OnInit, OnDestroy {
  isOpen = false;
  popupId: number = 0;
  title: string = '';
  // Admin authors this as a full HTML page (same editor as email templates).
  messageHtml: SafeHtml = '';
  frameHeightPx: number = 260;

  @ViewChild('popupFrame') popupFrame?: ElementRef<HTMLIFrameElement>;

  private destroy$ = new Subject<void>();
  // Set as soon as a check is attempted (not when it succeeds), so a login that
  // happens to land on multiple NavigationEnd events in quick succession still
  // only ever fires the API call once.
  private checked = false;

  constructor(
    private apiCallService: ApiCallService,
    private sanitizer: DomSanitizer,
    private router: Router,
  ) {}

  ngOnInit(): void {
    this.checkForPopup();

    this.router.events
      .pipe(
        filter((e) => e instanceof NavigationEnd),
        takeUntil(this.destroy$),
      )
      .subscribe(() => this.checkForPopup());
  }

  private checkForPopup(): void {
    if (typeof localStorage === 'undefined') return; // server pre-render: no storage
    if (this.checked) {
      return;
    }
    const token = localStorage.getItem('token');
    if (!token) {
      return;
    }
    this.checked = true;

    this.apiCallService
      .PostCallWithToken(null, 'MarketingPopup/GetActivePopup')
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (response: any) => {
          if (response && response.responseCode === 200 && response.data) {
            this.popupId = response.data.Id;
            this.title = response.data.Title;
            this.messageHtml = this.sanitizer.bypassSecurityTrustHtml(this.withHeightReset(response.data.Message || ''));
            this.isOpen = true;
          }
        },
        error: () => {},
      });
  }

  // Most admin-authored popups (built the same way as a hero-banner email
  // template) wrap everything in a single position:fixed, inset:0 overlay div
  // directly under <body> - meant to take over a whole standalone page. Two
  // problems follow from that when it's shown as a small popup instead:
  //   1. It visually takes over the entire screen instead of sizing to the
  //      card the admin actually designed.
  //   2. position:fixed elements are taken out of normal flow entirely, so
  //      document.body.scrollHeight never reflects their size - no amount of
  //      height:auto on html/body fixes that, which is why that alone didn't
  //      work before.
  // Forcing every direct child of <body> back to static positioning fixes
  // both: the (now ordinary, in-flow) overlay div collapses to the height of
  // its own content (the actual card), which becomes correctly measurable AND
  // renders at its natural size instead of full-screen. Only direct children
  // of body are touched, so nested elements that legitimately use
  // position:absolute/relative for their own internal layout (badges, etc.)
  // are left alone. Injected last so it wins the cascade over the admin's own
  // <style> block (equal specificity - last one wins).
  //
  // Also hides any close-button-like element the admin's own HTML includes
  // (class/id containing "close") - we already provide one working close
  // button outside the iframe; the admin's own is always redundant, and since
  // its onclick (if any) only hides their markup locally rather than calling
  // our actual dismiss(), clicking it would otherwise leave the popup in a
  // broken half-dismissed state (their content gone, our chrome still shown).
  private withHeightReset(html: string): string {
    const resetStyle = `<style>
      html, body { height: auto !important; min-height: 0 !important; margin: 0 !important; overflow: visible !important; }
      body > * { position: static !important; inset: auto !important; }
      [class*="close" i], [id*="close" i] { display: none !important; }
    </style>`;
    if (html.includes('</html>')) return html.replace('</html>', resetStyle + '</html>');
    if (html.includes('</body>')) return html.replace('</body>', resetStyle + '</body>');
    return html + resetStyle;
  }

  // Sizes the iframe to its actual content so the popup shows in full with
  // no internal scrollbar - needs sandbox="allow-same-origin" (no allow-scripts)
  // on the iframe so contentDocument is reachable without running the admin's
  // own markup as active script. Measured again a tick later too - web fonts
  // or anything else that finishes after `load` can still grow the content.
  onFrameLoad(): void {
    this.measureFrame();
    setTimeout(() => this.measureFrame(), 150);
  }

  private measureFrame(): void {
    const frame = this.popupFrame?.nativeElement;
    const doc = frame?.contentDocument;
    if (!doc) return;

    const height = Math.max(
      doc.documentElement?.scrollHeight || 0,
      doc.body?.scrollHeight || 0,
    );
    if (height > 0) {
      this.frameHeightPx = height;
    }
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  // X / Okay - closes for this view only. No MarkPopupSeen call, so it's
  // eligible to show again next session.
  close(): void {
    this.isOpen = false;
  }

  // "Don't Show Again" - the only action that permanently suppresses it.
  suppressAndClose(): void {
    this.isOpen = false;
    if (!this.popupId) return;

    this.apiCallService
      .PostCallWithToken(null, 'MarketingPopup/MarkPopupSeen?PopupId=' + this.popupId)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: () => {},
        error: () => {},
      });
  }
}
