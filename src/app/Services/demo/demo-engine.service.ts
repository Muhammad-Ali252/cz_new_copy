import { Injectable, inject } from '@angular/core';
import { Observable, Subject, delay, of } from 'rxjs';
import { GAME_EP } from '../game-endpoints';
import {
  DEMO_MAX_BET,
  DEMO_MIN_BET,
  DEMO_RTP,
  DEMO_SURVIVAL_BONUS,
  DemoModeService,
} from './demo-mode.service';

// Answers the game APIs on the device while a Play Demo session is running (see DemoModeService).
// Each handler mirrors the matching server-side game (InstantGameServices, GameRoundServices,
// BACCHRATServices, AviatorRound*) closely enough that the games behave exactly as they do live -
// same request shapes in, same response shapes out - only the odds come from the DEMO_* constants
// and the money is the demo balance. Nothing here talks to the network.

const GAME_ROUTES: ReadonlySet<string> = new Set<string>(Object.values(GAME_EP));

// ---- Instant catalog (mirror of InstantGameCatalog.cs) ------------------------------------------
interface Outcome { key: string; mult: number; weight: number; }
const o = (key: string, mult: number, weight = 1): Outcome => ({ key, mult, weight });
const INSTANT: Record<string, Record<string, Outcome[]>> = {
  SLOT777: { DEFAULT: [o('lemon', 2, 30), o('cherry', 3, 25), o('bell', 4, 18), o('star', 5, 12), o('crown', 6, 8), o('diamond', 7, 4), o('seven', 10, 2), o('jackpot', 50, 1)] },
  CASHBULL: { DEFAULT: [o('10', 1, 420), o('J', 2, 250), o('Q', 3, 130), o('K', 4, 70), o('A', 5, 40), o('buffalo', 10, 25), o('anybar', 15, 30), o('bar1', 50, 15), o('bar2', 75, 10), o('bar3', 100, 6), o('coin', 250, 2), o('bags', 250, 2)] },
  JOKER777: { DEFAULT: [o('anybar', 5, 80), o('bar1', 8.33, 12), o('bar2', 16.67, 5), o('7bar', 33.33, 2), o('wild', 55.56, 1)] },
  CARDBRAG3: { DEFAULT: [o('PAIR', 2, 45), o('FLUSH', 3, 27), o('SEQUENCE', 5, 15), o('PURE_SEQUENCE', 7, 9), o('TRAIL', 10, 4)] },
  ACEWIN: { DEFAULT: [o('MATCH', 3)] },
  SUMDICE: {
    numbers: [o('WIN', 2)], high_rollers: [o('WIN', 6)], low_rollers: [o('WIN', 6)],
    both_even: [o('WIN', 3)], both_odd: [o('WIN', 3)],
  },
  // Reel/payline slots - mirror of InstantGameCatalog.cs's new entries.
  DARKCASTLE: { DEFAULT: [o('small', 2, 35), o('medium', 3, 24), o('nice', 5, 15), o('great', 10, 10), o('big', 20, 6), o('huge', 40, 3), o('epic', 100, 1)] },
  LUCKYDUCK: { DEFAULT: [o('small', 2, 30), o('medium', 4, 20), o('nice', 8, 12), o('great', 15, 6), o('big', 40, 2), o('mega', 100, 1)] },
  LUXURYSLOTS: { DEFAULT: [o('small', 2, 28), o('medium', 5, 18), o('nice', 10, 10), o('great', 20, 5), o('big', 50, 2), o('mega', 120, 1)] },
  SHININGDIAMOND: { DEFAULT: [o('small', 2, 32), o('medium', 4, 20), o('nice', 8, 12), o('great', 18, 6), o('big', 45, 2), o('mega', 90, 1)] },
  LUXURYFEAST: { DEFAULT: [o('small', 2, 30), o('medium', 4, 20), o('nice', 7, 12), o('great', 15, 6), o('big', 35, 2), o('mega', 80, 1)] },
  // Over/under dice - mirror of InstantGameCatalog.cs's ROCKETDICE fair-odds table.
  ROCKETDICE: {
    UNDER_3: [o('WIN', 36)], UNDER_4: [o('WIN', 12)], UNDER_5: [o('WIN', 6)], UNDER_6: [o('WIN', 3.6)],
    UNDER_7: [o('WIN', 2.4)], UNDER_8: [o('WIN', 1.7143)], UNDER_9: [o('WIN', 1.3846)], UNDER_10: [o('WIN', 1.2)], UNDER_11: [o('WIN', 1.0909)],
    OVER_3: [o('WIN', 1.0909)], OVER_4: [o('WIN', 1.2)], OVER_5: [o('WIN', 1.3846)], OVER_6: [o('WIN', 1.7143)],
    OVER_7: [o('WIN', 2.4)], OVER_8: [o('WIN', 3.6)], OVER_9: [o('WIN', 6)], OVER_10: [o('WIN', 12)], OVER_11: [o('WIN', 36)],
    RISK: [o('WIN', 2)],
  },
};

// ---- Round games (mirror of GameRoundServices.cs) -------------------------------------------------
const MINES_TILES = 25;
const STACK_LEVELS = 15, STACK_SURVIVAL = 90;
const SPACE_LEVELS = 100, SPACE_SURVIVAL = 85; // no fixed "max altitude" - matches the real backend
const PRISMDASH_LEVELS = 20, PRISMDASH_SURVIVAL = 66; // mirror of GameRoundServices.cs's PrismDash constants
const SHOOTER_BULLETS = 6, SHOOTER_PERFECT_BONUS = 1.5;
const SHOOTER_MULT = [0, 0.002, 0.005, 0.007, 0.02, 0.2, 0.5, 0.7];

