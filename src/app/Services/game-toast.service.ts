import { Injectable, inject } from '@angular/core';
import { IndividualConfig, ToastrService } from 'ngx-toastr';

// One look per game. The CSS for each theme lives in src/styles/_game-toasts.scss under `.toast-<theme>`.
export type GameToastTheme =
  | 'aviator' | 'mines' | 'roulette' | 'plinko' | 'baccarat' | 'treasure' | 'space-hunt' | 'stack-builder'
  | 'keno' | 'double' | 'toss' | 'slots' | 'scratch' | 'ace-win' | 'slot-777' | 'card-brag-3'
  | 'lucky-trigger' | 'cashbull' | 'joker-777' | 'sum-dice'
  // New games (see GameEngineConstants.GameCodes on the backend) - no dedicated .toast-<theme>
  // SCSS block yet, so these render with the base ngx-toastr look until one is added.
  | 'diamonds-and-mines' | 'european-roulette' | 'sugarplinko' | 'rocket-dice'
  | 'dark-castle' | 'lucky-duck' | 'luxury-slots' | 'hexakeno' | 'prismdash'
  | 'shining-diamond' | 'luxuryfeast';

// Dashboard route of each game -> its toast theme (the redirect aliases in app.routes resolve to these).
const THEME_BY_ROUTE: Record<string, GameToastTheme> = {
  'aviator': 'aviator', 'mines': 'mines', 'roulette': 'roulette', 'plinko': 'plinko', 'baccarat': 'baccarat',
  'treasure-pick': 'treasure', 'space-hunt': 'space-hunt', 'stack-builder': 'stack-builder', 'keno': 'keno',
  'double': 'double', 'toss': 'toss', 'slots': 'slots', 'scratch': 'scratch', 'ace-win': 'ace-win',
  'slot-777': 'slot-777', 'card-brag-3': 'card-brag-3', 'lucky-trigger': 'lucky-trigger', 'cashbull': 'cashbull',
  'joker-777': 'joker-777', 'sum-dice': 'sum-dice',
  'diamonds-and-mines': 'diamonds-and-mines', 'european-roulette': 'european-roulette',
  'sugar-plinko': 'sugarplinko', 'rocket-dice': 'rocket-dice', 'dark-castle': 'dark-castle',
  'lucky-duck': 'lucky-duck', 'luxury-slots': 'luxury-slots', 'hexa-keno': 'hexakeno',
  'prism-dash': 'prismdash', 'shining-diamond': 'shining-diamond', 'luxury-feast': 'luxuryfeast',
};

/** The toast theme of the game page at this URL, or null outside the games (those keep the app-wide toast). */
export function gameToastThemeForUrl(url: string): GameToastTheme | null {
  const m = /\/dashboard\/([^/?#]+)/i.exec(url || '');
  return m ? THEME_BY_ROUTE[m[1].toLowerCase()] ?? null : null;
}

/** ngx-toastr options that give a toast the game's look (`kind` = success | error | warning | info). */
export function gameToastConfig(theme: GameToastTheme, kind: string): Partial<IndividualConfig> {
  return {
    toastClass: `ngx-toastr toast-${theme} toast-${theme}-${kind}`,
    titleClass: 'game-toast-title',
    messageClass: 'game-toast-message',
  };
}

export interface GameToaster {
  success(message: string, title?: string): void;
  error(message: string, title?: string): void;
  warning(message: string, title?: string): void;
  info(message: string, title?: string): void;
}

// Same calls as ToastrService, but every toast carries the game's theme class so it is styled to match
// the game instead of the app-wide toast. Use: `private toastr = inject(GameToastService).forGame('mines')`.
@Injectable({ providedIn: 'root' })
export class GameToastService {
  private toastr = inject(ToastrService);

  forGame(theme: GameToastTheme): GameToaster {
    const cfg = (kind: string) => gameToastConfig(theme, kind);
    return {
      success: (m, t) => void this.toastr.success(m, t, cfg('success')),
      error: (m, t) => void this.toastr.error(m, t, cfg('error')),
      warning: (m, t) => void this.toastr.warning(m, t, cfg('warning')),
      info: (m, t) => void this.toastr.info(m, t, cfg('info')),
    };
  }
}
