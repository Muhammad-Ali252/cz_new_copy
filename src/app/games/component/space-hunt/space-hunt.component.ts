import { BetHalfDoubleComponent } from '../../shared/bet-half-double/bet-half-double.component';
import {
  AfterViewInit,
  ChangeDetectorRef,
  Component,
  ElementRef,
  HostListener,
  NgZone,
  OnDestroy,
  OnInit,
  CUSTOM_ELEMENTS_SCHEMA,
  ViewChild,
  inject
} from '@angular/core';
import { GameToastService } from '../../../Services/game-toast.service';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import Phaser from 'phaser';
import gsap from 'gsap';
import { Subject, takeUntil } from 'rxjs';
import { SoundService } from '../space-hunt/sound.service';
import { GameEngineApiService } from '../../../Services/game-engine-api.service';
import { GameBetLimitsService, BetLimits } from '../../../Services/game-bet-limits.service';
import { ErrorhandlingService } from '../../../Services/error-handling.service';
import { GameWalletPanelComponent } from '../../shared/game-wallet-panel/game-wallet-panel.component';
import { GameBackButtonComponent } from '../../shared/game-back-button/game-back-button.component';
import { VaultWinService } from '../../../Services/vault-win.service';

interface CelebrationParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  alpha: number;
  type: 'coin' | 'spark';
  rotation: number;
  vRot: number;
  decay: number;
}

@Component({
  selector: 'app-space-hunt',
  standalone: true,
  imports: [CommonModule, FormsModule, GameWalletPanelComponent, GameBackButtonComponent, BetHalfDoubleComponent],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  templateUrl: './space-hunt.component.html',
  styleUrls: ['./space-hunt.component.scss']
})
export class SpaceHuntComponent implements OnInit, AfterViewInit, OnDestroy {
  private vaultWin = inject(VaultWinService);
  private toastr = inject(GameToastService).forGame('space-hunt');

  private readonly destroy$ = new Subject<void>();
  private ngZone = inject(NgZone);
  private cdr = inject(ChangeDetectorRef);
  public soundService = inject(SoundService);
  private engine = inject(GameEngineApiService);
  private betLimits = inject(GameBetLimitsService);
  limits: BetLimits = this.betLimits.defaults;
  private errorHandling = inject(ErrorhandlingService);

  @ViewChild('gameContainer', { static: false })
  gameContainer!: ElementRef;

  @ViewChild('celebrationCanvas', { static: false })
  celebrationCanvas!: ElementRef<HTMLCanvasElement>;

  @ViewChild('walletPanel') walletPanel?: GameWalletPanelComponent;

  // Mirrors the sealed server round (GameRoundServices' sequential "SpaceHunt" mode, same
  // mechanic as Stack Builder) - all planet-hop/crash decisions below are visual flavor only,
  // the server is the sole source of truth for whether a hop is safe and what it actually pays.
  balance = 0;
  customerId: string = '';
  private roundId: number | null = null;
  private resolvingJump = false;
  // No fixed "max altitude" by design - 100 is high enough that the compounding 85%-per-level
  // survival chance (see the real backend's GameRoundServices) makes actually reaching it
  // astronomically unlikely, so in practice nothing stops the player except a bust or cashing out.
  readonly maxSteps = 100;

  // Loader States
  public isLoading: boolean = true;
  public loadingProgress: number = 0;
  private loaderInterval: any = null;

  selectedBet = 1;
  isPlaying = false;
  isJumping = false;
  showRetry = false;
  showCashout = false;
  currentStep = 0;
  currentMultiplier = '1.00x';

  showHowToPlayModal = false;
  showWinModal = false;
  showLossModal = false;
  showDevToolsWarningModal = false;
  securityWarningReason: string = 'Unusual activity detected. Please reload and avoid irregular activity.';
  private devToolsCheckInterval?: any;

  lastWinAmount = 0;
  displayWinAmount = 0;
  lastWinMultiplier = '1.00x';

  spacemanCameraOrbit = '270deg 75deg 100%';
  private initialSpinTween?: gsap.core.Tween;

  CANVAS_W = 1600;
  CANVAS_H = 520;
  LANDING_Y = 320;

  readonly STEP_DISTANCE = 240;
  readonly HOME_X = 130;
  readonly START_X = 430;

  multipliers = [
    '1.10x','1.25x','1.45x','1.70x','1.95x',
    '2.20x','2.45x','2.70x','2.85x','3.00x'
  ];

  planetColors = [
    { name: 'Emerald Gas Giant', base: 0x0f4a24, light: 0x34d399, shadow: 0x062111, aura: 0x10b981, ring: false },
    { name: 'Crimson Magma',      base: 0x7f1d1d, light: 0xf87171, shadow: 0x3a0808, aura: 0xef4444, ring: false },
    { name: 'Amber Saturnian',    base: 0x92400e, light: 0xfbbf24, shadow: 0x451a03, aura: 0xf59e0b, ring: true },
    { name: 'Deep Cyan Ice',      base: 0x1e3a8a, light: 0x38bdf8, shadow: 0x091438, aura: 0x0ea5e9, ring: false },
    { name: 'Nebula Violet',      base: 0x581c87, light: 0xc084fc, shadow: 0x270742, aura: 0xa855f7, ring: true }
  ];

  betOptions = [2, 3, 8, 20];

  game!: Phaser.Game;
  spaceBg!: Phaser.GameObjects.TileSprite;

