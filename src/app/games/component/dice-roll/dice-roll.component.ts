import { BetHalfDoubleComponent } from '../../shared/bet-half-double/bet-half-double.component';
import { inject,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  ViewChild,
  computed,
  signal,
  OnInit,
  OnDestroy,
  HostListener,
  NgZone,
  ChangeDetectorRef,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { firstValueFrom } from 'rxjs';
import { GameEngineApiService } from '../../../Services/game-engine-api.service';
import { GameBetLimitsService, BetLimits } from '../../../Services/game-bet-limits.service';
import { GameWalletPanelComponent } from '../../shared/game-wallet-panel/game-wallet-panel.component';
import { GameBackButtonComponent } from '../../shared/game-back-button/game-back-button.component';
import { VaultWinService } from '../../../Services/vault-win.service';

export type BetMode = 'numbers' | 'high_rollers' | 'low_rollers' | 'both_even' | 'both_odd';

export interface RollResult {
  id: string;
  timestamp: Date;
  die1: number;
  die2: number;
  sum: number;
  selectedNumbers: number[];
  betMode?: BetMode;
  baseBet: number;
  totalWager: number;
  isWin: boolean;
  payout: number;
  netProfit: number;
}

class WebAudioSoundManager {
  private ctx: AudioContext | null = null;
  public isMuted = false;

  private getContext(): AudioContext | null {
    if (this.isMuted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    return this.ctx;
  }

  playChipClick() {
    const ctx = this.getContext();
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(600, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(1200, ctx.currentTime + 0.04);
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.04);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.04);
    } catch {}
  }

  playDiceRollStep() {
    const ctx = this.getContext();
    if (!ctx) return;
    try {
      const bufferSize = ctx.sampleRate * 0.02;
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      const noise = ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(180 + Math.random() * 150, ctx.currentTime);
      filter.Q.setValueAtTime(3, ctx.currentTime);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.25, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.02);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);

      noise.start();
    } catch {}
  }

  playDiceLandSound() {
    const ctx = this.getContext();
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(110, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(40, ctx.currentTime + 0.08);

      gain.gain.setValueAtTime(0.4, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.08);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start();
      osc.stop(ctx.currentTime + 0.08);
    } catch {}
  }

  playWinSound() {
    const ctx = this.getContext();
    if (!ctx) return;
    try {
      const notes = [523.25, 659.25, 783.99, 1046.50];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const startTime = ctx.currentTime + idx * 0.08;
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, startTime);
        gain.gain.setValueAtTime(0.2, startTime);
        gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.3);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(startTime);
        osc.stop(startTime + 0.3);
      });
    } catch {}
  }

  playLossSound() {
    const ctx = this.getContext();
    if (!ctx) return;
    try {
      const notes = [311.13, 293.66, 277.18];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const startTime = ctx.currentTime + idx * 0.1;
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, startTime);
        gain.gain.setValueAtTime(0.12, startTime);
        gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.25);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(startTime);
        osc.stop(startTime + 0.25);
      });
    } catch {}
  }
}

