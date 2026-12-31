import { Component, signal, computed, OnInit, OnDestroy, ViewChild, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subject, takeUntil } from 'rxjs';
import { GameEngineApiService } from '../../../Services/game-engine-api.service';
import { GameWalletPanelComponent } from '../../shared/game-wallet-panel/game-wallet-panel.component';
import { GameBackButtonComponent } from '../../shared/game-back-button/game-back-button.component';
import { GameBetLimitsService } from '../../../Services/game-bet-limits.service';
import { GameToastService } from '../../../Services/game-toast.service';
import { GameLoadingScreenComponent } from '../../shared/game-loading-screen/game-loading-screen.component';
import { VaultWinService } from '../../../Services/vault-win.service';

export interface RollHistory {
  id: number;
  bet: number;
  multiplier: number;
  game: string;
  roll: number;
  profit: number;
  won: boolean;
}

const GAME_CODE = 'ROCKETDICE';

@Component({
  selector: 'app-rocket-dice',
  standalone: true,
  imports: [CommonModule, FormsModule, GameWalletPanelComponent, GameBackButtonComponent, GameLoadingScreenComponent],
  templateUrl: './rocket-dice.html',
  styleUrl: './rocket-dice.css'
})
export class RocketDiceComponent implements OnInit, OnDestroy {
  private vaultWin = inject(VaultWinService);
  @ViewChild('walletPanel') walletPanel!: GameWalletPanelComponent;
  isLoading = signal(true);
  private readonly destroy$ = new Subject<void>();
  private toastr = inject(GameToastService).forGame('rocket-dice');
  customerId = '';

  // Game State Signals - balance now comes from the real game wallet (see the
  // <app-game-wallet-panel> binding in the template), win/loss decided server-side.
  balance = signal<number>(0);
  betAmount = signal<number>(1.00);
  minBet = 0.10;
  maxBet = 100.00;

  mode = signal<'OVER' | 'UNDER'>('OVER');
  target = signal<number>(6);

  // Dice Display Values
  die1 = signal<number>(5);
  die2 = signal<number>(1);
  diceSum = computed(() => this.die1() + this.die2());

  // Rotation angles for resting dice
  diceAngle1 = signal<number>(-14);
  diceAngle2 = signal<number>(9);

  // Animation States
  isRolling = signal<boolean>(false);
  cupShaking = signal<boolean>(false);
  diceEjected = signal<boolean>(false);
  diceSettled = signal<boolean>(true);

  // Results & History
  lastResult = signal<{ won: boolean; sum: number; profit: number; text: string } | null>(null);
  history = signal<RollHistory[]>([
    { id: 1, bet: 1.00, multiplier: 1.11, game: 'over 6', roll: 6, profit: -1.00, won: false },
    { id: 2, bet: 1.00, multiplier: 1.11, game: 'over 6', roll: 9, profit: 0.11, won: true },
    { id: 3, bet: 1.00, multiplier: 2.34, game: 'under 6', roll: 7, profit: -1.00, won: false },
    { id: 4, bet: 1.00, multiplier: 1.11, game: 'over 6', roll: 10, profit: 0.11, won: true },
    { id: 5, bet: 1.00, multiplier: 1.11, game: 'over 6', roll: 8, profit: 0.11, won: true }
  ]);

  // Audio & Dialogs
  soundEnabled = signal<boolean>(true);
  showRulesModal = signal<boolean>(false);
  showHistoryModal = signal<boolean>(false);
  showAutoModal = signal<boolean>(false);
  showRiskModal = signal<boolean>(false);

  // Auto-play state
  isAutoPlaying = signal<boolean>(false);
  autoRoundsRemaining = signal<number>(0);
  selectedAutoRounds = signal<number>(10);
  private autoPlayTimer: any = null;

  // Risk Feature State
  riskWinAmount = signal<number>(0);
  riskActive = signal<boolean>(false);

  // Web Audio Context
  private audioCtx: AudioContext | null = null;