  starField: Phaser.GameObjects.Graphics[] = [];
  meteorites: Phaser.GameObjects.Container[] = [];

  phaserScene!: Phaser.Scene;
  stepGroups: Phaser.GameObjects.Container[] = [];
  planetTweens: gsap.core.Tween[] = [];

  celebrationParticles: CelebrationParticle[] = [];
  animFrameId: any;

  private currentAstronautWorldX = 130;
  private currentAstronautArcY = 0;

  private get isIPhoneDevice(): boolean {
    return /iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }

  private isDevToolsCurrentlyOpen = false;

  ngOnInit(): void {
    this.runInitialLoader();
    this.customerId = localStorage.getItem('customerId') || '';
    this.betLimits.load('SPACEHUNT').then(l => {
      this.limits = l;
      this.betOptions = this.betLimits.presets([2, 3, 8, 20], l);
      this.selectedBet = this.betLimits.clamp(this.selectedBet, l);
    });
  }

  ngAfterViewInit(): void {
    if (!this.isLoading) {
      this.initPhaser();
    }
  }

  // ==========================================
  // LOADER PROGRESSION & START GAME
  // ==========================================
  private runInitialLoader(): void {
    this.isLoading = true;
    this.loadingProgress = 0;

    this.loaderInterval = setInterval(() => {
      const increment = Math.floor(Math.random() * 8) + 3;
      this.loadingProgress += increment;

      if (this.loadingProgress >= 100) {
        this.loadingProgress = 100;
        clearInterval(this.loaderInterval);
      }
      this.cdr.detectChanges();
    }, 50);
  }

  public startGame(): void {
    this.soundService.playClick();
    this.isLoading = false;
    this.cdr.detectChanges();

    setTimeout(() => {
      if (!this.game) {
        this.initPhaser();
      }
    }, 50);
  }

  @HostListener('window:resize')
  onResize(): void {
    if (this.game) {
      const isMobile = window.innerWidth < 768;
      const targetW = isMobile ? 800 : 1600;
      const targetH = isMobile ? 650 : 520;
      
      this.CANVAS_W = targetW;
      this.CANVAS_H = targetH;
      this.LANDING_Y = 320;

      if (this.game.scale.width !== targetW || this.game.scale.height !== targetH) {
        this.game.scale.resize(targetW, targetH);
        if (this.spaceBg) {
          this.spaceBg.setSize(25000, targetH);
        }
      }
      this.game.scale.refresh();
      this.syncModelViewerPosition();
    }
  }

  @HostListener('window:keydown', ['$event'])
  handleKeyboardEvent(event: KeyboardEvent): void {
    if (event.code === 'Space' || event.key === ' ') {
      event.preventDefault();
      
      if (!this.isLoading && this.isPlaying && !this.showRetry && !this.isJumping && !this.showWinModal && !this.showLossModal && !this.showDevToolsWarningModal) {
        this.jumpForward();
      }
    }
  }

  // Inspect guard: none in this component - GameGuardService guards every game page from one place.
  closeDevToolsWarningModal(): void {
    this.soundService.playClick();
    this.showDevToolsWarningModal = false;
    this.isDevToolsCurrentlyOpen = false;
    this.cdr.detectChanges();
  }

  toggleSound(): void {
    this.soundService.toggleMute();
    this.cdr.detectChanges();
  }

  toggleFullscreen(): void {
    this.soundService.playClick();
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  }

  selectBet(amount: number): void {
    if (!this.isPlaying) {
      this.selectedBet = amount;
      this.soundService.playBetChange();
    }
  }

  halveBet(): void {
    if (!this.isPlaying) this.selectedBet = this.betLimits.clamp(this.selectedBet / 2, this.limits);
  }

  doubleBet(): void {
    if (!this.isPlaying) this.selectedBet = this.betLimits.clamp(this.selectedBet * 2, this.limits);
  }