type RoundKind = 'grid' | 'seq' | 'shooter';
interface DemoRound {
  id: number; gameCode: string; bet: number; kind: RoundKind;
  status: 'Active' | 'Busted' | 'CashedOut';
  totalTiles: number; mineCount: number; positions: number[]; revealed: number[];
  multiplier: number; survival: number;
}

// ---- Aviator house round (mirror of AviatorRoundEngine.cs) ----------------------------------------
const AV_BETTING_SECONDS = 7, AV_REVEAL_SECONDS = 3, AV_GROWTH = 0.08;
interface AvBet { id: number; bet: number; active: boolean; houseId: number; cashedAt: number | null; payout: number; placed: number; }

const r2 = (n: number) => Math.round(n * 100) / 100;
const r4 = (n: number) => Math.round(n * 10000) / 10000;
const rnd = (n: number) => Math.floor(Math.random() * n);
const shuffle = <T>(a: T[]): T[] => a.map((v) => [Math.random(), v] as const).sort((x, y) => x[0] - y[0]).map((x) => x[1]);

@Injectable({ providedIn: 'root' })
export class DemoEngineService {
  private demo = inject(DemoModeService);

  /** Aviator's live-round pushes (the real game gets these over the WebSocket). */
  readonly aviatorEvents = new Subject<any>();

  private rounds = new Map<number, DemoRound>();
  private nextRoundId = 1;

  /** True when this call is a game API call that must be answered locally. */
  intercepts(route: string): boolean {
    if (!this.demo.isActive()) return false;
    const path = route.split('?')[0];
    return path.startsWith('GameEngine/') || GAME_ROUTES.has(path);
  }

  handle(method: 'GET' | 'POST', route: string, payload: any): Observable<any> {
    let result: any;
    try {
      result = this.route(method, route, payload);
    } catch (e) {
      result = this.fail('Demo could not complete that action.');
    }
    return of(result).pipe(delay(180)); // a short pause so it feels like a normal request
  }

  // ==============================================================================================
  // routing
  // ==============================================================================================
  private route(method: string, route: string, p: any): any {
    const path = route.split('?')[0];
    const q = new URLSearchParams(route.split('?')[1] || '');

    if (path === 'GameEngine/GetGameWalletBalance') return this.ok({ balance: this.demo.balance() });
    if (path === 'GameEngine/GetPlayableInfo') return this.ok(this.playable(q.get('gameCode') || this.demo.gameCode() || ''));
    if (path === 'GameEngine/GetAllPlayableInfo') return this.ok([this.playable(this.demo.gameCode() || '')]);
    if (path === 'GameEngine/GetRedeemLimitInfo') {
      return this.ok({ currentBalance: this.demo.balance(), bonusFundedBalance: 0, redeemMultiplier: 1, maxRealRedeemAmount: 0 });
    }
    if (path === 'GameEngine/GetGameWalletHistory') return this.ok([]);
    if (path.startsWith('GameEngine/')) return this.fail('Deposits and redeems are not available in demo mode.');

    switch (path) {
      case GAME_EP.instantBet: return this.instantBet(p);
      case GAME_EP.startRound: return this.startRound(p);
      case GAME_EP.revealTile: return this.revealTile(p);
      case GAME_EP.cashOutRound: return this.cashOutRound(p);
      case GAME_EP.settleRound: return this.settleRound(p);
      case GAME_EP.aviatorRound: return this.aviatorCurrent();
      case GAME_EP.aviatorBet: return this.aviatorBet(p);
      case GAME_EP.aviatorCashOut: return this.aviatorCashOut(p);
      case GAME_EP.aviatorHistory: return this.aviatorHistory();
      case GAME_EP.double: return this.double(p);
      case GAME_EP.coin: return this.coin(p);
      case GAME_EP.slots: return this.slots(p);
      case GAME_EP.keno: return this.keno(p);
      case GAME_EP.plinko: return this.plinko(p);
      case GAME_EP.roulette: return this.roulette(p);
      case GAME_EP.baccarat: return this.baccarat(p);
      case GAME_EP.treasurePick: return this.treasurePick(p);
      case GAME_EP.europeanRouletteSpin: return this.europeanRoulette(p);
      case GAME_EP.sugarPlinkoDrop: return this.sugarPlinko(p);
      case GAME_EP.hexaKenoPlay: return this.hexaKeno(p);
    }
    return this.fail('This action is not available in demo mode.');
  }

  // ==============================================================================================
  // helpers
  // ==============================================================================================
  private ok(data: any, message = ''): any {
    return { responseCode: 200, responseMessage: message, errorMessage: '', data };
  }

  private fail(message: string): any {
    return { responseCode: 400, responseMessage: '', errorMessage: message, data: null };
  }

  private playable(gameCode: string): any {
    return {
      gameCode, gameName: gameCode, minBet: DEMO_MIN_BET, maxBet: DEMO_MAX_BET,
      isActive: true, isUnderMaintenance: false, bonusPercentage: 0,
    };
  }

  /** Takes the bet out of the demo balance, or returns an error response when it can't. */
  private debit(amount: number): any | null {
    if (!(amount > 0)) return this.fail('Bet amount must be greater than zero.');
    if (amount < DEMO_MIN_BET) return this.fail(`Minimum bet for this game is ${DEMO_MIN_BET}.`);
    if (amount > DEMO_MAX_BET) return this.fail(`Maximum bet for this game is ${DEMO_MAX_BET}.`);
    if (amount > this.demo.balance() + 1e-9) return this.fail('Insufficient balance.');
    this.demo.adjust(-amount);
    return null;
  }

  private credit(amount: number): number {
    return amount > 0 ? this.demo.adjust(amount) : this.demo.balance();
  }

