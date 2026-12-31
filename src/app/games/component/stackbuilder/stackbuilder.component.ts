import { Component, ElementRef, ViewChild, AfterViewInit, OnInit, OnDestroy, ChangeDetectorRef, HostListener, NgZone, inject } from '@angular/core';
import { GameToastService } from '../../../Services/game-toast.service';
import { BetHalfDoubleComponent } from '../../shared/bet-half-double/bet-half-double.component';
import { CommonModule } from '@angular/common';
import { GameEngineApiService } from '../../../Services/game-engine-api.service';
import { GameBetLimitsService, BetLimits } from '../../../Services/game-bet-limits.service';
import { GameWalletPanelComponent } from '../../shared/game-wallet-panel/game-wallet-panel.component';
import { GameBackButtonComponent } from '../../shared/game-back-button/game-back-button.component';
import { VaultWinService } from '../../../Services/vault-win.service';

interface Block {
  x: number;
  y: number;
  w: number;
  h: number;
  angle: number;
  isBase?: boolean;
  colorShiftIndex: number;
  isGolden?: boolean;
  goldenResult?: 'WIN' | 'LOSS';
}

interface FallingPhysicsBlock {
  x: number;
  y: number;
  w: number;
  h: number;
  angle: number;
  vx: number;
  vy: number;
  vRot: number;
  colorShiftIndex: number;
  isCollapsed?: boolean;
  isGolden?: boolean;
  goldenResult?: 'WIN' | 'LOSS';
}

interface ImpactParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  alpha: number;
  color: string;
  type: 'fire' | 'smoke' | 'spark';
}

interface AttachFlash {
  x: number;
  y: number;
  w: number;
  h: number;
  alpha: number;
  scale: number;
}

interface DebrisChunk {
  x: number;
  y: number;
  w: number;
  h: number;
  vx: number;
  vy: number;
  angle: number;
  vRot: number;
  alpha: number;
  colorShiftIndex: number;
}

interface FloatingText {
  text: string;
  x: number;
  y: number;
  alpha: number;
  color: string;
  size?: number;
}

interface Bird {
  x: number;
  y: number;
  speed: number;
  wingAngle: number;
}

interface DustParticle {
  x: number;
  y: number;
  speedX: number;
  size: number;
  alpha: number;
}

interface FloorTheme {
  primary: string;
  secondary: string;
  roof: string;
  glass: string;
  glow: string;
  accent: string;
}

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [BetHalfDoubleComponent, CommonModule, GameWalletPanelComponent, GameBackButtonComponent],
   templateUrl: './stackbuilder.component.html',
  styleUrl: './stackbuilder.component.scss'
})
export class AppComponent implements OnInit, AfterViewInit, OnDestroy {
  private vaultWin = inject(VaultWinService);
  private toastr = inject(GameToastService).forGame('stack-builder');
  @ViewChild('canvas3d') private canvasRef!: ElementRef<HTMLCanvasElement>;
  @ViewChild('walletPanel') walletPanel?: GameWalletPanelComponent;

  private readonly engine = inject(GameEngineApiService);
  private readonly betLimits = inject(GameBetLimitsService);

  // Money lives in the STACKBUILDER game wallet (wallet panel), never locally. The physics and
  // animation below are untouched - only the bet/cash-out money flow talks to the engine, and
  // never in a way the game waits on: the round starts and the block swings immediately while
  // StartRound runs alongside, and the closing SettleSequentialRound call (cash-out or bust) never
  // gates any animation. Same sealed-round model as the old Stack Builder (CLIENT_ONLY_PHYSICS):
  // the server sealed which levels are unsafe at StartRound and caps whatever level the client
  // claims against that at settle, so a claim can never pay more than the sealed outcome allows.
  balance: number = 0;
  customerId: string = '';
  limits: BetLimits = { minBet: 1, maxBet: 100 };
  betPresets: number[] = [2, 3, 8, 20];
  private roundId: number | null = null;
  private roundReady: Promise<boolean> | null = null;
  private roundSettled = false;
  // Paytable from StartRound (index n = multiplier after n levels, RTP applied) - what the server
  // will actually pay. Until it arrives (a few ms) the same formula with a default RTP is used.
  private ladder: number[] | null = null;
  // Extra levels claimed by winning the golden block gamble.
  private bonusLevels = 0;
  private readonly MAX_LEVELS = 15;
  bet: number = 1;
  height: number = 0;
  multiplier: number = 1.0;
  payout: number = 8;
  gameState: 'IDLE' | 'PLAYING' | 'GAMEOVER' | 'CASHOUT' = 'IDLE';

  lastWonAmount: number = 0;
  lastMultiplier: number = 1.0;
  windowWidth: number = window.innerWidth;

  isGoldenPromptActive: boolean = false;
  isCurrentBlockGolden: boolean = false;
  isBombActive: boolean = false;

  // Security Flags & State
  isDevToolsOpen: boolean = false;
  showDevToolsWarningModal: boolean = false;
  showInspectClosedModal: boolean = false;
  private devToolsCheckInterval: any = null;

  private nextGoldenAt: number = 3;

  private readonly blockWidth: number = 175;
  private readonly blockHeight: number = 160;
  private readonly roadKerbOffsetFromBottom: number = 34;

  private ctx!: CanvasRenderingContext2D;
  private animId: number = 0;
  private windTime: number = 0;

