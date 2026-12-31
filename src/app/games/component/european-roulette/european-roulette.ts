import { Component, HostListener, OnDestroy, OnInit, ViewChild, computed, effect, inject, signal } from '@angular/core';
import { Subject, takeUntil } from 'rxjs';
import { GameEngineApiService } from '../../../Services/game-engine-api.service';
import { GameWalletPanelComponent } from '../../shared/game-wallet-panel/game-wallet-panel.component';
import { GameBackButtonComponent } from '../../shared/game-back-button/game-back-button.component';
import { GameBetLimitsService } from '../../../Services/game-bet-limits.service';
import { GameToastService } from '../../../Services/game-toast.service';
import { GameLoadingScreenComponent } from '../../shared/game-loading-screen/game-loading-screen.component';
import { VaultWinService } from '../../../Services/vault-win.service';

/* ------------------------------------------------------------------ */
/*  Types & constants                                                  */
/* ------------------------------------------------------------------ */

/** Rectangle in "board units" for the layout: [x0, y0, x1, y1]. */
type Rect = [number, number, number, number];
type Kind = 'zero' | 'num' | 'col' | 'dozen' | 'even' | 'red' | 'black' | 'hot';
type Color = 'red' | 'black' | 'green';
type Style = Record<string, string>;

interface Spot {
  key: string;
  nums: number[];
  rect: Rect;
  kind: Kind;
  label: string;
  /** Number for straight-up cells (num / zero), otherwise -1. */
  n: number;
}
interface Announced {
  id: string;
  label: string;
  rect: Rect;
  bets: number[][];
}
interface TrackCell {
  n: number;
  rect: Rect;
  cap: boolean;
}
interface Pocket {
  n: number;
  a: number;
  d: string;
  inner: string;
  fill: string;
  innerFill: string;
}
interface Piece {
  key: string;
  amt: number;
}
interface SpinAnim {
  start: number;
  dur: number;
  w0: number;
  wTot: number;
  idx: number;
  d: number;
  result: number;
  lastTickCell: number;
  lastTickAt: number;
}

const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
/** European single-zero wheel order (clockwise). */
const WHEEL = [
  0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14,
  31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26,
];
const STEP = 360 / 37;
const BW = 14;
const BH = 7.6;
const TY = 2.6;
const GAME_CODE = 'EUROPEANROULETTE';
const MIN_BET = 1;
const MAX_BET = 100;
const START_BALANCE = 1000;
const CHIPS = [25, 50, 1, 5, 10];
const CHIP_DENOMS = [1, 5, 10, 25, 50, 100];
const R_OUT = 152; // ball radius on the dark walnut outer track (svg units)
const R_IN = 98; // ball radius resting in a pocket
const SPIN_MS = 8000;
const LOCK_P = 0.8; // progress at which ball drops into its pocket

const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const keyOf = (nums: number[]) => [...nums].sort((a, b) => a - b).join('-');
const rowOf = (n: number) => 2 - ((n - 1) % 3); // 0 = top row (3,6,9...), 2 = bottom row (1,4,7...)
const colOf = (n: number) => Math.floor((n - 1) / 3);
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

function colorOf(n: number): Color {
  return n === 0 ? 'green' : RED.has(n) ? 'red' : 'black';
}

/* ------------------------------------------------------------------ */
/*  Board geometry                                                     */
/* ------------------------------------------------------------------ */

