/*
 * Landing page - "Player Stories" customer video reviews (Casinoze).
 * - Loads CustomerReview/GetApprovedReviews only when the section is about to scroll into view.
 * - Carousel like the text testimonials above it: center card is active and plays (muted, no
 *   click needed), side cards show a static video thumbnail only. Auto-advances on a timer (and
 *   immediately once the center video ends); prev/next arrows and clicking a side card also move it.
 * - Only up to 5 <video> elements ever exist in the DOM at once, so nothing off-slide downloads.
 */
import { CommonModule } from '@angular/common';
import {
  AfterViewInit, ChangeDetectorRef, Component, ElementRef, NgZone, OnDestroy, inject,
} from '@angular/core';
import { ApiCallService } from '../../../Services/api-call-service.service';

type LoadState = 'idle' | 'loading' | 'ready' | 'empty';
type CardRole = 'farLeft' | 'left' | 'center' | 'right' | 'farRight';
const AUTO_SLIDE_MS = 7000;
const ROLE_BY_OFFSET: Record<number, CardRole> = { [-2]: 'farLeft', [-1]: 'left', [0]: 'center', [1]: 'right', [2]: 'farRight' };

/** Public review shape returned by CustomerReview/GetApprovedReviews. */
export interface PublicVideoReview {
  Id: number;
  CustomerName: string; // "Ali K." - first name + last initial only
  LevelName: string;
  ReviewText: string;
  VideoUrl: string;
  DurationSeconds: number;
}

interface VisibleCard {
  r: PublicVideoReview;
  role: CardRole;
  idx: number;
}

@Component({
  selector: 'app-video-showcase',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './video-showcase.component.html',
  styleUrl: './video-showcase.component.scss',
})
export class VideoShowcaseComponent implements AfterViewInit, OnDestroy {
  private api = inject(ApiCallService);
  private host = inject(ElementRef<HTMLElement>);
  private zone = inject(NgZone);
  private cdr = inject(ChangeDetectorRef);

  state: LoadState = 'idle';
  reviews: PublicVideoReview[] = [];
  currentIndex = 0;
  mutedMap: Record<number, boolean> = {};
  pausedMap: Record<number, boolean> = {};

  private observer?: IntersectionObserver;
  private inView = false;
  private autoTimer?: ReturnType<typeof setInterval>;

  get cards(): VisibleCard[] {
    const n = this.reviews.length;
    if (n === 0) return [];
    let offsets: number[];
    if (n === 1) offsets = [0];
    else if (n === 2) offsets = [0, 1];
    else if (n === 3) offsets = [-1, 0, 1];
    else if (n === 4) offsets = [-1, 0, 1, 2];
    else offsets = [-2, -1, 0, 1, 2];

    return offsets.map((o) => {
      const idx = ((this.currentIndex + o) % n + n) % n;
      return { r: this.reviews[idx], role: ROLE_BY_OFFSET[o], idx };
    });
  }

  private startEvents = ['scroll', 'wheel', 'pointerdown', 'touchstart', 'keydown'];
  private startTimer?: ReturnType<typeof setTimeout>;
  private watching = false;

  ngAfterViewInit(): void {
    if (typeof window === 'undefined') return;

    // The review videos are large (tens of MB). Start watching for the section only after
    // the visitor first scrolls/taps/types (or after 15s), so the first page load stays light
    // and the section doesn't pop in and push the games list down while the page is loading.
    this.zone.runOutsideAngular(() => {
      this.startEvents.forEach((ev) =>
        window.addEventListener(ev, this.startWatching, { passive: true, once: true }),
      );
      this.startTimer = setTimeout(this.startWatching, 15000);
    });
  }

  private startWatching = (): void => {
    if (this.watching) return;
    this.watching = true;
    this.removeStartListeners();

    if (!('IntersectionObserver' in window)) {
      this.zone.run(() => this.load());
      return;
    }
    this.zone.runOutsideAngular(() => {
      this.observer = new IntersectionObserver(
        (entries) => {
          const inView = entries.some((e) => e.isIntersecting);
          this.zone.run(() => {
            this.inView = inView;
            if (inView && this.state === 'idle') this.load();
            else if (inView && this.state === 'ready') { this.playCenter(); this.startAutoSlide(); }
            else if (!inView) { this.pauseAll(); this.stopAutoSlide(); }
          });
        },
        { rootMargin: '150px 0px', threshold: 0.25 },
      );
      this.observer.observe(this.host.nativeElement);
    });
  };

  private removeStartListeners(): void {
    if (this.startTimer) { clearTimeout(this.startTimer); this.startTimer = undefined; }
    if (typeof window === 'undefined') return;
    this.startEvents.forEach((ev) => window.removeEventListener(ev, this.startWatching));
  }

  ngOnDestroy(): void {
    this.removeStartListeners();
    this.observer?.disconnect();
    this.stopAutoSlide();
  }

  /* ---------------- data ---------------- */

  private load(): void {
    this.state = 'loading';
    this.api.GetCallWithoutToken('CustomerReview/GetApprovedReviews').subscribe({
      next: (res: any) => {
        const code = res?.responseCode ?? res?.ResponseCode;
        const data = res?.data ?? res?.Data;
        this.apply(code === 200 && Array.isArray(data) ? data : []);
      },
      error: () => this.apply([]),
    });
  }