  // Fair-odds multiplier shown before rolling (matches InstantGameCatalog's ROCKETDICE table
  // exactly) - the configured WinPercentage/RTP is applied server-side as a hit-chance scale, not
  // by shaving this number down, same as every other catalog game (Slot777, Sum Dice, ...): a win
  // always pays the true fair odds, the RTP only controls how often a win happens.
  multiplier = computed(() => {
    return this.calculateMultiplier(this.mode(), this.target());
  });

  // Allowed target range: 3 to 11 (Over 2 is removed so players cannot exploit free wins)
  minTarget = computed(() => 3);
  maxTarget = computed(() => 11);

  constructor(
    private engine: GameEngineApiService,
    private betLimits: GameBetLimitsService,
  ) {
    this.customerId = localStorage.getItem('customerId') || '';
  }

  ngOnInit() {
    this.die1.set(5);
    this.die2.set(1);
    if (this.target() < this.minTarget()) {
      this.target.set(this.minTarget());
    }

    this.betLimits.load(GAME_CODE).then(l => {
      this.minBet = l.minBet;
      this.maxBet = l.maxBet;
      this.betAmount.set(this.betLimits.clamp(this.betAmount(), { minBet: this.minBet, maxBet: this.maxBet }));
    });
  }

  ngOnDestroy() {
    this.stopAutoPlay();
    if (this.audioCtx) {
      try {
        this.audioCtx.close();
      } catch (e) {
        // ignore
      }
    }
    this.destroy$.next();
    this.destroy$.complete();
  }

