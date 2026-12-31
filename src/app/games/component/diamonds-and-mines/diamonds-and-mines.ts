import { Component, computed, signal, OnInit, OnDestroy, ViewChild, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subject, takeUntil } from 'rxjs';
import { GameEngineApiService } from '../../../Services/game-engine-api.service';
import { GameWalletPanelComponent } from '../../shared/game-wallet-panel/game-wallet-panel.component';
import { GameBackButtonComponent } from '../../shared/game-back-button/game-back-button.component';
import { GameBetLimitsService } from '../../../Services/game-bet-limits.service';
import { GameToastService } from '../../../Services/game-toast.service';
import { AutoTransparentImgComponent } from '../../../shared/auto-transparent-img/auto-transparent-img.component';
import { GameLoadingScreenComponent } from '../../shared/game-loading-screen/game-loading-screen.component';
import { VaultWinService } from '../../../Services/vault-win.service';

export type FruitType = 'watermelon' | 'dragonfruit' | 'lemon' | 'orange' | 'cherries';

export interface Tile {
  id: number;
  row: number;
  col: number;
  fruit: FruitType;
  isMine: boolean;
  revealed: boolean;
  isExploded?: boolean;
  floatBadge?: string;
  revealDelay?: number;
  justRevealed?: boolean;
}

export interface MultiplierStep {
  hits: number;
  multiplier: number;
  label: string;
}

export interface BetHistoryItem {
  id: string;
  time: string;
  bet: number;
  mines: number;
  hits: number;
  payout: number;
  multiplier: number;
  status: 'WIN' | 'LOSS';
}

const GAME_CODE = 'DIAMONDSANDMINES';
const TOTAL_TILES = 25;

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, FormsModule, GameWalletPanelComponent, GameBackButtonComponent, AutoTransparentImgComponent, GameLoadingScreenComponent],
  templateUrl: './diamonds-and-mines.html',
  styleUrl: './diamonds-and-mines.scss'
})
export class DiamondsAndMinesComponent implements OnInit, OnDestroy {
  private vaultWin = inject(VaultWinService);
  @ViewChild('walletPanel') walletPanel!: GameWalletPanelComponent;
  isLoading = signal(true);
  private readonly destroy$ = new Subject<void>();
  private toastr = inject(GameToastService).forGame('diamonds-and-mines');

  customerId = '';
  minBet = 0.10;
  maxBet = 1000;
  private roundId: number | null = null;

  // Game & Financial State - balance now comes from the real game wallet (see the
  // <app-game-wallet-panel> binding in the template), not a local demo signal.
  public balance = signal<number>(0);
  public betAmount = signal<number>(1.00);
  public minesCount = signal<number>(4);
  public gameState = signal<'IDLE' | 'PLAYING' | 'WON' | 'LOST'>('IDLE');
  public activeTab = signal<'bets' | 'history'>('bets');
  public hits = signal<number>(0);
  public roundIdDisplay = signal<string>('');
  public ping = signal<number>(18);
  public grandAmount = signal<number>(1500.00);
  public screenShake = signal<boolean>(false);
  public lastWin = signal<{ amount: number; multiplier: number } | null>(null);
  public menuOpen = signal<boolean>(false);
  public customMinesModalOpen = signal<boolean>(false);
  public isMuted = signal<boolean>(false);

  // What the server actually decided this round - the real source of truth for payout.
  private serverMultiplier = signal<number>(1);
  private serverPotentialPayout = signal<number>(0);

  // 25 Tiles on 5x5 board
  public tiles = signal<Tile[]>(this.generateInitialBoard());

  // Past Bet History (local display only, cleared per session - real ledger lives server-side)
  public history = signal<BetHistoryItem[]>([]);

  // Computed Values
  public diamondsCount = computed(() => TOTAL_TILES - this.minesCount());

  // Cosmetic ladder of FAIR (uncut) multipliers, shown as a preview of what's possible - the
  // actual payout at cash-out always comes from the server's own RTP-scaled currentMultiplier,
  // never from this. Same "fair odds, for display only" approach as Mines' getMultiplierDisplay().
  public multiplierSteps = computed<MultiplierStep[]>(() => {
    const m = this.minesCount();
    const safeTiles = TOTAL_TILES - m;
    const fairMultiplier = (revealed: number): number => {
      let mult = 1;
      for (let i = 0; i < revealed; i++) {
        const remainingTiles = TOTAL_TILES - i;
        const remainingSafe = safeTiles - i;
        if (remainingSafe <= 0) return mult;
        mult *= remainingTiles / remainingSafe;
      }
      return mult;
    };
    const steps: MultiplierStep[] = [];
    for (let k = 1; k <= safeTiles; k++) {
      const rounded = Math.round(fairMultiplier(k) * 100) / 100;
      steps.push({ hits: k, multiplier: rounded, label: `${rounded}x` });
    }
    return steps;
  });

