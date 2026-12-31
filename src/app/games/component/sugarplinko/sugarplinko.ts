import {
  AfterViewInit,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  OnInit,
  ViewChild,
  computed,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Subject, takeUntil } from 'rxjs';
import { GameEngineApiService } from '../../../Services/game-engine-api.service';
import { GameWalletPanelComponent } from '../../shared/game-wallet-panel/game-wallet-panel.component';
import { GameBackButtonComponent } from '../../shared/game-back-button/game-back-button.component';
import { GameBetLimitsService } from '../../../Services/game-bet-limits.service';
import { GameToastService } from '../../../Services/game-toast.service';
import { GameLoadingScreenComponent } from '../../shared/game-loading-screen/game-loading-screen.component';
import { VaultWinService } from '../../../Services/vault-win.service';

interface Peg {
  x: number;
  y: number;
  row: number;
  col: number;
  pulse: number;
}

interface Hop {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  vy0: number;
  g: number;
  dur: number;
  pegIdx: number;
}

interface Ball {
  x: number;
  y: number;
  radius: number;
  bet: number;
  targetSlot: number;
  // What the server actually decided this drop pays - see SugarPlinkoServices.Drop. The display
  // table (PAYOUTS below) is only used to pick which VISUAL bucket the ball lands in; the real
  // multiplier/payout always comes from here.
  serverMultiplier: number;
  payoutAmount: number;
  hops: Hop[];
  hopIdx: number;
  hopTime: number;
  trail: Float32Array;
  trailHead: number;
  trailCount: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
}

interface PopText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
}

interface HistoryRow {
  id: number;
  time: string;
  bet: number;
  multiplier: number;
  profit: number;
}

// Display-only bucket shape (which VISUAL bucket the ball lands in, and the number painted on
// it) - mirrors SugarPlinkoServices.PayoutTables on the backend exactly. The real multiplier
// paid always comes from the server response in dropSingle(), scaled to the configured RTP.
const PAYOUTS: Record<number, number[]> = {
  8: [5, 2.2, 1.3, 0.2, 0.1, 0.2, 1.3, 2.2, 5],
  9: [7, 2.6, 1.4, 0.3, 0.1, 0.1, 0.3, 1.4, 2.6, 7],
  10: [9, 3.2, 1.6, 1.2, 0.2, 0.1, 0.2, 1.2, 1.6, 3.2, 9],
  11: [11, 3.8, 1.9, 1.2, 0.2, 0.1, 0.1, 0.2, 1.2, 1.9, 3.8, 11],
  12: [14, 4.5, 2.2, 1.3, 0.3, 0.2, 0.1, 0.2, 0.3, 1.3, 2.2, 4.5, 14],
  13: [17, 5.5, 2.5, 1.4, 0.3, 0.2, 0.1, 0.1, 0.2, 0.3, 1.4, 2.5, 5.5, 17],
  14: [21, 6.5, 3, 1.5, 1.2, 0.2, 0.1, 0.1, 0.1, 0.2, 1.2, 1.5, 3, 6.5, 21],
  15: [26, 8, 3.6, 1.8, 1.2, 0.3, 0.2, 0.1, 0.1, 0.2, 0.3, 1.2, 1.8, 3.6, 8, 26],
  16: [32, 10, 4.2, 2, 1.3, 0.3, 0.2, 0.1, 0.1, 0.1, 0.2, 0.3, 1.3, 2, 4.2, 10, 32],
};

const GAME_CODE = 'SUGARPLINKO';

const BETS = [0.1, 0.25, 0.5, 1, 2, 5, 10, 25, 50, 100];
const AUTO_COUNTS = [0, 10, 25, 50, 100];

const W = 680;
const H = 560;
const TRAIL_LEN = 7;

@Component({
  selector: 'app-sugarplinko',
  standalone: true,
  imports: [CommonModule, GameWalletPanelComponent, GameBackButtonComponent, GameLoadingScreenComponent],
  templateUrl: './sugarplinko.html',
  styleUrl: './sugarplinko.css',
})
export class SugarplinkoComponent implements OnInit, AfterViewInit, OnDestroy {
  private vaultWin = inject(VaultWinService);
  @ViewChild('stageCanvas') private canvasRef?: ElementRef<HTMLCanvasElement>;
  @ViewChild('walletPanel') walletPanel!: GameWalletPanelComponent;
  isLoading = signal(true);
  private readonly destroy$ = new Subject<void>();
  private toastr = inject(GameToastService).forGame('sugarplinko');
  customerId = '';

  readonly balance = signal(0);
  readonly betValue = signal<number>(BETS[3]);
  readonly autoIdx = signal(0);
  readonly lines = signal(8);
  readonly muted = signal(false);
  readonly turbo = signal(false);
  readonly menuOpen = signal(false);
  readonly isPlaying = signal(false);
  readonly autoLeft = signal(0);
  readonly clock = signal('');
  readonly bannerMsg = signal('');
  readonly history = signal<HistoryRow[]>([]);

