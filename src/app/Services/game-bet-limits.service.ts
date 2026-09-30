import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { GameEngineApiService } from './game-engine-api.service';

export interface BetLimits {
  minBet: number;
  maxBet: number;
}

// Single source of truth for every game's bet range: the GameEngineConfig row, fetched fresh each
// time a game opens. The backend (GameWalletServices.DebitGameWallet) enforces the same range, so
// these values only drive the UI - a stale/failed fetch falls back to the defaults and the server
// still rejects anything out of range.
@Injectable({ providedIn: 'root' })
export class GameBetLimitsService {
  private engine = inject(GameEngineApiService);

  readonly defaults: BetLimits = { minBet: 1, maxBet: 1000 };

  async load(gameCode: string): Promise<BetLimits> {
    try {
      const res: any = await firstValueFrom(this.engine.getPlayableInfo(gameCode));
      const info = res?.data ?? res;
      const minBet = Number(info?.minBet);
      const maxBet = Number(info?.maxBet);
      return {
        minBet: minBet > 0 ? minBet : this.defaults.minBet,
        maxBet: maxBet > 0 ? maxBet : this.defaults.maxBet,
      };
    } catch {
      return { ...this.defaults };
    }
  }

  clamp(value: number, limits: BetLimits): number {
    return Math.min(limits.maxBet, Math.max(limits.minBet, this.round(value)));
  }

  // Bets keep at most 2 decimals (matches the wallet's money precision).
  round(value: number): number {
    return Math.round((Number(value) || 0) * 100) / 100;
  }

  // Balance-derived caps round DOWN to the cent so a bet never exceeds what the wallet holds.
  floor(value: number): number {
    return Math.floor((Number(value) || 0) * 100 + 1e-9) / 100;
  }

  // +/- step for bet buttons: always a clean whole unit so clicking steps 1, 2, 3, 4 ... rather
  // than drifting by a fractional min bet (e.g. minBet = 0.3 giving 1, 1.3, 1.6).
  step(limits: BetLimits): number {
    return 1;
  }

  // A game's preferred quick-bet amounts trimmed to the config range, always including the min and
  // max bet so both ends of the range are reachable.
  presets(preferred: number[], limits: BetLimits): number[] {
    const inRange = preferred.filter(v => v >= limits.minBet && v <= limits.maxBet);
    return [...new Set([limits.minBet, ...inRange, limits.maxBet])].sort((x, y) => x - y);
  }
}