  // Typed amount: any value is accepted and snapped into the GameEngineConfig min/max
  onBetInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (!this.isPlaying) this.selectedBet = this.betLimits.clamp(parseFloat(input.value), this.limits);
    input.value = String(this.selectedBet);
  }

  setMinBet(): void {
    if (!this.isPlaying) {
      this.selectedBet = this.limits.minBet;
      this.soundService.playBetChange();
    }
  }

  setMaxBet(): void {
    if (!this.isPlaying) {
      this.selectedBet = this.limits.maxBet;
      this.soundService.playBetChange();
    }
  }

  decreaseBet(): void {
    if (this.isPlaying) return;
    if (this.selectedBet > this.limits.minBet) {
      this.selectedBet = this.betLimits.clamp(this.selectedBet - this.betLimits.step(this.limits), this.limits);
      this.soundService.playBetChange();
    }
  }

  increaseBet(): void {
    if (this.isPlaying) return;
    if (this.selectedBet < this.limits.maxBet) {
      const cap = Math.min(this.limits.maxBet, this.balance);
      this.selectedBet = this.betLimits.clamp(this.selectedBet + this.betLimits.step(this.limits), { minBet: this.limits.minBet, maxBet: cap });
      this.soundService.playBetChange();
    }
  }

  toggleHowToPlay(show: boolean): void {
    this.soundService.playClick();
    this.showHowToPlayModal = show;
    this.cdr.detectChanges();
  }

  closeWinModal(): void {
    this.soundService.playClick();
    this.showWinModal = false;
    this.celebrationParticles = [];
    if (this.animFrameId) cancelAnimationFrame(this.animFrameId);
    this.cdr.detectChanges();
  }

  closeLossModal(): void {
    this.soundService.playClick();
    this.showLossModal = false;
    this.retryGame();
    this.cdr.detectChanges();
  }

  initPhaser(): void {
    if (!this.gameContainer) return;
    const self = this;
    const isMobile = window.innerWidth < 768;
    
    this.CANVAS_W = isMobile ? 800 : 1600;
    this.CANVAS_H = isMobile ? 650 : 520;
    this.LANDING_Y = 320;

    const config: Phaser.Types.Core.GameConfig = {
      type: Phaser.AUTO,
      width:  this.CANVAS_W,
      height: this.CANVAS_H,
      parent: this.gameContainer.nativeElement,
      transparent: true,
      render: {
        antialias: true,
        pixelArt: false,
        roundPixels: false
      },
      scene: {
        preload(this: Phaser.Scene) {
          this.load.crossOrigin = 'anonymous';
          this.load.image('space_bg', '/remote/ideploy.pages.dev/assets/space.webp');
        },
        create(this: Phaser.Scene) {
          self.phaserScene = this;
          self.createWorld(this);
          setTimeout(() => {
            self.syncModelViewerPosition();
            self.triggerInitial360Rotation();
          }, 50);
        },
        update(this: Phaser.Scene) {
          self.updateSpaceMotion();
          self.syncModelViewerPosition();
        }
      } as any,
      scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH
      }
    };
    this.game = new Phaser.Game(config);
  }

  private triggerInitial360Rotation(): void {
    if (this.initialSpinTween) this.initialSpinTween.kill();

    const rotationState = { angle: 270 };
    this.initialSpinTween = gsap.to(rotationState, {
      angle: 630,
      duration: 2.2,
      ease: 'power1.inOut',
      onUpdate: () => {
        const currentDeg = rotationState.angle % 360;
        this.spacemanCameraOrbit = `${currentDeg}deg 75deg 100%`;
        this.cdr.detectChanges();
      },
      onComplete: () => {
        this.spacemanCameraOrbit = '270deg 75deg 100%';
        this.cdr.detectChanges();
      }
    });
  }

  createWorld(scene: Phaser.Scene): void {
    const H = this.CANVAS_H;

    this.spaceBg = scene.add.tileSprite(0, 0, 25000, H, 'space_bg');
    this.spaceBg.setOrigin(0, 0);
    this.spaceBg.setDepth(-10);

    for (let i = 0; i < 160; i++) {
      const star = scene.add.graphics();
      const alpha = Phaser.Math.FloatBetween(0.4, 1.0);
      star.fillStyle(0xffffff, alpha);
      star.fillCircle(0, 0, Phaser.Math.FloatBetween(1, 2.8));
      star.setPosition(Phaser.Math.Between(0, 25000), Phaser.Math.Between(0, H));
      star.setDepth(-5);
      this.starField.push(star);
    }

    this.drawLaunchDock(scene);

    for (let i = 0; i < this.maxSteps; i++) {
      this.drawPlanetNode(scene, i);
      if (i % 3 === 0) {
        this.spawnRealisticMeteor(scene, i);
      }
    }

    scene.cameras.main.setBounds(0, 0, 25000, H);
  }

  spawnRealisticMeteor(scene: Phaser.Scene, i: number): void {
    const cx = this.START_X + i * this.STEP_DISTANCE + 80;
    const cy = this.LANDING_Y - 140;

    const meteor = scene.add.container(cx, cy);
    this.drawRockGraphics(scene, meteor);

    meteor.setDepth(20);
    meteor.setData('speedX', -3.2 - Math.random() * 1.5);
    meteor.setData('speedY', 3.2 + Math.random() * 1.5);

    this.meteorites.push(meteor);
  }

  drawRockGraphics(scene: Phaser.Scene, container: Phaser.GameObjects.Container): void {
    const g = scene.add.graphics();

    g.fillStyle(0xf97316, 0.3);
    g.fillTriangle(10, -10, 80, -80, -10, 10);
    g.fillStyle(0xfde047, 0.5);
    g.fillTriangle(5, -5, 50, -50, -5, 5);

    const rockVertices = [
      { x: -28, y: -12 }, { x: -14, y: -32 }, { x: 12, y: -28 },
      { x: 30, y: -10 }, { x: 34, y: 14 }, { x: 16, y: 32 },
      { x: -12, y: 28 }, { x: -32, y: 8 }
    ];

    g.fillStyle(0x475569, 1);
    g.beginPath();
    g.moveTo(rockVertices[0].x, rockVertices[0].y);
    for (let p = 1; p < rockVertices.length; p++) {
      g.lineTo(rockVertices[p].x, rockVertices[p].y);
    }
    g.closePath();
    g.fill();

    g.fillStyle(0x1e293b, 0.7);
    g.beginPath();
    g.moveTo(0, -30);
    g.lineTo(30, -10);
    g.lineTo(34, 14);
    g.lineTo(16, 32);
    g.lineTo(-12, 28);
    g.lineTo(0, 0);
    g.closePath();
    g.fill();

    g.lineStyle(2.5, 0xf97316, 0.95);
    g.beginPath();
    g.moveTo(-28, -12);
    g.lineTo(-14, -32);
    g.lineTo(12, -28);
    g.lineTo(30, -10);
    g.strokePath();

    container.add(g);
  }

  updateSpaceMotion(): void {
    if (this.spaceBg) {
      this.spaceBg.tilePositionX += 0.4;
    }
    
    this.starField.forEach(star => {
      star.x -= 0.6;
      if (star.x < 0) star.x = 25000;
    });

    this.meteorites.forEach(m => {
      m.x += m.getData('speedX');
      m.y += m.getData('speedY');

      if (m.y > this.CANVAS_H + 50 || m.x < 0) {
        m.x += 800;
        m.y -= 800;
      }
    });
  }

  drawLaunchDock(scene: Phaser.Scene): void {
    const padW = 240;
    const padH = 220;
    const padX = 10;
    const padY = this.LANDING_Y;

    const g = scene.add.graphics();
    g.fillStyle(0x1a1e2b, 0.95);
    g.fillRect(padX, padY, padW, padH);

    g.lineStyle(4, 0x38bdf8, 1);
    g.lineBetween(padX, padY, padX + padW, padY);
    g.lineStyle(1.5, 0x0284c7, 0.6);
    g.lineBetween(padX, padY + 4, padX + padW, padY + 4);

    g.lineStyle(2, 0x1e293b, 1);
    g.strokeRect(padX, padY, padW, padH);

    g.lineStyle(2, 0x64748b, 1);
    g.lineBetween(padX + 40, padY, padX + 40, padY - 90);
    g.fillStyle(0x38bdf8, 1);
    g.fillCircle(padX + 40, padY - 90, 5);

    const beaconGlow = scene.add.graphics();
    beaconGlow.fillStyle(0x38bdf8, 0.25);
    beaconGlow.fillCircle(padX + 40, padY - 90, 12);
    scene.tweens.add({
      targets: beaconGlow,
      alpha: 0.1,
      scaleX: 1.4,
      scaleY: 1.4,
      duration: 1000,
      yoyo: true,
      repeat: -1
    });
  }

  drawPlanetNode(scene: Phaser.Scene, i: number): void {
    const cx = this.START_X + i * this.STEP_DISTANCE;
    const cy = this.LANDING_Y;
    const container = scene.add.container(cx, cy);

    const style = this.planetColors[i % this.planetColors.length];
    const floatGroup = scene.add.container(0, 0);
    floatGroup.name = 'floatGroup';

    if (style.ring) {
      const ringBack = scene.add.graphics();
      ringBack.lineStyle(6, style.aura, 0.35);
      ringBack.strokeEllipse(0, 4, 150, 44);
      ringBack.lineStyle(2, 0xffffff, 0.7);
      ringBack.strokeEllipse(0, 4, 142, 40);
      ringBack.setRotation(-0.32);
      floatGroup.add(ringBack);
    }

    const planet = scene.add.graphics();
    planet.name = 'planet';
    this.drawIdlePlanet(planet, style);
    floatGroup.add(planet);

    // Tapping the very next (unreached) planet does the same thing as the MOVE button - a bit of
    // extra tap padding beyond the drawn radius so it's easy to hit on mobile. Planets already
    // passed or further ahead than one step don't respond - a jump always advances exactly one
    // step, same as the button.
    const tapRadius = (this.isIPhoneDevice ? 66 : 52) + 24;
    planet.setInteractive({
      hitArea: new Phaser.Geom.Circle(0, 0, tapRadius),
      hitAreaCallback: Phaser.Geom.Circle.Contains,
      useHandCursor: true,
    });
    planet.on('pointerdown', () => {
      if (i === this.currentStep) this.jumpForward();
    });

    if (style.ring) {
      const ringFront = scene.add.graphics();
      ringFront.lineStyle(4, style.aura, 0.65);
      ringFront.beginPath();
      ringFront.arc(0, 4, 75, Phaser.Math.DegToRad(15), Phaser.Math.DegToRad(165), false);
      ringFront.strokePath();
      ringFront.setRotation(-0.32);
      floatGroup.add(ringFront);
    }

    const badgeY = 66;
    const badgeBg = scene.add.graphics();
    badgeBg.name = 'badgeBg';
    badgeBg.fillStyle(0x0a0c14, 0.88);
    badgeBg.fillRoundedRect(-44, badgeY - 14, 88, 28, 14);
    badgeBg.lineStyle(1.5, style.light, 0.9);
    badgeBg.strokeRoundedRect(-44, badgeY - 14, 88, 28, 14);
    floatGroup.add(badgeBg);

    const txt = scene.add.text(0, badgeY, this.multipliers[i % this.multipliers.length], {
      fontSize: '17px',
      fontFamily: '"Exo 2", "Nunito", Arial',
      fontStyle: '900',
      color: '#ffffff'
    });
    txt.setOrigin(0.5);
    txt.setShadow(0, 0, '#ffffff', 5, false, true);
    txt.setDepth(10);
    floatGroup.add(txt);

    container.add(floatGroup);

    const floatTween = gsap.to(floatGroup, {
      y: -10,
      duration: 2.2 + (i % 3) * 0.3,
      repeat: -1,
      yoyo: true,
      ease: 'sine.inOut',
      delay: i * 0.18
    });
    this.planetTweens.push(floatTween);

    if (i > 0) {
      const prevX = this.START_X + (i - 1) * this.STEP_DISTANCE;
      const energyBeam = scene.add.graphics();

      energyBeam.lineStyle(2, 0x38bdf8, 0.18);
      energyBeam.lineBetween(prevX + 60, cy, cx - 60, cy);

      const gap = (cx - 60) - (prevX + 60);
      for (let d = 1; d <= 4; d++) {
        const px = prevX + 60 + (gap / 5) * d;
        energyBeam.fillStyle(0x38bdf8, 0.6);
        energyBeam.fillCircle(px, cy, 2.5);
        energyBeam.lineStyle(1, 0x7dd3fc, 0.9);
        energyBeam.strokeCircle(px, cy, 4.5);
      }
      energyBeam.setDepth(-1);
    }

    this.stepGroups.push(container);
  }

  drawIdlePlanet(g: Phaser.GameObjects.Graphics, style: any): void {
    g.clear();
    const radius = this.isIPhoneDevice ? 66 : 52;

    g.fillStyle(style.aura, 0.18);
    g.fillCircle(0, 0, radius + 12);
    g.fillStyle(style.aura, 0.32);
    g.fillCircle(0, 0, radius + 5);

    g.fillStyle(style.shadow, 1);
    g.fillCircle(0, 0, radius);

    g.fillStyle(style.base, 0.95);
    g.fillCircle(-radius * 0.12, -radius * 0.12, radius * 0.88);

    g.fillStyle(style.light, 0.55);
    g.fillCircle(-radius * 0.22, -radius * 0.22, radius * 0.70);

    g.fillStyle(0xffffff, 0.45);
    g.fillCircle(-radius * 0.38, -radius * 0.38, radius * 0.35);

    g.lineStyle(3, style.light, 0.9);
    g.strokeCircle(0, 0, radius);
  }

  drawWinPlanet(g: Phaser.GameObjects.Graphics): void {
    g.clear();
    const radius = this.isIPhoneDevice ? 72 : 56;

    g.fillStyle(0xfbbf24, 0.25);
    g.fillCircle(0, 0, radius + 18);
    g.fillStyle(0xf59e0b, 0.4);
    g.fillCircle(0, 0, radius + 8);

    g.fillStyle(0x78350f, 1);
    g.fillCircle(0, 0, radius);

    g.fillStyle(0xd97706, 0.95);
    g.fillCircle(-radius * 0.12, -radius * 0.12, radius * 0.88);

    g.fillStyle(0xfde047, 0.7);
    g.fillCircle(-radius * 0.25, -radius * 0.25, radius * 0.68);

    g.fillStyle(0xffffff, 0.85);
    g.fillCircle(-radius * 0.4, -radius * 0.4, radius * 0.32);

    g.lineStyle(4, 0xfef08a, 1);
    g.strokeCircle(0, 0, radius);
  }

  private syncModelViewerPosition(): void {
    const overlay = document.querySelector('.spaceman-3d-overlay') as HTMLElement;
    if (!overlay || !this.phaserScene) return;

    const camera = this.phaserScene.cameras.main;
    const canvas = this.phaserScene.sys.game.canvas;
    const container = this.gameContainer ? (this.gameContainer.nativeElement as HTMLElement) : null;

    if (!canvas || !container) return;

    const canvasRect = canvas.getBoundingClientRect();
    const containerRect = container.getBoundingClientRect();

    const canvasOffsetX = canvasRect.left - containerRect.left;
    const canvasOffsetY = canvasRect.top - containerRect.top;

    const scaleX = canvasRect.width / this.CANVAS_W;
    const scaleY = canvasRect.height / this.CANVAS_H;

    const screenX = canvasOffsetX + (this.currentAstronautWorldX - camera.scrollX) * scaleX;
    
    if (this.currentStep === 0) {
      const screenY = canvasOffsetY + (this.LANDING_Y - camera.scrollY + this.currentAstronautArcY + 10) * scaleY;
      
      overlay.style.left = `${screenX}px`;
      overlay.style.top = `${screenY}px`;
      overlay.style.transform = 'translate(-50%, -100%)';
    } else {
      const screenY = canvasOffsetY + (this.LANDING_Y - camera.scrollY + this.currentAstronautArcY - 8) * scaleY;
      
      overlay.style.left = `${screenX}px`;
      overlay.style.top = `${screenY}px`;
      overlay.style.transform = 'translate(-50%, -75%)';
    }
  }

  playGame(): void {
    if (this.isPlaying) return;

    if (this.selectedBet < this.limits.minBet || this.selectedBet > this.limits.maxBet) {
      this.toastr.error(`Bet must be between $${this.limits.minBet} and $${this.limits.maxBet}.`);
      return;
    }

    if (this.balance < this.selectedBet) {
      this.toastr.error('Insufficient balance to place bet.');
      return;
    }

    if (!this.customerId) {
      this.toastr.error('Please log in again.');
      return;
    }

    this.soundService.playLaunch();

    if (this.initialSpinTween) this.initialSpinTween.kill();
    this.spacemanCameraOrbit = '270deg 75deg 100%';

    this.engine.startRound(this.customerId, 'SPACEHUNT', this.selectedBet, 0)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (response) => {
          if (response?.responseCode === 200) {
            this.roundId = response.data?.roundId ?? null;
            this.resetGame();
            this.isPlaying = true;
            this.showCashout = true;
            this.walletPanel?.refresh();
            this.cdr.detectChanges();
          } else {
            this.errorHandling.handleResponseError(response);
          }
        },
        error: (error) => {
          this.errorHandling.handleResponseError(error);
        }
      });
  }

  jumpForward(): void {
    if (this.isJumping || this.resolvingJump || !this.roundId) return;
    if (this.currentStep >= this.maxSteps) {
      this.toastr.info('Max altitude reached - cash out now!');
      return;
    }
    this.isJumping = true;
    this.soundService.playJump();

    if (this.initialSpinTween) this.initialSpinTween.kill();

    const startX = this.currentStep === 0 ? this.HOME_X : this.START_X + (this.currentStep - 1) * this.STEP_DISTANCE;
    const targetX = this.START_X + this.currentStep * this.STEP_DISTANCE;
    const tileIndex = this.currentStep;

    const animObj   = { progress: 0 };
    const spinState = { deg: 270 };

    gsap.to(animObj, {
      progress: 1,
      duration: 0.6,
      ease: 'power1.inOut',
      onUpdate: () => {
        this.currentAstronautWorldX = gsap.utils.interpolate(startX, targetX, animObj.progress);
        this.currentAstronautArcY   = -Math.sin(animObj.progress * Math.PI) * 70;
        this.syncModelViewerPosition();
      },
      onComplete: () => {
        this.currentAstronautWorldX = targetX;
        this.currentAstronautArcY   = 0;
        this.spacemanCameraOrbit    = '270deg 75deg 100%';
        this.resolveJumpWithServer(tileIndex, targetX);
      }
    });

    gsap.to(spinState, {
      deg: 630,
      duration: 0.6,
      ease: 'power1.inOut',
      onUpdate: () => {
        const currentDeg = spinState.deg % 360;
        this.spacemanCameraOrbit = `${currentDeg}deg 75deg 100%`;
        this.cdr.detectChanges();
      }
    });
  }

  // Asks the server whether this hop is actually safe - it decides bust/continue and the real
  // payout multiplier, not the local jump animation above.
  private resolveJumpWithServer(tileIndex: number, targetX: number): void {
    if (!this.roundId) { this.isJumping = false; return; }
    this.resolvingJump = true;

    this.engine.revealTile(this.customerId, this.roundId, tileIndex)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (response) => {
          this.resolvingJump = false;
          if (response?.responseCode !== 200) {
            this.errorHandling.handleResponseError(response);
            this.isJumping = false;
            return;
          }

          const data = response.data;
          if (data.status === 'Busted') {
            this.roundId = null;
            this.triggerCinematicCasinoCrash(targetX);
            return;
          }

          const multiplier = typeof data.currentMultiplier === 'number' ? data.currentMultiplier : 1;
          this.handleWin(`${multiplier.toFixed(2)}x`);
        },
        error: () => {
          this.resolvingJump = false;
          this.isJumping = false;
          this.toastr.error('Connection issue. Please try again.');
        }
      });
  }

  handleWin(multiplierText: string): void {
    this.soundService.playLand(this.currentStep);
    const group = this.stepGroups[this.currentStep];
    const floatGroup = group ? (group.getByName('floatGroup') as Phaser.GameObjects.Container) : null;

    if (floatGroup) {
      const planet = floatGroup.getByName('planet') as Phaser.GameObjects.Graphics;
      if (planet) this.drawWinPlanet(planet);

      gsap.fromTo(floatGroup, 
        { scaleX: 1.3, scaleY: 1.3 }, 
        { scaleX: 1, scaleY: 1, duration: 0.45, ease: 'back.out(2.5)' }
      );

      const ring = this.phaserScene.add.graphics();
      ring.lineStyle(3.5, 0xfde047, 1);
      ring.strokeCircle(0, 0, 30);
      floatGroup.add(ring);

      gsap.to(ring, {
        scaleX: 3.2,
        scaleY: 3.2,
        alpha: 0,
        duration: 0.5,
        ease: 'power2.out',
        onComplete: () => ring.destroy()
      });

      for (let s = 0; s < 10; s++) {
        const spark = this.phaserScene.add.graphics();
        spark.fillStyle(0xfef08a, 1);
        spark.fillCircle(0, 0, 3);
        floatGroup.add(spark);

        const angle = (Math.PI * 2 / 10) * s;
        const dist = 55;

        gsap.to(spark, {
          x: Math.cos(angle) * dist,
          y: Math.sin(angle) * dist,
          scale: 0.1,
          alpha: 0,
          duration: 0.55,
          ease: 'power2.out',
          onComplete: () => spark.destroy()
        });
      }
    }

    this.currentMultiplier = multiplierText;
    this.currentStep++;
    this.isJumping = false;
    this.syncModelViewerPosition();
    this.moveCamera();
    this.cdr.detectChanges();
  }

  triggerCinematicCasinoCrash(targetX: number): void {
    const cy = this.LANDING_Y;
    const scene = this.phaserScene;
    const overlay = document.querySelector('.spaceman-3d-overlay') as HTMLElement;

    this.soundService.playLockOn();
    const reticle = scene.add.graphics();
    reticle.lineStyle(2, 0xef4444, 0.9);
    reticle.strokeCircle(targetX, cy, 45);
    reticle.lineBetween(targetX - 55, cy, targetX + 55, cy);
    reticle.lineBetween(targetX, cy - 55, targetX, cy + 55);
    reticle.setDepth(48);

    gsap.fromTo(reticle, 
      { scaleX: 2.2, scaleY: 2.2, alpha: 0 },
      { scaleX: 1, scaleY: 1, alpha: 1, duration: 0.16, ease: 'power2.in' }
    );

    const meteor = scene.add.container(targetX + 300, cy - 240);
    this.drawRockGraphics(scene, meteor);
    meteor.setScale(1.2);
    meteor.setDepth(60);

    gsap.to(meteor, {
      x: targetX,
      y: cy,
      rotation: 3.5,
      duration: 0.22,
      ease: 'power4.in',
      onComplete: () => {
        meteor.destroy();
        reticle.destroy();
        this.soundService.playCrash();

        scene.cameras.main.shake(360, 0.024);

        const coreFlash = scene.add.graphics();
        coreFlash.fillStyle(0xffffff, 1);
        coreFlash.fillCircle(targetX, cy, 35);
        coreFlash.setDepth(70);

        gsap.to(coreFlash, {
          scaleX: 2.4,
          scaleY: 2.4,
          alpha: 0,
          duration: 0.2,
          ease: 'power3.out',
          onComplete: () => coreFlash.destroy()
        });

        const shockCyan = scene.add.graphics();
        shockCyan.lineStyle(4, 0x38bdf8, 1);
        shockCyan.strokeCircle(targetX, cy, 15);
        shockCyan.setDepth(68);

        gsap.to(shockCyan, {
          scaleX: 7.5,
          scaleY: 7.5,
          alpha: 0,
          duration: 0.45,
          ease: 'power2.out',
          onComplete: () => shockCyan.destroy()
        });

        const shockGold = scene.add.graphics();
        shockGold.lineStyle(3, 0xfbbf24, 0.85);
        shockGold.strokeCircle(targetX, cy, 10);
        shockGold.setDepth(67);

        gsap.to(shockGold, {
          scaleX: 5.5,
          scaleY: 5.5,
          alpha: 0,
          duration: 0.38,
          delay: 0.04,
          ease: 'power2.out',
          onComplete: () => shockGold.destroy()
        });

        if (overlay) {
          gsap.to(overlay, {
            filter: 'brightness(3.5) drop-shadow(0 0 25px #38bdf8)',
            duration: 0.12,
            onComplete: () => {
              gsap.to(overlay, {
                opacity: 0,
                scale: 0.8,
                duration: 0.18,
                ease: 'power2.out',
                onComplete: () => {
                  overlay.style.visibility = 'hidden';
                  overlay.style.opacity = '1';
                  overlay.style.filter = 'none';
                  gsap.set(overlay, { scale: 1 });
                }
              });
            }
          });
        }

        for (let i = 0; i < 30; i++) {
          const spark = scene.add.graphics();
          const color = Phaser.Utils.Array.GetRandom([0x38bdf8, 0xfde047, 0xf97316, 0xffffff]);
          spark.fillStyle(color, 1);
          spark.fillCircle(targetX, cy, Phaser.Math.Between(2, 5));
          spark.setDepth(69);

          const angle = Math.random() * Math.PI * 2;
          const dist = Phaser.Math.Between(50, 160);

          gsap.to(spark, {
            x: targetX + Math.cos(angle) * dist,
            y: cy + Math.sin(angle) * dist,
            alpha: 0,
            scale: 0.1,
            duration: Phaser.Math.FloatBetween(0.35, 0.65),
            ease: 'power2.out',
            onComplete: () => spark.destroy()
          });
        }

        const crashBanner = scene.add.text(targetX, cy - 80, `CRASHED @ ${this.currentMultiplier}`, {
          fontSize: '32px',
          fontFamily: '"Exo 2", "Nunito", Arial',
          fontStyle: '900',
          color: '#ef4444'
        });
        crashBanner.setOrigin(0.5);
        crashBanner.setShadow(0, 0, '#ef4444', 16, false, true);
        crashBanner.setDepth(100);

        gsap.fromTo(crashBanner,
          { scaleX: 2.8, scaleY: 2.8, alpha: 0 },
          { scaleX: 1, scaleY: 1, alpha: 1, duration: 0.28, ease: 'back.out(2)' }
        );

        gsap.to(crashBanner, {
          y: '-=30',
          alpha: 0,
          delay: 0.85,
          duration: 0.25,
          onComplete: () => crashBanner.destroy()
        });

        setTimeout(() => {
          this.ngZone.run(() => {
            this.isPlaying = false;
            this.isJumping = false;
            this.showCashout = false;
            this.showRetry = true;
            this.showLossModal = true;
            this.walletPanel?.refresh();
            this.cdr.detectChanges();
          });
        }, 1000);
      }
    });
  }

  cashOut(): void {
    if (!this.isPlaying || !this.roundId) return;

    this.engine.cashOutRound(this.customerId, this.roundId)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (response) => {
          if (response?.responseCode !== 200) {
            this.errorHandling.handleResponseError(response);
            return;
          }

          const winPayout = response.data?.payoutAmount ?? 0;
          this.roundId = null;
          this.soundService.playCashOut();
          this.lastWinAmount = winPayout;
          this.vaultWin.celebrate(winPayout, this.selectedBet);
          this.displayWinAmount = 0;
          this.lastWinMultiplier = this.currentMultiplier;
          this.showWinModal = true;

          setTimeout(() => { this.initHighVisibilityCelebration(); }, 50);

          const counterObj = { val: 0 };
          gsap.to(counterObj, {
            val: winPayout,
            duration: 1.2,
            ease: 'power2.out',
            onUpdate: () => {
              this.displayWinAmount = Math.floor(counterObj.val);
              this.cdr.detectChanges();
            }
          });

          this.resetGame();
          this.walletPanel?.refresh();
          this.cdr.detectChanges();
        },
        error: (error) => {
          this.errorHandling.handleResponseError(error);
        }
      });
  }

  initHighVisibilityCelebration(): void {
    if (!this.celebrationCanvas) return;

    const cvs = this.celebrationCanvas.nativeElement;
    cvs.width = window.innerWidth;
    cvs.height = window.innerHeight;
    const ctx = cvs.getContext('2d')!;

    this.celebrationParticles = [];

    for (let i = 0; i < 60; i++) {
      this.celebrationParticles.push({
        x: Math.random() * cvs.width,
        y: -30 - Math.random() * cvs.height,
        vx: (Math.random() - 0.5) * 3,
        vy: 4 + Math.random() * 6,
        radius: 14 + Math.random() * 8,
        color: '#ffd54a',
        alpha: 1,
        type: 'coin',
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.2,
        decay: 0
      });
    }

    const fireworkColors = ['#fde047', '#4ade80', '#60a5fa', '#f43f5e', '#ffffff'];
    for (let f = 0; f < 5; f++) {
      const cx = cvs.width * 0.2 + Math.random() * (cvs.width * 0.6);
      const cy = cvs.height * 0.2 + Math.random() * (cvs.height * 0.4);

      for (let p = 0; p < 45; p++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 4 + Math.random() * 9;
        this.celebrationParticles.push({
          x: cx,
          y: cy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          radius: 3 + Math.random() * 4,
          color: fireworkColors[Math.floor(Math.random() * fireworkColors.length)],
          alpha: 1,
          type: 'spark',
          rotation: 0,
          vRot: 0,
          decay: 0.012 + Math.random() * 0.015
        });
      }
    }

    const render = () => {
      ctx.clearRect(0, 0, cvs.width, cvs.height);

      for (let i = this.celebrationParticles.length - 1; i >= 0; i--) {
        const p = this.celebrationParticles[i];
        p.x += p.vx;
        p.y += p.vy;

        if (p.type === 'coin') {
          p.vy += 0.15;
          p.rotation += p.vRot;

          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.scale(Math.cos(p.rotation), 1);
          ctx.shadowBlur = 12;
          ctx.shadowColor = '#ffd54a';

          ctx.beginPath();
          ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
          ctx.fillStyle = '#ffd54a';
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = '#b8860b';
          ctx.stroke();

          ctx.fillStyle = '#b8860b';
          ctx.font = `bold ${p.radius * 0.9}px Arial`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('$', 0, 1);
          ctx.restore();

          if (p.y > cvs.height + 50) this.celebrationParticles.splice(i, 1);
        } else if (p.type === 'spark') {
          p.vy += 0.08;
          p.alpha -= p.decay;

          ctx.save();
          ctx.globalAlpha = Math.max(0, p.alpha);
          ctx.shadowBlur = 8;
          ctx.shadowColor = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
          ctx.fillStyle = p.color;
          ctx.fill();
          ctx.restore();

          if (p.alpha <= 0) this.celebrationParticles.splice(i, 1);
        }
      }

      if (this.celebrationParticles.length > 0 && this.showWinModal) {
        this.animFrameId = requestAnimationFrame(render);
      }
    };

    if (this.animFrameId) cancelAnimationFrame(this.animFrameId);
    this.animFrameId = requestAnimationFrame(render);
  }

  retryGame(): void { 
    this.soundService.playClick();
    this.resetGame(); 
  }

  resetGame(): void {
    this.isPlaying = false;
    this.isJumping = false;
    this.showRetry = false;
    this.showCashout = false;
    this.currentStep = 0;
    this.currentMultiplier = '1.00x';

    this.currentAstronautWorldX = this.HOME_X;
    this.currentAstronautArcY = 0;
    this.spacemanCameraOrbit = '270deg 75deg 100%';

    const overlay = document.querySelector('.spaceman-3d-overlay') as HTMLElement;
    if (overlay) {
      overlay.style.visibility = 'visible';
      overlay.style.opacity = '1';
      overlay.style.filter = 'none';
      gsap.set(overlay, { scale: 1 });
    }

    this.stepGroups.forEach((group, idx) => {
      const floatGroup = group.getByName('floatGroup') as Phaser.GameObjects.Container;
      if (floatGroup) {
        const planet = floatGroup.getByName('planet') as Phaser.GameObjects.Graphics;
        if (planet) {
          const style = this.planetColors[idx % this.planetColors.length];
          this.drawIdlePlanet(planet, style);
        }
      }
    });

    if (this.phaserScene) {
      const isMobile = window.innerWidth < 768;
      const startCamX = isMobile ? 400 : 800;
      const startCamY = isMobile ? 320 : this.CANVAS_H / 2;
      this.phaserScene.cameras.main.pan(startCamX, startCamY, 500);
    }
    this.syncModelViewerPosition();
    this.cdr.detectChanges();
  }

  moveCamera(): void {
    const isMobile = window.innerWidth < 768;
    const offsetX = isMobile ? 200 : 400;
    const camY = isMobile ? 320 : this.CANVAS_H / 2;
    const targetCamX = (this.START_X + (this.currentStep - 1) * this.STEP_DISTANCE) + offsetX;

    this.phaserScene.cameras.main.pan(
      targetCamX,
      camY,
      600,
      'Power2'
    );
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
    if (this.initialSpinTween) this.initialSpinTween.kill();
    this.planetTweens.forEach(t => t.kill());
    if (this.animFrameId) cancelAnimationFrame(this.animFrameId);
    if (this.devToolsCheckInterval) clearInterval(this.devToolsCheckInterval);
    if (this.loaderInterval) clearInterval(this.loaderInterval);
    if (this.game) this.game.destroy(true);
  }
}