  private cameraY: number = 0;
  private targetCameraY: number = 0;
  private sceneZoom: number = 1.0;

  private bgImg: HTMLImageElement = new Image();
  private bgLoaded: boolean = false;

  private floorThemes: FloorTheme[] = [
    { primary: '#0f172a', secondary: '#1e293b', roof: '#0ea5e9', glass: '#38bdf8', glow: 'rgba(14, 165, 233, 0.6)', accent: '#bae6fd' },
    { primary: '#18181b', secondary: '#27272a', roof: '#f59e0b', glass: '#fbbf24', glow: 'rgba(245, 158, 11, 0.6)', accent: '#fef08a' },
    { primary: '#022c22', secondary: '#064e3b', roof: '#10b981', glass: '#34d399', glow: 'rgba(16, 185, 129, 0.6)', accent: '#a7f3d0' },
    { primary: '#2e1065', secondary: '#4c1d95', roof: '#a855f7', glass: '#c084fc', glow: 'rgba(168, 85, 247, 0.6)', accent: '#e9d5ff' },
    { primary: '#4c0519', secondary: '#881337', roof: '#f43f5e', glass: '#fb7185', glow: 'rgba(244, 63, 94, 0.6)', accent: '#fecdd3' }
  ];

  private stack: Block[] = [];
  private activeBlock: Block & { isGolden?: boolean; goldenResult?: 'WIN' | 'LOSS' } = {
    x: 0,
    y: 0,
    w: this.blockWidth,
    h: this.blockHeight,
    angle: 0,
    colorShiftIndex: 0,
    isGolden: false
  };
  private fallingBlocks: FallingPhysicsBlock[] = [];
  private debrisChunks: DebrisChunk[] = [];
  private impactParticles: ImpactParticle[] = [];
  private attachFlashes: AttachFlash[] = [];
  private floatingTexts: FloatingText[] = [];

  private swingAngle: number = 0;
  private isDropping: number = 0;
  dropSpeed: number = 0;

  private towerWobbleAngle: number = 0;
  private towerWobbleSpeed: number = 0;
  private shakeIntensity: number = 0;

  private birds: Bird[] = [];
  private planeX: number = -200;
  private dustParticles: DustParticle[] = [];

  constructor(private cdr: ChangeDetectorRef, private ngZone: NgZone) {}

  ngOnInit(): void {
    this.customerId = localStorage.getItem('customerId') || '';
    this.betLimits.load('STACKBUILDER').then(l => {
      this.limits = l;
      this.betPresets = this.betLimits.presets([2, 3, 8, 20], l);
      this.bet = this.betLimits.clamp(this.bet, l);
      if (this.gameState === 'IDLE') this.payout = this.bet;
      this.cdr.detectChanges();
    });
  }

  onWalletBalance(balance: number): void {
    this.balance = balance;
    this.cdr.detectChanges();
  }

  // ─── Money helpers (server paytable) ────────────────────
  private ladderAt(level: number): number {
    const n = Math.max(0, Math.min(this.MAX_LEVELS, level));
    if (this.ladder && this.ladder[n] !== undefined) return this.ladder[n];
    // Fallback only until StartRound answers: same formula as GameRoundServices (90% survival per
    // level) with a default 95% RTP; replaced by the real ladder the moment it arrives.
    return Math.round(Math.pow(1 / 0.9, n) * 0.95 * 10000) / 10000;
  }

  // Sets the displayed multiplier/payout from the level currently claimed.
  private applyLadder(): void {
    this.multiplier = this.ladderAt(this.height + this.bonusLevels);
    this.payout = Math.round(this.bet * this.multiplier * 100) / 100;
  }

  // Runs `fn` with the roundId once StartRound has answered (almost always already true).
  private withRound(fn: (roundId: number) => void): void {
    this.roundReady?.then(ok => {
      if (ok && this.roundId) fn(this.roundId);
    });
  }

  ngAfterViewInit() {
    // Inspect guard: none in this component - GameGuardService guards every game page from one place.
    const canvas = this.canvasRef.nativeElement;
    this.ctx = canvas.getContext('2d')!;
    this.resizeCanvas();

    window.addEventListener('resize', () => {
      this.windowWidth = window.innerWidth;
      this.resizeCanvas();
      if (this.gameState === 'IDLE') {
        this.resetGame();
      }
    });

    this.bgImg.src = '/remote/iideployed.pages.dev/assets/background.webp';
    this.bgImg.onload = () => {
      this.bgLoaded = true;
      this.resetGame();
    };

    this.initSkyAndGroundAnimations();
    this.resetGame();
    this.gameLoop();
  }

  ngOnDestroy() {
    cancelAnimationFrame(this.animId);
  }

  private resizeCanvas() {
    const canvas = this.canvasRef.nativeElement;
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    if (window.innerWidth < 768) {
      this.sceneZoom = 0.90;
    } else {
      this.sceneZoom = 1.0;
    }
  }

  private getBaseY(): number {
    const canvas = this.canvasRef.nativeElement;
    const roadKerbY = canvas.height - this.roadKerbOffsetFromBottom;
    return roadKerbY - this.blockHeight;
  }

