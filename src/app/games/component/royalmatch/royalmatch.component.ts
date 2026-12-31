// src/app/app.ts
import { BetHalfDoubleComponent } from '../../shared/bet-half-double/bet-half-double.component';
import { inject, Component, OnInit, OnDestroy, ChangeDetectorRef, HostListener, NgZone, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { GameEngineApiService } from '../../../Services/game-engine-api.service';
import { GameBetLimitsService, BetLimits } from '../../../Services/game-bet-limits.service';
import { GameWalletPanelComponent } from '../../shared/game-wallet-panel/game-wallet-panel.component';
import { GameBackButtonComponent } from '../../shared/game-back-button/game-back-button.component';
import { VaultWinService } from '../../../Services/vault-win.service';

// ==========================================
// TYPES & INTERFACES
// ==========================================
export type CardSuit = 'HEART' | 'SPADE' | 'DIAMOND' | 'CLUB';

export interface Card {
  id: string;
  suit: CardSuit;
  isFlipped: boolean;
  rank?: 'A' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | 'J' | 'Q' | 'K';
}

export type GamePhase =
  | 'INITIAL'
  | 'BETTING'
  | 'SHUFFLING'
  | 'REVEALING'
  | 'SELECTING_TOP'
  | 'REVEALED'
  | 'GAME_OVER';

export interface CardBackOption {
  id: string;
  name: string;
  color: string;
  pattern: string;
  textColor: string;
}

const CARD_BACKS: CardBackOption[] = [
  { id: 'classic', name: 'Classic Red', color: 'bg-red-950', pattern: 'Royal Gold Scrollwork', textColor: 'text-amber-400' },
  { id: 'sapphire', name: 'Sapphire Blue', color: 'bg-slate-900', pattern: 'Celestial Compass', textColor: 'text-cyan-400' },
  { id: 'emerald', name: 'Teal Emerald', color: 'bg-emerald-950', pattern: 'Celtic Mandala', textColor: 'text-amber-400' },
  { id: 'carbon', name: 'Carbon Gold', color: 'bg-stone-950', pattern: 'Tech Fusion Hexagon', textColor: 'text-yellow-500' },
];

const SUITS: CardSuit[] = ['HEART', 'SPADE', 'DIAMOND', 'CLUB'];

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [BetHalfDoubleComponent, CommonModule, FormsModule, GameWalletPanelComponent, GameBackButtonComponent],
  templateUrl: './royalmatch.component.html',
  styleUrl: './royalmatch.component.scss'
})
export class AppComponent implements OnInit, OnDestroy {
  private vaultWin = inject(VaultWinService);
  // Loader States
  isLoading: boolean = true;
  loadingProgress: number = 0;
  private loaderInterval: any = null;

  // Game state
  // Real money: the ACEWIN game wallet (wallet panel in the corner). Each hand is one
  // InstantGame/PlaceBet call - the server decides win/lose, the shuffle only animates it.
  balance: number = 0;
  customerId: string = '';
  limits: BetLimits = { minBet: 1, maxBet: 100 };
  betPresets: number[] = [10, 50, 100, 250, 500];
  private serverResult: { isWin: boolean; winAmount: number; balance: number } | null = null;
  @ViewChild('walletPanel') walletPanel?: GameWalletPanelComponent;
  targetSuit: CardSuit | null = null;
  turnRank: 'A' | 'K' | 'Q' = 'A';
  bet: number = 1;

  topCards: Card[] = [
    { id: 'top-HEART', suit: 'HEART', isFlipped: false },
    { id: 'top-SPADE', suit: 'SPADE', isFlipped: false },
    { id: 'top-DIAMOND', suit: 'DIAMOND', isFlipped: false },
    { id: 'top-CLUB', suit: 'CLUB', isFlipped: false },
  ];

  phase: GamePhase = 'INITIAL';
  isShuffling: boolean = false;
  selectedTopCardIndex: number | null = null;
  backStyleId: string = 'emerald';