function buildSpots(): Spot[] {
  const s: Spot[] = [];
  const add = (nums: number[], rect: Rect, kind: Kind, label = '', n = -1) =>
    s.push({ key: keyOf(nums), nums, rect, kind, label, n });

  add([0], [0, TY, 1, TY + 3], 'zero', '0', 0);
  for (const n of range(1, 36)) {
    const c = colOf(n);
    const r = rowOf(n);
    add([n], [1 + c, TY + r, 2 + c, TY + r + 1], 'num', String(n), n);
  }
  for (const r of [0, 1, 2]) {
    add(range(1, 36).filter((n) => rowOf(n) === r), [13, TY + r, 14, TY + r + 1], 'col', '2 to 1');
  }
  ['1st TWELVE', '2nd TWELVE', '3rd TWELVE'].forEach((label, d) =>
    add(range(d * 12 + 1, d * 12 + 12), [1 + 4 * d, TY + 3, 5 + 4 * d, TY + 4], 'dozen', label),
  );
  const outside: [string, number[], Kind][] = [
    ['1 to 18', range(1, 18), 'even'],
    ['EVEN', range(1, 36).filter((n) => n % 2 === 0), 'even'],
    ['RED', range(1, 36).filter((n) => RED.has(n)), 'red'],
    ['BLACK', range(1, 36).filter((n) => !RED.has(n)), 'black'],
    ['ODD', range(1, 36).filter((n) => n % 2 === 1), 'even'],
    ['19 to 36', range(19, 36), 'even'],
  ];
  outside.forEach(([label, nums, kind], i) =>
    add(nums, [1 + 2 * i, TY + 4, 3 + 2 * i, TY + 5], kind, label),
  );

  // Inside-bet hot spots placed on the lines between numbers.
  const hot = (nums: number[], cx: number, cy: number, hw: number, hh: number) =>
    add(nums, [cx - hw, TY + cy - hh, cx + hw, TY + cy + hh], 'hot');
  for (const n of range(1, 33)) hot([n, n + 3], 2 + colOf(n), rowOf(n) + 0.5, 0.16, 0.3);
  for (const n of range(1, 35).filter((n) => n % 3 !== 0))
    hot([n, n + 1], colOf(n) + 1.5, rowOf(n), 0.3, 0.16);
  for (const n of range(1, 32).filter((n) => n % 3 !== 0))
    hot([n, n + 1, n + 3, n + 4], 2 + colOf(n), rowOf(n), 0.19, 0.19);
  for (let n = 1; n <= 34; n += 3) hot([n, n + 1, n + 2], colOf(n) + 1.5, 3, 0.3, 0.16);
  for (let n = 1; n <= 31; n += 3) hot(range(n, n + 5), 2 + colOf(n), 3, 0.19, 0.19);
  for (const n of [1, 2, 3]) hot([0, n], 1, rowOf(n) + 0.5, 0.16, 0.3);
  hot([0, 1, 2], 1, 2, 0.19, 0.19);
  hot([0, 2, 3], 1, 1, 0.19, 0.19);
  hot([0, 1, 2, 3], 1, 3, 0.19, 0.19);
  return s;
}

const TRACK_X0 = 1.9;
const TRACK_W = 10.6;
const TRACK_CW = TRACK_W / 18;

function buildTrack(): TrackCell[] {
  const cells: TrackCell[] = [{ n: 0, rect: [1.0, 0, TRACK_X0, 2], cap: true }];
  for (let i = 0; i < 18; i++) {
    const x0 = TRACK_X0 + i * TRACK_CW;
    cells.push({ n: WHEEL[1 + i], rect: [x0, 0, x0 + TRACK_CW, 0.7], cap: false });
    cells.push({ n: WHEEL[36 - i], rect: [x0, 1.3, x0 + TRACK_CW, 2], cap: false });
  }
  return cells;
}

const ANNOUNCED: Announced[] = [
  {
    id: 'voisins',
    label: 'VOISINS DU ZERO',
    rect: [1.75, 0.7, 4.75, 1.3],
    bets: [[0, 2, 3], [0, 2, 3], [4, 7], [12, 15], [18, 21], [19, 22], [25, 26, 28, 29], [25, 26, 28, 29], [32, 35]],
  },
  {
    id: 'black',
    label: 'BLACK SPLITES',
    rect: [4.75, 0.7, 7.2, 1.3],
    bets: [[8, 11], [10, 13], [17, 20], [26, 29], [28, 31]],
  },
  {
    id: 'red',
    label: 'RED SPLITES',
    rect: [7.2, 0.7, 9.55, 1.3],
    bets: [[9, 12], [16, 19], [18, 21], [27, 30]],
  },
  {
    id: 'tiers',
    label: 'TIERS DU CYLINDRE',
    rect: [9.55, 0.7, TRACK_X0 + TRACK_W - 0.1, 1.3],
    bets: [[5, 8], [10, 11], [13, 16], [23, 24], [27, 30], [33, 36]],
  },
];