const soundManager = new WebAudioSoundManager();

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [BetHalfDoubleComponent, CommonModule, GameWalletPanelComponent, GameBackButtonComponent],
  templateUrl: './dice-roll.component.html',
  styleUrl: './dice-roll.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App implements OnInit, OnDestroy {
  private vaultWin = inject(VaultWinService);
  @ViewChild('confettiCanvas') confettiCanvasRef!: ElementRef<HTMLCanvasElement>;

  // Loader State Signals
  isLoading = signal<boolean>(true);
  loadingProgress = signal<number>(0);
  private loaderInterval: any = null;

  readonly Math = Math;
  readonly numbers = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  readonly quickChips = [5, 10, 25, 50, 100, 250];

  // Real money: the SUMDICE game wallet (wallet panel in the header). Each roll is one
  // InstantGame/PlaceBet call - the server decides win/lose for the chosen bet mode, and the dice
  // below are rolled to fit its verdict.
  balance = signal<number>(0);
  customerId: string = '';
  limits = signal<BetLimits>({ minBet: 1, maxBet: 300 });
  @ViewChild('walletPanel') walletPanel?: GameWalletPanelComponent;
  baseBet = signal<number>(1);
  betMode = signal<BetMode>('numbers');
  selectedNumbers = signal<number[]>([6, 7, 8]);
  dice1 = signal<number>(3);
  dice2 = signal<number>(4);
  isRolling = signal<boolean>(false);
  
  isProcessing = signal<boolean>(false);

  // Security Flags & State
  isDevToolsOpen = signal<boolean>(false);
  showDevToolsWarningModal = signal<boolean>(false);
  showInspectClosedModal = signal<boolean>(false);
  private devToolsCheckInterval: any = null;

  lastResult = signal<RollResult | null>(null);
  isMuted = signal<boolean>(false);
  isRulesOpen = signal<boolean>(false);

  showWinModal = signal<boolean>(false);
  showLossModal = signal<boolean>(false);

  dice1RotX = signal<number>(0);
  dice1RotY = signal<number>(0);
  dice2RotX = signal<number>(0);
  dice2RotY = signal<number>(0);

  totalWager = computed(() => {
    const raw = this.betMode() === 'numbers' ? this.baseBet() * 3 : this.baseBet();
    return Math.round(raw * 100) / 100;
  });

  // Numbers mode stakes the base bet on 3 numbers, so the config's total min/max applies to 3x.
  minBase = computed(() => Math.ceil((this.betMode() === 'numbers' ? this.limits().minBet / 3 : this.limits().minBet) * 100 - 1e-9) / 100);
  maxBase = computed(() => Math.floor((this.betMode() === 'numbers' ? this.limits().maxBet / 3 : this.limits().maxBet) * 100 + 1e-9) / 100);

  // +/- step: 5, or the smallest allowed base bet when that is below 1 (e.g. 0.1)
  betStep = computed(() => 1);

  private clampBase(value: number): number {
    return Math.min(this.maxBase(), Math.max(this.minBase(), Math.round((Number(value) || 0) * 100) / 100));
  }

  canAfford = computed(() => {
    return this.balance() >= this.totalWager() && this.totalWager() > 0
      && this.totalWager() >= this.limits().minBet && this.totalWager() <= this.limits().maxBet;
  });

  isReadyToRoll = computed(() => {
    if (this.isDevToolsOpen()) return false;
    if (this.isProcessing() || this.isRolling()) return false;
    if (!this.canAfford()) return false;
    if (this.betMode() === 'numbers') {
      return this.selectedNumbers().length === 3;
    }
    return true;
  });

  constructor(
    private ngZone: NgZone,
    private cdr: ChangeDetectorRef,
    private engine: GameEngineApiService,
    private betLimits: GameBetLimitsService,
  ) {}

  ngOnInit(): void {
    this.runInitialLoader();
    this.customerId = localStorage.getItem('customerId') || '';
    this.betLimits.load('SUMDICE').then(l => {
      this.limits.set(l);
      this.baseBet.set(this.clampBase(this.baseBet()));
    });
    // Inspect guard: none in this component - GameGuardService guards every game page from one place.
  }

  // ==========================================
  // LOADER PROGRESSION & START GAME
  // ==========================================
  private runInitialLoader(): void {
    this.isLoading.set(true);
    this.loadingProgress.set(0);

    this.loaderInterval = setInterval(() => {
      const increment = Math.floor(Math.random() * 8) + 3;
      const nextProgress = this.loadingProgress() + increment;

      if (nextProgress >= 100) {
        this.loadingProgress.set(100);
        clearInterval(this.loaderInterval);
      } else {
        this.loadingProgress.set(nextProgress);
      }
      this.cdr.detectChanges();
    }, 50);
  }

  public startGame(): void {
    soundManager.playChipClick();
    this.isLoading.set(false);
    this.cdr.detectChanges();
  }

  restartGameAfterInspect(): void {
    window.location.reload();
  }

  ngOnDestroy(): void {
    if (this.devToolsCheckInterval) {
      clearInterval(this.devToolsCheckInterval);
    }
    if (this.loaderInterval) {
      clearInterval(this.loaderInterval);
    }
  }

  toggleMute() {
    const muted = !this.isMuted();
    this.isMuted.set(muted);
    soundManager.isMuted = muted;
  }

  setIsRulesOpen(open: boolean) {
    if (this.isDevToolsOpen()) return;
    soundManager.playChipClick();
    this.isRulesOpen.set(open);
  }

  handleAddFunds() {
    if (this.isDevToolsOpen()) return;
    soundManager.playChipClick();
    this.walletPanel?.openDeposit();
  }

  setBetMode(mode: BetMode) {
    if (this.isProcessing() || this.isDevToolsOpen()) return;
    soundManager.playChipClick();
    this.betMode.set(mode);
    this.baseBet.set(this.clampBase(this.baseBet()));
  }

  handleToggleNumber(num: number) {
    if (this.isProcessing() || this.isDevToolsOpen()) return;
    soundManager.playChipClick();
    const current = [...this.selectedNumbers()];
    if (current.includes(num)) {
      this.selectedNumbers.set(current.filter((n) => n !== num));
    } else {
      if (current.length < 3) {
        this.selectedNumbers.set([...current, num]);
      } else {
        this.selectedNumbers.set([...current.slice(1), num]);
      }
    }
  }

  handleChipClick(amount: number) {
    if (this.isProcessing() || this.isDevToolsOpen()) return;
    soundManager.playChipClick();
    this.baseBet.set(this.clampBase(amount));
  }

  private affordableBase(): number {
    const isTarget = this.betMode() === 'numbers';
    return Math.floor((isTarget ? this.balance() / 3 : this.balance()) * 100 + 1e-9) / 100;
  }

  handleAdjustBet(delta: number) {
    if (this.isProcessing() || this.isDevToolsOpen()) return;
    soundManager.playChipClick();
    const cap = delta > 0 ? Math.min(this.maxBase(), this.affordableBase()) : this.maxBase();
    const next = Math.round((this.baseBet() + delta) * 100) / 100;
    this.baseBet.set(Math.min(cap, Math.max(this.minBase(), next)));
  }

  halveBet() {
    if (this.isProcessing() || this.isDevToolsOpen()) return;
    this.baseBet.set(this.clampBase(this.baseBet() / 2));
  }

  doubleBet() {
    if (this.isProcessing() || this.isDevToolsOpen()) return;
    this.baseBet.set(this.clampBase(this.baseBet() * 2));
  }

  onBetInputChange(event: Event) {
    if (this.isProcessing() || this.isDevToolsOpen()) return;
    const val = parseFloat((event.target as HTMLInputElement).value);
    this.baseBet.set(isNaN(val) ? this.minBase() : this.clampBase(val));
  }

  handleAllIn() {
    if (this.isProcessing() || this.isDevToolsOpen()) return;
    soundManager.playChipClick();
    this.baseBet.set(this.clampBase(this.affordableBase()));
  }

  get3DRotation(val: number, isDie2: boolean = false): string {
    const extraX = isDie2 ? this.dice2RotX() : this.dice1RotX();
    const extraY = isDie2 ? this.dice2RotY() : this.dice1RotY();

    let baseX = 0;
    let baseY = 0;

    switch (val) {
      case 1: baseX = 0; baseY = 0; break;
      case 2: baseX = 0; baseY = 180; break;
      case 3: baseX = 0; baseY = -90; break;
      case 4: baseX = 0; baseY = 90; break;
      case 5: baseX = -90; baseY = 0; break;
      case 6: baseX = 90; baseY = 0; break;
    }

    return `rotateX(${baseX + extraX}deg) rotateY(${baseY + extraY}deg)`;
  }

  getNumberClass(num: number): string {
    const mode = this.betMode();
    const sel = this.selectedNumbers();
    const last = this.lastResult()?.sum;

    let isSelected = false;
    let isSpecial = false;

    if (mode === 'numbers') {
      isSelected = sel.includes(num);
    } else if (mode === 'high_rollers') {
      isSpecial = num === 12;
    } else if (mode === 'low_rollers') {
      isSpecial = num === 2;
    } else if (mode === 'both_even') {
      isSpecial = num % 2 === 0;
    } else if (mode === 'both_odd') {
      isSpecial = num % 2 !== 0;
    }

    const isWinningHit = last === num && (isSelected || isSpecial);

    if (isWinningHit) {
      return 'bg-gradient-to-b from-emerald-400 to-emerald-600 text-slate-950 border-emerald-300 shadow-lg ring-2 ring-emerald-300';
    }
    if (isSelected) {
      return 'bg-gradient-to-b from-emerald-500 to-emerald-700 text-slate-950 border-emerald-400 shadow-md font-extrabold';
    }
    if (isSpecial) {
      return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50 shadow-sm';
    }
    return 'bg-slate-800/80 text-slate-300 border-slate-700/70 hover:bg-slate-800 hover:border-slate-500 hover:text-white';
  }

  getNumberTextClass(num: number): string {
    const mode = this.betMode();
    const sel = this.selectedNumbers();
    const last = this.lastResult()?.sum;

    const isSelected = mode === 'numbers' && sel.includes(num);
    const isSpecial = (mode === 'high_rollers' && num === 12) ||
                     (mode === 'low_rollers' && num === 2) ||
                     (mode === 'both_even' && num % 2 === 0) ||
                     (mode === 'both_odd' && num % 2 !== 0);

    const isWinningHit = last === num && (isSelected || isSpecial);

    if (isWinningHit) return 'text-slate-950';
    if (isSelected) return 'text-slate-950';
    if (isSpecial) return 'text-emerald-300';
    return 'text-slate-100';
  }

  private generateDiceCombination(mode: BetMode, targetWin: boolean): { d1: number; d2: number } {
    const getRandomDie = () => Math.floor(Math.random() * 6) + 1;
    const sel = this.selectedNumbers();

    for (let attempts = 0; attempts < 500; attempts++) {
      const d1 = getRandomDie();
      const d2 = getRandomDie();
      const sum = d1 + d2;

      let isWin = false;

      if (mode === 'numbers') {
        isWin = sel.includes(sum);
      } else if (mode === 'high_rollers') {
        isWin = d1 === 6 && d2 === 6;
      } else if (mode === 'low_rollers') {
        isWin = d1 === 1 && d2 === 1;
      } else if (mode === 'both_even') {
        isWin = d1 % 2 === 0 && d2 % 2 === 0;
      } else if (mode === 'both_odd') {
        isWin = d1 % 2 !== 0 && d2 % 2 !== 0;
      }

      if (isWin === targetWin) {
        return { d1, d2 };
      }
    }

    return { d1: getRandomDie(), d2: getRandomDie() };
  }

  handleRoll() {
    if (!this.isReadyToRoll()) return;
    if (!this.customerId) {
      alert('Please log in again.');
      return;
    }

    this.isProcessing.set(true);
    this.showWinModal.set(false);
    this.showLossModal.set(false);

    const wager = this.totalWager();
    const mode = this.betMode();
    this.isRolling.set(true);

    this.balance.update((b) => b - wager);

    this.dice1RotX.update((x) => x + (Math.floor(Math.random() * 3) + 2) * 360);
    this.dice1RotY.update((y) => y + (Math.floor(Math.random() * 3) + 2) * 360);
    this.dice2RotX.update((x) => x + (Math.floor(Math.random() * 3) + 2) * 360);
    this.dice2RotY.update((y) => y + (Math.floor(Math.random() * 3) + 2) * 360);

    const tickInterval = setInterval(() => {
      soundManager.playDiceRollStep();
      this.dice1.set(Math.floor(Math.random() * 6) + 1);
      this.dice2.set(Math.floor(Math.random() * 6) + 1);
    }, 75);

    const startedAt = Date.now();

    // The server debits the wager and decides win/lose for this bet mode in one call; the dice
    // keep tumbling until it answers (and for at least the usual roll time), then land on a
    // combination that fits its verdict.
    const result = firstValueFrom(this.engine.placeInstantBet(this.customerId, 'SUMDICE', wager, mode))
      .then(r => (r?.responseCode === 200 && r.data ? r.data : { error: r?.errorMessage || 'Roll failed. Please try again.' }))
      .catch(() => ({ error: 'Roll failed. Please try again.' }));

    result.then((data: any) => {
      const remaining = Math.max(0, 1100 - (Date.now() - startedAt));

      setTimeout(() => {
        clearInterval(tickInterval);

        if (data.error) {
          this.balance.update((b) => b + wager);
          this.isRolling.set(false);
          this.isProcessing.set(false);
          this.walletPanel?.refresh();
          alert(data.error);
          return;
        }

        const isWin = !!data.isWin;
        const payout = Number(data.winAmount) || 0;
        const { d1, d2 } = this.generateDiceCombination(mode, isWin);
        const rolledSum = d1 + d2;

        this.dice1.set(d1);
        this.dice2.set(d2);
        this.isRolling.set(false);

        soundManager.playDiceLandSound();

        const netProfit = isWin ? payout - wager : -wager;

        const newResult: RollResult = {
          id: Date.now().toString(),
          timestamp: new Date(),
          die1: d1,
          die2: d2,
          sum: rolledSum,
          selectedNumbers: [...this.selectedNumbers()],
          betMode: mode,
          baseBet: this.baseBet(),
          totalWager: wager,
          isWin,
          payout,
          netProfit,
        };

        this.lastResult.set(newResult);

        const serverBalance = Number(data.currentBalance);
        if (Number.isFinite(serverBalance)) this.balance.set(serverBalance);
        this.walletPanel?.refresh();

        setTimeout(() => {
          if (!this.isDevToolsOpen()) {
            if (isWin) {
              soundManager.playWinSound();
              this.vaultWin.celebrate(payout, wager);
              this.triggerConfetti();
              this.showWinModal.set(true);
            } else {
              soundManager.playLossSound();
              this.showLossModal.set(true);
            }
          }
          this.isProcessing.set(false);
        }, 1200);
      }, remaining);
    });
  }

  private triggerConfetti() {
    if (!this.confettiCanvasRef) return;
    const canvas = this.confettiCanvasRef.nativeElement;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    const particles: Array<{
      x: number; y: number; vx: number; vy: number;
      size: number; color: string; rotation: number; vr: number;
    }> = [];

    const colors = ['#34d399', '#fbbf24', '#f59e0b', '#10b981', '#60a5fa'];

    for (let i = 0; i < 75; i++) {
      particles.push({
        x: canvas.width / 2,
        y: canvas.height * 0.5,
        vx: (Math.random() - 0.5) * 14,
        vy: -Math.random() * 12 - 4,
        size: Math.random() * 8 + 4,
        color: colors[Math.floor(Math.random() * colors.length)],
        rotation: Math.random() * 360,
        vr: (Math.random() - 0.5) * 10,
      });
    }

    let frame = 0;
    const animate = () => {
      frame++;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      particles.forEach((p) => {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.25;
        p.rotation += p.vr;

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate((p.rotation * Math.PI) / 180);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
        ctx.restore();
      });

      if (frame < 80) {
        requestAnimationFrame(animate);
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    };

    requestAnimationFrame(animate);
  }
}