  private initSkyAndGroundAnimations() {
    this.birds = [];
    for (let i = 0; i < 5; i++) {
      this.birds.push({
        x: -100 - i * 30,
        y: 100 + (i % 2 === 0 ? i * 15 : -i * 10),
        speed: 2.2 + Math.random() * 0.5,
        wingAngle: 0
      });
    }

    this.dustParticles = [];
    for (let i = 0; i < 20; i++) {
      this.dustParticles.push({
        x: Math.random() * window.innerWidth,
        y: window.innerHeight - 100 + (Math.random() - 0.5) * 60,
        speedX: 0.8 + Math.random() * 1.2,
        size: 2 + Math.random() * 4,
        alpha: 0.2 + Math.random() * 0.4
      });
    }
  }

  private getColorShiftForFloor(floorHeight: number): number {
    return Math.floor(floorHeight / 3) % this.floorThemes.length;
  }

  setBet(amount: number) {
    if (this.gameState === 'PLAYING' || this.isGoldenPromptActive || this.isDevToolsOpen) return;
    this.bet = this.betLimits.clamp(amount, this.limits);
    this.payout = this.bet * this.multiplier;
  }

  halveBet() {
    this.setBet(this.bet / 2);
  }

  doubleBet() {
    this.setBet(this.bet * 2);
  }

  // Typed amount: any value is accepted and snapped into the GameEngineConfig min/max
  onBetInput(event: Event) {
    const input = event.target as HTMLInputElement;
    this.setBet(parseFloat(input.value));
    input.value = String(this.bet);
  }

  adjustBet(amount: number) {
    if (this.gameState === 'PLAYING' || this.isGoldenPromptActive || this.isDevToolsOpen) return;
    this.bet = this.betLimits.clamp(this.bet + amount, this.limits);
    this.payout = Math.round(this.bet * this.multiplier * 100) / 100;
  }

  setMinBet() {
    if (this.gameState === 'PLAYING' || this.isGoldenPromptActive || this.isDevToolsOpen) return;
    this.bet = this.limits.minBet;
    this.payout = Math.round(this.bet * this.multiplier * 100) / 100;
  }

  setMaxBet() {
    if (this.gameState === 'PLAYING' || this.isGoldenPromptActive || this.isDevToolsOpen) return;
    this.bet = this.betLimits.clamp(Math.min(this.balance, this.limits.maxBet), this.limits);
    this.payout = Math.round(this.bet * this.multiplier * 100) / 100;
  }

  startGame() {
    if (this.bet < this.limits.minBet || this.bet > this.limits.maxBet) {
      this.toastr.error(`Bet must be between $${this.limits.minBet} and $${this.limits.maxBet}.`);
      return;
    }
    if (this.balance < this.bet) {
      this.toastr.error('Insufficient balance. Add score from the game page.');
      return;
    }
    if (!this.customerId) {
      this.toastr.error('Please log in again.');
      return;
    }

    // The game starts on this click, with no wait - StartRound (the real debit + sealed round) runs
    // alongside it. The balance shown drops immediately; the wallet refresh after settle makes it exact.
    this.balance -= this.bet;
    this.height = 0;
    this.bonusLevels = 0;
    this.multiplier = 1.0;
    this.payout = this.bet;
    this.gameState = 'PLAYING';
    this.isGoldenPromptActive = false;
    this.isCurrentBlockGolden = false;
    this.isBombActive = false;
    this.nextGoldenAt = this.height + Math.floor(Math.random() * 4) + 2;

    this.roundId = null;
    this.ladder = null;
    this.roundSettled = false;
    this.roundReady = this.beginRound(this.bet);

    this.resetGame();
    this.spawnActiveBlock();
  }

  private beginRound(bet: number): Promise<boolean> {
    return new Promise<boolean>(resolve => {
      this.engine.startRound(this.customerId, 'STACKBUILDER', bet, 0).subscribe({
        next: (r: any) => {
          if (r?.responseCode === 200 && r.data?.roundId) {
            this.roundId = r.data.roundId;
            const ladder = r.data.levelMultipliers ?? r.data.LevelMultipliers;
            if (Array.isArray(ladder) && ladder.length) {
              this.ladder = ladder.map((x: any) => Number(x));
              if (this.gameState === 'PLAYING') this.applyLadder();
            }
            this.cdr.detectChanges();
            resolve(true);
          } else {
            this.abortUnstartedRound(r?.errorMessage || 'Could not start the round.');
            resolve(false);
          }
        },
        error: () => {
          this.abortUnstartedRound('Could not start the round. Please try again.');
          resolve(false);
        },
      });
    });
  }

  // StartRound was refused (limit/balance/maintenance/network) - nothing was debited, so put the
  // player back at the menu. Only ever happens in the rare case the client's own checks passed but
  // the server disagreed.
  private abortUnstartedRound(message: string): void {
    this.toastr.error(message);
    this.roundSettled = true;
    this.roundReady = null;
    this.walletPanel?.refresh();
    this.gameState = 'IDLE';
    this.height = 0;
    this.bonusLevels = 0;
    this.multiplier = 1.0;
    this.payout = this.bet;
    this.isGoldenPromptActive = false;
    this.isCurrentBlockGolden = false;
    this.isBombActive = false;
    this.resetGame();
    this.cdr.detectChanges();
  }

  // Closes the round as a loss the instant the tower collapses (physical miss or golden bomb).
  // Best-effort bookkeeping - the bet was already debited at StartRound and a loss owes nothing,
  // and it never gates the collapse animation.
  private settleBust(): void {
    if (this.roundSettled) return;
    this.roundSettled = true;
    this.withRound(roundId => {
      this.engine.settleSequentialRound(this.customerId, roundId, this.height, true).subscribe({
        next: () => this.walletPanel?.refresh(),
        error: () => this.walletPanel?.refresh(),
      });
    });
  }

