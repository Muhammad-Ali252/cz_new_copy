import { Component, EventEmitter, Input, Output } from '@angular/core';

// Small ½ / 2× button that sits on either side of a game's bet input. The game decides what
// "half" and "double" mean for its own bet (each clamps to the GameEngineConfig min/max).
@Component({
  selector: 'app-bet-half-double',
  standalone: true,
  template: `
    <button type="button" class="bhd" [disabled]="disabled" (click)="pressed.emit()"
            [attr.aria-label]="kind === 'half' ? 'Halve bet' : 'Double bet'">
      {{ kind === 'half' ? '½' : '2×' }}
    </button>
  `,
  styles: [`
    :host { display: inline-flex; flex: 0 0 auto; }
    .bhd {
      min-width: 28px;
      height: 28px;
      padding: 0 6px;
      border-radius: 8px;
      border: 1px solid rgba(250, 204, 21, 0.55);
      background: rgba(15, 23, 42, 0.85);
      color: #fde047;
      font-size: 12px;
      font-weight: 900;
      line-height: 1;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      transition: transform 0.1s ease, filter 0.15s ease;
    }
    .bhd:hover:not(:disabled) { filter: brightness(1.25); }
    .bhd:active:not(:disabled) { transform: translateY(1px) scale(0.95); }
    .bhd:disabled { opacity: 0.4; cursor: not-allowed; }
  `],
})
export class BetHalfDoubleComponent {
  @Input() kind: 'half' | 'double' = 'half';
  @Input() disabled = false;
  @Output() pressed = new EventEmitter<void>();
}