  private apply(list: PublicVideoReview[]): void {
    this.reviews = (list || []).filter((r) => !!r && !!r.VideoUrl);
    this.state = this.reviews.length ? 'ready' : 'empty';
    this.currentIndex = 0;
    this.cdr.detectChanges();
    if (this.inView) { this.playCenter(); this.startAutoSlide(); }
  }

  /* ---------------- carousel ---------------- */

  next(): void {
    if (this.reviews.length < 2) return;
    this.currentIndex = (this.currentIndex + 1) % this.reviews.length;
    this.afterMove();
  }

  prev(): void {
    if (this.reviews.length < 2) return;
    this.currentIndex = (this.currentIndex - 1 + this.reviews.length) % this.reviews.length;
    this.afterMove();
  }

  goTo(idx: number): void {
    if (idx === this.currentIndex) return;
    this.currentIndex = idx;
    this.afterMove();
  }

  private afterMove(): void {
    const before = this.captureRects();
    this.cdr.detectChanges();
    this.playCenter();
    this.startAutoSlide();
    requestAnimationFrame(() => this.playFlip(before));
  }

  /// FLIP animation: record each card's position before the reorder, then after Angular has
  /// moved the DOM nodes, nudge them back to their old spot and transition to the new one -
  /// this is what makes cards visibly slide into place instead of just swapping content.
  private captureRects(): Map<number, DOMRect> {
    const map = new Map<number, DOMRect>();
    const els = Array.from(this.host.nativeElement.querySelectorAll('[data-cid]')) as HTMLElement[];
    els.forEach((el) => map.set(Number(el.dataset['cid']), el.getBoundingClientRect()));
    return map;
  }

  private playFlip(before: Map<number, DOMRect>): void {
    const els = Array.from(this.host.nativeElement.querySelectorAll('[data-cid]')) as HTMLElement[];
    els.forEach((el) => {
      const prev = before.get(Number(el.dataset['cid']));
      if (!prev) return;
      const now = el.getBoundingClientRect();
      const dx = prev.left - now.left;
      if (Math.abs(dx) < 1) return;
      el.style.transition = 'none';
      el.style.setProperty('--flipx', `${dx}px`);
      void el.getBoundingClientRect(); // force reflow before animating back
      requestAnimationFrame(() => {
        el.style.transition = '';
        el.style.setProperty('--flipx', '0px');
      });
    });
  }

  private startAutoSlide(): void {
    this.stopAutoSlide();
    if (this.reviews.length < 2) return;
    this.autoTimer = setInterval(() => this.next(), AUTO_SLIDE_MS);
  }

  private stopAutoSlide(): void {
    if (this.autoTimer) { clearInterval(this.autoTimer); this.autoTimer = undefined; }
  }

  private playCenter(): void {
    if (!this.inView) return;
    const vids = Array.from(this.host.nativeElement.querySelectorAll('video[data-role]')) as HTMLVideoElement[];
    vids.forEach((v) => {
      if (v.dataset['role'] === 'center') {
        v.muted = this.isMuted(this.idFor(v));
        v.play()?.catch(() => { /* autoplay can be blocked; poster + controls remain visible */ });
      } else {
        v.pause();
      }
    });
  }

  private pauseAll(): void {
    const vids = Array.from(this.host.nativeElement.querySelectorAll('video[data-role]')) as HTMLVideoElement[];
    vids.forEach((v) => v.pause());
  }

  private idFor(v: HTMLVideoElement): number {
    return Number(v.dataset['id']);
  }

  /// The center video finished - move on right away instead of waiting out the timer.
  onEnded(_idx: number): void {
    // no-op: the video loops (see template); the auto-slide timer alone decides pacing,
    // so a short clip doesn't jump the carousel ahead of the full 7s dwell time.
  }

  /* ---------------- per-card controls ---------------- */

  isMuted(id: number): boolean {
    return this.mutedMap[id] !== false;
  }

  toggleMute(id: number, v: HTMLVideoElement, ev: Event): void {
    ev.stopPropagation();
    const next = !this.isMuted(id);
    this.mutedMap[id] = next;
    v.muted = next;
  }

  isPaused(id: number): boolean {
    return !!this.pausedMap[id];
  }

  /// Clicking the center card pauses/resumes it; clicking a side card jumps to it.
  onCardClick(card: VisibleCard, v: HTMLVideoElement): void {
    if (card.role !== 'center') {
      this.goTo(card.idx);
      return;
    }
    v.paused ? v.play()?.catch(() => {}) : v.pause();
  }

  onPlay(id: number): void {
    this.pausedMap[id] = false;
  }

  onPause(id: number): void {
    this.pausedMap[id] = true;
  }

  /* ---------------- helpers ---------------- */

  duration(sec: number): string {
    const s = Math.max(0, Math.round(sec || 0));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }

  initials(name: string): string {
    return (name || '?').replace(/\./g, '').split(' ').filter(Boolean).map((p) => p[0]).join('').slice(0, 2).toUpperCase();
  }

  levelClass(level: string): string {
    const l = (level || '').toLowerCase();
    for (const k of ['bronze', 'silver', 'gold', 'platinum', 'diamond']) if (l.includes(k)) return 'lv-' + k;
    return 'lv-default';
  }

  trackByRole = (_: number, c: VisibleCard) => c.r.Id;
}