  tryAgain() {
    if (this.isDevToolsOpen) return;
    this.walletPanel?.refresh();
    this.gameState = 'IDLE';
    this.height = 0;
    this.multiplier = 1.0;
    this.payout = this.bet;
    this.isGoldenPromptActive = false;
    this.isCurrentBlockGolden = false;
    this.isBombActive = false;
    this.nextGoldenAt = 3;
    this.resetGame();
    this.cdr.detectChanges();
  }

  resetGame() {
    const canvas = this.canvasRef.nativeElement;
    this.sceneZoom = window.innerWidth < 768 ? 0.90 : 1.0;

    this.stack = [
      {
        x: canvas.width / 2 - this.blockWidth / 2,
        y: this.getBaseY(),
        w: this.blockWidth,
        h: this.blockHeight,
        angle: 0,
        isBase: true,
        colorShiftIndex: 0
      }
    ];

    this.fallingBlocks = [];
    this.debrisChunks = [];
    this.impactParticles = [];
    this.attachFlashes = [];
    this.floatingTexts = [];
    this.cameraY = 0;
    this.targetCameraY = 0;
    this.shakeIntensity = 0;
    this.towerWobbleAngle = 0;
    this.towerWobbleSpeed = 0;
    this.spawnActiveBlock();
  }

  private spawnActiveBlock() {
    const canvas = this.canvasRef.nativeElement;
    const topBlock = this.stack[this.stack.length - 1];
    const nextColorIndex = this.getColorShiftForFloor(this.height + 1);

    const isNextGolden = (this.height + 1) === this.nextGoldenAt;

    this.activeBlock = {
      x: canvas.width / 2 - this.blockWidth / 2,
      y: topBlock.y - 300,
      w: this.blockWidth,
      h: this.blockHeight,
      angle: 0,
      colorShiftIndex: nextColorIndex,
      isGolden: isNextGolden
    };
    this.isDropping = 0;
    this.dropSpeed = 0;

    if (isNextGolden && !this.isDevToolsOpen) {
      this.isCurrentBlockGolden = true;
      this.isGoldenPromptActive = true;
      this.nextGoldenAt = (this.height + 1) + Math.floor(Math.random() * 4) + 2;
      this.cdr.detectChanges();
    }
  }

  dropBlock() {
    if (this.gameState !== 'PLAYING' || this.isDropping || this.isBombActive) return;
    if (this.isGoldenPromptActive) return;
    this.isDropping = 1;
  }

  cashOut() {
    if (this.isDevToolsOpen) return;
    if (this.gameState !== 'PLAYING' || this.height === 0 || this.isGoldenPromptActive || this.isBombActive) return;
    // The popup appears at once with the multiplier/payout the paytable shows; the settle call runs
    // alongside and only ever corrects the figure if the server's sealed outcome pays differently.
    this.roundSettled = true;
    const claimedLevel = this.height + this.bonusLevels;
    this.balance += this.payout;
    this.lastWonAmount = this.payout;
    this.lastMultiplier = this.multiplier;
    this.gameState = 'CASHOUT';
    this.cdr.detectChanges();

    this.withRound(roundId => {
      this.engine.settleSequentialRound(this.customerId, roundId, claimedLevel, false).subscribe({
        next: (r: any) => {
          if (r?.responseCode === 200) {
            const paid = Number(r.data?.payoutAmount ?? 0);
            if (paid > 0) {
              this.lastWonAmount = paid;
              this.vaultWin.celebrate(paid, this.bet);
              this.lastMultiplier = this.bet > 0 ? paid / this.bet : this.lastMultiplier;
            } else {
              // The sealed outcome had this tower falling before the claimed floor - nothing paid.
              this.gameState = 'GAMEOVER';
            }
          } else {
            this.toastr.error(r?.errorMessage || 'Cash out failed.');
          }
          this.walletPanel?.refresh();
          this.cdr.detectChanges();
        },
        error: () => {
          this.toastr.error('Connection issue - your balance will update shortly.');
          this.walletPanel?.refresh();
        },
      });
    });
  }

  handleGoldenBlock(accept: boolean) {
    if (this.isDevToolsOpen) return;
    this.isGoldenPromptActive = false;

    if (accept) {
      this.activeBlock.goldenResult = Math.random() < 0.3 ? 'WIN' : 'LOSS';
    } else {
      this.activeBlock.isGolden = false;
      this.isCurrentBlockGolden = false;
    }
    this.cdr.detectChanges();
  }

  private triggerGroundCollapseExplosion(x: number, y: number, width: number) {
    this.shakeIntensity = Math.min(25, this.shakeIntensity + 10);

    for (let i = 0; i < 25; i++) {
      this.impactParticles.push({
        x: x + Math.random() * width,
        y: y + (Math.random() - 0.5) * 15,
        vx: (Math.random() - 0.5) * 6,
        vy: -Math.random() * 3 - 0.5,
        radius: 12 + Math.random() * 16,
        alpha: 0.6,
        color: 'rgba(100, 116, 139,',
        type: 'smoke'
      });
    }
  }

