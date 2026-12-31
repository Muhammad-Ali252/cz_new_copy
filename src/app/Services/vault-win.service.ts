import { Injectable, PLATFORM_ID, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { MusicService } from './music.service';

// Shows the opening vault (see VaultWinComponent) when a game pays out. Games call celebrate()
// at the moment they reveal the result, so nothing is given away before their own animation ends.
@Injectable({ providedIn: 'root' })
export class VaultWinService {
  private isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private music = inject(MusicService);
  private timer?: ReturnType<typeof setTimeout>;

  /** The amount being celebrated, or null when nothing is shown. */
  readonly amount = signal<number | null>(null);

  /** Only a payout above the stake is a win: getting part of the bet back stays quiet. */
  celebrate(payout: number, bet: number): void {
    const win = Number(payout) || 0;
    if (!this.isBrowser || win <= (Number(bet) || 0) || this.amount() !== null) return;
    this.amount.set(win);
    this.music.playEffect('win');
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.amount.set(null), 2700);
  }

  /** Leaving the game ends the show. */
  stop(): void {
    clearTimeout(this.timer);
    this.amount.set(null);
  }
}
