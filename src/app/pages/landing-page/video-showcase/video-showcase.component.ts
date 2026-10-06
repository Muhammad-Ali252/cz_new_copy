/*
 * Landing page - "Player Stories" customer video reviews (Casinoze).
 * - Loads CustomerVideoReview/GetActiveReviews only when the section is about to scroll into view.
 * - Posters only until the visitor presses play (preload="none", src is set on play), one player at a time.
 * - Desktop/tablet: framed stage player + filmstrip. Phone: swipe cards + full screen player.
 */
import { CommonModule } from '@angular/common';
import {
  AfterViewInit, ChangeDetectorRef, Component, ElementRef, HostListener, NgZone,
  OnDestroy, ViewChild, inject,
} from '@angular/core';
import { ApiCallService } from '../../../Services/api-call-service.service';

type LoadState = 'idle' | 'loading' | 'ready' | 'empty';

/** Public review shape returned by CustomerVideoReview/GetActiveReviews. */
export interface PublicVideoReview {
  Id: number;
  CustomerName: string; // "Ali K." - first name + last initial only
  LevelName: string;
  Title: string;
  ReviewText: string;
  PosterUrl: string;
  VideoUrl: string;
  DurationSeconds: number;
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

  @ViewChild('stageVideo') stageVideo?: ElementRef<HTMLVideoElement>;
  @ViewChild('sheetVideo') sheetVideo?: ElementRef<HTMLVideoElement>;
  @ViewChild('playlist') playlist?: ElementRef<HTMLElement>;

  state: LoadState = 'idle';
  reviews: PublicVideoReview[] = [];

  active = 0;            // review shown in the big player
  stagePlaying = false;  // stage <video> has a src and is playing / paused
  stageError = false;

  sheetIndex: number | null = null; // phone full-screen player
  sheetError = false;


  private observer?: IntersectionObserver;
  private mobileQuery?: MediaQueryList;
  private touchX = 0;
  private touchY = 0;
  private onMediaChange = () => this.zone.run(() => this.pauseAll());

  get current(): PublicVideoReview | null {
    return this.reviews[this.active] ?? null;
  }

  get sheetReview(): PublicVideoReview | null {
    return this.sheetIndex === null ? null : this.reviews[this.sheetIndex] ?? null;
  }

  ngAfterViewInit(): void {
    if (typeof window === 'undefined') return;

    if (typeof window.matchMedia === 'function') {
      this.mobileQuery = window.matchMedia('(max-width: 767px)');
      this.mobileQuery.addEventListener?.('change', this.onMediaChange);
    }

    if (!('IntersectionObserver' in window)) {
      this.load();
      return;
    }
    this.zone.runOutsideAngular(() => {
      this.observer = new IntersectionObserver(
        (entries) => {
          const visible = entries.some((e) => e.isIntersecting);
          this.zone.run(() => {
            if (visible && this.state === 'idle') this.load();
            if (!visible && this.state === 'ready') this.pauseStage(); // scrolled away
          });
        },
        { rootMargin: '300px 0px' },
      );
      this.observer.observe(this.host.nativeElement);
    });
  }

  ngOnDestroy(): void {
    this.observer?.disconnect();
    this.mobileQuery?.removeEventListener?.('change', this.onMediaChange);
    this.lockScroll(false);
  }

  /* ---------------- data ---------------- */