  private triggerFullTowerCollapse(fallDir: number) {
    this.settleBust();
    this.isBombActive = true;
    this.targetCameraY = 0;
    this.sceneZoom = window.innerWidth < 768 ? 0.90 : 1.0;
    this.shakeIntensity = 35;

    this.floatingTexts = [];
    this.attachFlashes = [];

    const topB = this.stack[this.stack.length - 1] || this.activeBlock;
    const cX = topB.x + topB.w / 2;
    const cY = topB.y + topB.h / 2;

    for (let i = 0; i < 25; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 2 + Math.random() * 8;
      this.impactParticles.push({
        x: cX + (Math.random() - 0.5) * 40,
        y: cY + (Math.random() - 0.5) * 30,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 1,
        radius: 18 + Math.random() * 22,
        alpha: 0.9,
        color: Math.random() > 0.4 ? 'rgba(255, 180, 0,' : 'rgba(255, 70, 20,',
        type: 'fire'
      });
    }

    for (let i = 0; i < 30; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 1.5 + Math.random() * 4.5;
      this.impactParticles.push({
        x: cX + (Math.random() - 0.5) * 50,
        y: cY + (Math.random() - 0.5) * 40,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 3.5,
        radius: 20 + Math.random() * 25,
        alpha: 0.7,
        color: Math.random() > 0.5 ? 'rgba(75, 85, 99,' : 'rgba(31, 41, 55,',
        type: 'smoke'
      });
    }

    for (let i = 0; i < 40; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 6 + Math.random() * 16;
      this.impactParticles.push({
        x: cX,
        y: cY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 2,
        radius: 2 + Math.random() * 4,
        alpha: 1.0,
        color: 'rgba(254, 240, 138,',
        type: 'spark'
      });
    }

    this.stack.forEach((block, index) => {
      if (index === 0) return;
      this.fallingBlocks.push({
        x: block.x,
        y: block.y,
        w: block.w,
        h: block.h,
        angle: block.angle,
        vx: (Math.random() - 0.5) * 14 + fallDir * 4,
        vy: -4 - Math.random() * 6,
        vRot: (Math.random() - 0.5) * 0.35,
        colorShiftIndex: block.colorShiftIndex
      });
    });

    this.stack = [this.stack[0]];

    setTimeout(() => {
      if (this.gameState !== 'CASHOUT') {
        this.gameState = 'GAMEOVER';
        this.cdr.detectChanges();
      }
    }, 1000);
  }

  private gameLoop = () => {
    this.update();
    this.render();
    this.animId = requestAnimationFrame(this.gameLoop);
  };

