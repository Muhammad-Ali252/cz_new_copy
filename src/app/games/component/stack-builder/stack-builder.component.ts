import { CommonModule, isPlatformBrowser } from '@angular/common';
import { BetHalfDoubleComponent } from '../../shared/bet-half-double/bet-half-double.component';
import {
  AfterViewInit, Component, ElementRef, NgZone,
  OnDestroy, OnInit, PLATFORM_ID, ViewChild, inject
} from '@angular/core';
import { GameToastService } from '../../../Services/game-toast.service';
import { GameStateService } from '../../services/game-state.service';
import { ApiCallService } from '../../../Services/api-call-service.service';
import { ErrorhandlingService } from '../../../Services/error-handling.service';
import { UtilsService } from '../../../Services/utils.service';
import { GameBetLimitsService, BetLimits } from '../../../Services/game-bet-limits.service';
import { GameEngineApiService } from '../../../Services/game-engine-api.service';
import { GameWalletPanelComponent } from '../../shared/game-wallet-panel/game-wallet-panel.component';
import { DevToolsGuardService, DevToolsGuardHandle } from '../../shared/devtools-guard/devtools-guard.service';
import { DevToolsGuardModalComponent } from '../../shared/devtools-guard/devtools-guard-modal.component';
import { Subject, takeUntil } from 'rxjs';
import { Location } from '@angular/common';
import { Router } from '@angular/router';

type BlockKind  = 'base' | 'normal';
// 'settling': block landed and is on the support, but this was a sealed-RNG bust despite a good
// physical landing - briefly shown stacked before the tower gives way, instead of vanishing
// instantly (see resolveDropWithServer/landBlock/triggerCollapse).
type BlockState = 'swinging' | 'falling' | 'settling' | 'stacked' | 'collapsed';

interface TowerBlock {
  id: number;
  kind: BlockKind;
  state: BlockState;
  /** World-space Y (0 = top of world, increases downward). */
  worldY: number;
  x: number;
  width: number;
  height: number;
  vx: number;
  vy: number;
  angle: number;
  angularVelocity: number;
  swayOffsetX: number;
}

interface SpriteSet {
  background: HTMLImageElement | null;
  base:       HTMLImageElement | null;
  block:      HTMLImageElement | null;
}

interface SpriteCrop {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

interface DustParticle {
  x: number;
  worldY: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  alpha: number;
}

@Component({
  selector: 'app-stack-builder',
  imports: [BetHalfDoubleComponent, CommonModule, GameWalletPanelComponent, DevToolsGuardModalComponent],
  templateUrl: './stack-builder.component.html',
  styleUrl: './stack-builder.component.scss'
})
export class StackBuilderComponent implements OnInit, AfterViewInit, OnDestroy {
  private toastr = inject(GameToastService).forGame('stack-builder');
  private readonly destroy$ = new Subject<void>();
  @ViewChild('gameCanvas') private canvasRef!: ElementRef<HTMLCanvasElement>;
  @ViewChild('walletPanel') walletPanel?: GameWalletPanelComponent;

  readonly gameState = inject(GameStateService);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly ngZone     = inject(NgZone);
  private readonly apiCallService = inject(ApiCallService);
  private readonly errorHandling = inject(ErrorhandlingService);
  private readonly utilsService = inject(UtilsService);
  private readonly engine = inject(GameEngineApiService);
  private readonly devToolsGuard = inject(DevToolsGuardService);
  private readonly betLimits = inject(GameBetLimitsService);
  limits: BetLimits = this.betLimits.defaults;

  // See games/shared/devtools-guard - UI deterrent only, not a real security boundary (the actual
  // money protection is SettleSequentialRound capping the claim server-side, which doesn't care
  // whether this fires or not).
  showDevToolsWarningModal = false;
  private devToolsGuardHandle?: DevToolsGuardHandle;

  betAmount = 10;
  betError = '';
  customerId: string = '';
  // Mirrors the sealed server round - the physics/animation below is visual flavor only, the
  // server (GameRoundServices' sequential "StackBuilder" mode) is the sole source of truth for
  // whether a level is safe or busts, and for the real payout multiplier.
  private roundId: number | null = null;
  private stackLevel = 0;
  private pendingRequestInFlight = false;
  // Mirrors the server's GameRound.SupportOffsetFraction - the horizontal center (fraction of
  // canvas width, offset from center) of the tower's current top. Used to compute real overlap
  // locally, the exact same way the server does, so the landing can resolve the instant the block
  // reaches the support instead of waiting on the network. See onCanvasTap/checkLanding.
  private currentSupportOffsetFraction = 0;
  // True once the round has visibly ended (collapse triggered) - guards against a late server
  // response trying to trigger a second collapse.
  private roundEnded = false;
  // Set the instant a block is released (see onCanvasTap) - the tap-time swing position and the
  // real overlap computed from it, using the exact same formula/constants as GameRoundServices.
  // This is what lets the block land immediately instead of waiting on the network; the async
  // response in resolveDropWithServer only ever confirms or (rarely, near the overlap threshold)
  // corrects it.
  private pendingLocalDrop: { tileIndex: number; offsetFraction: number; physicallyMissed: boolean } | null = null;

  // Flip to false to revert to the server-authoritative flow (a RevealTile call per level,
  // reconciled/rescued via confirmBust/confirmSafe - see resolveDropWithServer). true: the whole
  // climb runs client-side with zero per-level calls; only StartRound (bet) and
  // SettleSequentialRound (cash-out or a claimed bust) ever touch the network. Money safety in
  // this mode comes entirely from SettleSequentialRound capping the claimed level against the
  // sealed outcome server-side - see GameRoundServices.SettleSequentialRound.
  private readonly CLIENT_ONLY_PHYSICS = true;

  constructor(private location: Location, private router: Router) {}
  goBack() {
    this.router.navigateByUrl('/dashboard/home', { replaceUrl: true });
  }

  // ─── Physics constants ──────────────────────────────────
  private readonly GRAVITY           = 2200;   // px/s²  – snappier falls
  private readonly SWING_AMPLITUDE   = 0.40;   // fraction of canvas width
  private readonly SWING_SPEED       = 1.9;    // rad/s
  private readonly CRANE_ROPE_RATIO  = 0.18;   // rope length as fraction of canvas height
  private readonly CRANE_PIVOT_Y     = 28;     // canvas-space px from top