  readonly autoCount = computed(() => AUTO_COUNTS[this.autoIdx()]);
  readonly mults = computed(() => PAYOUTS[this.lines()]);
  readonly playDisabled = computed(() => this.isPlaying() && this.autoLeft() === 0);

  private ctx: CanvasRenderingContext2D | null = null;
  private boardLayer: HTMLCanvasElement | null = null;
  private ballSprite: HTMLCanvasElement | null = null;
  private pegSprite: HTMLCanvasElement | null = null;

  private pegs: Peg[] = [];
  private pegLookup: number[][] = [];
  private balls: Ball[] = [];
  private particles: Particle[] = [];
  private pops: PopText[] = [];
  private bucketBounce: Float32Array = new Float32Array(0);
  private bucketFlash: Float32Array = new Float32Array(0);
  private bucketX: number[] = [];

  private cx = W / 2;
  private topY = 88;
  private botY = 446;
  private bucketY = 492;
  private topHalfW = 54;
  private botHalfW = 248;
  private slotW = 48;
  private rowDy = 45;
  private pegR = 6.5;
  private ballR = 11.5;

  private dpr = 1;
  private rafId = 0;
  private lastTs = 0;
  private histSeq = 1;
  private nextAutoTimer: ReturnType<typeof setTimeout> | null = null;
  private clockTimer: ReturnType<typeof setInterval> | null = null;
  private bannerTimer: ReturnType<typeof setTimeout> | null = null;
  private audio: AudioContext | null = null;
  private lastSoundAt = 0;
  private hopperKick = 0;
  minBet = BETS[0];
  maxBet = BETS[BETS.length - 1];

  constructor(
    private engine: GameEngineApiService,
    private betLimits: GameBetLimitsService,
  ) {
    this.tickClock();
    this.buildLayout();
  }

  ngOnInit(): void {
    this.customerId = localStorage.getItem('customerId') || '';
    this.betLimits.load(GAME_CODE).then((l) => {
      this.minBet = l.minBet;
      this.maxBet = l.maxBet;
    });
  }

  ngAfterViewInit(): void {
    if (typeof window === 'undefined') return;
    this.setupCanvas();
    this.bakeSprites();
    this.bakeBoard();
    this.lastTs = performance.now();
    this.frame(this.lastTs);
    this.clockTimer = setInterval(() => this.tickClock(), 15000);
  }

  ngOnDestroy(): void {
    if (typeof cancelAnimationFrame !== 'undefined') cancelAnimationFrame(this.rafId);
    if (this.nextAutoTimer) clearTimeout(this.nextAutoTimer);
    if (this.clockTimer) clearInterval(this.clockTimer);
    if (this.bannerTimer) clearTimeout(this.bannerTimer);
    this.audio?.close().catch(() => {});
  }

  @HostListener('window:resize')
  onResize(): void {
    this.setupCanvas();
    this.bakeSprites();
    this.bakeBoard();
  }

  @HostListener('window:keydown', ['$event'])
  onKeyDown(ev: KeyboardEvent): void {
    if (ev.code === 'Space' && !ev.repeat && !this.menuOpen()) {
      ev.preventDefault();
      if (!this.playDisabled()) {
        this.play();
      }
    }
  }

  private buildBallHops(targetSlot: number): Hop[] {
    const rows = this.lines();
    // Create exact left/right sequence summing to targetSlot, shuffled naturally
    const dirs: number[] = [];
    for (let i = 0; i < rows; i++) {
      dirs.push(i < targetSlot ? 1 : 0);
    }
    for (let i = dirs.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = dirs[i];
      dirs[i] = dirs[j];
      dirs[j] = tmp;
    }

    const g = 6600;
    const contactOffset = (this.ballR + this.pegR) * 0.94;
    const hops: Hop[] = [];

    // Entry drop from hopper onto center peg (row 0, col 1)
    let col = 1;
    const firstPegIdx = this.pegLookup[0][col];
    const firstPeg = this.pegs[firstPegIdx];
    const startX = this.cx + (Math.random() - 0.5) * 6;
    const startY = 54;
    const firstDir = dirs[0] === 1 ? 1 : -1;
    let prevX = firstPeg.x + firstDir * (this.pegR * 0.45);
    let prevY = firstPeg.y - contactOffset;

    const dropDist = Math.max(10, prevY - startY);
    const dropDur = Math.max(0.08, Math.sqrt((2 * dropDist) / g));
    const dropVy0 = (prevY - startY - 0.5 * g * dropDur * dropDur) / dropDur;
    hops.push({
      x0: startX,
      y0: startY,
      x1: prevX,
      y1: prevY,
      vy0: dropVy0,
      g,
      dur: dropDur,
      pegIdx: firstPegIdx,
    });

    // Parabolic bounces row-by-row off each hex peg
    for (let r = 0; r < rows; r++) {
      const stepRight = dirs[r];
      const nextCol = col + stepRight;
      let nextX: number;
      let nextY: number;
      let nextPegIdx = -1;

      if (r < rows - 1) {
        nextPegIdx = this.pegLookup[r + 1][nextCol];
        const nextPeg = this.pegs[nextPegIdx];
        const nextDir = dirs[r + 1] === 1 ? 1 : -1;
        const jitter = (Math.random() - 0.5) * 3;
        nextX = nextPeg.x + nextDir * (this.pegR * 0.45) + jitter;
        nextY = nextPeg.y - contactOffset;
      } else {
        nextX = this.bucketX[targetSlot];
        nextY = this.bucketY - 4;
      }

      const lift = Math.max(4, Math.min(11, this.rowDy * (0.16 + Math.random() * 0.1)));
      const yPeak = prevY - lift;
      const tUp = Math.sqrt((2 * lift) / g);
      const tDown = Math.sqrt((2 * Math.max(8, nextY - yPeak)) / g);
      const dur = tUp + tDown;
      const vy0 = -Math.sqrt(2 * g * lift);

      hops.push({
        x0: prevX,
        y0: prevY,
        x1: nextX,
        y1: nextY,
        vy0,
        g,
        dur,
        pegIdx: nextPegIdx,
      });

      col = nextCol;
      prevX = nextX;
      prevY = nextY;
    }

    return hops;
  }