  // ==============================================================================================
  // instant catalog games
  // ==============================================================================================
  private instantBet(p: any): any {
    const gameCode = String(p?.gameCode || '').toUpperCase();
    const byType = INSTANT[gameCode];
    if (!byType) return this.fail(`${gameCode} is not an instant game.`);
    const outcomes = byType['DEFAULT'] ?? byType[String(p?.betType ?? '')];
    if (!outcomes) return this.fail(`Unknown bet type '${p?.betType}' for ${gameCode}.`);

    const bet = r2(Number(p?.betAmount));
    const err = this.debit(bet);
    if (err) return err;

    const totalWeight = outcomes.reduce((s, x) => s + x.weight, 0);
    const avgMult = outcomes.reduce((s, x) => s + x.mult * x.weight, 0) / totalWeight;
    const hitChance = Math.min(1, DEMO_RTP / 100 / avgMult);

    let hit: Outcome | null = null;
    let win = 0;
    if (Math.random() < hitChance) {
      let pick = Math.random() * totalWeight;
      for (const x of outcomes) { pick -= x.weight; if (pick < 0) { hit = x; break; } }
      hit ??= outcomes[outcomes.length - 1];
      win = r2(bet * hit.mult);
    }
    const balance = this.credit(win);
    return this.ok({
      gameCode, betType: p?.betType ?? null, betAmount: bet, isWin: win > 0,
      outcomeKey: hit?.key ?? null, multiplier: hit?.mult ?? 0, winAmount: win, currentBalance: balance,
    }, win > 0 ? `You won ${win}!` : 'Better luck next time');
  }

  // ==============================================================================================
  // win / lose games (BACCHRATServices.cs)
  // ==============================================================================================
  /** Win chance that returns ~DEMO_RTP% over time for a bet that pays `mult` x the stake when it wins. */
  private chance(mult: number): number {
    return mult > 0 ? Math.min(0.95, DEMO_RTP / 100 / mult) : 0;
  }

  private double(p: any): any {
    const color = String(p?.selectedColor || '').toLowerCase();
    if (!['red', 'green', 'gray'].includes(color)) return this.fail('Invalid color selection.');
    const bet = r2(Number(p?.betAmount));
    const err = this.debit(bet);
    if (err) return err;

    const red = [0, 2, 4, 6, 9, 11, 13], gray = [1, 3, 5, 8, 10, 12, 14], green = [7];
    const [winPool, losePool, mult] =
      color === 'green' ? [green, [...red, ...gray], 14]
      : color === 'gray' ? [gray, [...red, ...green], 2]
      : [red, [...gray, ...green], 2];

    if (Math.random() < this.chance(mult)) {
      const win = r2(bet * mult);
      const balance = this.credit(win);
      return this.ok({ resultIndex: winPool[rnd(winPool.length)], winAmount: win, multiplier: mult, isWin: true, currentBalance: balance }, `Congratulations! You won ${win}`);
    }
    return this.ok({ resultIndex: losePool[rnd(losePool.length)], winAmount: 0, multiplier: mult, isWin: false, currentBalance: this.demo.balance() }, 'Better luck next time');
  }

  private coin(p: any): any {
    const choice = String(p?.selectedSide || '').toLowerCase();
    if (!['heads', 'tails'].includes(choice)) return this.fail('Invalid selection. Choose Head or Tail.');
    const bet = r2(Number(p?.betAmount));
    const err = this.debit(bet);
    if (err) return err;

    if (Math.random() < this.chance(2)) {
      const win = r2(bet * 2);
      const balance = this.credit(win);
      return this.ok({ result: choice, isWin: true, winAmount: win, multiplier: 2, currentBalance: balance }, `You won ${win}!`);
    }
    return this.ok({ result: choice === 'heads' ? 'tails' : 'heads', isWin: false, winAmount: 0, multiplier: 2, currentBalance: this.demo.balance() }, 'Better luck next time');
  }

  private slots(p: any): any {
    const ICONS = ['coin', 'diamond', 'money_bag', 'gold_medal', 'crown', 'orange_diamond', 'trophy', 'lozenge', 'sparkle'];
    const bet = r2(Number(p?.betAmount));
    const err = this.debit(bet);
    if (err) return err;

    let matchCount = 0;
    // wins pay 2x (80% of wins) or 3x (20%): 2.2x on average
    if (Math.random() < this.chance(2.2)) matchCount = Math.random() < 0.8 ? 1 : 3;

    let idx: number[];
    if (matchCount === 3) {
      const i = rnd(ICONS.length); idx = [i, i, i];
    } else if (matchCount === 1) {
      const m = rnd(ICONS.length); let d = rnd(ICONS.length);
      while (d === m) d = rnd(ICONS.length);
      idx = shuffle([m, m, d]);
    } else {
      idx = shuffle(ICONS.map((_, i) => i)).slice(0, 3);
    }
    const reward = r2(bet * (matchCount === 1 ? 2 : matchCount === 3 ? 3 : 0));
    const balance = this.credit(reward);
    return this.ok({ slotIcons: idx.map((i) => ICONS[i]), slotIndexes: idx, matchCount, reward, isWinner: reward > 0, currentBalance: balance });
  }

  private keno(p: any): any {
    const bet = r2(Number(p?.betAmount));
    const err = this.debit(bet);
    if (err) return err;

    let target = 0;
    if (Math.random() < this.chance(3)) target = 1 + rnd(3); // 1..3 matches, paying 2x/3x/4x: 3x on average
    const player: number[] = (p?.playerNumbers ?? []).map((x: any) => Number(x));
    const safe = Array.from({ length: 80 }, (_, i) => i + 1).filter((n) => !player.includes(n));
    const hits = shuffle(player).slice(0, Math.min(target, player.length));
    const misses = shuffle(safe).slice(0, 20 - hits.length);
    const draw = shuffle([...hits, ...misses]);
    const reward = r2(bet * (hits.length > 0 ? hits.length + 1 : 0));
    const balance = this.credit(reward);
    return this.ok({
      customerId: p?.customerId, winningNumbers: draw, matches: hits, matchCount: hits.length,
      betAmount: bet, rewardAmount: reward, isWinner: hits.length > 0, currentBalance: balance,
    }, 'Success');
  }