  private load(): void {
    this.state = 'loading';
    this.api.GetCallWithoutToken('CustomerVideoReview/GetActiveReviews').subscribe({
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
    this.active = 0;
    this.cdr.markForCheck();
  }

  /* ---------------- stage (tablet / desktop) ---------------- */

  select(i: number, autoplay = true): void {
    if (i < 0 || i >= this.reviews.length) return;
    if (i === this.active && this.stagePlaying) {
      this.togglePlay();
      return;
    }
    this.pauseStage();
    this.active = i;
    this.stagePlaying = false;
    this.stageError = false;
    if (autoplay) this.playStage();
    this.scrollPlaylistTo(i);
  }

  playStage(): void {
    this.closeSheet();
    this.stageError = false;
    this.stagePlaying = true; // renders <video> with src
    this.cdr.detectChanges();
    const v = this.stageVideo?.nativeElement;
    if (!v) return;
    v.play()?.catch(() => { /* user can press play on the controls */ });
  }

  togglePlay(): void {
    const v = this.stageVideo?.nativeElement;
    if (!this.stagePlaying || !v) {
      this.playStage();
      return;
    }
    v.paused ? v.play()?.catch(() => {}) : v.pause();
  }

  onStageEnded(): void {
    // move on to the next review but wait for the visitor to press play
    if (this.active < this.reviews.length - 1) this.select(this.active + 1, false);
  }

  onStageError(): void {
    this.stageError = true;
    this.stagePlaying = false;
  }

  private pauseStage(): void {
    this.stageVideo?.nativeElement?.pause();
  }

  private scrollPlaylistTo(i: number): void {
    const list = this.playlist?.nativeElement;
    const item = list?.querySelectorAll<HTMLElement>('[data-item]')[i];
    if (!list || !item) return;
    if (list.scrollWidth > list.clientWidth + 4) {
      // tablet: horizontal rail
      const left = item.offsetLeft - list.offsetLeft;
      if (left < list.scrollLeft || left + item.offsetWidth > list.scrollLeft + list.clientWidth) {
        list.scrollTo({ left: Math.max(0, left - 8), behavior: 'smooth' });
      }
      return;
    }
    const top = item.offsetTop - list.offsetTop;
    if (top < list.scrollTop || top + item.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTo({ top: Math.max(0, top - 8), behavior: 'smooth' });
    }
  }

  /* ---------------- phone sheet ---------------- */

  openSheet(i: number): void {
    this.pauseStage();
    this.sheetIndex = i;
    this.sheetError = false;
    this.lockScroll(true);
    this.cdr.detectChanges();
    this.sheetVideo?.nativeElement?.play()?.catch(() => {});
  }

  closeSheet(): void {
    if (this.sheetIndex === null) return;
    this.sheetVideo?.nativeElement?.pause();
    this.sheetIndex = null;
    this.lockScroll(false);
  }

  stepSheet(dir: 1 | -1): void {
    if (this.sheetIndex === null) return;
    const next = this.sheetIndex + dir;
    if (next < 0 || next >= this.reviews.length) return;
    this.sheetVideo?.nativeElement?.pause();
    this.sheetIndex = next;
    this.sheetError = false;
    this.cdr.detectChanges();
    this.sheetVideo?.nativeElement?.play()?.catch(() => {});
  }

  onTouchStart(e: TouchEvent): void {
    this.touchX = e.touches[0]?.clientX ?? 0;
    this.touchY = e.touches[0]?.clientY ?? 0;
  }

  onTouchEnd(e: TouchEvent): void {
    const t = e.changedTouches[0];
    if (!t) return;
    const dx = t.clientX - this.touchX;
    const dy = t.clientY - this.touchY;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy)) {
      this.stepSheet(dx < 0 ? 1 : -1);
    } else if (dy > 110 && Math.abs(dy) > Math.abs(dx)) {
      this.closeSheet(); // swipe down closes
    }
  }

  @HostListener('document:keydown', ['$event'])
  onKey(e: KeyboardEvent): void {
    if (this.sheetIndex === null) return;
    if (e.key === 'Escape') this.closeSheet();
    if (e.key === 'ArrowRight') this.stepSheet(1);
    if (e.key === 'ArrowLeft') this.stepSheet(-1);
  }

  private pauseAll(): void {
    this.pauseStage();
    this.closeSheet();
  }

  private lockScroll(on: boolean): void {
    if (typeof document === 'undefined') return;
    document.body.classList.toggle('vsc-no-scroll', on);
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

  trackById = (_: number, r: PublicVideoReview) => r.Id;
}
