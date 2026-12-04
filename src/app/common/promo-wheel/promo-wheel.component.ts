import { ChangeDetectorRef, Component, Input, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { NavigationEnd, Router } from '@angular/router';
import { Subject, filter, takeUntil } from 'rxjs';
import { ApiCallService } from '../../Services/api-call-service.service';

interface PromoWheelSegment {
  id: number;
  label: string;
  rewardType: string;
  rewardValue: number;
  displayOrder: number;
}

interface PromoWheelSvgSegment {
  pathData: string;
  fill: string;
  textColor: string;
  textTransform: string;
  textLines: { text: string; yOffset: number }[];
}

interface PromoWheelSpinResult {
  segmentId: number;
  label: string;
  rewardType: string;
  rewardValue: number;
}

interface PromoWheelHistoryRow {
  no: number;
  win: string;
  date: string;
}

// New, standalone component for the admin-configured Promo Wheel - a different
// feature from the existing daily Free Spin wheel (components/spinner/*), which
// this does NOT reuse or touch (only its SVG wedge/donut construction technique
// and two-phase spin animation approach are borrowed, re-implemented here with
// this project's own accent colors). Discovery pattern mirrors
// common/marketing-popup/marketing-popup.component.ts exactly: check once a
// token exists, re-checked on every route change (gated by `checked`) so login
// (a same-SPA navigation, no reload) is caught without needing a manual refresh.
@Component({
  selector: 'app-promo-wheel',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './promo-wheel.component.html',
  styleUrls: ['./promo-wheel.component.scss'],
})
export class PromoWheelComponent implements OnInit, OnDestroy {
  // false (default): the global popup - auto-shown via app.component.html when
  // an active wheel is found - a small "you've got a free wheel" announcement,
  // not the wheel itself.
  // true: embedded directly on its own page (/dashboard/promo-wheel) - always
  // rendered, showing a locked state until an active wheel is found.
  @Input() inline = false;

  isOpen = false;
  promoWheelId = 0;
  title = '';
  segments: PromoWheelSegment[] = [];
  svgSegmentsData: PromoWheelSvgSegment[] = [];

  rotationDeg = 0;
  isSpinning = false;
  result: PromoWheelSpinResult | null = null;
  // Index of the segment the arrow actually stopped on - drives both the
  // blink-then-glow highlight on the wheel and is cleared on the next spin.
  highlightedIndex: number | null = null;

  // Spin history for the Reward Status panel (inline mode only) - every Promo
  // Wheel this customer has already spun, same No/Win/Date shape as the
  // default wheel's own Spin History table.
  history: PromoWheelHistoryRow[] = [];

  private destroy$ = new Subject<void>();
  private checked = false;

  constructor(
    private apiCallService: ApiCallService,
    private router: Router,
    private cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.checkForWheel();

    this.router.events
      .pipe(
        filter((e) => e instanceof NavigationEnd),
        takeUntil(this.destroy$),
      )
      .subscribe(() => this.checkForWheel());

    if (this.inline) {
      this.loadHistory();
    }
  }

  private loadHistory(): void {
    this.apiCallService
      .PostCallWithToken(null, 'PromoWheel/GetMyPromoWheelHistory')
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (response: any) => {
          if (response && response.responseCode === 200) {
            this.history = (response.data || []).map((row: any) => ({
              no: row.No ?? row.no,
              win: row.Win ?? row.win,
              date: row.Date ?? row.date,
            }));
            this.cdr.markForCheck();
          }
        },
        error: () => {},
      });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  private checkForWheel(): void {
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
      .PostCallWithToken(null, 'PromoWheel/GetMyActiveWheel')
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (response: any) => {
          if (response && response.responseCode === 200 && response.data) {
            this.promoWheelId = response.data.PromoWheelId ?? response.data.promoWheelId;
            this.title = response.data.Title ?? response.data.title;
            this.segments = (response.data.Segments ?? response.data.segments ?? [])
              .map((s: any) => ({
                id: s.Id ?? s.id,
                label: s.Label ?? s.label,
                rewardType: s.RewardType ?? s.rewardType ?? '',
                rewardValue: Number(s.RewardValue ?? s.rewardValue ?? 0),
                displayOrder: s.DisplayOrder ?? s.displayOrder ?? 0,
              }))
              .sort((a: PromoWheelSegment, b: PromoWheelSegment) => a.displayOrder - b.displayOrder);
            this.isOpen = this.segments.length > 0;
            this.buildSvgSegments();
            this.cdr.markForCheck();
          }
        },
        error: () => {},
      });
  }

  // Same FULL-PIE wedge construction and exact alternating navy fill as
  // components/spinner/spinner.component.ts's own segmentPath()/segmentFill()
  // (plain `M center L start A end Z` triangles meeting at the center, no
  // donut hole, no special white/black treatment for any segment - the daily
  // wheel never singles one out that way, so this shouldn't either), just
  // with this feature's own 4-wedge count instead of the daily wheel's 10.
  private buildSvgSegments(): void {
    const count = this.segments.length;
    this.svgSegmentsData = [];
    if (count === 0) return;

    const CX = 180, CY = 180;
    const R = 173;
    const SEG_ANG = 360 / count;
    const START_ANG = -90 - SEG_ANG / 2;

    const pt = (r: number, angDeg: number) => {
      const rad = (angDeg * Math.PI) / 180;
      return { x: CX + r * Math.cos(rad), y: CY + r * Math.sin(rad) };
    };

    this.svgSegmentsData = this.segments.map((seg, i) => {
      const fill = i % 2 === 0 ? '#15203a' : '#1f2d4d';
      const textColor = '#FFFFFF';

      const a1 = START_ANG + i * SEG_ANG;
      const a2 = START_ANG + (i + 1) * SEG_ANG;
      const start = pt(R, a1);
      const end = pt(R, a2);
      const large = SEG_ANG > 180 ? 1 : 0;

      const pathData =
        `M ${CX} ${CY} L ${start.x.toFixed(2)} ${start.y.toFixed(2)} ` +
        `A ${R} ${R} 0 ${large} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)} Z`;

      const midAngleDeg = START_ANG + i * SEG_ANG + SEG_ANG / 2;
      const rText = R / 2;
      const rotateText = midAngleDeg + 90;

      const lines = this.displayLines(seg);
      const textLines = lines.map((line, j) => ({
        text: line,
        yOffset: (j - (lines.length - 1) / 2) * 15,
      }));

      return {
        pathData,
        fill,
        textColor,
        textTransform: `rotate(${rotateText}, ${CX}, ${CY}) translate(${CX}, ${CY - rText})`,
        textLines,
      };
    });
  }

  // What each segment's wedge actually says, derived from its reward type/value -
  // the admin only configures the VALUE, not any custom text.
  private displayLines(seg: PromoWheelSegment): string[] {
    const amount = Number.isInteger(seg.rewardValue) ? String(seg.rewardValue) : seg.rewardValue.toFixed(2);
    switch (seg.rewardType) {
      case 'MainWalletCredit':
        return [`$${amount}`, 'Wallet'];
      case 'BonusWalletCredit':
        return [`$${amount}`, 'Bonus'];
      case 'DepositPercentageBoost':
        return [`+${amount}%`, 'Deposit'];
      default:
        return ['TRY', 'AGAIN'];
    }
  }

  trackBySvgSegmentId(index: number): number {
    return index;
  }

  trackByIndex(index: number): number {
    return index;
  }

  trackByHistoryNo(index: number, item: PromoWheelHistoryRow): number {
    return item.no;
  }

  spin(): void {
    // Guards against a second Spin request firing while one is already in
    // flight or already resolved - the hub is a div with role="button", not a
    // real disabled <button>, so nothing else stops a double-click here.
    if (this.isSpinning || !!this.result || !this.promoWheelId || !this.segments.length) {
      return;
    }
    this.isSpinning = true;
    this.result = null;
    this.highlightedIndex = null;

    this.apiCallService
      .PostCallWithToken(null, 'PromoWheel/Spin?promoWheelId=' + this.promoWheelId)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (response: any) => {
          if (response && response.responseCode === 200 && response.data) {
            // Spin returns a plain VM (not a hand-built Dictionary) - read both
            // casings defensively anyway, same convention as elsewhere.
            const data = response.data;
            const won: PromoWheelSpinResult = {
              segmentId: data.segmentId ?? data.SegmentId,
              label: data.label ?? data.Label,
              rewardType: data.rewardType ?? data.RewardType,
              rewardValue: data.rewardValue ?? data.RewardValue,
            };
            this.animateToSegment(won);
          } else {
            this.isSpinning = false;
          }
        },
        error: () => {
          this.isSpinning = false;
        },
      });
  }

  // Drives rotationDeg itself frame-by-frame (same two-phase fast-then-decelerate
  // feel as components/spinner/spinner.component.ts's own spin animation)
  // instead of handing one big rotation to a CSS transition and separately
  // guessing its duration with a setTimeout - a CSS transition's actual
  // on-screen finish time isn't guaranteed to line up with a same-duration
  // setTimeout, which can make the highlight/blink fire a beat early.
  private animateToSegment(won: PromoWheelSpinResult): void {
    const index = this.segments.findIndex((s) => s.id === won.segmentId);
    const count = this.segments.length || 1;
    const sliceDeg = 360 / count;

    // buildSvgSegments() centers segment 0 directly under the fixed top pointer
    // when rotationDeg is 0 (its START_ANG = -90 - SEG_ANG/2 puts segment i's
    // middle at -90 + i*SEG_ANG), and each following index sits sliceDeg further
    // CLOCKWISE from there. So bringing index under the pointer needs the wheel
    // rotated COUNTER-clockwise by index*sliceDeg, i.e. to a final rotation that
    // is congruent to -index*sliceDeg (mod 360) - not index*sliceDeg + sliceDeg/2,
    // which would land the pointer half a segment off for every spin.
    const targetMod = index >= 0 ? ((360 - ((index * sliceDeg) % 360)) % 360) : 0;

    // Several full spins for a visible spinning effect, plus whatever forward
    // delta reaches the target segment - always added on top of the current
    // rotation so it always turns forward, never snaps backward.
    const fullTurns = 5 * 360;
    const currentMod = ((this.rotationDeg % 360) + 360) % 360;
    const delta = ((targetMod - currentMod) % 360 + 360) % 360;
    const totalDistance = fullTurns + delta;

    const initialRotation = this.rotationDeg;
    const finalRotation = initialRotation + totalDistance;

    // Same split as the default wheel: a fast ~85%-of-the-distance phase, then a
    // slower cubic ease-out phase for the remaining 15% - an actual "spinning
    // down" feel instead of one flat easing curve across the whole spin.
    const FAST_PHASE_DURATION = 4000;
    const SLOW_PHASE_DURATION = 3000;
    const TOTAL_DURATION = FAST_PHASE_DURATION + SLOW_PHASE_DURATION;
    const FAST_FRACTION = 0.85;

    const startTime = performance.now();

    const animate = (currentTime: number): void => {
      const elapsed = currentTime - startTime;

      if (elapsed < TOTAL_DURATION) {
        if (elapsed <= FAST_PHASE_DURATION) {
          const fastProgress = elapsed / FAST_PHASE_DURATION;
          this.rotationDeg = initialRotation + totalDistance * FAST_FRACTION * fastProgress;
        } else {
          const slowProgress = (elapsed - FAST_PHASE_DURATION) / SLOW_PHASE_DURATION;
          const easedProgress = 1 - Math.pow(1 - slowProgress, 3);
          this.rotationDeg =
            initialRotation +
            totalDistance * FAST_FRACTION +
            totalDistance * (1 - FAST_FRACTION) * easedProgress;
        }
        // Forces this frame's rotationDeg to actually paint right now, same as
        // components/spinner/spinner.component.ts's own animate() loop -
        // without this, rapid-fire rAF callbacks rely on Angular's own
        // (coalesced/batched) zone-triggered change detection, which can skip
        // painting several intermediate frames under load.
        this.cdr.detectChanges();
        requestAnimationFrame(animate);
      } else {
        this.rotationDeg = finalRotation;
        this.isSpinning = false;
        this.result = won;
        this.highlightedIndex = index >= 0 ? index : null;
        this.cdr.detectChanges();
        this.loadHistory();
      }
    };

    requestAnimationFrame(animate);
  }

  get isNoWinResult(): boolean {
    return this.result?.rewardType === 'NoWin';
  }

  close(): void {
    this.isOpen = false;
    this.highlightedIndex = null;
  }

  // The popup (non-inline instance, auto-shown on login/refresh) is just a
  // "you've got a promo wheel" announcement, not the wheel itself - the wheel
  // only lives on its own page (this same component embedded with
  // [inline]="true" there). Clicking its button sends the customer there and
  // dismisses the announcement so it doesn't linger behind the new page.
  goToWheel(): void {
    this.close();
    this.router.navigate(['/dashboard/promo-wheel']);
  }
}