  private plinko(p: any): any {
    const bet = r2(Number(p?.betAmount));
    const start = Number(p?.startSlotIndex);
    if (!(start >= 0 && start <= 5)) return this.fail('Start slot index must be between 0 and 5.');
    const err = this.debit(bet);
    if (err) return err;

    const mults = [3, 2, 0, 5, 0, 7];
    const rows = 6;
    let cur = start;
    const isWin = Math.random() < this.chance(2.6); // wins land on the 2x (40%) or 3x (60%) slots
    const closest = (slots: number[]) => slots.sort((a, b) => Math.abs(a - cur) - Math.abs(b - cur))[0];
    let target: number;
    if (isWin) {
      const chosen = Math.floor(Math.random() * 100) + 1 <= 40 ? 2 : 3;
      target = closest(mults.map((m, i) => (m === chosen ? i : -1)).filter((i) => i >= 0));
    } else {
      target = closest(mults.map((m, i) => (m === 0 ? i : -1)).filter((i) => i >= 0));
    }
    const path: number[] = [];
    for (let i = 0; i < rows; i++) {
      let move = cur < target ? 1 : cur > target ? -1 : (Math.random() < 0.5 ? -1 : 1);
      if (cur + move < 0) move = 1;
      if (cur + move >= mults.length) move = -1;
      path.push(move);
      cur += move;
    }
    if (!isWin && mults[cur] !== 0) {
      const zero = mults.map((m, i) => (m === 0 ? i : -1)).filter((i) => i >= 0);
      cur = zero[rnd(zero.length)];
    }
    const win = r2(bet * mults[cur]);
    const balance = this.credit(win);
    return this.ok({ path, finalSlot: cur, multiplier: mults[cur], winAmount: win, currentBalance: balance }, 'Plinko result generated successfully');
  }

  private treasurePick(p: any): any {
    const bet = r2(Number(p?.betAmount));
    const err = this.debit(bet);
    if (err) return err;
    const table = [1.2, 1.5, 2, 3, 5, 9];
    let reward = 0, mult = 0;
    if (Math.random() < this.chance(table.reduce((a, b) => a + b, 0) / table.length)) {
      mult = table[rnd(table.length)];
      reward = r2(bet * mult);
    }
    const balance = this.credit(reward);
    return this.ok({ chestId: p?.chestId, betAmount: bet, rewardAmount: reward, multiplier: mult, isWinner: reward > 0, currentBalance: balance },
      reward > 0 ? `You won ${reward}!` : 'Better luck next time');
  }

  // ---- Baccarat ------------------------------------------------------------------------------
  private baccarat(p: any): any {
    const bets: { betType: string; betAmount: number }[] = p?.bets ?? [];
    if (!bets.length) return this.fail('No bets provided.');
    const total = r2(bets.reduce((s, b) => s + Number(b.betAmount), 0));
    const err = this.debit(total);
    if (err) return err;

    const payoutFor = (outcome: string, list: typeof bets) => {
      let t = 0;
      for (const b of list) {
        if (b.betType.toLowerCase() === outcome.toLowerCase()) {
          t += Number(b.betAmount) * (outcome === 'Player' ? 2 : outcome === 'Banker' ? 1.95 : 3);
        }
      }
      return t;
    };
    const outcomes = ['Player', 'Banker', 'Tie'];
    const bestPayout = Math.max(...outcomes.map((oc) => payoutFor(oc, bets)));
    const userWins = Math.random() < this.chance(total > 0 ? bestPayout / total : 0);
    const winner = userWins
      ? [...outcomes].sort((a, b) => payoutFor(b, bets) - payoutFor(a, bets))[0]
      : shuffle(outcomes).sort((a, b) => payoutFor(a, bets) - payoutFor(b, bets))[0];

    const draw3 = () => { const c: number[] = []; while (c.length < 3) { const n = 1 + rnd(13); if (!c.includes(n)) c.push(n); } return c; };
    const score = (c: number[]) => c.map((x) => (x >= 10 ? 0 : x)).reduce((s, x) => s + x, 0) % 10;
    let pc: number[], bc: number[], pt: number, bt: number;
    do {
      pc = draw3(); bc = draw3(); pt = score(pc); bt = score(bc);
    } while (!((winner === 'Player' && pt > bt) || (winner === 'Banker' && bt > pt) || (winner === 'Tie' && pt === bt)));

    let totalWin = 0;
    const results = bets.map((b) => {
      const payout = r2(payoutFor(winner, [b]));
      totalWin += payout;
      return { betType: b.betType, betAmount: b.betAmount, result: payout > Number(b.betAmount) ? 'Win' : 'Lose', payout };
    });
    totalWin = r2(totalWin);
    const balance = this.credit(totalWin);
    return this.ok({
      playerCards: pc, playerTotal: pt, bankerCards: bc, bankerTotal: bt, winner,
      bets: results, totalBet: total, totalWin, finalBalance: balance,
    });
  }

