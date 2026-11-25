import {
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  ViewChild,
  computed,
  signal,
  inject,
} from '@angular/core';
import { Subject, takeUntil } from 'rxjs';
import { GameEngineApiService } from '../../../Services/game-engine-api.service';
import { GameWalletPanelComponent } from '../../shared/game-wallet-panel/game-wallet-panel.component';
import { GameBackButtonComponent } from '../../shared/game-back-button/game-back-button.component';
import { GameBetLimitsService } from '../../../Services/game-bet-limits.service';
import { GameToastService } from '../../../Services/game-toast.service';

// ============================================================================
// Prism Dash - redesigned from a real-time canvas collision/skill game into a
// sealed probabilistic sequential round (see GameRoundServices.cs: PrismDash is
// registered alongside Space Hunt - pure sealed survive/bust rolls, no physics
// evaluation). The original client decided bust/survive from actual obstacle
// overlap math; that can never be server-authoritative without trusting the
// client, so every checkpoint's outcome is now decided server-side at
// StartRound and revealed one gate at a time via RevealTile, exactly like
// every other sequential game (Mines/Stack Builder/Space Hunt). The canvas
// below is a visual skin only - a simplified runner animation that always
// resolves to whatever the server already decided.
// ============================================================================

type GameState = 'menu' | 'play' | 'dying' | 'over' | 'paused';

interface SkinDef {
  name: string;
  c: string;
  d: string;
  need: number;
}

interface BetRecord {
  id: number;
  outcome: 'win' | 'crash';
  bet: number;
  mult: number;
  payout: number;
  profit: number;
  dist: number;
  gates: number;
}

interface RunnerObstacle {
  x: number;
  kind: number;
}

const GAME_CODE = 'PRISMDASH';
const H = 360;
const W = 640;
const GROUND_Y = H - 64;
const MIN_BET = 10;
const MAX_BET_CAP = 10000;

// Checkpoint cadence - purely cosmetic pacing now (the server decides each gate's
// outcome independently; this just controls how long a gate cycle visually takes).
const OBSTACLES_PER_GATE = 5;
const OBSTACLE_INTERVAL_MS = 380;
const GATE_WINDOW_DUR = 2.2; // seconds the cash-out window stays open after a gate opens
const GATE_BASE_MULTS = [1.5, 2.2, 3.4, 5.2, 8.0];

const TITLE_HUES = ['#ff4f6d', '#ff9a3d', '#ffd23f', '#3dffb5', '#35e0ff', '#7f8cff', '#c46bff', '#ff4fa3', '#ff9a3d'];