function place(r: Rect): Style {
  const [x0, y0, x1, y1] = r;
  return {
    left: `${(x0 / BW) * 100}%`,
    top: `${(y0 / BH) * 100}%`,
    width: `${((x1 - x0) / BW) * 100}%`,
    height: `${((y1 - y0) / BH) * 100}%`,
  };
}

/* ------------------------------------------------------------------ */
/*  Wheel geometry (SVG, 0° = top, clockwise)                          */
/* ------------------------------------------------------------------ */

function pt(a: number, r: number): string {
  const rad = (a * Math.PI) / 180;
  return `${(r * Math.sin(rad)).toFixed(2)} ${(-r * Math.cos(rad)).toFixed(2)}`;
}
function arc(a0: number, a1: number, r0: number, r1: number): string {
  return `M${pt(a0, r1)} A${r1} ${r1} 0 0 1 ${pt(a1, r1)} L${pt(a1, r0)} A${r0} ${r0} 0 0 0 ${pt(a0, r0)}Z`;
}
function buildPockets(): Pocket[] {
  const fills: Record<Color, [string, string]> = {
    red: ['#cc1a22', '#7d0e13'],
    black: ['#181818', '#070707'],
    green: ['#169c38', '#0a591e'],
  };
  return WHEEL.map((n, i) => {
    const a = i * STEP;
    const [fill, innerFill] = fills[colorOf(n)];
    return {
      n,
      a,
      d: arc(a - STEP / 2, a + STEP / 2, 107, 130),
      inner: arc(a - STEP / 2, a + STEP / 2, 88, 107),
      fill,
      innerFill,
    };
  });
}

function load<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : (JSON.parse(v) as T);
  } catch {
    return fallback;
  }
}

/* ------------------------------------------------------------------ */
/*  Component                                                          */
/* ------------------------------------------------------------------ */

@Component({
  selector: 'app-european-roulette',
  standalone: true,
  imports: [GameWalletPanelComponent, GameBackButtonComponent, GameLoadingScreenComponent],
  templateUrl: './european-roulette.html',
  styleUrl: './european-roulette.css',
})
export class EuropeanRouletteComponent implements OnInit, OnDestroy {
  private vaultWin = inject(VaultWinService);
  @ViewChild('walletPanel') walletPanel!: GameWalletPanelComponent;
  isLoading = signal(true);
  private readonly destroy$ = new Subject<void>();
  private engine = inject(GameEngineApiService);
  private betLimits = inject(GameBetLimitsService);
  private toastr = inject(GameToastService).forGame('european-roulette');
  customerId = typeof localStorage !== 'undefined' ? (localStorage.getItem('customerId') || '') : '';

  readonly chips = CHIPS;
  minBet = MIN_BET;
  maxBet = MAX_BET;
  readonly spots = buildSpots();
  readonly spotMap = new Map(this.spots.map((s) => [s.key, s]));
  readonly track = buildTrack();
  readonly announced = ANNOUNCED;
  readonly pockets = buildPockets();
  readonly deflectors = range(0, 7).map((i) => i * 45 + 22.5);
  readonly colorOf = colorOf;

  /* ---- state ---- */
  readonly portrait = signal(this.isPortrait());
  // Real game-wallet balance now (see <app-game-wallet-panel> binding in the template) - no
  // longer a local demo signal persisted to localStorage.
  readonly balance = signal<number>(0);
  readonly bets = signal<Record<string, number>>({});
  readonly chip = signal(1);
  readonly view = signal<'table' | 'wheel'>('table');
  readonly phase = signal<'idle' | 'spinning' | 'result'>('idle');
  readonly postRound = signal(false);
  readonly results = signal<number[]>(load('er_hist', [] as number[]));
  readonly lastWin = signal<number | null>(null);
  readonly winAmount = signal(0);
  readonly spinBet = signal(0);
  readonly hover = signal<number[] | null>(null);
  readonly toast = signal<string | null>(null);
  readonly banner = signal<number>(0);
  readonly sound = signal<boolean>(load('er_sound', true));
  readonly showInfo = signal(false);
  readonly clock = signal(this.time());
  readonly canUndo = signal(false);
  readonly hasLast = signal(false);

  readonly wheelAngle = signal(0);
  readonly ballAngle = signal(0);
  readonly ballR = signal(R_OUT);
  readonly ballOn = signal(false);