  private initAudio() {
    if (typeof window === 'undefined') return;
    if (!this.audioCtx) {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) {
        this.audioCtx = new AudioCtx();
      }
    }
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      this.audioCtx.resume();
    }
  }

  // True fair-odds multiplier (36 / winning-combination-count) - must match
  // InstantGameCatalog's ROCKETDICE table on the backend exactly, since that's what a win
  // actually pays. The configured RTP changes how OFTEN this pays, not how MUCH.
  calculateMultiplier(mode: 'OVER' | 'UNDER', target: number): number {
    let winningOutcomes = 0;
    for (let d1 = 1; d1 <= 6; d1++) {
      for (let d2 = 1; d2 <= 6; d2++) {
        const sum = d1 + d2;
        if (mode === 'OVER' && sum > target) {
          winningOutcomes++;
        } else if (mode === 'UNDER' && sum < target) {
          winningOutcomes++;
        }
      }
    }

    if (winningOutcomes === 0) return 0;
    return Math.round((36 / winningOutcomes) * 10000) / 10000;
  }

  private pickDiceForOutcome(mode: 'OVER' | 'UNDER', target: number, isWin: boolean): { d1: number; d2: number } {
    const combos: { d1: number; d2: number; sum: number }[] = [];
    for (let d1 = 1; d1 <= 6; d1++) {
      for (let d2 = 1; d2 <= 6; d2++) combos.push({ d1, d2, sum: d1 + d2 });
    }
    const matches = combos.filter(c => {
      const wins = mode === 'OVER' ? c.sum > target : c.sum < target;
      return wins === isWin;
    });
    const pool = matches.length > 0 ? matches : combos;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  // Target adjustments
  setMode(m: 'OVER' | 'UNDER') {
    if (this.isRolling()) return;
    this.playClickSound();
    this.mode.set(m);
    if (this.target() > 11) {
      this.target.set(11);
    } else if (this.target() < 3) {
      this.target.set(3);
    }
  }

  incrementTarget() {
    if (this.isRolling()) return;
    this.playClickSound();
    if (this.target() < this.maxTarget()) {
      this.target.update(t => t + 1);
    }
  }

  decrementTarget() {
    if (this.isRolling()) return;
    this.playClickSound();
    if (this.target() > this.minTarget()) {
      this.target.update(t => t - 1);
    }
  }

  // Bet adjustments
  setMinBet() {
    if (this.isRolling()) return;
    this.playClickSound();
    this.betAmount.set(this.minBet);
  }

  setMaxBet() {
    if (this.isRolling()) return;
    this.playClickSound();
    const maxAffordable = Math.min(this.maxBet, this.balance());
    this.betAmount.set(Math.max(this.minBet, Math.round(maxAffordable * 100) / 100));
  }

  halfBet() {
    if (this.isRolling()) return;
    this.playClickSound();
    const half = Math.max(this.minBet, Math.round((this.betAmount() / 2) * 100) / 100);
    this.betAmount.set(half);
  }

  doubleBet() {
    if (this.isRolling()) return;
    this.playClickSound();
    const dbl = Math.min(this.maxBet, Math.min(this.balance(), Math.round((this.betAmount() * 2) * 100) / 100));
    this.betAmount.set(Math.max(this.minBet, dbl));
  }

  adjustBet(delta: number) {
    if (this.isRolling()) return;
    this.playClickSound();
    let newBet = Math.round((this.betAmount() + delta) * 100) / 100;
    if (newBet < this.minBet) newBet = this.minBet;
    if (newBet > this.maxBet) newBet = this.maxBet;
    if (newBet > this.balance()) newBet = Math.max(this.minBet, this.balance());
    this.betAmount.set(newBet);
  }

  onBetChange(event: any) {
    const val = parseFloat(event.target.value);
    if (!isNaN(val)) {
      if (val < this.minBet) this.betAmount.set(this.minBet);
      else if (val > this.maxBet) this.betAmount.set(this.maxBet);
      else this.betAmount.set(Math.round(val * 100) / 100);
    }
  }

  toggleSound() {
    this.soundEnabled.update(s => !s);
    if (this.soundEnabled()) {
      this.playClickSound();
    }
  }

  // Places the real bet server-side (InstantGameServices.PlaceBet via the ROCKETDICE catalog
  // entries), then animates the dice landing on a combination consistent with whatever the
  // server decided - same "server decides, client renders to match" pattern as Slot777.
  roll() {
    if (this.isRolling()) return;
    if (this.balance() < this.betAmount()) {
      this.toastr.error('Insufficient balance! Add score from the lobby.');
      return;
    }

    this.initAudio();
    const currentBet = this.betAmount();
    const mode = this.mode();
    const target = this.target();

    this.riskActive.set(false);
    this.riskWinAmount.set(0);
    this.isRolling.set(true);
    this.cupShaking.set(true);
    this.diceEjected.set(false);
    this.diceSettled.set(false);
    this.lastResult.set(null);
    this.playCupShakeSound();

    this.engine.placeInstantBet(this.customerId, GAME_CODE, currentBet, `${mode}_${target}`)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (response) => {
          if (response.responseCode !== 200) {
            this.isRolling.set(false);
            this.cupShaking.set(false);
            this.toastr.error(response.errorMessage || 'Roll failed');
            return;
          }

          const data = response.data;
          const isWin = !!data.isWin;
          const winAmount: number = data.winAmount ?? 0;
          const { d1: newDie1, d2: newDie2 } = this.pickDiceForOutcome(mode, target, isWin);
          const totalSum = newDie1 + newDie2;

          // Phase 1: Cup smoothly lifts & shakes (0ms -> 550ms)
          setTimeout(() => {
            this.cupShaking.set(false);
            this.diceEjected.set(true);
            this.die1.set(newDie1);
            this.die2.set(newDie2);
            this.playDiceClatterSequence();

            // Phase 3: Dice smoothly slide into final resting position (850ms)
            setTimeout(() => {
              this.diceAngle1.set(-12);
              this.diceAngle2.set(8);
              this.diceSettled.set(true);

              const profit = isWin ? Math.round((winAmount - currentBet) * 100) / 100 : -currentBet;
              this.balance.set(data.currentBalance ?? this.balance());
              this.walletPanel?.refresh();

              if (isWin) {
                this.riskWinAmount.set(winAmount);
                this.vaultWin.celebrate(winAmount, currentBet);
                this.riskActive.set(true);
                this.playWinSound();
              } else {
                this.playLossSound();
              }

              this.lastResult.set({
                won: isWin,
                sum: totalSum,
                profit,
                text: isWin ? `+${profit.toFixed(2)}` : `${profit.toFixed(2)}`,
              });

              this.history.update(h => [
                { id: Date.now(), bet: currentBet, multiplier: data.multiplier ?? this.multiplier(), game: `${mode.toLowerCase()} ${target}`, roll: totalSum, profit, won: isWin },
                ...h.slice(0, 9),
              ]);

              this.isRolling.set(false);
              if (this.isAutoPlaying()) this.handleAutoPlayTick();
            }, 850);
          }, 550);
        },
        error: () => {
          this.isRolling.set(false);
          this.cupShaking.set(false);
          this.toastr.error('Roll failed. Please try again.');
        },
      });
  }

  // AUTO PLAY SYSTEM
  startAutoPlay() {
    this.showAutoModal.set(false);
    this.isAutoPlaying.set(true);
    this.autoRoundsRemaining.set(this.selectedAutoRounds());
    this.roll();
  }

  stopAutoPlay() {
    this.isAutoPlaying.set(false);
    this.autoRoundsRemaining.set(0);
    if (this.autoPlayTimer) {
      clearTimeout(this.autoPlayTimer);
      this.autoPlayTimer = null;
    }
  }

  private handleAutoPlayTick() {
    const remaining = this.autoRoundsRemaining() - 1;
    this.autoRoundsRemaining.set(remaining);

    if (remaining <= 0 || this.balance() < this.betAmount()) {
      this.stopAutoPlay();
      return;
    }

    this.autoPlayTimer = setTimeout(() => {
      if (this.isAutoPlaying()) {
        this.roll();
      }
    }, 1100);
  }

  // RISK (GAMBLE) FEATURE
  openRisk() {
    if (!this.riskActive() || this.riskWinAmount() <= 0) return;
    this.playClickSound();
    this.showRiskModal.set(true);
  }

  takeWinnings() {
    // Money is already sitting in the game wallet from the win - nothing to settle, just stop
    // offering the gamble.
    if (!this.riskActive()) return;
    this.playWinSound();
    this.riskActive.set(false);
    this.riskWinAmount.set(0);
    this.showRiskModal.set(false);
  }

  // Double-or-nothing on the current win: re-wagers riskWinAmount itself as a fresh bet at the
  // catalog's fair 2x "RISK" odds (see InstantGameCatalog.RocketDice) - win doubles it, lose
  // forfeits it, decided server-side the same way the main roll is.
  playRiskGuess(guess: 'RED' | 'BLACK') {
    if (this.isRolling()) return;
    const stake = this.riskWinAmount();
    if (!this.riskActive() || stake <= 0) return;
    this.playClickSound();

    this.engine.placeInstantBet(this.customerId, GAME_CODE, stake, 'RISK')
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (response) => {
          if (response.responseCode !== 200) {
            this.toastr.error(response.errorMessage || 'Risk failed');
            return;
          }
          const data = response.data;
          const won = !!data.isWin;
          this.balance.set(data.currentBalance ?? this.balance());
          this.walletPanel?.refresh();

          if (won) {
            this.riskWinAmount.set(data.winAmount ?? stake * 2);
            this.playWinSound();
          } else {
            this.riskWinAmount.set(0);
            this.riskActive.set(false);
            this.playLossSound();
            this.showRiskModal.set(false);
          }
        },
        error: () => this.toastr.error('Risk failed. Please try again.'),
      });
  }

  // PROCEDURAL SOUND SYNTHESIS
  private playClickSound() {
    if (!this.soundEnabled()) return;
    this.initAudio();
    if (!this.audioCtx) return;

    try {
      const osc = this.audioCtx.createOscillator();
      const gain = this.audioCtx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(600, this.audioCtx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(300, this.audioCtx.currentTime + 0.05);

      gain.gain.setValueAtTime(0.2, this.audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.audioCtx.currentTime + 0.05);

      osc.connect(gain);
      gain.connect(this.audioCtx.destination);

      osc.start();
      osc.stop(this.audioCtx.currentTime + 0.06);
    } catch (e) {
      // Audio error safety
    }
  }

  private playCupShakeSound() {
    if (!this.soundEnabled()) return;
    this.initAudio();
    if (!this.audioCtx) return;

    try {
      const now = this.audioCtx.currentTime;
      for (let i = 0; i < 5; i++) {
        const time = now + i * 0.11;
        const bufferSize = this.audioCtx.sampleRate * 0.08;
        const buffer = this.audioCtx.createBuffer(1, bufferSize, this.audioCtx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let j = 0; j < bufferSize; j++) {
          data[j] = (Math.random() * 2 - 1) * Math.exp(-j / (bufferSize * 0.28));
        }

        const noise = this.audioCtx.createBufferSource();
        noise.buffer = buffer;

        const filter = this.audioCtx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(1200 + (i % 2) * 600, time);
        filter.Q.setValueAtTime(3.5, time);

        const gain = this.audioCtx.createGain();
        gain.gain.setValueAtTime(0.4, time);
        gain.gain.exponentialRampToValueAtTime(0.01, time + 0.08);

        noise.connect(filter);
        filter.connect(gain);
        gain.connect(this.audioCtx.destination);

        noise.start(time);
        noise.stop(time + 0.09);
      }
    } catch (e) {
      // Audio error safety
    }
  }

  private playDiceClatterSequence() {
    if (!this.soundEnabled()) return;
    this.initAudio();
    if (!this.audioCtx) return;

    try {
      const now = this.audioCtx.currentTime;
      const delays = [0.10, 0.25, 0.42, 0.58];
      const freqs = [380, 290, 240, 190];

      delays.forEach((delay, idx) => {
        const osc = this.audioCtx!.createOscillator();
        const gain = this.audioCtx!.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freqs[idx], now + delay);
        osc.frequency.exponentialRampToValueAtTime(90, now + delay + 0.07);

        gain.gain.setValueAtTime(0.35 / (idx + 0.8), now + delay);
        gain.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.07);

        osc.connect(gain);
        gain.connect(this.audioCtx!.destination);

        osc.start(now + delay);
        osc.stop(now + delay + 0.08);
      });
    } catch (e) {
      // Audio error safety
    }
  }

  private playWinSound() {
    if (!this.soundEnabled()) return;
    this.initAudio();
    if (!this.audioCtx) return;

    try {
      const now = this.audioCtx.currentTime;
      const notes = [523.25, 659.25, 783.99, 1046.50];
      notes.forEach((freq, idx) => {
        const osc = this.audioCtx!.createOscillator();
        const gain = this.audioCtx!.createGain();

        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + idx * 0.09);

        gain.gain.setValueAtTime(0.28, now + idx * 0.09);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.09 + 0.35);

        osc.connect(gain);
        gain.connect(this.audioCtx!.destination);

        osc.start(now + idx * 0.09);
        osc.stop(now + idx * 0.09 + 0.36);
      });
    } catch (e) {
      // Audio error safety
    }
  }

  private playLossSound() {
    if (!this.soundEnabled()) return;
    this.initAudio();
    if (!this.audioCtx) return;

    try {
      const now = this.audioCtx.currentTime;
      const osc = this.audioCtx.createOscillator();
      const gain = this.audioCtx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(160, now);
      osc.frequency.exponentialRampToValueAtTime(80, now + 0.22);

      gain.gain.setValueAtTime(0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

      osc.connect(gain);
      gain.connect(this.audioCtx.destination);

      osc.start(now);
      osc.stop(now + 0.23);
    } catch (e) {
      // Audio error safety
    }
  }
}
