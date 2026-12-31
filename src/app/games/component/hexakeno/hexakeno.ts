import { Component, HostListener, OnInit, OnDestroy, ViewChild, computed, signal, inject } from '@angular/core';
import { Subject, takeUntil } from 'rxjs';
import { GameEngineApiService } from '../../../Services/game-engine-api.service';
import { GameWalletPanelComponent } from '../../shared/game-wallet-panel/game-wallet-panel.component';
import { GameBackButtonComponent } from '../../shared/game-back-button/game-back-button.component';
import { GameBetLimitsService } from '../../../Services/game-bet-limits.service';
import { GameToastService } from '../../../Services/game-toast.service';
import { GameLoadingScreenComponent } from '../../shared/game-loading-screen/game-loading-screen.component';
import { VaultWinService } from '../../../Services/vault-win.service';

const GAME_CODE = 'HEXAKENO';

type CellState = 'idle' | 'picked' | 'drawn' | 'hit';

interface Cell {
  n: number;
  left: number;
  top: number;
}

interface Letter {
  ch: string;
  left: number;
  top: number;
}

const COLS = 10;
const ROWS = 8;
const MAX_SPOTS = 10;
const DRAW_COUNT = 20;
const BETS = [1, 2, 5, 10, 25, 50, 100];
const START_BALANCE = 1000;
const BALANCE_KEY = 'hexa-keno-balance';

// hex geometry (flat top): columns overlap by a quarter, odd columns sit half a cell lower
const BOARD_W = (COLS - 1) * 0.75 + 1;
const BOARD_H = ROWS + 0.5;

// spots -> { hits: multiplier }
// every row is balanced to return ~65% of the stake over the long run (35% to the table)
const PAYTABLE: Record<number, Record<number, number>> = {
  1: { 1: 2.6 },
  2: { 2: 10.8 },
  3: { 2: 1, 3: 36.8 },
  4: { 2: 1, 3: 3, 4: 100 },
  5: { 3: 1, 4: 12, 5: 650 },
  6: { 3: 1, 4: 4.5, 5: 50, 6: 1800 },
  7: { 3: 1, 4: 2, 5: 12, 6: 110, 7: 7500 },
  8: { 4: 2, 5: 8, 6: 60, 7: 700, 8: 19000 },
  9: { 4: 1, 5: 4, 6: 30, 7: 220, 8: 2000, 9: 50000 },
  10: { 5: 2, 6: 20, 7: 100, 8: 900, 9: 5000, 10: 30000 },
};

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

function cents(v: number) {
  return Math.round(v * 100) / 100;
}

function colCenter(c: number) {
  return ((c * 0.75 + 0.5) / BOARD_W) * 100;
}

function buildCells(): Cell[] {
  const cells: Cell[] = [];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const drop = c % 2 === 0 ? 0.5 : 0;
      cells.push({
        n: r * COLS + c + 1,
        left: ((c * 0.75) / BOARD_W) * 100,
        top: ((r + drop) / BOARD_H) * 100,
      });
    }
  }
  return cells;
}

function randomInt(max: number) {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    return crypto.getRandomValues(new Uint32Array(1))[0] % max;
  }
  return Math.floor(Math.random() * max);
}

function pickRandom(count: number, from: number[]) {
  const pool = [...from];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, count);
}

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

function loadBalance() {
  const saved = Number(read(BALANCE_KEY, START_BALANCE));
  return Number.isFinite(saved) && saved >= 0 ? saved : START_BALANCE;
}

@Component({
  selector: 'app-hexakeno',
  standalone: true,
  imports: [GameWalletPanelComponent, GameBackButtonComponent, GameLoadingScreenComponent],
  templateUrl: './hexakeno.html',
  styleUrl: './hexakeno.css',
})
export class HexakenoComponent implements OnInit, OnDestroy {
  private vaultWin = inject(VaultWinService);
  @ViewChild('walletPanel') walletPanel!: GameWalletPanelComponent;
  isLoading = signal(true);
  private readonly destroy$ = new Subject<void>();
  private toastr = inject(GameToastService).forGame('hexakeno');
  private engine = inject(GameEngineApiService);
  private betLimits = inject(GameBetLimitsService);
  customerId = '';