  /* ---- derived ---- */
  readonly totalBet = computed(() => Object.values(this.bets()).reduce((a, b) => a + b, 0));
  readonly shownBet = computed(() =>
    this.phase() !== 'idle' || this.postRound() ? this.spinBet() : this.totalBet(),
  );
  readonly busy = computed(() => this.phase() !== 'idle');
  readonly hl = computed(() => new Set(this.hover() ?? []));
  readonly spotLayout = computed(() => this.spots.map((s) => ({ s, st: place(s.rect) })));
  readonly trackLayout = computed(() => this.track.map((c) => ({ c, st: place(c.rect) })));
  readonly announcedLayout = computed(() => this.announced.map((a) => ({ a, st: place(a.rect) })));
  readonly trackBg = computed(() => place([1.0, 0, TRACK_X0 + TRACK_W, 2]));
  readonly chipLayout = computed(() => {
    return Object.entries(this.bets()).map(([k, a]) => {
      const r = this.spotMap.get(k)!.rect;
      const cx = (r[0] + r[2]) / 2;
      const cy = (r[1] + r[3]) / 2;
      const st = place([cx, cy, cx, cy]);
      return { k, a, left: st['left'], top: st['top'], c: this.chipValueFor(a) };
    });
  });
  readonly ballX = computed(() => this.ballR() * Math.sin((this.ballAngle() * Math.PI) / 180));
  readonly ballY = computed(() => -this.ballR() * Math.cos((this.ballAngle() * Math.PI) / 180));
  readonly lastParity = computed(() => {
    const n = this.lastWin();
    if (n === null) return '';
    return n === 0 ? 'ZERO' : n % 2 === 0 ? 'EVEN' : 'ODD';
  });

  private undoStack: Piece[][] = [];
  private lastBets: Record<string, number> = {};
  private pendingResult: { winAmount: number; currentBalance: number } | null = null;
  private pendingStake = 0;
  private anim: SpinAnim | null = null;
  private raf = 0;
  private resultTimer: ReturnType<typeof setTimeout> | undefined;
  private toastTimer: ReturnType<typeof setTimeout> | undefined;
  private bannerTimer: ReturnType<typeof setTimeout> | undefined;
  private clockTimer =
    typeof window !== 'undefined' ? setInterval(() => this.clock.set(this.time()), 15000) : undefined;
  private audio?: AudioContext;