  // ---- Roulette ------------------------------------------------------------------------------
  private roulette(p: any): any {
    const bets: { betAmount: number; numbers: number }[] = Array.isArray(p) ? p : [];
    if (!bets.length) return this.fail('No bets provided.');
    const total = r2(bets.reduce((s, b) => s + Number(b.betAmount), 0));
    const err = this.debit(total);
    if (err) return err;

    const chosen = [...new Set(bets.map((b) => Number(b.numbers)).filter((n) => n >= 1 && n <= 35))];
    const all = Array.from({ length: 35 }, (_, i) => i + 1);
    const payMult = this.roulettePayout(chosen);
    let isWin = chosen.length > 0 && Math.random() < this.chance(payMult);
    if (chosen.length === 35) isWin = true;

    let winningNumber: number;
    let winning = 0;
    if (isWin) {
      winningNumber = chosen[rnd(chosen.length)];
      winning = r2(total * payMult);
    } else {
      const losing = all.filter((n) => !chosen.includes(n));
      winningNumber = losing[rnd(losing.length)];
    }
    if (winning <= 0) isWin = false;
    const balance = this.credit(winning);
    return this.ok({ winningNumber, winningAmount: winning, currentBalance: balance, isWin },
      isWin ? `congratulations you won ${winning}` : 'Better luck Next Time ');
  }

  private roulettePayout(numbersIn: number[]): number {
    const n = [...new Set(numbersIn)].sort((a, b) => a - b);
    if (!n.length) return 0;
    const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
    const BLACK = new Set([2, 4, 6, 8, 10, 11, 13, 15, 17, 20, 22, 24, 26, 28, 29, 31, 33, 35]);
    const row = (x: number) => Math.floor((x - 1) / 3);
    if (n.length === 1) return 35;
    if (n.length === 2) {
      const d = Math.abs(n[0] - n[1]);
      if ((d === 1 && row(n[0]) === row(n[1])) || d === 3) return 17;
    }
    if (n.length === 3 && n[2] - n[0] === 2 && row(n[0]) === row(n[1]) && row(n[0]) === row(n[2])) return 11;
    if (n.length === 4 && n[1] - n[0] === 1 && n[2] - n[0] === 3 && n[3] - n[2] === 1 && row(n[0]) === row(n[1]) && row(n[2]) === row(n[3])) return 8;
    if (n.length === 6) {
      const a = n.slice(0, 3), b = n.slice(3);
      const street = a[2] - a[0] === 2 && row(a[0]) === row(a[1]) && row(a[0]) === row(a[2]);
      if (street && b.every((x, i) => x - a[i] === 3)) return 5;
    }
    if (n.length === 12) {
      if (n.every((x) => x <= 12) || n.every((x) => x >= 13 && x <= 24) || n.every((x) => x >= 25 && x <= 36)) return 3;
      if (n.every((x) => (x - 1) % 3 === 0) || n.every((x) => (x - 2) % 3 === 0) || n.every((x) => x % 3 === 0)) return 3;
    }
    if (n.every((x) => RED.has(x)) || n.every((x) => BLACK.has(x))) return 2;
    if (n.every((x) => x !== 0 && x % 2 === 0) || n.every((x) => x % 2 !== 0)) return 2;
    if (n.every((x) => x >= 1 && x <= 18) || n.every((x) => x >= 19 && x <= 36)) return 2;
    if (n.length === 35) return 1;
    return 0;
  }

  // ---- European Roulette (mirror of EuropeanRouletteServices.cs) ------------------------------
  // Same proof as the real service: the spin is genuinely uniform (1/37 per pocket, never
  // steered), and at fair odds (37 / coveredPockets) the expected payout across all 37 pockets is
  // exactly the amount staked - so scaling the realized payout by DEMO_RTP/100 lands on the
  // target return without ever touching which pocket comes up.
  private europeanRoulette(p: any): any {
    const bets: { numbers: number[]; amount: number }[] = (p?.bets ?? []).filter(
      (b: any) => Number(b?.amount) > 0 && Array.isArray(b?.numbers) && b.numbers.length > 0,
    );
    if (!bets.length) return this.fail('At least one valid bet is required.');
    const totalStaked = r2(bets.reduce((s, b) => s + Number(b.amount), 0));
    const err = this.debit(totalStaked);
    if (err) return err;

    const winningPocket = rnd(37);
    const fairPayout = bets
      .filter((b) => b.numbers.includes(winningPocket))
      .reduce((s, b) => s + Number(b.amount) * (37 / b.numbers.length), 0);
    const winAmount = r2(fairPayout * (DEMO_RTP / 100));
    const balance = this.credit(winAmount);
    return this.ok({ winningPocket, isWin: winAmount > 0, winAmount, totalStaked, currentBalance: balance },
      winAmount > 0 ? `You won ${winAmount}!` : 'Better luck next time');
  }