  readonly cells = buildCells();
  readonly allNumbers = this.cells.map((c) => c.n);
  readonly sideLetters = 'HEXAKENO'.split('');
  readonly boardLetters: Letter[] = [
    ...'HEXA'.split('').map((ch, i) => ({ ch, left: colCenter(2 + i * 2), top: (0.25 / BOARD_H) * 100 })),
    ...'KENO'.split('').map((ch, i) => ({ ch, left: colCenter(1 + i * 2), top: ((ROWS + 0.25) / BOARD_H) * 100 })),
  ];
  readonly ballSlots = Array.from({ length: DRAW_COUNT }, (_, i) => i);
  readonly maxSpots = MAX_SPOTS;
  readonly topBet = BETS.length - 1;
  minBet = BETS[0];
  maxBet = BETS[BETS.length - 1];

  balance = signal(0);
  picks = signal<Set<number>>(new Set());
  drawn = signal<number[]>([]);
  drawing = signal(false);
  roundDone = signal(false);
  lastWin = signal(0);
  showInfo = signal(false);
  message = signal('Pick 1 to 10 numbers, then press PLAY');

  bet = signal<number>(BETS[0]);
  spots = computed(() => this.picks().size);
  hits = computed(() => {
    const picks = this.picks();
    return this.drawn().filter((n) => picks.has(n)).length;
  });
  states = computed(() => {
    const picks = this.picks();
    const drawn = new Set(this.drawn());
    const map: Record<number, CellState> = {};
    for (const n of this.allNumbers) {
      const p = picks.has(n);
      const d = drawn.has(n);
      map[n] = p && d ? 'hit' : d ? 'drawn' : p ? 'picked' : 'idle';
    }
    return map;
  });
  payRows = computed(() => {
    const table = PAYTABLE[this.spots()] ?? {};
    return Object.entries(table)
      .map(([hits, mult]) => ({ hits: +hits, mult, pay: cents(mult * this.bet()) }))
      .sort((a, b) => b.hits - a.hits);
  });
  canPlay = computed(() => !this.drawing() && this.spots() > 0 && this.balance() >= this.bet());
  broke = computed(() => !this.drawing() && this.balance() < BETS[0]);

  private timer?: ReturnType<typeof setTimeout>;

  ngOnInit() {
    this.customerId = localStorage.getItem('customerId') || '';
    this.betLimits.load(GAME_CODE).then((l) => {
      this.minBet = l.minBet;
      this.maxBet = l.maxBet;
      this.bet.set(this.clampBet(this.bet()));
    });
  }

  private clampBet(amount: number): number {
    if (!Number.isFinite(amount)) return this.minBet;
    return Math.min(this.maxBet, Math.max(this.minBet, amount));
  }

  setBet(amount: number) {
    if (this.drawing()) return;
    this.bet.set(this.clampBet(amount));
  }

  ngOnDestroy() {
    clearTimeout(this.timer);
    this.destroy$.next();
    this.destroy$.complete();
  }

  @HostListener('document:keydown', ['$event'])
  onKey(e: KeyboardEvent) {
    if (e.key === 'Escape' && this.showInfo()) {
      this.showInfo.set(false);
      return;
    }
    if (e.key === 'Enter' && !this.showInfo() && this.canPlay()) {
      e.preventDefault();
      this.play();
    }
  }

  money(v: number) {
    return usd.format(v);
  }

  shortMoney(v: number) {
    if (v >= 1_000_000) return `$${+(v / 1_000_000).toFixed(1)}M`;
    if (v >= 1000) return `$${+(v / 1000).toFixed(1)}K`;
    return Number.isInteger(v) ? `$${v}` : this.money(v);
  }

  openInfo() {
    this.showInfo.set(true);
  }

  closeInfo() {
    this.showInfo.set(false);
  }

  toggle(n: number) {
    if (this.drawing()) return;
    this.resetRound();

    const next = new Set(this.picks());
    if (next.has(n)) {
      next.delete(n);
    } else if (next.size >= MAX_SPOTS) {
      this.message.set(`You can pick up to ${MAX_SPOTS} numbers`);
      return;
    } else {
      next.add(n);
    }
    this.picks.set(next);
    this.updatePickMessage();
  }