  private update() {
    const canvas = this.canvasRef.nativeElement;
    const topBlock = this.stack[this.stack.length - 1];
    const speed = 0.045 + this.height * 0.003;

    this.windTime += 0.05;

    const cameraSpeedFactor = 0.10;
    this.cameraY += (this.targetCameraY - this.cameraY) * cameraSpeedFactor;

    if (this.height > 3) {
      const baseZoom = window.innerWidth < 768 ? 0.90 : 1.0;
      this.sceneZoom = Math.max(baseZoom - 0.25, baseZoom - (this.height - 3) * 0.07);
    }

    this.towerWobbleAngle += this.towerWobbleSpeed;
    this.towerWobbleSpeed *= 0.94;

    if (this.shakeIntensity > 0) {
      this.shakeIntensity *= 0.88;
      if (this.shakeIntensity < 0.1) this.shakeIntensity = 0;
    }

    this.birds.forEach(bird => {
      bird.x += bird.speed;
      bird.wingAngle += 0.15;
      if (bird.x > canvas.width + 100) bird.x = -150;
    });

    this.planeX += 1.8;
    if (this.planeX > canvas.width + 300) this.planeX = -300;

    this.dustParticles.forEach(dp => {
      dp.x += dp.speedX;
      if (dp.x > canvas.width + 50) dp.x = -50;
    });

    this.impactParticles.forEach(p => {
      p.x += p.vx;
      p.y += p.vy;

      if (p.type === 'smoke') {
        p.radius += 0.45;
        p.alpha -= 0.012;
        p.vy -= 0.04;
      } else if (p.type === 'fire') {
        p.radius += 0.25;
        p.alpha -= 0.025;
      } else {
        p.vy += 0.3;
        p.alpha -= 0.02;
      }
    });
    this.impactParticles = this.impactParticles.filter(p => p.alpha > 0);

    this.attachFlashes.forEach(f => {
      f.alpha -= 0.035;
      f.scale += 0.06;
    });
    this.attachFlashes = this.attachFlashes.filter(f => f.alpha > 0);

    this.floatingTexts.forEach(ft => {
      ft.y -= 1.5;
      ft.alpha -= 0.02;
    });
    this.floatingTexts = this.floatingTexts.filter(ft => ft.alpha > 0);

    this.debrisChunks.forEach(dc => {
      dc.vy += 0.7;
      dc.x += dc.vx;
      dc.y += dc.vy;
      dc.angle += dc.vRot;
      dc.alpha -= 0.008;
    });
    this.debrisChunks = this.debrisChunks.filter(dc => dc.alpha > 0);

    const groundY = this.getBaseY() + this.blockHeight;
    this.fallingBlocks.forEach((fb) => {
      fb.vy += 0.85;
      fb.x += fb.vx;
      fb.y += fb.vy;
      fb.angle += fb.vRot;

      if (fb.y + fb.h >= groundY && !fb.isCollapsed) {
        fb.isCollapsed = true;
        this.triggerGroundCollapseExplosion(fb.x, groundY, fb.w);
      }
    });

    this.fallingBlocks = this.fallingBlocks.filter(fb => fb.y < canvas.height + 400);

    if (this.gameState === 'IDLE' || this.gameState === 'PLAYING') {
      if (!this.isDropping) {
        this.swingAngle += speed;
        this.activeBlock.x = (canvas.width / 2 - this.blockWidth / 2) + Math.sin(this.swingAngle) * 220;
        this.activeBlock.angle = Math.cos(this.swingAngle) * 0.12;
      } else if (this.gameState === 'PLAYING') {
        if (!this.isGoldenPromptActive && !this.isBombActive) {
          this.dropSpeed += 1.2;
          this.activeBlock.y += this.dropSpeed;
          this.activeBlock.angle *= 0.88;

          if (this.activeBlock.y >= topBlock.y - this.activeBlock.h) {
            const diffX = this.activeBlock.x - topBlock.x;
            const absDiffX = Math.abs(diffX);
            const maxAllowedOffset = this.activeBlock.w * 0.62;

            if (absDiffX <= maxAllowedOffset) {
              this.activeBlock.y = topBlock.y - this.activeBlock.h;
              this.towerWobbleSpeed = (diffX / this.activeBlock.w) * 0.06;
              this.activeBlock.angle = (diffX / this.activeBlock.w) * 0.10;
              this.stack.push({ ...this.activeBlock });

              this.attachFlashes.push({
                x: this.activeBlock.x,
                y: this.activeBlock.y,
                w: this.activeBlock.w,
                h: this.activeBlock.h,
                alpha: 1.0,
                scale: 1.0
              });

              const topB = this.stack[this.stack.length - 1];
              if (topB.isGolden && topB.goldenResult) {
                if (topB.goldenResult === 'WIN') {
                  // The win claims two extra levels on the server's paytable (capped by the
                  // sealed outcome at settle) instead of a client-side 2x nobody could verify.
                  this.bonusLevels += 2;
                  this.floatingTexts.push({
                    text: '⚡ BONUS +2 FLOORS!',
                    x: topB.x + topB.w / 2,
                    y: topB.y - 45,
                    alpha: 1.0,
                    color: '#f59e0b',
                    size: 32
                  });
                } else {
                  this.isBombActive = true;
                  this.floatingTexts.push({
                    text: '💣 BOMB!',
                    x: topB.x + topB.w / 2,
                    y: topB.y - 45,
                    alpha: 1.0,
                    color: '#f43f5e',
                    size: 32
                  });
                  setTimeout(() => {
                    this.triggerFullTowerCollapse(1);
                  }, 400);
                  return;
                }
              }

              this.height++;

              // Multiplier/payout come from the server's paytable (see applyLadder), so what's
              // shown is exactly what a cash-out pays.
              const prevMultiplier = this.multiplier;
              this.applyLadder();
              const gainedMultiplier = Math.max(0, this.multiplier - prevMultiplier);
              const earnedAmount = Math.round(this.bet * gainedMultiplier * 100) / 100;
              this.floatingTexts.push({
                text: `+${gainedMultiplier.toFixed(2)}x / +$${earnedAmount}`,
                x: topB.x + topB.w / 2,
                y: topB.y - 15,
                alpha: 1.0,
                color: '#34d399',
                size: 24
              });

              if (this.stack.length > 2) {
                this.targetCameraY += 135;
              }

              this.spawnActiveBlock();
            } else {
              const fallDirection = diffX > 0 ? 1 : -1;
              this.triggerFullTowerCollapse(fallDirection);
            }
          }
        }
      }
    }
  }