  // Block sizes as fractions of canvas width
  private readonly NORMAL_W_RATIO = 0.115;
  private readonly NORMAL_H_RATIO = 0.072;
  private readonly BASE_W_RATIO   = 0.130;
  private readonly BASE_H_RATIO   = 0.094;

  // Tolerances (px)
  private readonly PERFECT_TOL   = 9;
  private readonly STABLE_TOL    = 12;   // More sensitive (was 24)
  private readonly COLLAPSE_TOL  = 28;   // More sensitive (was 48)
  private readonly INSTABILITY_MAX = 50; // More sensitive (was 100)
  // Minimum fraction of the falling block's own width that must genuinely overlap the support to
  // count as a landing - below this the drop really did miss. MUST match GameRoundServices'
  // MinOverlapRatio exactly: this local copy is what lets the block resolve safe/bust the instant
  // it reaches the support (no waiting on the network) - see onCanvasTap/checkLanding. The server
  // independently recomputes the same overlap from its own wall-clock timing and is the true
  // authority; this is only ever off by the latency between tap and request receipt, reconciled
  // in resolveDropWithServer's response handler.
  private readonly MIN_OVERLAP_RATIO = 0.55;

  // ─── Difficulty ramp (CLIENT_ONLY_PHYSICS only) ─────────
  // The swing speeds up and the acceptable landing window tightens as the tower gets taller - in
  // this mode there's no per-level RNG doing any of the work, so the climb has to get physically
  // harder on its own or every round would play identically. Capped so it never becomes truly
  // impossible to read.
  private effectiveSwingSpeed(level: number): number {
    return Math.min(this.SWING_SPEED * 1.9, this.SWING_SPEED + level * 0.07);
  }
  private effectiveMinOverlapRatio(level: number): number {
    return Math.min(0.85, this.MIN_OVERLAP_RATIO + level * 0.014);
  }
  // Single source of truth for "how fast is the swing right now" - MUST be used for both the
  // per-frame visual render AND the tap-time drop calculation, or the two silently diverge (the
  // render stays at the base speed while the tap math ramps up) and a drop that looks perfectly
  // aligned on screen gets judged against a swing position the player never actually saw.
  private currentSwingSpeed(): number {
    return this.CLIENT_ONLY_PHYSICS ? this.effectiveSwingSpeed(this.stackLevel) : this.SWING_SPEED;
  }

  // Camera: scroll starts when top block is above this fraction of canvas height
  private readonly SCROLL_TRIGGER_RATIO = 0.50;  // 50% = half screen
  private readonly CAMERA_LERP          = 8;      // smoothing speed
  private readonly DUST_MAX_PARTICLES   = 220;
  private readonly DUST_GRAVITY         = 320;

  // ─── Canvas & world state ───────────────────────────────
  private ctx!: CanvasRenderingContext2D;
  private canvasW = 0;
  private canvasH = 0;

  /**
   * worldOffsetY: how many world-px the camera has scrolled UP.
   * screenY = worldY - worldOffsetY + canvasH   (world grows upward)
   *
   * We store blocks with worldY measured from ground (ground = 0, upward = positive).
   * screenY = canvasH - (worldY - worldOffsetY)
   * => screenY = canvasH - worldY + worldOffsetY
   */
  private worldOffsetY = 0;   // total world height scrolled (px)
  private targetOffsetY = 0;

  // ─── Game objects ───────────────────────────────────────
  private blocks: TowerBlock[] = [];
  private activeBlock: TowerBlock | null = null;

  private swingTime    = 0;
  private instability  = 0;

  private floatingText      = '';
  private floatingTextTimer = 0;
  private floatingTextY     = 0;  // screen Y for the float text
  private dustParticles: DustParticle[] = [];
  private isCollapseAnimating = false;
  private collapseTimerId: ReturnType<typeof setTimeout> | null = null;

  // ─── Sprite assets ──────────────────────────────────────
  private readonly images: SpriteSet = { background: null, base: null, block: null };
  private readonly spriteCrops: Record<'base' | 'block', SpriteCrop | null> = {
    base: null,
    block: null
  };
  private readonly assetPaths = {
    background: 'https://imagesdeployed.pages.dev/assets/bg_city.png',
    base:       'https://imagesdeployed.pages.dev/assets/image_0.png',
    block:      'https://imagesdeployed.pages.dev/assets/block.png'
  };

  // ─── Misc ────────────────────────────────────────────────
  private animId      = 0;
  private lastTs      = 0;
  private blockIdCtr  = 0;
  private readonly onResize = () => this.resizeCanvas();

  // Derived block sizes (updated on resize)
  private normalW = 100;
  private normalH =  62;
  private baseW   = 112;
  private baseH   =  80;
  private groundWorldY = 0;   // in world coords (stays 0; ground is y=0 in world)

  // ─── Lifecycle ──────────────────────────────────────────
  ngOnInit(): void {
    // Must happen in ngOnInit, not ngAfterViewInit - Angular runs a child component's full
    // lifecycle (including its own ngOnInit) BEFORE this component's ngAfterViewInit, so
    // GameWalletPanelComponent's [customerId] input would still be reading the field's default
    // 0 when it did its one-time initial balance fetch, silently no-op'ing (its refresh() guards
    // on `!customerId`) with no retry - "no API call, balance shows $0" even though the DB has
    // a real balance.
    this.customerId = localStorage.getItem('customerId') || '';
    this.betLimits.load('STACKBUILDER').then(l => {
      this.limits = l;
      if (this.betAmount < l.minBet || this.betAmount > l.maxBet) this.betAmount = this.betLimits.clamp(this.betAmount, l);
    });
  }

  ngAfterViewInit(): void {
    if (!isPlatformBrowser(this.platformId)) return;

    const canvas = this.canvasRef.nativeElement;
    this.ctx = canvas.getContext('2d')!;

    this.resizeCanvas();
    window.addEventListener('resize', this.onResize);

    // Inspect guard: none here - GameGuardService guards every game page from one place.

    this.loadSprites().then(() => {
      this.lastTs = performance.now();
      this.ngZone.runOutsideAngular(() => {
        this.animId = requestAnimationFrame(ts => this.tick(ts));
      });
    });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();

    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    if (typeof globalThis.cancelAnimationFrame === 'function') {
      globalThis.cancelAnimationFrame(this.animId);
    }

    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', this.onResize);
    }

