import { Injectable, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { GAME_ACCOUNT_BY_ROUTE } from '../../games/shared/game-account/game-account.config';

// ----------------------------------------------------------------------------------------------
// DEMO TUNING - the only numbers to change to make the demo more or less generous.
// The real games take their odds from GameEngineConfig (set per game in the admin panel); the demo
// never calls the server, so it uses these fixed values instead. They are deliberately a little
// friendlier than a real game's house edge, but not by much.
// ----------------------------------------------------------------------------------------------
export const DEMO_START_BALANCE = 100;
/**
 * Target return-to-player (%) for EVERY game in the demo: each game's win chance is worked out from its own
 * payout table so it returns about this much over time (100 = break-even, no house edge).
 */
export const DEMO_RTP = 125;
/** Extra survival chance (percentage points) per level in Stack Builder / Space Hunt. */
export const DEMO_SURVIVAL_BONUS = 6;
export const DEMO_MIN_BET = 0.1;
export const DEMO_MAX_BET = 100;

const STORAGE_KEY = 'gilded_demo_session';

// Front-end only "Play Demo" mode. While a demo is running for a game, every game API call is
// answered on the device by DemoEngineService (with $100 of play money) - nothing is sent to the
// server and no real wallet is touched. The demo ends as soon as the player leaves that game.
@Injectable({ providedIn: 'root' })
export class DemoModeService {
  private router = inject(Router);

  private gameCodeSig = signal<string | null>(null);
  private balanceSig = signal<number>(DEMO_START_BALANCE);

  readonly gameCode = this.gameCodeSig.asReadonly();
  readonly balance = this.balanceSig.asReadonly();
  readonly isActive = computed(() => this.gameCodeSig() !== null);

  constructor() {
    // A page refresh inside a demo keeps the demo (same tab only).
    try {
      const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || 'null');
      if (saved?.gameCode) {
        this.gameCodeSig.set(saved.gameCode);
        this.balanceSig.set(Number(saved.balance) || DEMO_START_BALANCE);
      }
    } catch { /* no storage (SSR / private mode) */ }

    // Leaving the demo game (back to the lobby, another page, ...) ends the demo.
    this.router.events.pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd)).subscribe((e) => {
      const code = this.gameCodeSig();
      if (!code) return;
      const info = Object.values(GAME_ACCOUNT_BY_ROUTE).find((g) => g.gameCode === code);
      const gamePath = info ? `/dashboard/${info.route}` : '';
      if (!gamePath || !e.urlAfterRedirects.toLowerCase().startsWith(gamePath.toLowerCase())) {
        this.stop();
      }
    });
  }

  /** Starts a fresh demo for one game with $100 of play money. */
  start(gameCode: string): void {
    this.gameCodeSig.set(gameCode.toUpperCase());
    this.balanceSig.set(DEMO_START_BALANCE);
    this.persist();
  }

  stop(): void {
    this.gameCodeSig.set(null);
    this.balanceSig.set(DEMO_START_BALANCE);
    try { sessionStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ }
  }

  /** Adds (or, when negative, removes) play money and returns the new balance. */
  adjust(amount: number): number {
    const next = Math.max(0, Math.round((this.balanceSig() + amount) * 100) / 100);
    this.balanceSig.set(next);
    this.persist();
    return next;
  }

  private persist(): void {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ gameCode: this.gameCodeSig(), balance: this.balanceSig() }));
    } catch { /* ignore */ }
  }
}