  private render() {
    const canvas = this.canvasRef.nativeElement;
    const ctx = this.ctx;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (this.bgLoaded) {
      const scale = Math.max(canvas.width / this.bgImg.width, canvas.height / this.bgImg.height);
      const drawW = this.bgImg.width * scale;
      const drawH = this.bgImg.height * scale;
      const drawX = (canvas.width - drawW) / 2;
      const drawY = (canvas.height - drawH) + (this.cameraY * 0.25);

      ctx.drawImage(this.bgImg, drawX, drawY, drawW, Math.max(drawH, canvas.height));
    } else {
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    this.drawAirplane(ctx);
    this.drawBirds(ctx);

    ctx.save();
    const kerbY = canvas.height - this.roadKerbOffsetFromBottom;
    ctx.translate(canvas.width / 2, kerbY);
    ctx.scale(this.sceneZoom, this.sceneZoom);
    ctx.translate(-canvas.width / 2, -kerbY);

    if (this.shakeIntensity > 0) {
      const shakeX = (Math.random() - 0.5) * this.shakeIntensity;
      const shakeY = (Math.random() - 0.5) * this.shakeIntensity;
      ctx.translate(shakeX, shakeY);
    }

    ctx.save();
    ctx.translate(0, this.cameraY);

    this.drawGroundDust(ctx);
    this.drawGroundFoundation(ctx, canvas);
    this.drawDropShadows(ctx, canvas);

    const towerAngleOffset = Math.sin(this.towerWobbleAngle) * 0.04;

    this.stack.forEach((b, index) => {
      const windSway = Math.sin(this.windTime + index * 0.5) * (0.005 + index * 0.002);
      const currentAngle = b.angle + (index > 0 ? towerAngleOffset * (index / this.stack.length) : 0) + windSway;
      const windX = Math.sin(this.windTime * 0.8 + index * 0.3) * (1 + index * 0.5);

      this.drawAttractiveBuildingFloor(ctx, b.x + windX, b.y, b.w, b.h, currentAngle, b.colorShiftIndex, b.isBase, (b as any).isGolden);
    });

    this.fallingBlocks.forEach((fb) => {
      this.drawAttractiveBuildingFloor(ctx, fb.x, fb.y, fb.w, fb.h, fb.angle, fb.colorShiftIndex, false, fb.isGolden);
    });

    this.drawAttachFlashes(ctx);
    this.drawDebrisChunks(ctx);
    this.drawImpactParticles(ctx);
    this.drawFloatingTexts(ctx);

    if (this.gameState === 'PLAYING' || this.gameState === 'IDLE') {
      const blockCenterX = this.activeBlock.x + this.activeBlock.w / 2;
      const hookY = this.activeBlock.y - 40;

      if (!this.isDropping) {
        ctx.strokeStyle = '#111827';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(blockCenterX, this.activeBlock.y - 500);
        ctx.lineTo(blockCenterX, hookY);
        ctx.stroke();

        this.drawGrabberClaw(ctx, blockCenterX, hookY);
      }

      this.drawAttractiveBuildingFloor(
        ctx,
        this.activeBlock.x,
        this.activeBlock.y,
        this.activeBlock.w,
        this.activeBlock.h,
        this.activeBlock.angle,
        this.activeBlock.colorShiftIndex,
        false,
        this.activeBlock.isGolden
      );
    }

    ctx.restore();

    if (this.shakeIntensity > 15) {
      ctx.save();
      ctx.fillStyle = `rgba(255, 180, 80, ${this.shakeIntensity / 100})`;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.restore();
    }

    ctx.restore();
  }

  private drawFloatingTexts(ctx: CanvasRenderingContext2D) {
    this.floatingTexts.forEach(ft => {
      ctx.save();
      const fontSize = ft.size || 26;
      ctx.font = `900 ${fontSize}px system-ui, -apple-system, sans-serif`;
      ctx.fillStyle = ft.color;
      ctx.shadowColor = ft.color;
      ctx.shadowBlur = 25;
      ctx.textAlign = 'center';
      ctx.globalAlpha = ft.alpha;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    });
  }

  private drawAttachFlashes(ctx: CanvasRenderingContext2D) {
    this.attachFlashes.forEach(f => {
      ctx.save();
      ctx.strokeStyle = `rgba(56, 189, 248, ${f.alpha})`;
      ctx.lineWidth = 6;
      ctx.shadowColor = '#38bdf8';
      ctx.shadowBlur = 25;
      ctx.strokeRect(f.x - (f.scale - 1) * 14, f.y - (f.scale - 1) * 7, f.w + (f.scale - 1) * 28, f.h + (f.scale - 1) * 14);
      ctx.restore();
    });
  }

  private drawGroundFoundation(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement) {
    const base = this.stack[0];
    if (!base) return;

    const padW = base.w + 50;
    const padH = 28;
    const padX = base.x - 25;
    const padY = base.y + base.h - 4;

    ctx.fillStyle = '#334155';
    ctx.fillRect(padX, padY, padW, padH);

    ctx.fillStyle = '#64748b';
    ctx.fillRect(padX + 2, padY, padW - 4, 8);

    ctx.fillStyle = '#1e293b';
    ctx.fillRect(padX + 30, padY + padH - 4, padW - 60, 8);
  }

  private drawDropShadows(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement) {
    const base = this.stack[0];
    const top = this.stack[this.stack.length - 1];

    if (base) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
      ctx.beginPath();
      ctx.ellipse(base.x + base.w / 2, base.y + base.h + 20, base.w * 0.7, 14, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    if (this.gameState === 'PLAYING' || this.gameState === 'IDLE') {
      const activeX = this.activeBlock.x + this.activeBlock.w / 2;
      const targetY = top.y;
      const distY = Math.max(0, targetY - this.activeBlock.y);
      const scale = Math.max(0.3, 1 - distY / 400);

      ctx.fillStyle = `rgba(15, 23, 42, ${0.35 * scale})`;
      ctx.beginPath();
      ctx.ellipse(activeX, targetY + top.h - 2, (this.activeBlock.w / 2) * scale, 10 * scale, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawDebrisChunks(ctx: CanvasRenderingContext2D) {
    this.debrisChunks.forEach(dc => {
      ctx.save();
      ctx.translate(dc.x + dc.w / 2, dc.y + dc.h / 2);
      ctx.rotate(dc.angle);

      const theme = this.floorThemes[dc.colorShiftIndex] || this.floorThemes[0];
      ctx.fillStyle = theme.secondary;
      ctx.fillRect(-dc.w / 2, -dc.h / 2, dc.w, dc.h);
      ctx.restore();
    });
  }

  private drawImpactParticles(ctx: CanvasRenderingContext2D) {
    this.impactParticles.forEach(p => {
      ctx.save();
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(1, p.radius), 0, Math.PI * 2);
      ctx.fillStyle = `${p.color} ${Math.max(0, p.alpha)})`;

      if (p.type === 'spark') {
        ctx.shadowColor = '#f59e0b';
        ctx.shadowBlur = 10;
      } else if (p.type === 'fire') {
        ctx.shadowColor = '#ea580c';
        ctx.shadowBlur = 20;
      }

      ctx.fill();
      ctx.restore();
    });
  }

  private drawGrabberClaw(ctx: CanvasRenderingContext2D, x: number, y: number) {
    ctx.save();
    ctx.translate(x, y);

    const bw = 42;
    const bh = 48;
    const bx = -bw / 2;
    const by = -bh / 2;

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 8);
    ctx.clip();

    ctx.fillStyle = '#facc15';
    ctx.fillRect(bx, by, bw, bh);

    ctx.fillStyle = '#111827';
    for (let i = -bw; i < bw + bh; i += 16) {
      ctx.beginPath();
      ctx.moveTo(bx + i, by);
      ctx.lineTo(bx + i + 10, by);
      ctx.lineTo(bx + i - 8, by + bh);
      ctx.lineTo(bx + i - 18, by + bh);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    ctx.strokeStyle = '#1f2937';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 8);
    ctx.stroke();

    ctx.fillStyle = '#64748b';
    ctx.beginPath();
    ctx.arc(0, 0, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(0, 0, 6, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private drawAirplane(ctx: CanvasRenderingContext2D) {
    const py = 80;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(this.planeX - 80, py + 5);
    ctx.lineTo(this.planeX, py + 5);
    ctx.stroke();

    ctx.fillStyle = '#ef4444';
    ctx.fillRect(this.planeX, py, 35, 10);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(this.planeX + 10, py - 8, 12, 26);
  }

  private drawBirds(ctx: CanvasRenderingContext2D) {
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2.5;

    this.birds.forEach(bird => {
      const wingY = Math.sin(bird.wingAngle) * 8;
      ctx.beginPath();
      ctx.moveTo(bird.x - 12, bird.y + wingY);
      ctx.quadraticCurveTo(bird.x - 6, bird.y - wingY, bird.x, bird.y);
      ctx.quadraticCurveTo(bird.x + 6, bird.y - wingY, bird.x + 12, bird.y + wingY);
      ctx.stroke();
    });
  }

  private drawGroundDust(ctx: CanvasRenderingContext2D) {
    ctx.fillStyle = 'rgba(245, 158, 11, 0.4)';
    this.dustParticles.forEach(dp => {
      ctx.beginPath();
      ctx.arc(dp.x, dp.y, dp.size, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  private drawAttractiveBuildingFloor(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    angle: number,
    colorShiftIndex: number = 0,
    isBase: boolean = false,
    isGolden: boolean = false
  ) {
    ctx.save();
    ctx.translate(x + w / 2, y + h / 2);
    ctx.rotate(angle);

    const bx = -w / 2;
    const by = -h / 2;

    const theme = isGolden
      ? { primary: '#78350f', secondary: '#b45309', roof: '#fbbf24', glass: '#fef08a', glow: 'rgba(251, 191, 36, 0.9)', accent: '#fef3c7' }
      : (this.floorThemes[colorShiftIndex] || this.floorThemes[0]);

    ctx.fillStyle = theme.primary;
    ctx.fillRect(bx, by, w, h);

    ctx.fillStyle = theme.secondary;
    ctx.fillRect(bx + 10, by + 10, w - 20, h - 20);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.fillRect(bx + 10, by, 16, h);
    ctx.fillRect(bx + w / 2 - 8, by, 16, h);
    ctx.fillRect(bx + w - 26, by, 16, h);

    ctx.fillStyle = theme.roof;
    ctx.fillRect(bx - 6, by, w + 12, 15);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.fillRect(bx, by + h - 8, w, 8);

    if (isBase) {
      const doorW = 68;
      const doorH = 82;
      const doorX = -doorW / 2;
      const doorY = by + h - doorH - 4;

      ctx.fillStyle = '#0f172a';
      ctx.fillRect(doorX - 5, doorY - 5, doorW + 10, doorH + 5);

      ctx.fillStyle = theme.glass;
      ctx.fillRect(doorX, doorY, doorW / 2 - 3, doorH);
      ctx.fillRect(doorX + doorW / 2 + 3, doorY, doorW / 2 - 3, doorH);

      ctx.fillStyle = theme.glow;
      ctx.fillRect(doorX, doorY, doorW, doorH);

      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(doorX + doorW / 2 - 6, doorY + doorH / 2 - 12, 3, 24);
      ctx.fillRect(doorX + doorW / 2 + 3, doorY + doorH / 2 - 12, 3, 24);
    } else {
      const winW = 34;
      const winH = 58;
      const winY = by + 32;
      const winOffsets = [bx + 22, bx + 62, bx + w - 96, bx + w - 56];

      for (let winX of winOffsets) {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(winX - 3, winY - 3, winW + 6, winH + 6);

        ctx.fillStyle = theme.glass;
        ctx.fillRect(winX, winY, winW, winH);

        ctx.fillStyle = theme.glow;
        ctx.fillRect(winX, winY, winW, winH);

        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(winX + winW / 2, winY);
        ctx.lineTo(winX + winW / 2, winY + winH);
        ctx.moveTo(winX, winY + winH / 2);
        ctx.lineTo(winX + winW, winY + winH / 2);
        ctx.stroke();

        ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
        ctx.fillRect(winX - 5, winY + winH - 10, winW + 10, 12);
      }
    }

    ctx.restore();
  }
}