@Component({
  selector: 'app-prismdash',
  standalone: true,
  imports: [GameWalletPanelComponent, GameBackButtonComponent],
  templateUrl: './prismdash.html',
  styleUrl: './prismdash.css',
})
export class PrismdashComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('gameCanvas', { static: true }) canvasRef!: ElementRef<HTMLCanvasElement>;
  @ViewChild('stageArea', { static: true }) stageAreaRef!: ElementRef<HTMLDivElement>;
  @ViewChild('wrapEl', { static: true }) wrapRef!: ElementRef<HTMLDivElement>;
  @ViewChild('walletPanel') walletPanel!: GameWalletPanelComponent;

  private readonly destroy$ = new Subject<void>();
  private engine = inject(GameEngineApiService);
  private betLimits = inject(GameBetLimitsService);
  private toastr = inject(GameToastService).forGame('prismdash');
  customerId = '';

  minBet = MIN_BET;
  maxBet = MAX_BET_CAP;
  readonly obstaclesPerGate = OBSTACLES_PER_GATE;
  readonly quickChips = [10, 25, 50, 100, 250, 500];
  readonly autoPresets = [1.5, 2.2, 3.4, 5.2];

  readonly skins: SkinDef[] = [
    { name: 'Ember', c: '#ff6b4a', d: '#c8412a', need: 0 },
    { name: 'Mint', c: '#3dffb5', d: '#1fb37f', need: 60 },
    { name: 'Orchid', c: '#c46bff', d: '#8a3fd1', need: 200 },
    { name: 'Gold', c: '#ffd23f', d: '#d19a12', need: 500 },
  ];

  readonly titleChars = (() => {
    const s = 'Prism Dash';
    let k = 0;
    return Array.from(s).map((char) => ({
      char,
      color: char === ' ' ? 'inherit' : TITLE_HUES[k++ % TITLE_HUES.length],
    }));
  })();

  /* ---------- reactive UI signals (same surface the template already binds to) ---------- */
  readonly state = signal<GameState>('menu');
  readonly muted = signal<boolean>(this.storeGet('pd_muted', false));
  readonly best = signal<number>(this.storeGet('pd_best', 0));
  readonly bestDist = signal<number>(this.storeGet('pd_bestDist', 0));
  readonly totalGems = signal<number>(this.storeGet('pd_gems', 0)); // cosmetic only - never affects payout
  readonly skinIdx = signal<number>(0);

  readonly balance = signal<number>(0);
  readonly betAmount = signal<number>(this.storeGet('pd_bet', 10));
  readonly activeBet = signal<number>(0);
  readonly autoCashoutEnabled = signal<boolean>(this.storeGet('pd_autoEnabled', false));
  readonly autoCashoutTarget = signal<number>(this.storeGet('pd_autoTarget', 2.2));
  readonly liveMultiplier = signal<number>(1.0);
  readonly nextGateMult = signal<number>(GATE_BASE_MULTS[0]);
  readonly gatesPassed = signal<number>(0);
  readonly obsClearedInCycle = signal<number>(0);
  readonly gateWindowLeft = signal<number>(0);
  readonly bestMult = signal<number>(this.storeGet('pd_bestMult', 1.0));
  readonly history = signal<BetRecord[]>(this.storeGet('pd_history', [] as BetRecord[]));

  readonly lastOutcome = signal<'win' | 'crash'>('crash');
  readonly lastAutoTriggered = signal<boolean>(false);
  readonly lastBet = signal<number>(0);
  readonly lastPayout = signal<number>(0);
  readonly lastProfit = signal<number>(0);
  readonly lastMultiplier = signal<number>(1.0);
  readonly lastGates = signal<number>(0);
  readonly lastScore = signal<number>(0);
  readonly lastDist = signal<number>(0);
  readonly lastGems = signal<number>(0);
  readonly lastIsBest = signal<boolean>(false);
  readonly lastUnlocked = signal<string[]>([]);

  readonly maxAllowedBet = computed(() => Math.min(this.maxBet, Math.max(this.minBet, this.balance())));
  readonly canStartBet = computed(() => {
    const bal = this.balance();
    const bet = this.betAmount();
    return bal >= this.minBet && bet >= this.minBet && bet <= bal && this.state() !== 'play';
  });
  readonly gateWindowOpen = computed(() => this.gateWindowLeft() > 0);
  readonly gateWindowRatio = computed(() => this.clamp(this.gateWindowLeft() / GATE_WINDOW_DUR, 0, 1));
  readonly canCashOut = computed(() => this.gateWindowLeft() > 0 && this.gatesPassed() > 0);
  readonly livePayout = computed(() => Math.round(this.activeBet() * this.liveMultiplier()));
  readonly obstaclesToNextGate = computed(() => Math.max(1, OBSTACLES_PER_GATE - this.obsClearedInCycle()));

  /* ---------- round/server state ---------- */
  private roundId: number | null = null;
  private busy = false; // true while a revealTile/cashOut call is in flight
  private gateWindowTimer: ReturnType<typeof setInterval> | null = null;
  private cycleTimer: ReturnType<typeof setInterval> | null = null;

  /* ---------- canvas runner (cosmetic only) ---------- */
  private ctx: CanvasRenderingContext2D | null = null;
  private rafId = 0;
  private lastFrameTs = 0;
  private dist = 0;
  private groundOffset = 0;
  private runnerY = 0;
  private runnerVy = 0;
  private jumping = false;
  private sliding = false;
  private crashFlash = 0;
  private obstacles: RunnerObstacle[] = [];
  private obstacleTimer = 0;
  private running = false;

  ngOnInit(): void {
    // Must run here, not in ngAfterViewInit: the wallet panel child component reads
    // [customerId] and fetches the real balance from its own ngOnInit, which fires
    // before this component's ngAfterViewInit - setting customerId that late left the
    // wallet panel fetching with customerId=0, silently no-op-ing, and never retrying,
    // so the balance stayed stuck at 0 even after a real deposit.
    this.customerId = localStorage.getItem('customerId') || '';
  }

  ngAfterViewInit(): void {
    this.betLimits.load(GAME_CODE).then((l) => {
      // minBet/maxBet were previously hardcoded module constants that never reflected the
      // real GameEngineConfig row, so lowering MinBet in the admin panel had no effect here
      // (every other game already loads these the same way setLimits does below).
      if (l.minBet > 0) this.minBet = l.minBet;
      if (l.maxBet > 0) this.maxBet = l.maxBet;
      this.betAmount.set(this.clamp(this.betAmount(), this.minBet, this.maxBet));
    });

    const canvas = this.canvasRef.nativeElement;
    this.ctx = canvas.getContext('2d');
    this.runnerY = GROUND_Y;
    this.lastFrameTs = performance.now();
    this.rafId = requestAnimationFrame(this.frame);
  }

  ngOnDestroy(): void {
    cancelAnimationFrame(this.rafId);
    if (this.gateWindowTimer) clearInterval(this.gateWindowTimer);
    if (this.cycleTimer) clearInterval(this.cycleTimer);
    this.destroy$.next();
    this.destroy$.complete();
  }

  /* ================= storage helpers (cosmetic stats only - balance is server-driven) ================= */
  private storeGet<T>(key: string, fallback: T): T {
    try {
      const raw = localStorage.getItem(key);
      return raw !== null ? (JSON.parse(raw) as T) : fallback;
    } catch {
      return fallback;
    }
  }
  private storeSet(key: string, value: unknown): void {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {}
  }
  private clamp(v: number, a: number, b: number): number {
    return Math.max(a, Math.min(b, v));
  }

  // Manual rounded-rect path instead of the native ctx.roundRect() - that method only
  // landed in Safari 16.4 (March 2023), so on an older iOS Safari/WebView it's undefined
  // and calling it throws, silently killing the rest of that frame's draw() call (the
  // runner is drawn right after this, so it never appeared even though everything drawn
  // earlier in the same frame - the obstacles - rendered fine every time).
  private rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  /* ================= betting controls ================= */
  setBet(n: number): void {
    if (this.state() === 'play') return;
    const v = this.clamp(Math.floor(n), this.minBet, this.maxAllowedBet());
    this.betAmount.set(v);
    this.storeSet('pd_bet', v);
  }
  adjustBet(delta: number): void {
    this.setBet(this.betAmount() + delta);
  }
  doubleBet(): void {
    this.setBet(this.betAmount() * 2);
  }
  halveBet(): void {
    this.setBet(Math.floor(this.betAmount() / 2));
  }
  setMaxBet(): void {
    this.setBet(this.maxAllowedBet());
  }
  onBetInput(e: Event): void {
    const v = Number((e.target as HTMLInputElement).value);
    if (Number.isFinite(v)) this.betAmount.set(v);
  }
  normalizeBet(): void {
    this.setBet(this.betAmount() || this.minBet);
  }
  onAutoInput(e: Event): void {
    const v = Number((e.target as HTMLInputElement).value);
    if (Number.isFinite(v)) this.autoCashoutTarget.set(v);
  }
  normalizeAuto(): void {
    const v = this.clamp(this.autoCashoutTarget() || 1.5, 1.5, 50);
    this.autoCashoutTarget.set(v);
    this.storeSet('pd_autoTarget', v);
  }
  setAutoCashout(target: number | null): void {
    this.autoCashoutEnabled.set(target !== null);
    if (target !== null) this.autoCashoutTarget.set(target);
    this.storeSet('pd_autoEnabled', target !== null);
    this.storeSet('pd_autoTarget', this.autoCashoutTarget());
  }
  selectSkin(i: number): void {
    if (this.skins[i] && this.skins[i].need <= this.totalGems()) this.skinIdx.set(i);
  }
  toggleMute(): void {
    this.muted.update((m) => !m);
    this.storeSet('pd_muted', this.muted());
  }
  toMenu(): void {
    this.state.set('menu');
  }

  /* ================= cosmetic input handlers - no gameplay effect, just sprite pose/feel ================= */
  onWrapPointerDown(_e: PointerEvent): void {}
  onCashOutPointerDown(_e: PointerEvent): void {}
  onSlideBtnDown(_e: PointerEvent): void {
    if (this.state() === 'play') this.sliding = true;
  }
  onSlideBtnUp(_e: PointerEvent): void {
    this.sliding = false;
  }
  onJumpBtnDown(_e: PointerEvent): void {
    if (this.state() === 'play' && !this.jumping) {
      this.jumping = true;
      this.runnerVy = -340;
    }
  }
  onJumpBtnUp(_e: PointerEvent): void {}

  /* ================= round lifecycle ================= */
  start(): void {
    if (!this.canStartBet() || this.busy) return;
    const bet = this.betAmount();
    this.busy = true;

    this.engine.startRound(this.customerId, GAME_CODE, bet, 0)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (response) => {
          this.busy = false;
          if (response.responseCode !== 200) {
            this.toastr.error(response.errorMessage || 'Could not start a run');
            return;
          }
          const data = response.data;
          this.roundId = data.roundId;
          this.activeBet.set(bet);
          this.gatesPassed.set(0);
          this.obsClearedInCycle.set(0);
          this.liveMultiplier.set(1.0);
          this.gateWindowLeft.set(0);
          this.nextGateMult.set(GATE_BASE_MULTS[0]);
          this.lastAutoTriggered.set(false);
          this.resetRunnerVisuals();
          this.state.set('play');
          this.walletPanel?.refresh();
          this.beginCycle();
        },
        error: () => {
          this.busy = false;
          this.toastr.error('Could not start a run. Please try again.');
        },
      });
  }

  // Cosmetic obstacle-clearing cadence toward the next checkpoint reveal.
  private beginCycle(): void {
    if (this.cycleTimer) clearInterval(this.cycleTimer);
    this.cycleTimer = setInterval(() => {
      if (this.state() !== 'play' || this.gateWindowOpen() || this.busy) return;
      const cleared = this.obsClearedInCycle() + 1;
      this.obsClearedInCycle.set(cleared);
      if (cleared >= OBSTACLES_PER_GATE) {
        if (this.cycleTimer) clearInterval(this.cycleTimer);
        this.revealNextGate();
      }
    }, OBSTACLE_INTERVAL_MS);
  }

  // Consults the sealed server sequence for the next checkpoint - this is the actual
  // money-deciding moment, the obstacle animation above was purely cosmetic pacing.
  private revealNextGate(): void {
    if (!this.roundId || this.busy) return;
    this.busy = true;

    this.engine.revealTile(this.customerId, this.roundId, this.gatesPassed())
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (response) => {
          this.busy = false;
          if (response.responseCode !== 200) {
            this.toastr.error(response.errorMessage || 'Something went wrong');
            return;
          }
          const data = response.data;

          if (data.status === 'Busted') {
            this.handleBust();
            return;
          }

          const gateNum: number = data.revealedCount ?? this.gatesPassed() + 1;
          this.gatesPassed.set(gateNum);
          this.liveMultiplier.set(data.currentMultiplier ?? this.liveMultiplier());
          this.obsClearedInCycle.set(0);
          this.nextGateMult.set(this.estimateNextGateMult(gateNum));

          const autoTarget = this.autoCashoutEnabled() ? this.autoCashoutTarget() : null;
          if (autoTarget !== null && this.liveMultiplier() >= autoTarget) {
            this.cashOut(true);
            return;
          }

          this.openGateWindow();
        },
        error: () => {
          this.busy = false;
          this.toastr.error('Something went wrong. Please try again.');
        },
      });
  }

  // Cosmetic preview of the NEXT gate's multiplier (shown before it's revealed) - matches the
  // original design's escalation curve. The real value, once revealed, always comes from the
  // server's currentMultiplier.
  private estimateNextGateMult(afterGate: number): number {
    const n = afterGate + 1;
    if (n <= GATE_BASE_MULTS.length) return GATE_BASE_MULTS[n - 1];
    const extra = n - GATE_BASE_MULTS.length;
    return Number(Math.min(100, GATE_BASE_MULTS[GATE_BASE_MULTS.length - 1] * Math.pow(1.55, extra)).toFixed(2));
  }

  private openGateWindow(): void {
    this.gateWindowLeft.set(GATE_WINDOW_DUR);
    if (this.gateWindowTimer) clearInterval(this.gateWindowTimer);
    const stepMs = 100;
    this.gateWindowTimer = setInterval(() => {
      const left = Math.max(0, this.gateWindowLeft() - stepMs / 1000);
      this.gateWindowLeft.set(left);
      if (left <= 0) {
        if (this.gateWindowTimer) clearInterval(this.gateWindowTimer);
        this.beginCycle(); // window missed - keep running toward the next gate
      }
    }, stepMs);
  }

  cashOut(auto: boolean): void {
    if (!this.canCashOut() || !this.roundId || this.busy) return;
    this.busy = true;
    if (this.gateWindowTimer) clearInterval(this.gateWindowTimer);
    if (this.cycleTimer) clearInterval(this.cycleTimer);

    this.engine.cashOutRound(this.customerId, this.roundId)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (response) => {
          this.busy = false;
          if (response.responseCode !== 200) {
            this.toastr.error(response.errorMessage || 'Cash out failed');
            return;
          }
          const payout: number = response.data?.payoutAmount ?? this.livePayout();
          this.finishRound('win', payout, auto);
          this.walletPanel?.refresh();
        },
        error: () => {
          this.busy = false;
          this.toastr.error('Cash out failed. Please try again.');
        },
      });
  }

  // "Quit" pays out whatever the current round has already banked (same as a normal cash-out,
  // just triggered from the pause menu) rather than destroying already-confirmed winnings -
  // there's nothing to bank before Gate 1 opens, so quitting before then is a true forfeit.
  quitRun(): void {
    if (!this.roundId) {
      this.state.set('menu');
      return;
    }
    if (this.gatesPassed() > 0 && this.gateWindowOpen()) {
      this.cashOut(false);
      return;
    }
    this.busy = true;
    this.engine.cashOutRound(this.customerId, this.roundId)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (response) => {
          this.busy = false;
          const payout: number = response?.data?.payoutAmount ?? 0;
          this.finishRound(payout > 0 ? 'win' : 'crash', payout, false);
          this.walletPanel?.refresh();
        },
        error: () => {
          this.busy = false;
          this.finishRound('crash', 0, false);
        },
      });
  }

  private handleBust(): void {
    if (this.gateWindowTimer) clearInterval(this.gateWindowTimer);
    if (this.cycleTimer) clearInterval(this.cycleTimer);
    this.state.set('dying');
    this.crashFlash = 1;
    setTimeout(() => this.finishRound('crash', 0, false), 700);
  }

  private finishRound(outcome: 'win' | 'crash', payout: number, auto: boolean): void {
    const bet = this.activeBet();
    const mult = outcome === 'win' ? this.liveMultiplier() : this.nextGateMult();
    const gates = this.gatesPassed();
    const dist = Math.round(this.dist);
    const gems = 0;
    const score = Math.round(dist + gates * 50);

    this.lastOutcome.set(outcome);
    this.lastAutoTriggered.set(auto);
    this.lastBet.set(bet);
    this.lastPayout.set(Math.round(payout));
    this.lastProfit.set(Math.round(payout - bet));
    this.lastMultiplier.set(mult);
    this.lastGates.set(gates);
    this.lastScore.set(score);
    this.lastDist.set(dist);
    this.lastGems.set(gems);
    this.lastUnlocked.set([]);

    const isBest = score > this.best();
    this.lastIsBest.set(isBest);
    if (isBest) {
      this.best.set(score);
      this.storeSet('pd_best', score);
    }
    if (dist > this.bestDist()) {
      this.bestDist.set(dist);
      this.storeSet('pd_bestDist', dist);
    }
    if (outcome === 'win' && mult > this.bestMult()) {
      this.bestMult.set(mult);
      this.storeSet('pd_bestMult', mult);
    }

    const record: BetRecord = { id: Date.now(), outcome, bet, mult, payout: Math.round(payout), profit: Math.round(payout - bet), dist, gates };
    const nextHistory = [record, ...this.history()].slice(0, 12);
    this.history.set(nextHistory);
    this.storeSet('pd_history', nextHistory);

    this.roundId = null;
    this.state.set('over');
  }

  togglePause(): void {
    if (this.state() === 'play') {
      this.state.set('paused');
      if (this.gateWindowTimer) clearInterval(this.gateWindowTimer);
      if (this.cycleTimer) clearInterval(this.cycleTimer);
    } else if (this.state() === 'paused') {
      this.state.set('play');
      if (this.gateWindowOpen()) this.openGateWindow();
      else this.beginCycle();
    }
  }
  resume(): void {
    if (this.state() === 'paused') this.togglePause();
  }

  /* ================= cosmetic canvas runner ================= */
  private resetRunnerVisuals(): void {
    this.dist = 0;
    this.groundOffset = 0;
    this.obstacles = [];
    this.obstacleTimer = 0;
    this.crashFlash = 0;
    this.jumping = false;
    this.sliding = false;
    this.runnerVy = 0;
    this.runnerY = GROUND_Y;
    this.running = true;
  }

  private frame = (ts: number): void => {
    const dt = Math.min(0.05, (ts - this.lastFrameTs) / 1000);
    this.lastFrameTs = ts;

    if (this.state() === 'play' && this.running) {
      this.dist += dt * 14;
      this.groundOffset = (this.groundOffset + dt * 220) % 40;

      this.runnerVy += 900 * dt;
      this.runnerY += this.runnerVy * dt;
      if (this.runnerY > GROUND_Y) {
        this.runnerY = GROUND_Y;
        this.runnerVy = 0;
        this.jumping = false;
      }

      this.obstacleTimer += dt * 1000;
      if (this.obstacleTimer > 420) {
        this.obstacleTimer = 0;
        this.obstacles.push({ x: W + 20, kind: Math.floor(Math.random() * 4) });
      }
      for (const o of this.obstacles) o.x -= dt * 220;
      this.obstacles = this.obstacles.filter((o) => o.x > -40);
    }

    if (this.crashFlash > 0) this.crashFlash = Math.max(0, this.crashFlash - dt * 1.4);

    this.draw();
    this.rafId = requestAnimationFrame(this.frame);
  };

  private draw(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const skin = this.skins[this.skinIdx()] ?? this.skins[0];

    ctx.clearRect(0, 0, W, H);

    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#120a2e');
    sky.addColorStop(1, '#2a1550');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    // scrolling ground
    ctx.fillStyle = '#1b0f3d';
    ctx.fillRect(0, GROUND_Y + 18, W, H - GROUND_Y - 18);
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 2;
    for (let x = -this.groundOffset; x < W; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, GROUND_Y + 18);
      ctx.lineTo(x + 20, H);
      ctx.stroke();
    }

    // obstacles
    ctx.fillStyle = '#ff5e8a';
    for (const o of this.obstacles) {
      if (o.kind === 0) ctx.fillRect(o.x, GROUND_Y - 18, 16, 18);
      else if (o.kind === 1) ctx.fillRect(o.x, GROUND_Y - 30, 20, 30);
      else {
        ctx.beginPath();
        ctx.arc(o.x + 8, GROUND_Y - 24, 10, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // runner
    const rx = 90;
    const ry = this.sliding && this.runnerY >= GROUND_Y - 1 ? this.runnerY - 12 : this.runnerY - 28;
    const rh = this.sliding && this.runnerY >= GROUND_Y - 1 ? 16 : 28;
    ctx.fillStyle = this.crashFlash > 0 ? `rgba(255,70,70,${0.5 + this.crashFlash * 0.5})` : skin.c;
    this.rr(ctx, rx - 11, ry, 22, rh, 7);
    ctx.fill();
    ctx.fillStyle = skin.d;
    ctx.fillRect(rx - 11, ry + rh - 6, 22, 6);

    // gate marker when a window is open
    if (this.gateWindowOpen()) {
      ctx.strokeStyle = '#3dffb5';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(rx + 46, GROUND_Y - 60);
      ctx.lineTo(rx + 46, GROUND_Y + 4);
      ctx.stroke();
    }
  }
}