    if (this.collapseTimerId !== null) {
      clearTimeout(this.collapseTimerId);
      this.collapseTimerId = null;
    }

    this.devToolsGuardHandle?.stop();
  }

  // Just the warning - see games/shared/devtools-guard for why this is a deterrent, not a real
  // security boundary. Money safety doesn't depend on this at all.
  private handleDevToolsViolation(reason: string): void {
    if (this.showDevToolsWarningModal) return;
    console.warn(`[ANTI-TAMPER] ${reason}.`);
    this.ngZone.run(() => {
      this.showDevToolsWarningModal = true;
    });
  }

  closeDevToolsWarningModal(): void {
    this.showDevToolsWarningModal = false;
    this.ngZone.run(() => this.gameState.openMenu());
    this.walletPanel?.refresh();
  }

  // ─── API Methods ───────────────────────────────────────
  placeBetOnGame(): void {
    this.engine.startRound(this.customerId, 'STACKBUILDER', this.betAmount, 0)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (response) => {
          if (response && response.responseCode === 200) {
            this.roundId = response.data?.roundId ?? null;
            this.stackLevel = 0;
            this.initializeGameAfterBet();
          } else {
            this.betError = response?.errorMessage || 'Failed to place bet';
            this.errorHandling.handleResponseError(response);
          }
        },
        error: (error) => {
          this.betError = 'Failed to place bet. Please try again.';
          this.errorHandling.handleResponseError(error);
        }
      });
  }

  // Fired the instant the block is released (see onCanvasTap) - purely to get the authoritative
  // confirmation/multiplier for money purposes. The animation itself never waits on this; it only
  // reconciles a landing that's already playing (see confirmBust/confirmSafe).
  private resolveDropWithServer(tileIndex: number): void {
    if (!this.roundId) return;
    this.pendingRequestInFlight = true;

    this.engine.revealTile(this.customerId, this.roundId, tileIndex)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (response) => {
          this.pendingRequestInFlight = false;
          if (response.responseCode !== 200) {
            this.errorHandling.handleResponseError(response);
            this.confirmBust();
            return;
          }

          const data = response.data;
          if (data.status === 'Busted') {
            this.confirmBust();
            return;
          }

          this.confirmSafe(tileIndex, data);
        },
        error: () => {
          this.pendingRequestInFlight = false;
          this.toastr.error('Connection issue - ending round.');
          this.confirmBust();
        }
      });
  }

  // The round is over - either the drop genuinely missed (already held in a 'settling' pose, see
  // checkLanding) or a sealed-RNG bust just revealed itself on an otherwise fine landing (already
  // stacked and play continued). Either way, triggerCollapse handles both cases fine on its own.
  private confirmBust(): void {
    if (this.roundEnded) return;
    this.roundEnded = true;
    this.triggerCollapse();
  }

  // Authoritative safe result. Usually just finalizes an already-stacked optimistic landing
  // (correcting any small drift from tap-to-receipt network latency); occasionally rescues a
  // block that local physics tentatively held as a probable miss.
  private confirmSafe(tileIndex: number, data: any): void {
    if (this.roundEnded) return;

    const authoritativeOffset = typeof data.landingOffsetFraction === 'number' ? data.landingOffsetFraction : null;

    if (this.activeBlock?.state === 'settling') {
      const ab = this.activeBlock;
      const offsetFraction = authoritativeOffset ?? (ab.x - this.canvasW / 2) / this.canvasW;
      if (authoritativeOffset !== null) {
        ab.x = this.canvasW / 2 + authoritativeOffset * this.canvasW;
      }
      this.landBlock(ab, { tileIndex, offsetFraction });
    } else if (authoritativeOffset !== null) {
      this.currentSupportOffsetFraction = authoritativeOffset;
      const support = this.blocks[this.blocks.length - 1];
      if (support) support.x = this.canvasW / 2 + authoritativeOffset * this.canvasW;
    }

    this.stackLevel = data.revealedCount ?? this.stackLevel;
    this.gameState.multiplier.set(data.currentMultiplier ?? this.gameState.multiplier());
  }

  // ─── Public actions ─────────────────────────────────────
  startFromMenu(): void { this.startGame(); }
  retryGame():     void {
    this.ngZone.run(() => this.gameState.openMenu());
    this.resetWorld();
    this.walletPanel?.refresh();
  }

  cashOut(): void {
    if (!this.roundId) return;

    // Same money-safe finalize either way - only the request differs. In CLIENT_ONLY_PHYSICS
    // mode nothing was ever reported to the server while climbing, so the claimed level has to go
    // along with this one call; SettleSequentialRound caps it against the sealed outcome itself.
    const request$ = this.CLIENT_ONLY_PHYSICS
      ? this.engine.settleSequentialRound(this.customerId, this.roundId, this.stackLevel, false)
      : this.engine.cashOutRound(this.customerId, this.roundId);

    request$
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (response) => {
          if (response.responseCode === 200) {
            const payout = response.data?.payoutAmount ?? 0;
            this.gameState.phase.set('menu');
            this.gameState.currentBet.set(0);
            this.gameState.multiplier.set(1);
            this.roundId = null;
            this.resetWorld();
            this.showFloat(`CASHOUT +${payout.toFixed(2)}`, 0);
            this.walletPanel?.refresh();
          } else {
            this.errorHandling.handleResponseError(response);
          }
        },
        error: (error) => {
          this.errorHandling.handleResponseError(error);
        }
      });
  }

  goToMenu(): void {
    this.ngZone.run(() => this.gameState.openMenu());
    this.resetWorld();
    this.walletPanel?.refresh();
  }

  onBetInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    const parsed = Number.parseFloat(input.value);
    this.betAmount = Number.isFinite(parsed) ? parsed : 0;
  }

  halveBet(): void {
    this.betAmount = this.betLimits.clamp(this.betAmount / 2, this.limits);
  }

  doubleBet(): void {
    this.betAmount = this.betLimits.clamp(this.betAmount * 2, this.limits);
  }

  // committed amount is snapped into the GameEngineConfig min/max
  onBetCommit(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.betAmount = this.betLimits.clamp(this.betAmount, this.limits);
    input.value = String(this.betAmount);
  }

  onCanvasTap(): void {
    if (this.gameState.phase() !== 'playing') return;
    if (!this.activeBlock || this.activeBlock.state !== 'swinging') return;
    // Guards ordering, not smoothness - a fresh block only starts swinging once the previous
    // drop's landing has visually resolved, so this only ever blocks a tap that arrives before
    // that block itself exists yet. Irrelevant in CLIENT_ONLY_PHYSICS mode (nothing's ever in
    // flight while climbing) but harmless to leave in. See resolveDropWithServer.
    if (!this.CLIENT_ONLY_PHYSICS && this.pendingRequestInFlight) return;

    // The tap freezes the swing position right here - this IS the drop. Server-authoritative mode
    // uses the fixed SWING_SPEED/MIN_OVERLAP_RATIO (must match GameRoundServices exactly, since
    // it independently recomputes this same formula); CLIENT_ONLY_PHYSICS mode ramps both with
    // height instead, since nothing server-side is re-checking this level individually - see
    // effectiveSwingSpeed/effectiveMinOverlapRatio.
    const swingSpeed = this.currentSwingSpeed();
    const minOverlap = this.CLIENT_ONLY_PHYSICS ? this.effectiveMinOverlapRatio(this.stackLevel) : this.MIN_OVERLAP_RATIO;

    const dropOffsetFraction = Math.sin(this.swingTime * swingSpeed) * this.SWING_AMPLITUDE;
    const tileIndex = this.stackLevel;
    const supportWidthFraction = tileIndex === 0 ? this.BASE_W_RATIO : this.NORMAL_W_RATIO;
    const gap = Math.abs(dropOffsetFraction - this.currentSupportOffsetFraction);
    const combinedHalfWidths = (this.NORMAL_W_RATIO + supportWidthFraction) / 2;
    const overlapRatio = combinedHalfWidths > 0 ? Math.max(0, 1 - gap / combinedHalfWidths) : 0;
    const physicallyMissed = overlapRatio < minOverlap;

    this.activeBlock.state = 'falling';
    this.activeBlock.vx    = 0;
    this.activeBlock.vy    = 0;
    this.activeBlock.angularVelocity = (dropOffsetFraction - this.currentSupportOffsetFraction) * 0.35;

    this.pendingLocalDrop = { tileIndex, offsetFraction: dropOffsetFraction, physicallyMissed };

    if (this.CLIENT_ONLY_PHYSICS) {
      // Nothing to ask the server - the drop is fully decided right here. Landing/collapse plays
      // out purely from checkLanding's local physics; see settleClientBust for the one call that
      // eventually closes the round out (only on cash-out or a real bust, never per level).
      return;
    }

    this.resolveDropWithServer(tileIndex);
  }

  // ─── Resize ─────────────────────────────────────────────
  private resizeCanvas(): void {
    const container = this.canvasRef.nativeElement.parentElement!;
    this.canvasW = container.clientWidth;
    this.canvasH = container.clientHeight;

    const canvas = this.canvasRef.nativeElement;
    canvas.width  = this.canvasW;
    canvas.height = this.canvasH;

    // Recalculate block sizes based on canvas width
    this.normalW = Math.round(this.canvasW * this.NORMAL_W_RATIO);
    this.normalH = Math.round(this.canvasW * this.NORMAL_H_RATIO);
    this.baseW   = Math.round(this.canvasW * this.BASE_W_RATIO);
    this.baseH   = Math.round(this.canvasW * this.BASE_H_RATIO);

    // Clamp to reasonable sizes
    this.normalW = Math.max(70,  Math.min(130, this.normalW));
    this.normalH = Math.max(44,  Math.min(80,  this.normalH));
    this.baseW   = Math.max(80,  Math.min(148, this.baseW));
    this.baseH   = Math.max(55,  Math.min(100, this.baseH));
  }

  // ─── Game loop ──────────────────────────────────────────
  private tick(ts: number): void {
    const dt = Math.min((ts - this.lastTs) / 1000, 0.05);
    this.lastTs = ts;

    this.update(dt);
    this.render();

    this.animId = requestAnimationFrame(t => this.tick(t));
  }

  private update(dt: number): void {
    this.swingTime += dt;
    this.updateDust(dt);

    if (this.floatingTextTimer > 0) {
      this.floatingTextTimer -= dt;
      if (this.floatingTextTimer <= 0) this.floatingText = '';
    }

    if (this.isCollapseAnimating) {
      this.updateCollapse(dt);
      this.updateCamera(dt);
      return;
    }

    switch (this.gameState.phase()) {
      case 'playing':   this.updatePlaying(dt);   break;
      case 'gameover':  this.updateCollapse(dt);   break;
    }
  }

  // ─── Playing update ─────────────────────────────────────
  private updatePlaying(dt: number): void {
    this.instability = Math.max(0, this.instability - dt * 4);

    // Sway stacked blocks - two components. `swayFactor` is the existing instability-driven wobble
    // from off-center landings. `idleSwayFactor` is new: a small ever-present sway that grows with
    // height, present from the moment there's a block ON the base (blocks.length >= 2) even with
    // zero instability, so a tall tower always visibly reads as "this could go" rather than
    // sitting dead still until something actually goes wrong.
    const swayFactor = Math.min(1, this.instability / this.INSTABILITY_MAX);
    const idleSwayFactor = this.blocks.length >= 2 ? Math.min(1, (this.blocks.length - 1) / 11) : 0;
    for (let i = 1; i < this.blocks.length; i++) {
      const b = this.blocks[i];
      if (b.state !== 'stacked') continue;
      const depth = i / Math.max(1, this.blocks.length - 1);
      const totalSway = swayFactor + idleSwayFactor * 0.55;
      b.swayOffsetX = Math.sin(this.swingTime * 0.9 + i * 0.33) * depth * totalSway * 12;
      b.angle       = Math.sin(this.swingTime * 0.8 + i * 0.29) * depth * totalSway * 0.13;
    }

    // Active block
    if (this.activeBlock) {
      if (this.activeBlock.state === 'swinging') {
        const swingX = this.canvasW / 2
          + Math.sin(this.swingTime * this.currentSwingSpeed())
          * this.SWING_AMPLITUDE * this.canvasW;
        this.activeBlock.x = swingX;
        this.activeBlock.angle = Math.sin(this.swingTime * 3.5) * 0.04;
        // worldY stays at spawn worldY (fixed height above top block, NOT camera-relative)
      }

      if (this.activeBlock.state === 'falling') {
        this.activeBlock.vy    = Math.min(this.activeBlock.vy + this.GRAVITY * dt, 2000);
        this.activeBlock.worldY -= this.activeBlock.vy * dt;  // worldY increases upward → falling = decrease
        this.activeBlock.x     += this.activeBlock.vx * dt;
        this.activeBlock.angle += this.activeBlock.angularVelocity * dt;

        this.checkLanding();
      }
      // 'settling': held in place (no gravity) for the short beat it takes the server to confirm
      // a drop that LOCALLY looked like a miss - see checkLanding/confirmBust/confirmSafe. Nothing
      // to update here each frame; it just sits until the response resolves it one way or the other.
    }

    this.updateCamera(dt);
  }

  // ─── Collision / landing ────────────────────────────────
  // The block's horizontal position was already fixed at tap time (see onCanvasTap) - it falls
  // straight down to that exact spot, so landing is just detecting contact with the support, not
  // deciding where the block ends up. Real overlap (computed identically to GameRoundServices'
  // ComputeOverlapRatio, from the same tap-time offset) decides safe/miss the instant contact
  // happens - no network round trip blocks the animation.
  private checkLanding(): void {
    if (!this.activeBlock || !this.pendingLocalDrop) return;
    const ab = this.activeBlock;

    const support = this.blocks[this.blocks.length - 1];
    if (!support) return;
    const supportTop   = support.worldY + support.height / 2;
    const activeBottom = ab.worldY - ab.height / 2;

    if (ab.vy <= 0) return;
    if (activeBottom > supportTop) return; // hasn't reached yet

    ab.worldY = supportTop + ab.height / 2;
    ab.vy = 0;
    ab.x  = this.canvasW / 2 + this.pendingLocalDrop.offsetFraction * this.canvasW;

    this.spawnLandingDust(ab.x, supportTop, ab.width);

    if (this.pendingLocalDrop.physicallyMissed) {
      if (this.CLIENT_ONLY_PHYSICS) {
        // Nothing to confirm against - this drop's physics IS the outcome. Trigger the loss
        // immediately and settle it in one closing call (never per-level).
        const side = this.pendingLocalDrop.offsetFraction >= this.currentSupportOffsetFraction ? 1 : -1;
        ab.angle = side * 0.22;
        this.settleClientBust();
      } else {
        // Looks like a genuine miss - hold this pose (tilted, precarious) instead of committing
        // to a collapse before the server confirms. Only applies to drops that already look bad;
        // a normal safe landing (the common case) commits immediately below with zero wait.
        const side = this.pendingLocalDrop.offsetFraction >= this.currentSupportOffsetFraction ? 1 : -1;
        ab.state = 'settling';
        ab.angle = side * 0.22;
      }
    } else {
      this.landBlock(ab, this.pendingLocalDrop);
    }

    this.pendingLocalDrop = null;
  }

  // CLIENT_ONLY_PHYSICS only: closes the round the instant a drop is a real physical miss. The
  // bet was already debited at StartRound and a genuine loss never owes anything back, so this
  // only exists to mark the round resolved server-side (tidy bookkeeping) - it doesn't gate the
  // collapse animation, which plays immediately regardless of this call's result.
  private settleClientBust(): void {
    if (this.roundEnded || !this.roundId) {
      this.triggerCollapse();
      return;
    }
    this.roundEnded = true;
    const roundId = this.roundId;
    this.triggerCollapse();

    this.engine.settleSequentialRound(this.customerId, roundId, this.stackLevel, true)
      .pipe(takeUntil(this.destroy$))
      .subscribe({ error: () => {} }); // best-effort bookkeeping only - loss already stands visually
  }

  // Stacks a block that's known-safe (locally predicted with a good overlap, or rescued from
  // 'settling' once the server confirmed it actually held - see confirmSafe). Tap precision only
  // ever affects HOW risky the landing looks (tilt/sway/instability), never whether it lands.
  private landBlock(ab: TowerBlock, drop: { tileIndex: number; offsetFraction: number }): void {
    const gapPx = Math.abs(drop.offsetFraction - this.currentSupportOffsetFraction) * this.canvasW;
    const side  = drop.offsetFraction >= this.currentSupportOffsetFraction ? 1 : -1;
    const isPerfect = gapPx <= this.PERFECT_TOL;

    ab.x               = isPerfect
      ? this.canvasW / 2 + this.currentSupportOffsetFraction * this.canvasW
      : this.canvasW / 2 + drop.offsetFraction * this.canvasW;
    ab.state           = 'stacked';
    ab.vx              = 0;
    ab.vy              = 0;
    ab.angularVelocity = 0;
    ab.swayOffsetX     = 0;
    ab.angle           = 0;

    this.blocks.push(ab);
    this.activeBlock = null;
    this.currentSupportOffsetFraction = drop.offsetFraction;

    // Scoring/visual flavor only - the redeem multiplier itself comes from the server, applied
    // once the response arrives (see confirmSafe).
    let scoreGain = 1;

    if (isPerfect) {
      scoreGain += 1;
      this.ngZone.run(() => this.gameState.registerPerfectHit());
      this.showFloat('PERFECT!', ab.worldY);
      this.instability = Math.max(0, this.instability - 18);
    } else {
      this.ngZone.run(() => this.gameState.resetConsecutive());
      this.instability += Math.max(0, gapPx - this.PERFECT_TOL) * 0.55;
    }

    if (gapPx > this.STABLE_TOL) {
      ab.angle       = side * Math.min(0.18, (gapPx / this.normalW) * 0.35);
      ab.swayOffsetX = side * Math.min(10, gapPx * 0.18);
      this.instability += 14;
    }

    this.ngZone.run(() => this.gameState.addScore(scoreGain));

    this.stackLevel = drop.tileIndex + 1;
    this.spawnActiveBlock();
  }

  // ─── Camera ─────────────────────────────────────────────
  /**
   * We keep the TOP of the tower at SCROLL_TRIGGER_RATIO of screen height.
   * The world is stored with worldY increasing UPWARD (ground = 0).
   * Screen conversion: screenY = canvasH - (worldY - worldOffsetY)
   *
   * Top block world position: topWorldY = topBlock.worldY + topBlock.height/2
   * We want screenY of top = canvasH * SCROLL_TRIGGER_RATIO
   * canvasH - (topWorldY - worldOffsetY) = canvasH * SCROLL_TRIGGER_RATIO
   * worldOffsetY = topWorldY - canvasH * (1 - SCROLL_TRIGGER_RATIO)
   * But only scroll when tower is tall enough (topWorldY > canvasH * (1 - SCROLL_TRIGGER_RATIO))
   */
  private updateCamera(dt: number): void {
    const topBlock = this.blocks[this.blocks.length - 1];
    if (!topBlock) {
      this.targetOffsetY = 0;
      this.worldOffsetY += (0 - this.worldOffsetY) * Math.min(1, dt * this.CAMERA_LERP);
      if (this.worldOffsetY < 0) this.worldOffsetY = 0;
      return;
    }
    const topWorldY = topBlock.worldY + topBlock.height / 2;

    const threshold = this.canvasH * (1 - this.SCROLL_TRIGGER_RATIO);
    const desired   = topWorldY - threshold;

    this.targetOffsetY = Math.max(0, desired);

    const blend = Math.min(1, dt * this.CAMERA_LERP);
    this.worldOffsetY += (this.targetOffsetY - this.worldOffsetY) * blend;
    if (this.worldOffsetY < 0) this.worldOffsetY = 0;
  }

  // ─── World → Screen conversion ──────────────────────────
  /** Convert a world-space Y (0=ground, up=positive) to canvas screen Y (0=top). */
  private toScreenY(worldY: number): number {
    return this.canvasH - (worldY - this.worldOffsetY);
  }

  // ─── Spawn ──────────────────────────────────────────────
  private spawnActiveBlock(): void {
    // The crane always hangs at a FIXED screen position (CRANE_PIVOT_Y + ropeLen).
    // Convert that screen position to world space for the spawn worldY.
    const ropeLen   = this.canvasH * this.CRANE_ROPE_RATIO;
    const spawnScreenY = this.CRANE_PIVOT_Y + ropeLen + this.normalH / 2;
    const spawnWorldY  = this.canvasH - spawnScreenY + this.worldOffsetY;

    const x = this.canvasW / 2
      + Math.sin(this.swingTime * this.currentSwingSpeed()) * this.SWING_AMPLITUDE * this.canvasW;

    this.activeBlock = {
      id:             ++this.blockIdCtr,
      kind:           'normal',
      state:          'swinging',
      worldY:         spawnWorldY,
      x,
      width:          this.normalW,
      height:         this.normalH,
      vx: 0, vy: 0,
      angle: 0, angularVelocity: 0,
      swayOffsetX: 0
    };
  }

  // ─── Collapse ───────────────────────────────────────────
  private triggerCollapse(): void {
    if (this.gameState.phase() === 'gameover' || this.isCollapseAnimating) return;
    this.isCollapseAnimating = true;

    for (let i = 0; i < this.blocks.length; i++) {
      const b    = this.blocks[i];
      const side = b.x + b.swayOffsetX >= this.canvasW / 2 ? 1 : -1;
      // Stagger energy by height so top pieces peel away first and tower feels natural.
      const intensity = 44 + i * 10 + this.instability * 0.78;
      b.state           = 'collapsed';
      b.vx              = side * intensity * (0.88 + Math.random() * 0.26);
      b.vy              = 120 + i * 12;
      b.angularVelocity = side * (0.9 + i * 0.08);
    }

    if (this.activeBlock) {
      const side = this.activeBlock.x >= this.canvasW / 2 ? 1 : -1;
      this.activeBlock.state = 'collapsed';
      this.activeBlock.vx   += side * 95;
      this.activeBlock.vy    = 140;
      this.activeBlock.angularVelocity += side * 1.0;
    }

    this.showFloat('TOWER COLLAPSING', this.blocks[this.blocks.length - 1]?.worldY ?? 0);

    if (this.collapseTimerId !== null) {
      clearTimeout(this.collapseTimerId);
    }

    // Show result only after collapse motion has played out. The bet was already debited at
    // StartRound and nothing gets credited back on a bust, so the real return is $0 - not a
    // local fallback fraction.
    this.roundId = null;
    this.collapseTimerId = setTimeout(() => {
      this.isCollapseAnimating = false;
      this.ngZone.run(() => {
        this.gameState.finishGame(0);
        this.walletPanel?.refresh();
      });
      this.collapseTimerId = null;
    }, 2100);
  }

  // ─── Collapse physics ───────────────────────────────────
  private updateCollapse(dt: number): void {
    const collapseGravity = this.GRAVITY * 0.72;
    for (const b of this.blocks) {
      if (b.state !== 'collapsed') continue;
      b.vy    += collapseGravity * dt;
      b.worldY -= b.vy * dt;
      b.x     += b.vx * dt;
      b.angle += b.angularVelocity * dt;
      b.vx    *= Math.max(0, 1 - dt * 0.6);
      b.angularVelocity *= Math.max(0, 1 - dt * 0.75);
    }
    if (this.activeBlock?.state === 'collapsed') {
      const a = this.activeBlock;
      a.vy    += collapseGravity * dt;
      a.worldY -= a.vy * dt;
      a.x     += a.vx * dt;
      a.angle += a.angularVelocity * dt;
      a.vx    *= Math.max(0, 1 - dt * 0.6);
      a.angularVelocity *= Math.max(0, 1 - dt * 0.75);
    }
  }

  // ─── Render ─────────────────────────────────────────────
  private render(): void {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.canvasW, this.canvasH);

    this.drawBackground();
    this.drawGround();

    // Draw stacked / collapsed blocks
    for (const b of this.blocks) this.drawBlock(b);

    // Draw active block
    if (this.activeBlock) this.drawBlock(this.activeBlock);

    // Draw landing dust above blocks for better visibility
    this.drawDust();

    // Draw crane (always in screen space)
    // Do not draw the crane/rope during collapse animation (rope should 'cut')
    if (!this.isCollapseAnimating) {
      this.drawCrane();
    }

    // HUD canvas messages
    if (this.gameState.phase() === 'playing') {
      this.drawMsg('TAP TO DROP', this.canvasH * 0.07, 'rgba(255,255,255,0.55)', Math.round(this.canvasH * 0.030));
    }

    // Floating text
    if (this.floatingText && this.floatingTextTimer > 0) {
      const alpha = Math.min(1, this.floatingTextTimer * 2);
      const yOff  = (1 - Math.min(1, this.floatingTextTimer)) * -30;
      ctx.save();
      ctx.globalAlpha = alpha;
      this.drawMsg(this.floatingText, this.canvasH * 0.22 + yOff, '#fde047', Math.round(this.canvasH * 0.06));
      ctx.restore();
    }
  }

  private drawBackground(): void {
    const img = this.images.background;
    if (img?.complete && img.naturalWidth > 0) {
      const scale = this.canvasH / img.naturalHeight;
      const tw    = img.naturalWidth * scale;
      for (let x = 0; x < this.canvasW; x += tw) {
        this.ctx.drawImage(img, x, 0, tw, this.canvasH);
      }
      return;
    }
    const g = this.ctx.createLinearGradient(0, 0, 0, this.canvasH);
    g.addColorStop(0, '#0d1b3e');
    g.addColorStop(1, '#1e3a5f');
    this.ctx.fillStyle = g;
    this.ctx.fillRect(0, 0, this.canvasW, this.canvasH);
  }

  private drawGround(): void {
    const ctx     = this.ctx;
    const groundSY = this.toScreenY(0);

    if (groundSY > this.canvasH) return;

    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, groundSY, this.canvasW, this.canvasH - groundSY);

    // Road markings
    ctx.fillStyle = '#f59e0b';
    const dashW  = 34;
    const dashH  = 6;
    const gapX   = 58;
    for (let x = 12; x < this.canvasW - 20; x += gapX) {
      ctx.fillRect(x, groundSY + 12, dashW, dashH);
    }
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, groundSY + 26, this.canvasW, 5);
    ctx.fillStyle = '#475569';
    ctx.fillRect(0, groundSY + 34, this.canvasW, this.canvasH - (groundSY + 34));
  }

  private drawBlock(b: TowerBlock): void {
    const ctx   = this.ctx;
    const sprite = b.kind === 'base' ? this.images.base : this.images.block;
    const crop = b.kind === 'base' ? this.spriteCrops.base : this.spriteCrops.block;
    const sx    = b.x + b.swayOffsetX;
    const sy    = this.toScreenY(b.worldY);

    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(b.angle);

    if (sprite?.complete && sprite.naturalWidth > 0) {
      if (crop) {
        // Draw only opaque sprite content so transparent borders do not skew block alignment.
        ctx.drawImage(sprite, crop.sx, crop.sy, crop.sw, crop.sh, -b.width / 2, -b.height / 2, b.width, b.height);
      } else {
        ctx.drawImage(sprite, -b.width / 2, -b.height / 2, b.width, b.height);
      }
    } else {
      // Fallback shape
      ctx.fillStyle   = b.kind === 'base' ? '#64748b' : '#ea580c';
      ctx.strokeStyle = 'rgba(255,255,255,0.15)';
      ctx.lineWidth   = 2;
      const rx = b.width / 2, ry = b.height / 2, r = 6;
      ctx.beginPath();
      ctx.moveTo(-rx + r, -ry);
      ctx.lineTo( rx - r, -ry);
      ctx.quadraticCurveTo( rx, -ry,  rx, -ry + r);
      ctx.lineTo( rx,  ry - r);
      ctx.quadraticCurveTo( rx,  ry,  rx - r,  ry);
      ctx.lineTo(-rx + r,  ry);
      ctx.quadraticCurveTo(-rx,  ry, -rx,  ry - r);
      ctx.lineTo(-rx, -ry + r);
      ctx.quadraticCurveTo(-rx, -ry, -rx + r, -ry);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Window details
      if (b.kind === 'normal') {
        ctx.fillStyle = 'rgba(147,210,255,0.55)';
        const ws = Math.min(b.width, b.height) * 0.2;
        ctx.fillRect(-ws * 2.2, -ws * 1.1, ws, ws);
        ctx.fillRect( ws * 1.1, -ws * 1.1, ws, ws);
      }
    }

    ctx.restore();
  }

  private drawCrane(): void {
    const ctx     = this.ctx;
    const cx      = this.canvasW / 2;
    const ropeLen = this.canvasH * this.CRANE_ROPE_RATIO;


    // Rope target
    let ropeTargetX = cx;
    let ropeTargetScreenY: number;

    if (this.activeBlock) {
      ropeTargetX      = this.activeBlock.x;
      ropeTargetScreenY = this.toScreenY(this.activeBlock.worldY) - this.activeBlock.height / 2;
    } else {
      ropeTargetScreenY = this.CRANE_PIVOT_Y + ropeLen;
    }

    const ropeStartY = Math.min(this.CRANE_PIVOT_Y + 18, ropeTargetScreenY - 6);

    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth   = 2.5;
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(ropeTargetX, ropeStartY);
    ctx.lineTo(ropeTargetX, ropeTargetScreenY);
    ctx.stroke();

    // Pulley dot
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(cx, this.CRANE_PIVOT_Y, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawMsg(text: string, y: number, fill: string, size: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.font      = `900 ${size}px 'Oswald', 'Rajdhani', Arial`;
    ctx.textAlign = 'center';
    ctx.lineWidth = Math.max(4, size * 0.18);
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.strokeText(text, this.canvasW / 2, y);
    ctx.fillStyle = fill;
    ctx.fillText(text, this.canvasW / 2, y);
    ctx.restore();
  }

  private spawnLandingDust(centerX: number, impactWorldY: number, width: number): void {
    const particleCount = Math.max(22, Math.min(48, Math.round(width / 3.1)));
    for (let i = 0; i < particleCount; i++) {
      if (this.dustParticles.length >= this.DUST_MAX_PARTICLES) {
        this.dustParticles.shift();
      }

      const spreadX = (Math.random() - 0.5) * width * 1.08;
      const upward = 150 + Math.random() * 260;
      const side = (Math.random() - 0.5) * (180 + width * 1.05);
      const life = 0.52 + Math.random() * 0.55;

      this.dustParticles.push({
        x: centerX + spreadX,
        worldY: impactWorldY - 4,
        vx: side,
        vy: upward,
        size: 6 + Math.random() * 10,
        life,
        maxLife: life,
        alpha: 0.45 + Math.random() * 0.35
      });
    }
  }

  private updateDust(dt: number): void {
    if (this.dustParticles.length === 0) {
      return;
    }

    const drag = Math.max(0, 1 - dt * 4.6);
    this.dustParticles = this.dustParticles.filter((p) => {
      p.life -= dt;
      if (p.life <= 0) {
        return false;
      }

      p.vy -= this.DUST_GRAVITY * dt;
      p.worldY += p.vy * dt;
      p.x += p.vx * dt;
      p.vx *= drag;
      return true;
    });
  }

  private drawDust(): void {
    if (this.dustParticles.length === 0) {
      return;
    }

    const ctx = this.ctx;
    ctx.save();
    ctx.shadowColor = 'rgba(255,255,255,0.35)';
    ctx.shadowBlur = 8;
    for (const p of this.dustParticles) {
      const lifeRatio = p.life / p.maxLife;
      const sy = this.toScreenY(p.worldY);
      if (sy < -24 || sy > this.canvasH + 24) {
        continue;
      }

      ctx.globalAlpha = Math.max(0, lifeRatio * p.alpha);
      ctx.fillStyle = lifeRatio > 0.55 ? '#f5f5f4' : '#d6d3d1';
      ctx.beginPath();
      ctx.ellipse(p.x, sy, p.size * (1.45 - lifeRatio * 0.35), p.size * 0.82, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // ─── Start / Reset ──────────────────────────────────────
  private startGame(): void {
    const normalizedBet = Number.isFinite(this.betAmount) ? this.betAmount : 0;
    if (normalizedBet < this.limits.minBet || normalizedBet > this.limits.maxBet) {
      this.betError = `Bet must be between ${this.limits.minBet} and ${this.limits.maxBet}.`;
      return;
    }
    if (!this.gameState.canStartWithBet(normalizedBet)) {
      this.betError = 'Invalid bet or insufficient balance.';
      return;
    }

    // Call backend API to place bet
    this.placeBetOnGame();
  }

  private initializeGameAfterBet(): void {
    this.resetWorld();
    const started = this.gameState.startGameWithBet(this.betAmount);
    if (!started) {
      this.betError = 'Unable to start with this bet.';
      return;
    }

    this.betError = '';

    // Base block sits on the ground
    const base: TowerBlock = {
      id:             ++this.blockIdCtr,
      kind:           'base',
      state:          'stacked',
      worldY:         this.baseH / 2,      // half height above ground (y=0)
      x:              this.canvasW / 2,
      width:          this.baseW,
      height:         this.baseH,
      vx: 0, vy: 0,
      angle: 0, angularVelocity: 0,
      swayOffsetX: 0
    };

    this.blocks.push(base);
    this.spawnActiveBlock();
  }

  private resetWorld(): void {
    this.blocks       = [];
    this.activeBlock  = null;
    this.dustParticles = [];
    this.worldOffsetY = 0;
    this.targetOffsetY = 0;
    this.instability  = 0;
    this.floatingText = '';
    this.floatingTextTimer = 0;
    this.swingTime    = 0;
    this.isCollapseAnimating = false;
    this.pendingRequestInFlight = false;
    this.pendingLocalDrop = null;
    this.currentSupportOffsetFraction = 0;
    this.roundEnded = false;

    if (this.collapseTimerId !== null) {
      clearTimeout(this.collapseTimerId);
      this.collapseTimerId = null;
    }
  }

  // ─── Floating text ──────────────────────────────────────
  private showFloat(text: string, _worldY: number): void {
    this.floatingText      = text;
    this.floatingTextTimer = 1.1;
    this.floatingTextY     = this.canvasH * 0.22;
  }

  // ─── Assets ─────────────────────────────────────────────
  private loadSprites(): Promise<void> {
    const keys = Object.keys(this.assetPaths) as Array<keyof SpriteSet>;
    const promises = keys.map(k => {
      const img = new Image();
      this.images[k] = img;
      return new Promise<void>(resolve => {
        img.onload  = () => resolve();
        img.onerror = () => resolve();
        img.src = this.assetPaths[k];
      });
    });
    return Promise.all(promises).then(() => {
      this.spriteCrops.base = this.getOpaqueCrop(this.images.base);
      this.spriteCrops.block = this.getOpaqueCrop(this.images.block);
    });
  }

  private getOpaqueCrop(img: HTMLImageElement | null): SpriteCrop | null {
    if (!img || !img.complete || img.naturalWidth <= 0 || img.naturalHeight <= 0) {
      return null;
    }

    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const cctx = c.getContext('2d');
    if (!cctx) {
      return null;
    }

    cctx.drawImage(img, 0, 0);
    const imageData = cctx.getImageData(0, 0, c.width, c.height);
    const pixels = imageData.data;

    let minX = c.width;
    let minY = c.height;
    let maxX = -1;
    let maxY = -1;

    for (let y = 0; y < c.height; y++) {
      for (let x = 0; x < c.width; x++) {
        const alpha = pixels[(y * c.width + x) * 4 + 3];
        if (alpha < 12) {
          continue;
        }
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }

    if (maxX < minX || maxY < minY) {
      return null;
    }

    return {
      sx: minX,
      sy: minY,
      sw: maxX - minX + 1,
      sh: maxY - minY + 1
    };
  }
}