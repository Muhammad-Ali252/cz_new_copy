import { ChangeDetectionStrategy, Component, Input, inject } from '@angular/core';
import { Router } from '@angular/router';
import { gameLobbyUrl } from '../game-account/game-account.config';

// Back button for games that have none of their own - returns to that game's account page (the
// lobby). Games that already have a Back button navigate to the same page through gameLobbyUrl().
//
// Default: fixed at the top-left of the screen - it must be placed at the top level of the game's
// template, never inside a wrapper that has a transform/filter (a fixed element inside one is
// positioned relative to that wrapper instead of the screen, so it lands in the wrong place).
// [inline]="true": a normal in-flow button, for placing inside the game's own header next to the
// logo so it never overlaps it.
@Component({
  selector: 'app-game-back-button',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button type="button" class="game-back-btn" [class.inline]="inline" (click)="goBack()" aria-label="Back to game lobby">
      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5"
           stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
      <span class="lbl">Back</span>
    </button>
  `,
  styles: [`
    :host { display: contents; }
    .game-back-btn {
      position: fixed;
      top: 10px;
      left: 10px;
      z-index: 1000;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      min-height: 32px;
      padding: 6px 14px 6px 9px;
      border-radius: 16px;
      border: 1px solid var(--v-platinum);
      background: var(--v-garnet);
      box-shadow: 0 0 0 2px rgba(29, 3, 8, 0.8), 0 6px 14px rgba(0, 0, 0, 0.45);
      color: #fff;
      font-family: var(--font-family);
      font-size: 13px;
      font-weight: 600;
      line-height: 1;
      white-space: nowrap;
      cursor: pointer;
    }
    .game-back-btn.inline {
      position: static;
      flex-shrink: 0;
      margin-right: 8px;
    }
    /* Narrow phones: the in-header button shrinks to just the arrow so it doesn't squeeze the game's own header. */
    @media (max-width: 480px) {
      .game-back-btn.inline { padding: 7px 8px; margin-right: 6px; }
      .game-back-btn.inline .lbl { display: none; }
    }
    .game-back-btn:hover { background: var(--v-garnet-lit); }
    .game-back-btn:active { transform: translateY(1px); }
  `],
})
export class GameBackButtonComponent {
  @Input({ required: true }) gameCode = '';
  @Input() inline = false;

  private router = inject(Router);

  goBack(): void {
    this.router.navigateByUrl(gameLobbyUrl(this.gameCode));
  }
}