  stats = { wins: 0, played: 0, streak: 0, peak: 1000 };
  isMuted: boolean = false;
  rulesOpen: boolean = false;
  winNotification: { amount: number; isMatch: boolean } | null = null;
  lastWinnings: string = 'READY';

  cardBacks = CARD_BACKS;
  suits = SUITS;

  // Security Flags & State
  isDevToolsOpen: boolean = false;
  showDevToolsWarningModal: boolean = false;
  showInspectClosedModal: boolean = false;
  private devToolsCheckInterval: any = null;

  // Web Audio Context
  private audioCtx: AudioContext | null = null;

  constructor(
    private cdRef: ChangeDetectorRef,
    private ngZone: NgZone,
    private engine: GameEngineApiService,
    private betLimits: GameBetLimitsService,
  ) {}

  get betStep(): number {
    return this.betLimits.step(this.limits);
  }

  get sliderMax(): number {
    return Math.max(this.limits.minBet, Math.min(this.balance, this.limits.maxBet));
  }

  // Called by the wallet panel on load and after every deposit/redeem/refresh.
  onWalletBalance(balance: number): void {
    this.balance = balance;
    if (balance > 0 && this.phase === 'GAME_OVER') {
      this.phase = 'INITIAL';
      this.targetSuit = null;
    } else {
      this.checkGameOver();
    }
    this.cdRef.detectChanges();
  }

  ngOnInit(): void {
    this.runInitialLoader();
    this.customerId = localStorage.getItem('customerId') || '';
    this.betLimits.load('ACEWIN').then(l => {
      this.limits = l;
      this.betPresets = this.betLimits.presets([10, 50, 100, 250, 500], l);
      this.bet = this.betLimits.clamp(this.bet, l);
      this.cdRef.detectChanges();
    });

    const savedLastBet = localStorage.getItem('royal_match_last_bet');
    this.bet = savedLastBet ? parseInt(savedLastBet, 10) : 100;

    this.backStyleId = localStorage.getItem('royal_match_back_style') || 'emerald';

    const savedStats = localStorage.getItem('royal_match_stats');
    if (savedStats) {
      try { this.stats = JSON.parse(savedStats); } catch (e) {}
    }

    const savedMuted = localStorage.getItem('royal_match_muted');
    this.isMuted = savedMuted === 'true';

    this.lastWinnings = localStorage.getItem('royal_match_last_winnings') || 'READY';

    this.setRandomTurnRank();
  }