  // Live during a round: the server's real (RTP-applied) numbers once at least one tile is
  // revealed; before that, the cosmetic fair-odds ladder above.
  public currentMultiplier = computed(() => {
    if (this.hits() === 0) return 1.0;
    return this.serverMultiplier();
  });

  public currentCashoutValue = computed(() => {
    if (this.hits() === 0) return 0;
    return Math.round(this.serverPotentialPayout() * 100) / 100;
  });

  private audioCtx: AudioContext | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private jackpotTimer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private engine: GameEngineApiService,
    private betLimits: GameBetLimitsService,
  ) {
    this.customerId = localStorage.getItem('customerId') || '';
  }

  ngOnInit() {
    this.betLimits.load(GAME_CODE).then(l => {
      this.minBet = l.minBet;
      this.maxBet = l.maxBet;
      this.betAmount.set(this.betLimits.clamp(this.betAmount(), { minBet: this.minBet, maxBet: this.maxBet }));
    });

    this.pingTimer = setInterval(() => {
      const delta = (Math.random() - 0.5) * 4;
      this.ping.set(Math.max(12, Math.min(28, Math.round(18 + delta))));
    }, 3500);

    this.jackpotTimer = setInterval(() => {
      this.grandAmount.update(amt => Math.round((amt + 0.02) * 100) / 100);
    }, 2800);
  }

  ngOnDestroy() {
    if (this.pingTimer) clearInterval(this.pingTimer);
    if (this.jackpotTimer) clearInterval(this.jackpotTimer);
    this.destroy$.next();
    this.destroy$.complete();
  }

  // --- SOUND SYNTHESIS ENGINE (Web Audio API) - cosmetic only, untouched ---
  private initAudio() {
    if (!this.audioCtx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) this.audioCtx = new AudioCtx();
    }
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      this.audioCtx.resume();
    }
  }

  public toggleMute(): boolean {
    const next = !this.isMuted();
    this.isMuted.set(next);
    if (!next) this.playClick();
    return next;
  }

  public playClick() {
    if (this.isMuted()) return;
    this.initAudio();
    if (!this.audioCtx) return;
    const osc = this.audioCtx.createOscillator();
    const gain = this.audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(800, this.audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(400, this.audioCtx.currentTime + 0.05);
    gain.gain.setValueAtTime(0.12, this.audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, this.audioCtx.currentTime + 0.05);
    osc.connect(gain);
    gain.connect(this.audioCtx.destination);
    osc.start();
    osc.stop(this.audioCtx.currentTime + 0.05);
  }

  public playBet() {
    if (this.isMuted()) return;
    this.initAudio();
    if (!this.audioCtx) return;
    const now = this.audioCtx.currentTime;
    const osc = this.audioCtx.createOscillator();
    const gain = this.audioCtx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(440, now + 0.12);
    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.01, now + 0.15);
    osc.connect(gain);
    gain.connect(this.audioCtx.destination);
    osc.start();
    osc.stop(now + 0.15);
  }

  public playDiamond(hitNumber: number) {
    if (this.isMuted()) return;
    this.initAudio();
    if (!this.audioCtx) return;
    const scale = [523.25, 587.33, 659.25, 783.99, 880.00, 1046.50, 1174.66, 1318.51, 1567.98, 1760.00];
    const baseFreq = scale[(hitNumber - 1) % scale.length];
    const now = this.audioCtx.currentTime;

    const osc1 = this.audioCtx.createOscillator();
    const gain1 = this.audioCtx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(baseFreq, now);
    osc1.frequency.exponentialRampToValueAtTime(baseFreq * 1.5, now + 0.15);
    gain1.gain.setValueAtTime(0.25, now);
    gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    osc1.connect(gain1);
    gain1.connect(this.audioCtx.destination);

    const osc2 = this.audioCtx.createOscillator();
    const gain2 = this.audioCtx.createGain();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(baseFreq * 2, now + 0.03);
    gain2.gain.setValueAtTime(0.15, now + 0.03);
    gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    osc2.connect(gain2);
    gain2.connect(this.audioCtx.destination);

    osc1.start(now);
    osc1.stop(now + 0.35);
    osc2.start(now + 0.03);
    osc2.stop(now + 0.3);
  }

  public playExplosion() {
    if (this.isMuted()) return;
    this.initAudio();
    if (!this.audioCtx) return;
    const now = this.audioCtx.currentTime;
    const bufferSize = this.audioCtx.sampleRate * 0.6;
    const buffer = this.audioCtx.createBuffer(1, bufferSize, this.audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const noise = this.audioCtx.createBufferSource();
    noise.buffer = buffer;
    const filter = this.audioCtx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(800, now);
    filter.frequency.exponentialRampToValueAtTime(60, now + 0.5);
    const noiseGain = this.audioCtx.createGain();
    noiseGain.gain.setValueAtTime(0.4, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(this.audioCtx.destination);

    const subOsc = this.audioCtx.createOscillator();
    const subGain = this.audioCtx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(150, now);
    subOsc.frequency.exponentialRampToValueAtTime(30, now + 0.4);
    subGain.gain.setValueAtTime(0.5, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    subOsc.connect(subGain);
    subGain.connect(this.audioCtx.destination);

    noise.start(now);
    noise.stop(now + 0.6);
    subOsc.start(now);
    subOsc.stop(now + 0.45);
  }

  public playCashout() {
    if (this.isMuted()) return;
    this.initAudio();
    if (!this.audioCtx) return;
    const notes = [523.25, 659.25, 783.99, 1046.50];
    const now = this.audioCtx.currentTime;
    notes.forEach((freq, idx) => {
      if (!this.audioCtx) return;
      const osc = this.audioCtx.createOscillator();
      const gain = this.audioCtx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.08);
      gain.gain.setValueAtTime(0.25, now + idx * 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.35);
      osc.connect(gain);
      gain.connect(this.audioCtx.destination);
      osc.start(now + idx * 0.08);
      osc.stop(now + idx * 0.08 + 0.35);
    });
  }

  // --- GAME LOGIC METHODS ---
  public generateInitialBoard(): Tile[] {
    const fruits: FruitType[] = ['watermelon', 'dragonfruit', 'lemon', 'orange', 'cherries'];
    const list: Tile[] = [];
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 5; c++) {
        list.push({ id: r * 5 + c, row: r, col: c, fruit: fruits[c], isMine: false, revealed: false });
      }
    }
    return list;
  }

  public setMines(count: number) {
    if (this.gameState() === 'PLAYING') return;
    if (count >= 1 && count <= 24) {
      this.minesCount.set(count);
      this.customMinesModalOpen.set(false);
      this.playClick();
    }
  }

  public setBet(amount: number) {
    if (this.gameState() === 'PLAYING') return;
    this.betAmount.set(this.betLimits.clamp(amount, { minBet: this.minBet, maxBet: this.maxBet }));
    this.playClick();
  }

  public adjustBet(delta: number) {
    if (this.gameState() === 'PLAYING') return;
    const step = this.betLimits.step({ minBet: this.minBet, maxBet: this.maxBet });
    const next = this.betLimits.clamp(this.betAmount() + Math.sign(delta) * step, { minBet: this.minBet, maxBet: this.maxBet });
    this.betAmount.set(next);
    this.playClick();
  }

  public setMinBet() {
    this.setBet(this.minBet);
  }

  public setMaxBet() {
    this.setBet(Math.min(this.maxBet, this.balance()));
  }

  public startBet() {
    if (this.gameState() === 'PLAYING') return;
    if (this.balance() < this.betAmount()) {
      this.toastr.error('Insufficient balance! Add score from the lobby.');
      return;
    }

    this.engine.startRound(this.customerId, GAME_CODE, this.betAmount(), this.minesCount())
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (response) => {
          if (response.responseCode !== 200) {
            this.toastr.error(response.errorMessage || 'Failed to start game');
            return;
          }
          const data = response.data;
          this.roundId = data.roundId;
          this.roundIdDisplay.set(String(data.roundId));
          this.hits.set(0);
          this.serverMultiplier.set(1);
          this.serverPotentialPayout.set(0);
          this.lastWin.set(null);
          this.tiles.set(this.generateInitialBoard());
          this.gameState.set('PLAYING');
          this.walletPanel?.refresh();
          this.playBet();
        },
        error: () => this.toastr.error('Failed to start game. Please try again.'),
      });
  }

  public pickTile(tileId: number) {
    if (this.gameState() !== 'PLAYING' || !this.roundId) return;

    const currentTiles = [...this.tiles()];
    const tile = currentTiles.find(t => t.id === tileId);
    if (!tile || tile.revealed) return;

    this.engine.revealTile(this.customerId, this.roundId, tileId)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (response) => {
          if (response.responseCode !== 200) {
            this.toastr.error(response.errorMessage || 'Reveal failed');
            return;
          }
          const data = response.data;
          const list = [...this.tiles()];
          const t = list.find(item => item.id === tileId)!;
          t.revealed = true;
          t.justRevealed = true;

          if (data.status === 'Busted') {
            t.isMine = true;
            t.isExploded = true;
            this.playExplosion();
            this.screenShake.set(true);
            setTimeout(() => this.screenShake.set(false), 700);

            const minePositions: number[] = data.minePositions ?? [];
            const unrevealed = list.filter(x => x.id !== tileId && !x.revealed);
            unrevealed.forEach((x, idx) => {
              setTimeout(() => {
                const l2 = [...this.tiles()];
                const target = l2.find(item => item.id === x.id);
                if (target) {
                  target.isMine = minePositions.includes(target.id);
                  target.revealed = true;
                  target.revealDelay = idx * 30;
                }
                this.tiles.set(l2);
              }, (idx + 1) * 30);
            });

            this.tiles.set(list);
            this.gameState.set('LOST');
            this.roundId = null;

            this.history.update(h => [
              { id: this.roundIdDisplay(), time: new Date().toTimeString().slice(0, 8), bet: this.betAmount(), mines: this.minesCount(), hits: this.hits(), payout: 0, multiplier: 0, status: 'LOSS' },
              ...h.slice(0, 49),
            ]);
            this.walletPanel?.refresh();
            return;
          }

          const newHits: number = data.revealedCount ?? (this.hits() + 1);
          this.hits.set(newHits);
          this.serverMultiplier.set(data.currentMultiplier ?? this.serverMultiplier());
          this.serverPotentialPayout.set(data.potentialPayout ?? this.serverPotentialPayout());
          this.playDiamond(newHits);

          t.floatBadge = `+${this.currentMultiplier().toFixed(2)}x`;
          this.tiles.set(list);
          setTimeout(() => {
            const l2 = [...this.tiles()];
            const x = l2.find(item => item.id === tileId);
            if (x) x.floatBadge = undefined;
            this.tiles.set(l2);
          }, 1200);

          if (newHits === this.diamondsCount()) {
            this.cashout();
          }
        },
        error: () => this.toastr.error('Failed to reveal tile. Please try again.'),
      });
  }

  public autopick() {
    if (this.gameState() !== 'PLAYING') {
      this.startBet();
      return;
    }
    const available = this.tiles().filter(t => !t.revealed);
    if (available.length === 0) return;
    const randomTile = available[Math.floor(Math.random() * available.length)];
    this.pickTile(randomTile.id);
  }

  public cashout() {
    if (this.gameState() !== 'PLAYING' || this.hits() === 0 || !this.roundId) return;

    this.engine.cashOutRound(this.customerId, this.roundId)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (response) => {
          if (response.responseCode !== 200) {
            this.toastr.error(response.errorMessage || 'Cash out failed');
            return;
          }
          const payout = response.data?.payoutAmount ?? this.currentCashoutValue();
          const mult = this.currentMultiplier();

          this.gameState.set('WON');
          this.lastWin.set({ amount: payout, multiplier: mult });
          this.vaultWin.celebrate(payout, this.betAmount());
          this.roundId = null;
          this.playCashout();
          this.walletPanel?.refresh();

          const list = [...this.tiles()];
          const unrevealed = list.filter(t => !t.revealed);
          unrevealed.forEach((t, idx) => {
            setTimeout(() => {
              const l2 = [...this.tiles()];
              const target = l2.find(item => item.id === t.id);
              if (target) target.revealed = true;
              this.tiles.set(l2);
            }, (idx + 1) * 35);
          });

          this.history.update(h => [
            { id: this.roundIdDisplay(), time: new Date().toTimeString().slice(0, 8), bet: this.betAmount(), mines: this.minesCount(), hits: this.hits(), payout, multiplier: mult, status: 'WIN' },
            ...h.slice(0, 49),
          ]);
        },
        error: () => this.toastr.error('Failed to cash out. Please try again.'),
      });
  }

  public handleBetClick() {
    if (this.gameState() === 'PLAYING') {
      if (this.hits() > 0) this.cashout();
    } else {
      this.startBet();
    }
  }

  public scrollSlider(direction: 'left' | 'right') {
    const el = document.getElementById('multiplier-slider-track');
    if (el) {
      el.scrollBy({ left: direction === 'left' ? -180 : 180, behavior: 'smooth' });
    }
  }
}