  constructor() {
    effect(() => {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('er_hist', JSON.stringify(this.results().slice(0, 50)));
      }
    });
    effect(() => {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('er_sound', JSON.stringify(this.sound()));
      }
    });
  }

  ngOnInit(): void {
    this.betLimits.load(GAME_CODE).then((l) => {
      this.minBet = l.minBet;
      this.maxBet = l.maxBet;
      this.chip.set(this.clampChip(this.chip()));
    });
  }

  private clampChip(amount: number): number {
    if (!Number.isFinite(amount)) return this.minBet;
    return Math.min(this.maxBet, Math.max(this.minBet, amount));
  }

  setChip(amount: number): void {
    this.chip.set(this.clampChip(amount));
  }

  ngOnDestroy(): void {
    if (typeof cancelAnimationFrame !== 'undefined') cancelAnimationFrame(this.raf);
    if (this.clockTimer) clearInterval(this.clockTimer);
    clearTimeout(this.resultTimer);
    clearTimeout(this.toastTimer);
    clearTimeout(this.bannerTimer);
    this.audio?.close();
    this.destroy$.next();
    this.destroy$.complete();
  }

  /* ---------------- environment ---------------- */

  @HostListener('window:resize')
  @HostListener('window:orientationchange')
  onResize(): void {
    this.portrait.set(this.isPortrait());
  }

  @HostListener('window:keydown', ['$event'])
  onKey(e: KeyboardEvent): void {
    if (this.showInfo()) {
      if (e.key === 'Escape') this.showInfo.set(false);
      return;
    }
    if (e.code === 'Space' || e.key === 'Enter') {
      e.preventDefault();
      if (this.postRound()) this.rebetAndSpin();
      else this.spinOrSkip();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      this.undo();
    }
  }

  private isPortrait(): boolean {
    return typeof window !== 'undefined' && window.innerHeight > window.innerWidth;
  }

  private time(): string {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  fmt(v: number): string {
    return v.toFixed(1);
  }

  /** Split a label like "1st TWELVE" or "2 to 1" for superscript/italic rendering. */
  dozenParts(lbl: string): [string, string, string] {
    const m = lbl.match(/^(\d+)(st|nd|rd)\s+(.+)$/);
    return m ? [m[1], m[2], m[3]] : ['', '', lbl];
  }

  rangeParts(lbl: string): [string, string] | null {
    const m = lbl.match(/^(\d+)\s*to\s*(\d+)$/i);
    return m ? [m[1], m[2]] : null;
  }

  chipValueFor(amount: number): number {
    let c = CHIP_DENOMS[0];
    for (const v of CHIP_DENOMS) if (amount >= v) c = v;
    return c;
  }

  chipLabel(a: number): string {
    return a >= 1000 ? `${Math.round(a / 100) / 10}K` : String(a);
  }

  /* ---------------- betting ---------------- */

  onHover(nums: number[] | null): void {
    if (!this.busy()) this.hover.set(nums);
  }

  bet(s: Spot): void {
    this.apply([{ key: s.key, amt: this.chip() }]);
  }

  betNeighbours(n: number): void {
    const idx = WHEEL.indexOf(n);
    const pieces = [-2, -1, 0, 1, 2].map((d) => ({
      key: String(WHEEL[(idx + d + 37) % 37]),
      amt: this.chip(),
    }));
    this.apply(pieces);
  }

  neighbours(n: number): number[] {
    const idx = WHEEL.indexOf(n);
    return [-2, -1, 0, 1, 2].map((d) => WHEEL[(idx + d + 37) % 37]);
  }

  announcedNums(a: Announced): number[] {
    return [...new Set(a.bets.flat())];
  }

  betAnnounced(a: Announced): void {
    this.apply(a.bets.map((nums) => ({ key: keyOf(nums), amt: this.chip() })));
  }

  private apply(pieces: Piece[], record = true): boolean {
    if (this.busy() || pieces.length === 0) return false;
    const cost = pieces.reduce((a, p) => a + p.amt, 0);
    if (cost > this.balance() + 1e-9) {
      this.flash('Not enough balance');
      return false;
    }
    const next = { ...this.bets() };
    for (const p of pieces) {
      next[p.key] = (next[p.key] ?? 0) + p.amt;
      if (next[p.key] > this.maxBet) {
        this.flash(`Max bet per position is ${this.maxBet}`);
        return false;
      }
    }
    this.postRound.set(false);
    this.bets.set(next);
    this.balance.update((b) => b - cost);
    if (record) this.undoStack.push(pieces);
    this.canUndo.set(this.undoStack.length > 0);
    this.play('chip');
    return true;
  }

  undo(): void {
    if (this.busy()) return;
    const pieces = this.undoStack.pop();
    this.canUndo.set(this.undoStack.length > 0);
    if (!pieces) return;
    const next = { ...this.bets() };
    let refund = 0;
    for (const p of pieces) {
      next[p.key] = (next[p.key] ?? 0) - p.amt;
      refund += p.amt;
      if (next[p.key] <= 0) delete next[p.key];
    }
    this.bets.set(next);
    this.balance.update((b) => b + refund);
    this.play('chip');
  }

  clear(): void {
    if (this.busy() || this.totalBet() === 0) return;
    this.balance.update((b) => b + this.totalBet());
    this.bets.set({});
    this.undoStack = [];
    this.canUndo.set(false);
    this.play('chip');
  }

  double(): void {
    const pieces = Object.entries(this.bets()).map(([key, amt]) => ({ key, amt }));
    if (pieces.length === 0) return;
    this.apply(pieces);
  }

  rebet(): void {
    const pieces = Object.entries(this.lastBets).map(([key, amt]) => ({ key, amt }));
    if (pieces.length === 0) return;
    this.postRound.set(false);
    if (this.totalBet() > 0) this.clear();
    this.apply(pieces);
  }

  rebetAndSpin(): void {
    const pieces = Object.entries(this.lastBets).map(([key, amt]) => ({ key, amt }));
    if (pieces.length === 0) return;
    this.postRound.set(false);
    if (this.totalBet() > 0) this.clear();
    if (this.apply(pieces)) this.spin();
  }

  newBets(): void {
    this.postRound.set(false);
    this.lastWin.set(null);
    this.banner.set(0);
    if (this.totalBet() > 0) this.clear();
  }

  private flash(msg: string): void {
    this.toast.set(msg);
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toast.set(null), 1800);
  }

  /* ---------------- spinning ---------------- */

  spinOrSkip(): void {
    if (this.phase() === 'idle') this.spin();
    else this.skip();
  }

  spin(): void {
    if (this.busy()) return;
    if (this.totalBet() < this.minBet) {
      this.flash('Place your bets first');
      return;
    }

    // Balance was already validated and deducted for each bet as it was placed (see apply()
    // above), so totalBet() can never exceed what balance() was before those deductions - no
    // need (and it would be wrong) to re-check totalBet() against the now-already-reduced balance.

    const currentBets = { ...this.bets() };
    const wager = this.totalBet();
    const betItems = Object.entries(currentBets).map(([key, amount]) => ({
      numbers: this.spotMap.get(key)!.nums,
      amount,
    }));

    this.spinBet.set(wager);
    this.lastBets = currentBets;
    this.hasLast.set(true);
    this.bets.set({});
    this.undoStack = [];
    this.canUndo.set(false);
    this.hover.set(null);
    this.lastWin.set(null);
    this.winAmount.set(0);
    this.banner.set(0);
    this.postRound.set(false);
    this.pendingStake = betItems.reduce((sum, b) => sum + Number(b.amount), 0);
    this.phase.set('spinning');

    // The server decides the real winning pocket and the real (RTP-scaled) payout - see
    // EuropeanRouletteServices.Spin. The wheel/ball animation below is purely visual, landing on
    // whatever pocket the server returned, same "server decides, client renders to match"
    // pattern as every other game this session.
    this.engine
      .spinEuropeanRoulette(this.customerId, betItems)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (response) => {
          if (response.responseCode !== 200) {
            this.phase.set('idle');
            this.toastr.error(response.errorMessage || 'Spin failed');
            return;
          }
          const data = response.data;
          this.pendingResult = { winAmount: data.winAmount ?? 0, currentBalance: data.currentBalance ?? this.balance() };
          this.beginWheelAnimation(data.winningPocket);
        },
        error: () => {
          this.phase.set('idle');
          this.toastr.error('Spin failed. Please try again.');
        },
      });
  }

  private beginWheelAnimation(result: number): void {
    this.view.set('wheel');
    this.ballOn.set(true);
    this.play('spin');

    this.anim = {
      start: performance.now(),
      dur: SPIN_MS,
      w0: this.wheelAngle() % 360,
      wTot: 720 + Math.random() * 360,
      idx: WHEEL.indexOf(result),
      d: 360 * 5 + Math.random() * 360,
      result,
      lastTickCell: 0,
      lastTickAt: 0,
    };
    // Ensure the winning pocket finishes on the clear front-right/bottom-front of the wheel
    // (60°..210° clockwise from top) — never behind the top turret or left glass shield.
    const idxAngle = this.anim.idx * STEP;
    for (let guard = 0; guard < 20; guard++) {
      const endAngle = (((this.anim.w0 + this.anim.wTot + idxAngle) % 360) + 360) % 360;
      if (endAngle >= 65 && endAngle <= 205) break;
      this.anim.wTot += 53;
    }
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(this.frame);
  }

  private frame = (now: number): void => {
    const a = this.anim;
    if (!a) return;
    const p = Math.min(1, (now - a.start) / a.dur);
    this.render(p, now);
    if (p < 1) this.raf = requestAnimationFrame(this.frame);
    else this.endSpin();
  };

  private render(p: number, now = 0): void {
    const a = this.anim!;
    const w = a.w0 + a.wTot * easeOut(p);
    const wLock = a.w0 + a.wTot * easeOut(LOCK_P);
    const bLock = wLock + a.idx * STEP;
    let b: number;
    let r: number;
    if (p < LOCK_P) {
      b = bLock + a.d * (1 - easeOut(p / LOCK_P));
    } else {
      b = w + a.idx * STEP;
    }
    if (p < 0.45) {
      r = R_OUT;
    } else if (p < LOCK_P) {
      const q = (p - 0.45) / (LOCK_P - 0.45);
      r = R_OUT - (R_OUT - R_IN) * q * q + Math.abs(Math.sin(q * Math.PI * 3)) * 12 * (1 - q);
      const cell = Math.floor((b - w) / STEP);
      if (cell !== a.lastTickCell && now - a.lastTickAt > 70) {
        a.lastTickCell = cell;
        a.lastTickAt = now;
        this.play('tick');
      }
    } else {
      r = R_IN;
    }
    this.wheelAngle.set(w);
    this.ballAngle.set(b);
    this.ballR.set(r);
  }

  private endSpin(): void {
    const a = this.anim;
    if (!a) return;
    cancelAnimationFrame(this.raf);
    this.render(1);
    this.anim = null;

    const res = a.result;
    const win = this.pendingResult?.winAmount ?? 0;
    if (this.pendingResult) this.balance.set(this.pendingResult.currentBalance);
    this.pendingResult = null;
    this.walletPanel?.refresh();

    this.winAmount.set(win);
    this.lastWin.set(res);
    this.results.update((h) => [res, ...h].slice(0, 50));
    this.phase.set('result');
    this.play(win > 0 ? 'win' : 'lose');
    this.vaultWin.celebrate(win, this.pendingStake);
    clearTimeout(this.resultTimer);
    this.resultTimer = setTimeout(() => this.backToTable(), 2600);
  }

  skip(): void {
    if (this.phase() === 'spinning') this.endSpin();
    else if (this.phase() === 'result') this.backToTable();
  }

  private backToTable(): void {
    clearTimeout(this.resultTimer);
    this.view.set('table');
    this.phase.set('idle');
    this.postRound.set(true);
    const win = this.winAmount();
    if (win > 0) {
      this.banner.set(win);
      clearTimeout(this.bannerTimer);
      this.bannerTimer = setTimeout(() => this.banner.set(0), 2600);
    }
    if (this.balance() < this.minBet) this.flash('Low balance — tap Reset in Rules');
  }

  /* ---------------- UI toggles ---------------- */

  toggleSound(): void {
    this.sound.update((s) => !s);
  }

  toggleFullscreen(): void {
    const d = document as Document & { webkitFullscreenElement?: Element };
    const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
    if (document.fullscreenElement || d.webkitFullscreenElement) {
      document.exitFullscreen?.().catch(() => undefined);
    } else if (el.requestFullscreen) {
      el.requestFullscreen().catch(() => this.flash('Fullscreen not supported'));
    } else if (el.webkitRequestFullscreen) {
      el.webkitRequestFullscreen();
    } else {
      this.flash('Fullscreen not supported on this device');
    }
  }

  /* ---------------- sound (WebAudio, no assets) ---------------- */

  private play(kind: 'chip' | 'tick' | 'win' | 'lose' | 'spin'): void {
    if (!this.sound()) return;
    try {
      this.audio ??= new AudioContext();
      const c = this.audio;
      if (c.state === 'suspended') void c.resume();
      const t = c.currentTime;
      const tone = (f: number, d: number, type: OscillatorType, v: number, delay = 0) => {
        const o = c.createOscillator();
        const g = c.createGain();
        o.type = type;
        o.frequency.setValueAtTime(f, t + delay);
        g.gain.setValueAtTime(v, t + delay);
        g.gain.exponentialRampToValueAtTime(0.0001, t + delay + d);
        o.connect(g).connect(c.destination);
        o.start(t + delay);
        o.stop(t + delay + d + 0.02);
      };
      switch (kind) {
        case 'chip':
          tone(2100, 0.04, 'triangle', 0.12);
          tone(1400, 0.05, 'square', 0.03, 0.012);
          break;
        case 'tick':
          tone(3000 + Math.random() * 600, 0.018, 'square', 0.025);
          break;
        case 'spin':
          tone(220, 0.35, 'sawtooth', 0.03);
          tone(330, 0.35, 'sine', 0.05, 0.05);
          break;
        case 'win':
          [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.25, 'triangle', 0.12, i * 0.1));
          break;
        case 'lose':
          tone(300, 0.2, 'sine', 0.06);
          tone(220, 0.3, 'sine', 0.05, 0.15);
          break;
      }
    } catch {
      /* audio unavailable */
    }
  }
}