  clear() {
    if (this.drawing()) return;
    this.resetRound();
    this.picks.set(new Set());
    this.updatePickMessage();
  }

  quickPick() {
    if (this.drawing()) return;
    this.resetRound();
    const count = this.spots() || 5;
    this.picks.set(new Set(pickRandom(count, this.allNumbers)));
    this.updatePickMessage();
  }

  changeBet(step: number) {
    if (this.drawing()) return;
    const closest = BETS.reduce((best, _, i) =>
      Math.abs(BETS[i] - this.bet()) < Math.abs(BETS[best] - this.bet()) ? i : best, 0);
    const i = Math.min(BETS.length - 1, Math.max(0, closest + step));
    this.bet.set(this.clampBet(BETS[i]));
  }

  // The server (HexaKenoServices.Play) runs the real draw - a genuine hypergeometric sample of
  // 20 of 80 numbers against however many spots were picked - and decides the real hit count and
  // payout before any ball animation starts. This builds a 20-ball draw that's consistent with
  // that hit count (hits numbers from the player's own picks, the rest from the unpicked pool,
  // shuffled) so the existing ball-by-ball reveal animation still works, but the actual money
  // awarded always comes from pendingPayout/pendingBalance below, never recomputed locally.
  private pendingPayout = 0;
  private pendingBalance = 0;

  play() {
    if (!this.canPlay()) return;

    const stake = this.bet();
    const spots = this.spots();
    this.resetRound();
    this.drawing.set(true);
    this.message.set(`Bet ${this.money(stake)} placed. Drawing...`);

    this.engine.playHexaKeno(this.customerId, stake, spots)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (response) => {
          if (response.responseCode !== 200) {
            this.drawing.set(false);
            this.toastr.error(response.errorMessage || 'Play failed');
            return;
          }
          const data = response.data;
          this.pendingPayout = data.payoutAmount ?? 0;
          this.pendingBalance = data.currentBalance ?? this.balance();
          this.runDrawAnimation(data.hits ?? 0, stake);
        },
        error: () => {
          this.drawing.set(false);
          this.toastr.error('Play failed. Please try again.');
        },
      });
  }

  private runDrawAnimation(hits: number, stake: number) {
    const picks = [...this.picks()];
    const nonPicks = this.allNumbers.filter((n) => !this.picks().has(n));
    const hitBalls = pickRandom(hits, picks);
    const missBalls = pickRandom(DRAW_COUNT - hits, nonPicks);
    const result = pickRandom(DRAW_COUNT, [...hitBalls, ...missBalls]);

    let i = 0;
    const next = () => {
      this.drawn.update((d) => [...d, result[i]]);
      i++;
      if (i < result.length) {
        this.timer = setTimeout(next, 150);
      } else {
        this.timer = setTimeout(() => this.finish(stake), 250);
      }
    };
    this.timer = setTimeout(next, 200);
  }

  private finish(stake: number) {
    const spots = this.spots();
    const hits = this.hits();
    const win = cents(this.pendingPayout);

    this.drawing.set(false);
    this.roundDone.set(true);
    this.lastWin.set(win);
    this.balance.set(this.pendingBalance);
    this.walletPanel?.refresh();

    this.vaultWin.celebrate(win, stake);
    if (win > 0) {
      this.message.set(`${hits} of ${spots} hit - you win ${this.money(win)}!`);
    } else {
      this.message.set(`${hits} of ${spots} hit. You lost ${this.money(stake)}.`);
    }
  }

  private resetRound() {
    if (!this.roundDone()) return;
    this.drawn.set([]);
    this.lastWin.set(0);
    this.roundDone.set(false);
  }

  private updatePickMessage() {
    const s = this.spots();
    if (s === 0) this.message.set('Pick 1 to 10 numbers, then press PLAY');
    else if (s === MAX_SPOTS) this.message.set('10 spots picked. Press PLAY');
    else this.message.set(`${s} spot${s > 1 ? 's' : ''} picked`);
  }

  private setBalance(value: number) {
    const v = cents(value);
    this.balance.set(v);
    write(BALANCE_KEY, v);
  }
}