  // ---- Sugar Plinko (mirror of SugarPlinkoServices.cs) ------------------------------------------
  private static readonly PLINKO_PAYOUTS: Record<number, number[]> = {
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

  private static binomialWeights(rows: number): number[] {
    const w: number[] = new Array(rows + 1);
    let c = 1;
    for (let k = 0; k <= rows; k++) {
      w[k] = c;
      c = (c * (rows - k)) / (k + 1);
    }
    const total = w.reduce((a, b) => a + b, 0);
    return w.map((x) => x / total);
  }

  private sugarPlinko(p: any): any {
    const bet = r2(Number(p?.betAmount));
    const rows = Number(p?.rows);
    const payouts = DemoEngineService.PLINKO_PAYOUTS[rows];
    if (!payouts) return this.fail('Rows must be between 8 and 16.');
    const err = this.debit(bet);
    if (err) return err;

    const weights = DemoEngineService.binomialWeights(rows);
    const naturalRtp = weights.reduce((s, w, k) => s + w * payouts[k], 0);
    const scale = naturalRtp > 0 ? (DEMO_RTP / 100) / naturalRtp : 0;

    let pick = Math.random();
    let running = 0, bucket = weights.length - 1;
    for (let k = 0; k < weights.length; k++) { running += weights[k]; if (pick < running) { bucket = k; break; } }

    const multiplier = r4(payouts[bucket] * scale);
    const payoutAmount = r2(bet * multiplier);
    const balance = this.credit(payoutAmount);
    return this.ok({ bucket, rows, multiplier, isWin: payoutAmount > bet, payoutAmount, currentBalance: balance },
      payoutAmount >= bet ? `You won ${payoutAmount}!` : 'Better luck next time');
  }

  // ---- Hexa Keno (mirror of HexaKenoServices.cs) -------------------------------------------------
  private static readonly KENO_PAYTABLE: Record<number, Record<number, number>> = {
    1: { 1: 2.6 }, 2: { 2: 10.8 }, 3: { 2: 1, 3: 36.8 }, 4: { 2: 1, 3: 3, 4: 100 },
    5: { 3: 1, 4: 12, 5: 650 }, 6: { 3: 1, 4: 4.5, 5: 50, 6: 1800 },
    7: { 3: 1, 4: 2, 5: 12, 6: 110, 7: 7500 }, 8: { 4: 2, 5: 8, 6: 60, 7: 700, 8: 19000 },
    9: { 4: 1, 5: 4, 6: 30, 7: 220, 8: 2000, 9: 50000 },
    10: { 5: 2, 6: 20, 7: 100, 8: 900, 9: 5000, 10: 30000 },
  };

  private static comb(n: number, k: number): number {
    if (k < 0 || k > n) return 0;
    k = Math.min(k, n - k);
    let result = 1;
    for (let i = 0; i < k; i++) result = (result * (n - i)) / (i + 1);
    return result;
  }

  private hexaKeno(p: any): any {
    const bet = r2(Number(p?.betAmount));
    const spots = Number(p?.spots);
    const payouts = DemoEngineService.KENO_PAYTABLE[spots];
    if (!payouts) return this.fail('Spots must be between 1 and 10.');
    const err = this.debit(bet);
    if (err) return err;

    const pool = DemoEngineService.comb(80, 20);
    const probs: number[] = [];
    for (let k = 0; k <= spots; k++) {
      const misses = 20 - k;
      probs[k] = misses < 0 || misses > 80 - spots ? 0 : (DemoEngineService.comb(spots, k) * DemoEngineService.comb(80 - spots, misses)) / pool;
    }
    const naturalRtp = probs.reduce((s, pr, k) => s + pr * (payouts[k] ?? 0), 0);
    const scale = naturalRtp > 0 ? (DEMO_RTP / 100) / naturalRtp : 0;

    let pick = Math.random();
    let running = 0, hits = probs.length - 1;
    for (let k = 0; k < probs.length; k++) { running += probs[k]; if (pick < running) { hits = k; break; } }

    const multiplier = r4((payouts[hits] ?? 0) * scale);
    const payoutAmount = r2(bet * multiplier);
    const balance = this.credit(payoutAmount);
    return this.ok({ spots, hits, multiplier, isWin: payoutAmount > 0, payoutAmount, currentBalance: balance },
      payoutAmount > 0 ? `You won ${payoutAmount}!` : 'Better luck next time');
  }

  // ==============================================================================================
  // round games: Mines, Stack Builder, Space Hunt, Lucky Trigger
  // ==============================================================================================
  private survivalFor(gameCode: string): { levels: number; survival: number } {
    if (gameCode === 'SPACEHUNT') return { levels: SPACE_LEVELS, survival: Math.min(99, SPACE_SURVIVAL + DEMO_SURVIVAL_BONUS) };
    if (gameCode === 'PRISMDASH') return { levels: PRISMDASH_LEVELS, survival: Math.min(99, PRISMDASH_SURVIVAL + DEMO_SURVIVAL_BONUS) };
    return { levels: STACK_LEVELS, survival: Math.min(99, STACK_SURVIVAL + DEMO_SURVIVAL_BONUS) };
  }

  private fairSeq(survival: number, levels: number): number {
    return Math.pow(100 / survival, levels);
  }

  private fairMines(total: number, mines: number, safe: number): number {
    let m = 1;
    for (let i = 0; i < safe; i++) {
      const remaining = total - i, safeLeft = total - mines - i;
      if (safeLeft <= 0) return m;
      m *= remaining / safeLeft;
    }
    return m;
  }

  private shooterMagazine(): number[] {
    const bullets: number[] = [];
    const roll = Math.random() * 100;
    const any = () => rnd(SHOOTER_MULT.length);
    if (roll < 5) {
      for (let i = 0; i < SHOOTER_BULLETS; i++) bullets.push(any());
    } else if (roll < 10) {
      for (let i = 0; i < SHOOTER_BULLETS; i++) bullets.push(Math.random() < 0.4 ? -1 : any());
    } else {
      const bombs = new Set<number>();
      const count = Math.random() < 0.5 ? 1 : 2;
      while (bombs.size < count) bombs.add(rnd(SHOOTER_BULLETS));
      for (let i = 0; i < SHOOTER_BULLETS; i++) bullets.push(bombs.has(i) ? -1 : any());
    }
    return bullets;
  }

  private roundState(r: DemoRound, extra: any = {}, includePositions = false): any {
    const pot = r.status === 'Active' ? r2(r.bet * r.multiplier) : 0;
    return {
      roundId: r.id, gameCode: r.gameCode, betAmount: r.bet, status: r.status,
      totalTiles: r.totalTiles, mineCount: r.mineCount, revealedCount: r.revealed.length, revealedTiles: [...r.revealed],
      currentMultiplier: r.multiplier, potentialPayout: pot, payoutAmount: 0,
      minePositions: includePositions ? [...r.positions] : null, ...extra,
    };
  }

  private startRound(p: any): any {
    const gameCode = String(p?.gameCode || '').toUpperCase();
    const bet = r2(Number(p?.betAmount));
    const kind: RoundKind | null = gameCode === 'MINES' || gameCode === 'DIAMONDSANDMINES' ? 'grid' : gameCode === 'LUCKYTRIGGER' ? 'shooter'
      : gameCode === 'STACKBUILDER' || gameCode === 'SPACEHUNT' || gameCode === 'PRISMDASH' ? 'seq' : null;
    if (!kind) return this.fail(`${gameCode} is not a round-based game.`);
    const mineCount = Number(p?.mineCount);
    if (kind === 'grid' && !(mineCount >= 1 && mineCount <= MINES_TILES - 1)) return this.fail(`MineCount must be between 1 and ${MINES_TILES - 1}.`);
    const err = this.debit(bet);
    if (err) return err;

    const round: DemoRound = {
      id: this.nextRoundId++, gameCode, bet, kind, status: 'Active', totalTiles: 0, mineCount: 0,
      positions: [], revealed: [], multiplier: 1, survival: 0,
    };
    let levelMultipliers: number[] | null = null;
    if (kind === 'grid') {
      round.totalTiles = MINES_TILES;
      round.mineCount = mineCount;
      round.positions = shuffle(Array.from({ length: MINES_TILES }, (_, i) => i)).slice(0, mineCount).sort((a, b) => a - b);
    } else if (kind === 'shooter') {
      round.totalTiles = SHOOTER_BULLETS;
      round.positions = this.shooterMagazine();
      round.mineCount = round.positions.filter((x) => x < 0).length;
    } else {
      const { levels, survival } = this.survivalFor(gameCode);
      round.totalTiles = levels;
      round.survival = survival;
      round.positions = [];
      for (let l = 0; l < levels; l++) if (Math.floor(Math.random() * 10000 + 1) / 100 > survival) round.positions.push(l);
      round.mineCount = round.positions.length;
      levelMultipliers = Array.from({ length: levels + 1 }, (_, l) => r4(this.fairSeq(survival, l) * (DEMO_RTP / 100)));
    }
    this.rounds.set(round.id, round);
    return this.ok(this.roundState(round, { levelMultipliers }));
  }

  private revealTile(p: any): any {
    const r = this.rounds.get(Number(p?.roundId));
    if (!r) return this.fail('Round not found.');
    if (r.status !== 'Active') return this.fail('This round has already been resolved.');
    const tile = Number(p?.tileIndex);
    if (!(tile >= 0 && tile < r.totalTiles)) return this.fail('Invalid tile index.');
    if (r.revealed.includes(tile)) return this.fail('That tile has already been revealed.');
    if (r.kind === 'seq' && tile !== r.revealed.length) return this.fail('Levels must be climbed in order.');

    if (r.kind === 'shooter') {
      if (r.revealed.length > 0 && tile <= Math.max(...r.revealed)) return this.fail('Shots must be reported in order.');
      const bullet = r.positions[tile];
      if (bullet < 0) {
        r.status = 'Busted';
        return this.ok(this.roundState(r, { shotIsBomb: true }, true));
      }
      r.revealed.push(tile);
      let frac = r.revealed.reduce((s, i) => s + SHOOTER_MULT[r.positions[i]], 0);
      if (r.revealed.length === SHOOTER_BULLETS) frac *= SHOOTER_PERFECT_BONUS;
      r.multiplier = r4(1 + frac);
      return this.ok(this.roundState(r, { shotIsBomb: false, shotMultiplier: SHOOTER_MULT[bullet] }));
    }

    if (r.positions.includes(tile)) {
      r.status = 'Busted';
      return this.ok(this.roundState(r, { landingOffsetFraction: null, overlapRatio: null, physicallyMissed: r.kind === 'seq' ? false : null }, true));
    }
    r.revealed.push(tile);
    const fair = r.kind === 'grid' ? this.fairMines(r.totalTiles, r.mineCount, r.revealed.length) : this.fairSeq(r.survival, r.revealed.length);
    r.multiplier = r4(fair * (DEMO_RTP / 100));
    return this.ok(this.roundState(r, { landingOffsetFraction: null, overlapRatio: null, physicallyMissed: r.kind === 'seq' ? false : null }));
  }

  private cashOutRound(p: any): any {
    const r = this.rounds.get(Number(p?.roundId));
    if (!r) return this.fail('Round not found.');
    if (r.status !== 'Active') return this.fail('This round is not active.');
    const payout = r2(r.bet * r.multiplier);
    r.status = 'CashedOut';
    const balance = this.credit(payout);
    return this.ok({ roundId: r.id, payoutAmount: payout, gameWalletBalance: balance }, `Cashed out ${payout}.`);
  }

  private settleRound(p: any): any {
    const r = this.rounds.get(Number(p?.roundId));
    if (!r) return this.fail('Round not found.');
    if (r.kind !== 'seq') return this.fail(`${r.gameCode} does not support client-driven settlement.`);
    if (r.status !== 'Active') return this.fail('This round has already been resolved.');

    // Stack Builder: trust the client's own placement physics completely, same as the real backend -
    // if a block visually landed perfectly the player must never see it retroactively "collapse"
    // against a hidden bust level. Space Hunt keeps the sealed-position cap.
    const clientDecides = r.gameCode === 'STACKBUILDER';
    const claimed = Math.max(0, Math.min(Number(p?.claimedLevel) || 0, r.totalTiles));
    const firstBust = r.positions.length ? Math.min(...r.positions) : r.totalTiles;
    const trueLevel = clientDecides ? claimed : Math.min(claimed, firstBust);
    const busted = clientDecides ? !!p?.playerBusted : (!!p?.playerBusted || claimed >= firstBust);
    r.revealed = Array.from({ length: trueLevel }, (_, i) => i);
    if (busted) {
      r.status = 'Busted';
      return this.ok(this.roundState(r, {}, true));
    }
    r.multiplier = r4(this.fairSeq(r.survival, trueLevel) * (DEMO_RTP / 100));
    return this.cashOutRound(p);
  }

  // ==============================================================================================
  // Aviator (one shared house round, run locally)
  // ==============================================================================================
  private av = {
    id: 0, status: 'Betting' as 'Betting' | 'Flying' | 'Crashed', crash: 2,
    betStart: 0, flightStart: 0, crashedAt: 0, timer: null as ReturnType<typeof setInterval> | null,
  };
  private avBets = new Map<number, AvBet>();
  private avCrashes = new Map<number, number>(); // house round id -> where it crashed

  private aviatorMultiplier(elapsedSeconds: number): number {
    return r4(Math.min(1_000_000, Math.exp(AV_GROWTH * Math.max(0, elapsedSeconds))));
  }

  private aviatorEnsureRunning(): void {
    if (this.av.timer) return;
    this.aviatorNewRound();
    this.av.timer = setInterval(() => this.aviatorTick(), 200);
  }

  private aviatorEmit(msg: any): void {
    setTimeout(() => this.aviatorEvents.next(msg), 0);
  }

  private aviatorNewRound(): void {
    const u = Math.max(1e-9, Math.random());
    this.av.id++;
    this.av.status = 'Betting';
    this.av.crash = Math.max(1, r2((1 / (1 - u)) * (DEMO_RTP / 100)));
    this.av.betStart = Date.now();
    this.aviatorEmit({ Type: 'AviatorBettingOpen', HouseRoundId: this.av.id, BettingWindowSeconds: AV_BETTING_SECONDS });
  }

  private aviatorTick(): void {
    if (!this.demo.isActive() || this.demo.gameCode() !== 'AVIATOR') {
      if (this.av.timer) clearInterval(this.av.timer);
      this.av.timer = null;
      this.avBets.clear();
      this.avCrashes.clear();
      return;
    }
    const now = Date.now();
    if (this.av.status === 'Betting' && now - this.av.betStart >= AV_BETTING_SECONDS * 1000) {
      this.av.status = 'Flying';
      this.av.flightStart = now;
      this.aviatorEmit({ Type: 'AviatorFlightStarted', HouseRoundId: this.av.id, FlightStartedDate: new Date(now).toISOString() });
    } else if (this.av.status === 'Flying') {
      if (this.aviatorMultiplier((now - this.av.flightStart) / 1000) >= this.av.crash) {
        this.av.status = 'Crashed';
        this.av.crashedAt = now;
        this.avBets.forEach((b) => { if (b.houseId === this.av.id) b.active = false; });
        this.avCrashes.set(this.av.id, this.av.crash);
        this.aviatorEmit({ Type: 'AviatorCrashed', HouseRoundId: this.av.id, CrashMultiplier: this.av.crash });
      }
    } else if (this.av.status === 'Crashed' && now - this.av.crashedAt >= AV_REVEAL_SECONDS * 1000) {
      this.aviatorNewRound();
    }
  }

  private aviatorCurrent(): any {
    this.aviatorEnsureRunning();
    return this.ok({
      houseRoundId: this.av.id,
      status: this.av.status,
      bettingStartedDate: new Date(this.av.betStart).toISOString(),
      flightStartedDate: this.av.status === 'Betting' ? null : new Date(this.av.flightStart).toISOString(),
      crashedDate: this.av.status === 'Crashed' ? new Date(this.av.crashedAt).toISOString() : null,
      crashMultiplier: this.av.status === 'Crashed' ? this.av.crash : null,
    });
  }

  // The demo's own bets this session, newest first - same shape as the real history endpoint.
  private aviatorHistory(): any {
    const rows = [...this.avBets.values()].sort((a, b) => b.id - a.id).slice(0, 50).map((b) => ({
      roundId: b.id,
      betAmount: b.bet,
      status: b.cashedAt !== null ? 'CashedOut' : b.active ? 'Active' : 'Busted',
      cashedOutAt: b.cashedAt,
      payoutAmount: b.payout,
      crashMultiplier: this.avCrashes.get(b.houseId) ?? null,
      placedDate: new Date(b.placed).toISOString(),
    }));
    return this.ok(rows);
  }

  private aviatorBet(p: any): any {
    this.aviatorEnsureRunning();
    if (this.av.status !== 'Betting') return this.fail('Betting is closed for this round. Wait for the next one.');
    const bet = r2(Number(p?.betAmount));
    const err = this.debit(bet);
    if (err) return err;
    const id = this.nextRoundId++;
    this.avBets.set(id, { id, bet, active: true, houseId: this.av.id, cashedAt: null, payout: 0, placed: Date.now() });
    return this.ok({ roundId: id, houseRoundId: this.av.id, betAmount: bet });
  }

  private aviatorCashOut(p: any): any {
    const b = this.avBets.get(Number(p?.roundId));
    if (!b) return this.fail('Round not found.');
    if (this.av.status !== 'Flying' || b.houseId !== this.av.id) return this.fail('This round is not currently flying.');
    if (!b.active) return this.fail('This bet is no longer active.');
    const mult = Math.min(this.aviatorMultiplier((Date.now() - this.av.flightStart) / 1000), this.av.crash);
    const payout = r2(b.bet * mult);
    b.active = false;
    b.cashedAt = r2(mult);
    b.payout = payout;
    const balance = this.credit(payout);
    return this.ok({ roundId: Number(p?.roundId), multiplier: mult, payoutAmount: payout, gameWalletBalance: balance }, `Cashed out ${payout}.`);
  }
}