  private tickClock(): void {
    const d = new Date();
    this.clock.set(
      `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
    );
  }

  private setupCanvas(): void {
    const canvas = this.canvasRef?.nativeElement;
    if (!canvas) return;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * this.dpr);
    canvas.height = Math.round(H * this.dpr);
    const ctx = canvas.getContext('2d', { alpha: true });
    if (ctx) {
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      this.ctx = ctx;
    }
  }

  private buildLayout(): void {
    const rows = this.lines();
    const bottomCount = rows + 2;
    const spanW = W - 136;
    const dx = spanW / (bottomCount - 1);
    const dy = (H - 196) / Math.max(1, rows - 1);

    this.pegR = Math.max(4, Math.min(7.5, dx * 0.14));
    this.ballR = Math.max(6.8, Math.min(12.2, dx * 0.245));
    this.topY = 88;
    this.rowDy = dy;
    this.botY = this.topY + (rows - 1) * dy;
    this.bucketY = this.botY + Math.max(26, dy * 0.68);
    this.topHalfW = dx;
    this.botHalfW = spanW / 2;
    this.slotW = dx;

    const list: Peg[] = [];
    const lookup: number[][] = [];
    for (let r = 0; r < rows; r++) {
      const count = r + 3;
      const startX = this.cx - ((count - 1) * dx) / 2;
      const y = this.topY + r * dy;
      const rowIdxs: number[] = [];
      for (let c = 0; c < count; c++) {
        rowIdxs.push(list.length);
        list.push({ x: startX + c * dx, y, row: r, col: c, pulse: 0 });
      }
      lookup.push(rowIdxs);
    }
    this.pegs = list;
    this.pegLookup = lookup;

    const slots = rows + 1;
    const firstSlot = this.cx - ((slots - 1) * dx) / 2;
    this.bucketX = [];
    for (let i = 0; i < slots; i++) {
      this.bucketX.push(firstSlot + i * dx);
    }
    this.bucketBounce = new Float32Array(slots);
    this.bucketFlash = new Float32Array(slots);
  }

  private bakeSprites(): void {
    this.ballSprite = this.makeBallSprite();
    this.pegSprite = this.makePegSprite();
  }

  private makeBallSprite(): HTMLCanvasElement {
    const r = this.ballR;
    const pad = 4;
    const size = Math.ceil((r + pad) * 2);
    const c = document.createElement('canvas');
    c.width = Math.ceil(size * this.dpr);
    c.height = Math.ceil(size * this.dpr);
    const g = c.getContext('2d')!;
    g.scale(this.dpr, this.dpr);
    const mid = size / 2;

    const grad = g.createRadialGradient(mid - r * 0.34, mid - r * 0.34, r * 0.08, mid, mid, r);
    grad.addColorStop(0, '#f0f9ff');
    grad.addColorStop(0.35, '#38bdf8');
    grad.addColorStop(0.82, '#0284c7');
    grad.addColorStop(1, '#075985');

    g.beginPath();
    g.arc(mid, mid, r, 0, Math.PI * 2);
    g.fillStyle = grad;
    g.fill();

    g.beginPath();
    g.ellipse(mid - r * 0.3, mid - r * 0.34, r * 0.3, r * 0.18, -0.5, 0, Math.PI * 2);
    g.fillStyle = 'rgba(255,255,255,0.78)';
    g.fill();

    g.beginPath();
    this.hexPath(g, mid, mid, r * 0.56);
    g.strokeStyle = 'rgba(255,255,255,0.45)';
    g.lineWidth = 1.1;
    g.stroke();

    return c;
  }

  private makePegSprite(): HTMLCanvasElement {
    const r = this.pegR;
    const pad = 5;
    const size = Math.ceil((r + pad) * 2);
    const c = document.createElement('canvas');
    c.width = Math.ceil(size * this.dpr);
    c.height = Math.ceil(size * this.dpr);
    const g = c.getContext('2d')!;
    g.scale(this.dpr, this.dpr);
    const mid = size / 2;

    g.beginPath();
    this.hexPath(g, mid, mid + 1.8, r + 0.4);
    g.fillStyle = 'rgba(42, 2, 24, 0.55)';
    g.fill();

    g.beginPath();
    this.hexPath(g, mid, mid, r);
    const grad = g.createRadialGradient(mid - r * 0.3, mid - r * 0.3, 0.5, mid, mid, r);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.68, '#fce7f3');
    grad.addColorStop(1, '#f472b6');
    g.fillStyle = grad;
    g.fill();

    g.lineWidth = 1;
    g.strokeStyle = 'rgba(255,255,255,0.85)';
    g.stroke();

    return c;
  }

  // Manual rounded-rect path instead of the native ctx.roundRect() - that method only
  // landed in Safari 16.4 (March 2023), so on an older iOS Safari/WebView it's undefined
  // and calling it throws, silently aborting the rest of that draw call (board art, pegs,
  // buckets and multiplier pills all used this - an older Safari would have rendered
  // large parts of the board as missing/blank). Adds its own sub-path onto whatever path
  // the caller already began, matching the native method's own behavior.
  private roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, radius: number | number[]): void {
    let tl: number, tr: number, br: number, bl: number;
    if (Array.isArray(radius)) {
      tl = radius[0];
      tr = radius[1] ?? tl;
      br = radius[2] ?? tl;
      bl = radius[3] ?? tr;
    } else {
      tl = tr = br = bl = radius;
    }
    tl = Math.min(tl, w / 2, h / 2);
    tr = Math.min(tr, w / 2, h / 2);
    br = Math.min(br, w / 2, h / 2);
    bl = Math.min(bl, w / 2, h / 2);
    ctx.moveTo(x + tl, y);
    ctx.lineTo(x + w - tr, y);
    ctx.arcTo(x + w, y, x + w, y + tr, tr);
    ctx.lineTo(x + w, y + h - br);
    ctx.arcTo(x + w, y + h, x + w - br, y + h, br);
    ctx.lineTo(x + bl, y + h);
    ctx.arcTo(x, y + h, x, y + h - bl, bl);
    ctx.lineTo(x, y + tl);
    ctx.arcTo(x, y, x + tl, y, tl);
    ctx.closePath();
  }

  private bakeBoard(): void {
    const c = document.createElement('canvas');
    c.width = Math.round(W * this.dpr);
    c.height = Math.round(H * this.dpr);
    const g = c.getContext('2d')!;
    g.scale(this.dpr, this.dpr);

    const topW = this.topHalfW + 30;
    const botW = this.botHalfW + 48;
    const y0 = 46;
    const y1 = this.bucketY + 14;

    g.save();
    g.beginPath();
    g.ellipse(this.cx, y1 + 42, botW + 40, 22, 0, 0, Math.PI * 2);
    g.fillStyle = 'rgba(38, 6, 30, 0.48)';
    g.fill();
    g.restore();

    g.save();
    g.beginPath();
    g.moveTo(this.cx - topW - 10, y0);
    g.lineTo(this.cx + topW + 10, y0);
    g.lineTo(this.cx + botW + 16, y1);
    g.lineTo(this.cx - botW - 16, y1);
    g.closePath();
    const outerGrad = g.createLinearGradient(0, y0, 0, y1);
    outerGrad.addColorStop(0, '#ff3d9a');
    outerGrad.addColorStop(0.5, '#e11d74');
    outerGrad.addColorStop(1, '#9d0b4f');
    g.fillStyle = outerGrad;
    g.fill();
    g.lineWidth = 3.5;
    g.strokeStyle = '#ff99cc';
    g.stroke();

    g.beginPath();
    g.moveTo(this.cx - topW + 6, y0 + 10);
    g.lineTo(this.cx + topW - 6, y0 + 10);
    g.lineTo(this.cx + botW - 4, y1 - 8);
    g.lineTo(this.cx - botW + 4, y1 - 8);
    g.closePath();
    const innerGrad = g.createLinearGradient(0, y0, 0, y1);
    innerGrad.addColorStop(0, '#ba0856');
    innerGrad.addColorStop(0.55, '#9d0545');
    innerGrad.addColorStop(1, '#6f0231');
    g.fillStyle = innerGrad;
    g.fill();

    g.clip();
    g.strokeStyle = 'rgba(255, 180, 220, 0.08)';
    g.lineWidth = 1;
    const hs = 22;
    const hh = Math.sqrt(3) * hs;
    for (let y = y0; y < y1 + hs; y += hh * 0.5) {
      const idx = Math.round(y / (hh * 0.5));
      const shift = idx % 2 === 0 ? 0 : hs * 1.5;
      for (let x = this.cx - botW - 24 + shift; x < this.cx + botW + 24; x += hs * 3) {
        g.beginPath();
        this.hexPath(g, x, y, hs * 0.88);
        g.stroke();
      }
    }
    g.restore();

    const stageLeft = this.cx - botW - 30;
    const stageW = (botW + 30) * 2;
    const stageTop = y1 - 4;

    g.beginPath();
    this.roundRectPath(g, stageLeft, stageTop + 10, stageW, 42, 21);
    const lipGrad = g.createLinearGradient(0, stageTop + 10, 0, stageTop + 52);
    lipGrad.addColorStop(0, '#701a75');
    lipGrad.addColorStop(1, '#3b0744');
    g.fillStyle = lipGrad;
    g.fill();

    g.beginPath();
    this.roundRectPath(g, stageLeft, stageTop - 2, stageW, 24, 14);
    const deckGrad = g.createLinearGradient(0, stageTop - 2, 0, stageTop + 22);
    deckGrad.addColorStop(0, '#f43f97');
    deckGrad.addColorStop(1, '#9d174d');
    g.fillStyle = deckGrad;
    g.fill();
    g.lineWidth = 2;
    g.strokeStyle = '#fda4cf';
    g.stroke();

    const cornerXs = [stageLeft + 14, stageLeft + stageW - 48];
    for (const bx of cornerXs) {
      const by = stageTop - 36;
      g.beginPath();
      this.roundRectPath(g, bx, by, 34, 38, 6);
      const boxGrad = g.createLinearGradient(bx, by, bx, by + 38);
      boxGrad.addColorStop(0, '#be185d');
      boxGrad.addColorStop(1, '#831843');
      g.fillStyle = boxGrad;
      g.fill();
      g.lineWidth = 2.5;
      g.strokeStyle = '#facc15';
      g.stroke();

      g.beginPath();
      this.roundRectPath(g, bx - 3, by - 4, 40, 8, 4);
      g.fillStyle = '#fbbf24';
      g.fill();

      const px = bx + 17;
      const py = by + 20;
      g.beginPath();
      g.arc(px, py, 11, 0, Math.PI * 2);
      g.fillStyle = '#ffffff';
      g.fill();
      g.fillStyle = '#e11d48';
      for (let s = 0; s < 4; s++) {
        g.beginPath();
        g.moveTo(px, py);
        g.arc(px, py, 11, (s * Math.PI) / 2, (s * Math.PI) / 2 + Math.PI / 4);
        g.closePath();
        g.fill();
      }
      g.beginPath();
      g.arc(px, py, 11, 0, Math.PI * 2);
      g.strokeStyle = '#fde047';
      g.lineWidth = 1.4;
      g.stroke();
    }

    this.drawHopper(g, this.cx, 38);
    this.boardLayer = c;
  }

  private drawHopper(g: CanvasRenderingContext2D, x: number, y: number): void {
    const r = 34;
    g.save();
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fillStyle = '#120526';
    g.fill();

    g.save();
    g.beginPath();
    g.arc(x, y, r - 3, 0, Math.PI * 2);
    g.clip();
    const spots = [
      [-13, -8, 10],
      [12, -9, 10],
      [0, -16, 9.5],
      [-15, 8, 9.5],
      [14, 9, 9.5],
      [0, 5, 10.5],
    ];
    for (const [ox, oy, sr] of spots) {
      const bg = g.createRadialGradient(x + ox - 3, y + oy - 3, 1, x + ox, y + oy, sr);
      bg.addColorStop(0, '#f0f9ff');
      bg.addColorStop(0.45, '#38bdf8');
      bg.addColorStop(1, '#0369a1');
      g.beginPath();
      g.arc(x + ox, y + oy, sr, 0, Math.PI * 2);
      g.fillStyle = bg;
      g.fill();
    }
    g.restore();

    const rim = g.createLinearGradient(x - r, y - r, x + r, y + r);
    rim.addColorStop(0, '#fef9c3');
    rim.addColorStop(0.4, '#f59e0b');
    rim.addColorStop(0.85, '#b45309');
    rim.addColorStop(1, '#fde047');
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.lineWidth = 5;
    g.strokeStyle = rim;
    g.stroke();

    g.beginPath();
    this.roundRectPath(g, x - 24, y + r - 7, 48, 10, 5);
    g.fillStyle = rim;
    g.fill();
    g.restore();
  }

  changeLines(delta: number): void {
    if (this.isPlaying() || this.autoLeft() > 0) return;
    const next = Math.max(8, Math.min(16, this.lines() + delta));
    if (next !== this.lines()) {
      this.lines.set(next);
      this.buildLayout();
      this.bakeSprites();
      this.bakeBoard();
      this.playTone(460 + next * 18, 0.045, 'triangle', 0.06);
    }
  }

  changeBet(delta: number): void {
    if (this.isPlaying() || this.autoLeft() > 0) return;
    const closest = BETS.reduce((best, _, i) =>
      Math.abs(BETS[i] - this.betValue()) < Math.abs(BETS[best] - this.betValue()) ? i : best, 0);
    const next = Math.max(0, Math.min(BETS.length - 1, closest + delta));
    this.betValue.set(this.clampBet(BETS[next]));
    this.playTone(420, 0.035, 'sine', 0.05);
  }

  private clampBet(amount: number): number {
    if (!Number.isFinite(amount)) return this.minBet;
    return Math.min(this.maxBet, Math.max(this.minBet, amount));
  }

  setBet(amount: number): void {
    if (this.isPlaying() || this.autoLeft() > 0) return;
    this.betValue.set(this.clampBet(amount));
  }

  changeAuto(delta: number): void {
    if (this.autoLeft() > 0) return;
    const next = Math.max(0, Math.min(AUTO_COUNTS.length - 1, this.autoIdx() + delta));
    this.autoIdx.set(next);
    this.playTone(460, 0.035, 'sine', 0.05);
  }

  toggleTurbo(): void {
    this.turbo.update((v) => !v);
    this.playTone(this.turbo() ? 820 : 440, 0.05, 'triangle', 0.07);
  }

  toggleMute(): void {
    this.muted.update((m) => !m);
  }

  play(): void {
    if (this.autoLeft() > 0) {
      this.stopAuto();
      return;
    }

    if (this.isPlaying()) return;

    const runs = this.autoCount();
    if (runs > 0) {
      this.autoLeft.set(runs);
    }
    this.dropSingle();
  }

  private stopAuto(): void {
    if (this.nextAutoTimer) {
      clearTimeout(this.nextAutoTimer);
      this.nextAutoTimer = null;
    }
    this.autoLeft.set(0);
  }

  // Asks the server which bucket this drop actually lands in and what it actually pays (see
  // SugarPlinkoServices.Drop - true binomial bucket distribution, scaled to the configured RTP),
  // then builds the exact same peg-bounce animation as before, just aimed at the server's bucket
  // instead of a locally-picked one. Same "server decides, client renders to match" pattern used
  // throughout this session.
  private dropSingle(): void {
    const cost = this.betValue();
    if (this.balance() < cost) {
      this.showBanner('Low balance - add score from the lobby');
      this.stopAuto();
      return;
    }

    this.isPlaying.set(true);

    this.engine
      .dropSugarPlinko(this.customerId, cost, this.lines())
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (response) => {
          if (response.responseCode !== 200) {
            this.isPlaying.set(false);
            this.stopAuto();
            this.toastr.error(response.errorMessage || 'Drop failed');
            return;
          }
          const data = response.data;
          const targetSlot: number = data.bucket;
          const hops = this.buildBallHops(targetSlot);

          this.balance.set(data.currentBalance ?? this.balance());
          this.walletPanel?.refresh();

          this.balls.push({
            x: hops[0].x0,
            y: hops[0].y0,
            radius: this.ballR,
            bet: cost,
            targetSlot,
            serverMultiplier: data.multiplier ?? (this.mults()[targetSlot] ?? 1),
            payoutAmount: data.payoutAmount ?? 0,
            hops,
            hopIdx: 0,
            hopTime: 0,
            trail: new Float32Array(TRAIL_LEN * 2),
            trailHead: 0,
            trailCount: 0,
          });
          this.hopperKick = 1;
          this.playTone(390 + Math.random() * 60, 0.04, 'sine', 0.06);
        },
        error: () => {
          this.isPlaying.set(false);
          this.stopAuto();
          this.toastr.error('Drop failed. Please try again.');
        },
      });
  }

  private frame = (ts: number): void => {
    const rawDt = Math.min(0.05, (ts - this.lastTs) / 1000);
    this.lastTs = ts;
    const speedScale = this.turbo() ? 1.5 : 1;

    this.stepBalls(rawDt * speedScale);
    this.updateEffects(rawDt);
    this.draw();
    this.rafId = requestAnimationFrame(this.frame);
  };

  private stepBalls(dt: number): void {
    for (let i = this.balls.length - 1; i >= 0; i--) {
      const b = this.balls[i];
      b.hopTime += dt;

      let landed = false;
      while (b.hopIdx < b.hops.length && b.hopTime >= b.hops[b.hopIdx].dur) {
        const finished = b.hops[b.hopIdx];
        b.hopTime -= finished.dur;

        if (finished.pegIdx >= 0) {
          const peg = this.pegs[finished.pegIdx];
          if (peg) {
            peg.pulse = 1;
            this.playTone(540 + peg.row * 26, 0.028, 'sine', 0.036);
          }
        }

        b.hopIdx++;
        if (b.hopIdx >= b.hops.length) {
          landed = true;
          break;
        }
      }

      if (landed) {
        this.landBall(b);
        this.balls.splice(i, 1);
      } else {
        const hop = b.hops[b.hopIdx];
        const t = b.hopTime;
        const u = t / hop.dur;
        b.x = hop.x0 + (hop.x1 - hop.x0) * u;
        b.y = hop.y0 + hop.vy0 * t + 0.5 * hop.g * t * t;
      }
    }
  }

  private landBall(b: Ball): void {
    const idx = b.targetSlot;
    // The real multiplier/payout the server already decided and credited in dropSingle() -
    // balance was already updated from the server response, this just displays it.
    const totalMult = b.serverMultiplier;
    const payout = b.payoutAmount;
    const profit = +(payout - b.bet).toFixed(2);

    this.vaultWin.celebrate(payout, b.bet);
    this.bucketBounce[idx] = 1;
    this.bucketFlash[idx] = 1;

    const sx = this.bucketX[idx];
    const multLabel = totalMult.toFixed(totalMult >= 10 ? 1 : 2).replace(/\.?0+$/, '') || '0';
    const popColor = totalMult >= 3 ? '#fde047' : totalMult >= 1 ? '#67e8f9' : '#f9a8d4';
    this.pops.push({ x: sx, y: this.bucketY - 18, text: `${multLabel}x`, color: popColor, life: 1 });

    if (totalMult >= 1.3) {
      this.spawnBurst(sx, this.bucketY - 6, totalMult >= 4 ? '#fde047' : '#38bdf8', totalMult >= 4 ? 16 : 9);
    }
    if (totalMult >= 2) {
      this.showBanner(`BIG WIN +${payout.toFixed(2)} FUN (${multLabel}x)`);
    }

    const now = new Date();
    const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
    this.history.update((rows) =>
      [{ id: this.histSeq++, time, bet: b.bet, multiplier: totalMult, profit }, ...rows].slice(0, 10)
    );

    if (totalMult >= 3) {
      this.playTone(660, 0.07, 'triangle', 0.09);
      setTimeout(() => this.playTone(880, 0.1, 'triangle', 0.09), 55);
      setTimeout(() => this.playTone(1174, 0.14, 'sine', 0.08), 115);
    } else if (totalMult >= 1) {
      this.playTone(587, 0.06, 'triangle', 0.07);
      setTimeout(() => this.playTone(784, 0.08, 'sine', 0.06), 50);
    } else {
      this.playTone(230, 0.06, 'sine', 0.05);
    }

    // Re-enable PLAY only after ball finishes landing
    this.isPlaying.set(false);
    if (this.autoLeft() > 1) {
      this.autoLeft.update((n) => n - 1);
      const pause = this.turbo() ? 90 : 180;
      this.nextAutoTimer = setTimeout(() => {
        if (this.autoLeft() > 0) this.dropSingle();
      }, pause);
    } else if (this.autoLeft() === 1) {
      this.autoLeft.set(0);
    }
  }

  private spawnBurst(x: number, y: number, color: string, count: number): void {
    for (let i = 0; i < count && this.particles.length < 110; i++) {
      const ang = -Math.PI * Math.random();
      const spd = 80 + Math.random() * 190;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 40,
        size: 2.5 + Math.random() * 3.5,
        color,
        life: 0.45 + Math.random() * 0.25,
        maxLife: 0.7,
      });
    }
  }

  private showBanner(msg: string): void {
    this.bannerMsg.set(msg);
    if (this.bannerTimer) clearTimeout(this.bannerTimer);
    this.bannerTimer = setTimeout(() => this.bannerMsg.set(''), 1800);
  }

  private updateEffects(dt: number): void {
    if (this.hopperKick > 0) this.hopperKick = Math.max(0, this.hopperKick - dt * 6);

    for (let i = 0; i < this.pegs.length; i++) {
      if (this.pegs[i].pulse > 0) {
        this.pegs[i].pulse = Math.max(0, this.pegs[i].pulse - dt * 5);
      }
    }

    for (let i = 0; i < this.bucketBounce.length; i++) {
      if (this.bucketBounce[i] > 0) this.bucketBounce[i] = Math.max(0, this.bucketBounce[i] - dt * 5.2);
      if (this.bucketFlash[i] > 0) this.bucketFlash[i] = Math.max(0, this.bucketFlash[i] - dt * 3.2);
    }

    for (let i = 0; i < this.balls.length; i++) {
      const b = this.balls[i];
      b.trail[b.trailHead * 2] = b.x;
      b.trail[b.trailHead * 2 + 1] = b.y;
      b.trailHead = (b.trailHead + 1) % TRAIL_LEN;
      if (b.trailCount < TRAIL_LEN) b.trailCount++;
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.vy += 520 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }

    for (let i = this.pops.length - 1; i >= 0; i--) {
      const p = this.pops[i];
      p.y -= 58 * dt;
      p.life -= dt * 1.6;
      if (p.life <= 0) this.pops.splice(i, 1);
    }
  }

  private draw(): void {
    const ctx = this.ctx;
    if (!ctx) return;

    ctx.clearRect(0, 0, W, H);

    if (this.boardLayer) {
      ctx.drawImage(this.boardLayer, 0, 0, W, H);
    }

    if (this.hopperKick > 0.05) {
      ctx.beginPath();
      ctx.arc(this.cx, 66, 12 + (1 - this.hopperKick) * 14, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(125, 211, 252, ${this.hopperKick * 0.45})`;
      ctx.fill();
    }

    const pSize = Math.ceil((this.pegR + 5) * 2);
    const pHalf = pSize / 2;
    for (let i = 0; i < this.pegs.length; i++) {
      const peg = this.pegs[i];
      if (peg.pulse > 0.04) {
        ctx.beginPath();
        this.hexPath(ctx, peg.x, peg.y, this.pegR + (1 - peg.pulse) * 13);
        ctx.strokeStyle = `rgba(255, 255, 255, ${peg.pulse * 0.78})`;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      if (this.pegSprite) {
        ctx.drawImage(this.pegSprite, peg.x - pHalf, peg.y - pHalf, pSize, pSize);
      }
    }

    this.drawBuckets(ctx);

    const bSize = Math.ceil((this.ballR + 4) * 2);
    const bHalf = bSize / 2;
    for (let i = 0; i < this.balls.length; i++) {
      const b = this.balls[i];
      for (let t = 0; t < b.trailCount; t++) {
        const idx = (b.trailHead - b.trailCount + t + TRAIL_LEN) % TRAIL_LEN;
        const tx = b.trail[idx * 2];
        const ty = b.trail[idx * 2 + 1];
        const ratio = (t + 1) / (b.trailCount + 1);
        ctx.beginPath();
        ctx.arc(tx, ty, b.radius * ratio * 0.72, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(56, 189, 248, ${ratio * 0.25})`;
        ctx.fill();
      }
      if (this.ballSprite) {
        ctx.drawImage(this.ballSprite, b.x - bHalf, b.y - bHalf, bSize, bSize);
      }
    }

    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      this.hexPath(ctx, p.x, p.y, p.size);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    if (this.pops.length > 0) {
      ctx.font = '800 16px Fredoka, Nunito, sans-serif';
      ctx.textAlign = 'center';
      for (let i = 0; i < this.pops.length; i++) {
        const p = this.pops[i];
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.fillStyle = '#2e0522';
        ctx.fillText(p.text, p.x + 1, p.y + 2);
        ctx.fillStyle = p.color;
        ctx.fillText(p.text, p.x, p.y);
      }
      ctx.globalAlpha = 1;
    }
  }

  private drawBuckets(ctx: CanvasRenderingContext2D): void {
    const mults = this.mults();
    const w = Math.max(22, this.slotW * 0.86);
    const h = 22;
    const fontSize = mults.length > 14 ? 9.5 : mults.length > 11 ? 11 : 13;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let i = 0; i < mults.length; i++) {
      const x = this.bucketX[i];
      const bounce = this.bucketBounce[i];
      const flash = this.bucketFlash[i];
      const dy = Math.sin(bounce * Math.PI) * 6;
      const y = this.bucketY + dy;
      const m = mults[i];

      ctx.beginPath();
      this.roundRectPath(ctx, x - w / 2, y - h / 2, w, h, [4, 4, 11, 11]);
      ctx.fillStyle =
        flash > 0.2
          ? '#fef08a'
          : m >= 10
            ? '#e11d48'
            : m >= 2
              ? '#ea580c'
              : m >= 1
                ? '#d97706'
                : '#b45309';
      ctx.fill();

      ctx.strokeStyle = 'rgba(255,255,255,0.42)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(x - w * 0.28, y - h * 0.35);
      ctx.lineTo(x - w * 0.1, y + h * 0.38);
      ctx.moveTo(x + w * 0.04, y - h * 0.35);
      ctx.lineTo(x + w * 0.22, y + h * 0.38);
      ctx.stroke();

      ctx.beginPath();
      this.roundRectPath(ctx, x - w / 2 - 1, y - h / 2 - 1, w + 2, 5, 3);
      ctx.fillStyle = '#fde68a';
      ctx.fill();

      ctx.font = `900 ${fontSize}px Nunito, sans-serif`;
      ctx.fillStyle = flash > 0.15 || m >= 4 ? '#fde047' : '#ffffff';
      ctx.fillText(`${m}x`, x, this.bucketY + 29);
    }
  }

  private hexPath(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i - Math.PI / 6;
      const px = x + r * Math.cos(a);
      const py = y + r * Math.sin(a);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  private playTone(freq: number, dur: number, type: OscillatorType, vol: number): void {
    if (this.muted()) return;
    const nowMs = performance.now();
    if (nowMs - this.lastSoundAt < 18) return;
    this.lastSoundAt = nowMs;

    try {
      if (!this.audio) {
        const Ctor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        this.audio = new Ctor();
      }
      if (this.audio.state === 'suspended') {
        this.audio.resume().catch(() => {});
      }
      const t = this.audio.currentTime;
      const osc = this.audio.createOscillator();
      const gain = this.audio.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(vol, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(gain);
      gain.connect(this.audio.destination);
      osc.start(t);
      osc.stop(t + dur);
    } catch {
      // Ignore restricted audio state
    }
  }
}