  // Inspect guard: none in this component - GameGuardService guards every game page from one place.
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
      this.cdRef.detectChanges();
    }, 50);
  }

  startGame(): void {
    this.playClick();
    this.isLoading = false;
    this.cdRef.detectChanges();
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

  // ==========================================
  // AUDIO SYNTHESIZER
  // ==========================================
  private initAudio(): void {
    try {
      if (!this.audioCtx) {
        this.audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      }
      if (this.audioCtx && this.audioCtx.state === 'suspended') {
        this.audioCtx.resume();
      }
    } catch (e) {
      console.warn('Web Audio API not supported', e);
    }
  }

  playClick(): void {
    if (this.isMuted) return;
    this.initAudio();
    if (!this.audioCtx || this.audioCtx.state === 'suspended') return;
    try {
      const osc = this.audioCtx.createOscillator();
      const gain = this.audioCtx.createGain();
      osc.connect(gain);
      gain.connect(this.audioCtx.destination);
      osc.type = 'sine';
      osc.frequency.setValueAtTime(600, this.audioCtx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(200, this.audioCtx.currentTime + 0.08);
      gain.gain.setValueAtTime(0.05, this.audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.audioCtx.currentTime + 0.08);
      osc.start();
      osc.stop(this.audioCtx.currentTime + 0.08);
      setTimeout(() => { osc.disconnect(); gain.disconnect(); }, 100);
    } catch (e) {}
  }

  playFlip(): void {
    if (this.isMuted) return;
    this.initAudio();
    if (!this.audioCtx || this.audioCtx.state === 'suspended') return;
    try {
      const osc = this.audioCtx.createOscillator();
      const gain = this.audioCtx.createGain();
      osc.connect(gain);
      gain.connect(this.audioCtx.destination);
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(180, this.audioCtx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(420, this.audioCtx.currentTime + 0.18);
      gain.gain.setValueAtTime(0.09, this.audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.audioCtx.currentTime + 0.18);
      osc.start();
      osc.stop(this.audioCtx.currentTime + 0.18);
      setTimeout(() => { osc.disconnect(); gain.disconnect(); }, 200);
    } catch (e) {}
  }

  playShuffle(duration = 1.2): void {
    if (this.isMuted) return;
    this.initAudio();
    if (!this.audioCtx || this.audioCtx.state === 'suspended') return;
    try {
      const now = this.audioCtx.currentTime;
      const steps = 14;
      for (let i = 0; i < steps; i++) {
        const time = now + (i * duration / steps);
        const osc = this.audioCtx.createOscillator();
        const gain = this.audioCtx.createGain();
        osc.connect(gain);
        gain.connect(this.audioCtx.destination);
        osc.type = 'sine';
        osc.frequency.setValueAtTime(220 + Math.random() * 120, time);
        osc.frequency.exponentialRampToValueAtTime(60, time + 0.05);
        gain.gain.setValueAtTime(0.05, time);
        gain.gain.exponentialRampToValueAtTime(0.001, time + 0.05);
        osc.start(time);
        osc.stop(time + 0.05);
        setTimeout(() => { osc.disconnect(); gain.disconnect(); }, (duration * 1000) + 100);
      }
    } catch (e) {}
  }

  playWin(): void {
    if (this.isMuted) return;
    this.initAudio();
    if (!this.audioCtx || this.audioCtx.state === 'suspended') return;
    try {
      const now = this.audioCtx.currentTime;
      const playTone = (freq: number, start: number, dur: number) => {
        if (!this.audioCtx) return;
        const osc = this.audioCtx.createOscillator();
        const gain = this.audioCtx.createGain();
        osc.connect(gain);
        gain.connect(this.audioCtx.destination);
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.06, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
        osc.start(start);
        osc.stop(start + dur);
        setTimeout(() => { osc.disconnect(); gain.disconnect(); }, (dur * 1000) + 500);
      };
      playTone(523.25, now, 0.12);
      playTone(659.25, now + 0.08, 0.12);
      playTone(783.99, now + 0.16, 0.12);
      playTone(1046.50, now + 0.24, 0.35);
    } catch (e) {}
  }

  playLose(): void {
    if (this.isMuted) return;
    this.initAudio();
    if (!this.audioCtx || this.audioCtx.state === 'suspended') return;
    try {
      const now = this.audioCtx.currentTime;
      const playTone = (freq: number, start: number, dur: number) => {
        if (!this.audioCtx) return;
        const osc = this.audioCtx.createOscillator();
        const gain = this.audioCtx.createGain();
        osc.connect(gain);
        gain.connect(this.audioCtx.destination);
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.06, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
        osc.start(start);
        osc.stop(start + dur);
        setTimeout(() => { osc.disconnect(); gain.disconnect(); }, (dur * 1000) + 500);
      };
      playTone(220.00, now, 0.15);
      playTone(207.65, now + 0.12, 0.15);
      playTone(196.00, now + 0.24, 0.35);
    } catch (e) {}
  }

  toggleMute(): void {
    this.isMuted = !this.isMuted;
    localStorage.setItem('royal_match_muted', this.isMuted ? 'true' : 'false');
    this.playClick();
  }

  // ==========================================
  // GAMEPLAY FLOW
  // ==========================================
  selectBottomCard(suit: CardSuit): void {
    if (this.isDevToolsOpen) return;
    if (this.phase === 'SHUFFLING' || this.phase === 'REVEALING' || this.phase === 'REVEALED') return;
    this.targetSuit = suit;
    this.playClick();
    if (this.phase === 'INITIAL') {
      this.phase = 'BETTING';
    }
  }

  handleBetPreset(amount: number): void {
    if (this.isDevToolsOpen) return;
    if (this.phase === 'SHUFFLING' || this.phase === 'REVEALING' || this.phase === 'REVEALED') return;
    this.playClick();
    this.bet = Math.min(this.balance, this.limits.maxBet, Math.max(this.limits.minBet, amount));
    this.saveBet();
  }

  handleAllIn(): void {
    if (this.isDevToolsOpen) return;
    if (this.phase === 'SHUFFLING' || this.phase === 'REVEALING' || this.phase === 'REVEALED') return;
    this.playClick();
    this.bet = Math.min(this.balance, this.limits.maxBet);
    this.saveBet();
  }

  shuffleArray<T>(array: T[]): T[] {
    const arr = [...array];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  startShuffle(): void {
    if (!this.targetSuit || this.phase === 'SHUFFLING' || this.phase === 'REVEALING' || this.phase === 'REVEALED') return;

    if (this.bet < this.limits.minBet || this.bet > this.limits.maxBet) {
      alert(`Bet must be between $${this.limits.minBet} and $${this.limits.maxBet}`);
      return;
    }
    if (this.bet > this.balance) {
      this.walletPanel?.openDeposit();
      return;
    }
    if (!this.customerId) {
      alert('Please log in again.');
      return;
    }

    const bet = this.bet;
    this.phase = 'SHUFFLING';
    this.isShuffling = true;
    this.balance -= bet;
    this.selectedTopCardIndex = null;
    this.winNotification = null;
    this.cdRef.detectChanges();

    // The server debits the bet and decides win/lose in this one call; the shuffle below only
    // animates toward a card that matches its verdict.
    this.engine.placeInstantBet(this.customerId, 'ACEWIN', bet).subscribe({
      next: r => {
        if (r?.responseCode === 200 && r.data) {
          this.serverResult = {
            isWin: !!r.data.isWin,
            winAmount: Number(r.data.winAmount) || 0,
            balance: Number(r.data.currentBalance)
          };
          this.runShuffleAnimation();
        } else {
          this.abortRound(bet, r?.errorMessage);
        }
      },
      error: () => this.abortRound(bet)
    });
  }

  private abortRound(bet: number, message?: string): void {
    this.balance += bet;
    this.phase = 'BETTING';
    this.isShuffling = false;
    this.serverResult = null;
    this.walletPanel?.refresh();
    this.cdRef.detectChanges();
    alert(message || 'Bet failed. Please try again.');
  }

  private runShuffleAnimation(): void {
    this.playShuffle(1.3);

    this.topCards = [
      { id: 'top-HEART', suit: 'HEART', isFlipped: false },
      { id: 'top-SPADE', suit: 'SPADE', isFlipped: false },
      { id: 'top-DIAMOND', suit: 'DIAMOND', isFlipped: false },
      { id: 'top-CLUB', suit: 'CLUB', isFlipped: false },
    ];

    let count = 0;
    const maxShuffles = 4;

    const runStep = () => {
      count++;
      this.topCards = this.shuffleArray(this.topCards);
      this.playClick();
      this.cdRef.detectChanges();

      if (count < maxShuffles) {
        setTimeout(runStep, 280);
      } else {
        this.isShuffling = false;
        this.phase = 'REVEALING';
        this.cdRef.detectChanges();

        setTimeout(() => {
          // Flip a card that agrees with the server's verdict: one showing the chosen suit on a
          // win, any other on a loss.
          const win = this.serverResult?.isWin ?? false;
          const candidates = this.topCards
            .map((_, i) => i)
            .filter(i => (this.topCards[i].suit === this.targetSuit) === win);
          const pick = candidates[Math.floor(Math.random() * candidates.length)];
          this.revealCard(pick);
        }, 400);
      }
    };

    setTimeout(runStep, 280);
  }

  revealCard(index: number): void {
    this.selectedTopCardIndex = index;
    this.playFlip();

    this.topCards = this.topCards.map(c => ({ ...c, isFlipped: true }));

    const res = this.serverResult;
    this.serverResult = null;
    const isMatch = !!res?.isWin;

    if (res && Number.isFinite(res.balance)) this.balance = res.balance;

    if (isMatch) {
      const winProfit = Math.max(0, (res?.winAmount ?? 0) - this.bet);

      this.stats = {
        wins: this.stats.wins + 1,
        played: this.stats.played + 1,
        streak: this.stats.streak + 1,
        peak: Math.max(this.stats.peak, this.balance)
      };

      this.playWin();
      this.vaultWin.celebrate(res?.winAmount ?? 0, this.bet);
      this.winNotification = { amount: winProfit, isMatch: true };
      this.lastWinnings = `+$${winProfit.toLocaleString()}`;
    } else {
      this.stats = {
        ...this.stats,
        played: this.stats.played + 1,
        streak: 0
      };

      this.playLose();
      this.winNotification = { amount: this.bet, isMatch: false };
      this.lastWinnings = `-$${this.bet.toLocaleString()}`;
    }

    this.saveBalance();
    this.saveStats();
    localStorage.setItem('royal_match_last_winnings', this.lastWinnings);

    this.phase = 'REVEALED';
    this.walletPanel?.refresh();
    this.cdRef.detectChanges();
  }

  handlePlayAgain(): void {
    if (this.isDevToolsOpen) return;
    this.playClick();
    this.topCards = this.topCards.map(c => ({ ...c, isFlipped: false }));
    this.selectedTopCardIndex = null;
    this.winNotification = null;
    this.isShuffling = false;
    this.phase = 'BETTING';
    this.setRandomTurnRank();
    this.cdRef.detectChanges();
  }

  handleRefill(): void {
    if (this.isDevToolsOpen) return;
    this.walletPanel?.openDeposit();
  }

  get potentialWinProfit(): number {
    return this.bet * 2;
  }

  setRandomTurnRank(): void {
    const ranks: ('A' | 'K' | 'Q')[] = ['A', 'K', 'Q'];
    this.turnRank = ranks[Math.floor(Math.random() * ranks.length)];
  }

  checkGameOver(): void {
    if (this.balance <= 0 && this.phase !== 'SHUFFLING' && this.phase !== 'REVEALING' && this.phase !== 'REVEALED') {
      this.phase = 'GAME_OVER';
    }
  }

  halveBet(): void {
    if (this.isDevToolsOpen) return;
    this.bet = this.betLimits.clamp(this.bet / 2, this.limits);
    this.saveBet();
  }

  doubleBet(): void {
    if (this.isDevToolsOpen) return;
    this.bet = this.betLimits.clamp(this.bet * 2, this.limits);
    this.saveBet();
  }

  // Typed amount: any value is accepted and snapped into the GameEngineConfig min/max
  onBetTyped(event: Event): void {
    if (this.isDevToolsOpen) return;
    const input = event.target as HTMLInputElement;
    this.bet = this.betLimits.clamp(parseFloat(input.value), this.limits);
    input.value = String(this.bet);
    this.saveBet();
  }

  onBetSliderChange(event: any): void {
    if (this.isDevToolsOpen) return;
    this.bet = Math.min(this.balance, this.limits.maxBet, Math.max(this.limits.minBet, parseFloat(event.target.value) || 0));
    this.saveBet();
  }

  saveBalance(): void {
    this.checkGameOver();
  }

  saveBet(): void {
    localStorage.setItem('royal_match_last_bet', this.bet.toString());
  }

  saveStats(): void {
    localStorage.setItem('royal_match_stats', JSON.stringify(this.stats));
  }
}