import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';

@Component({
  selector: 'app-game-card',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './game-card.component.html',
  styleUrl: './game-card.component.scss',
})
export class GameCardComponent {
  @Input() game: any;
  @Input() statusLabel: string = 'PLAY';
  @Input() statusActive: boolean = false;
  @Input() rotate: boolean = false;
  @Output() cardClick = new EventEmitter<void>();

  get displayName(): string {
    const name = this.game?.name || '';
    return name === 'Juwa2' ? 'Juwa2.0' : name;
  }

  get cardImage(): string {
    return this.game?.image || this.game?.coverImage || '/Images/placeholder.png';
  }

  /* Each game gets its own jewel-tone accent (set in game.service.ts), spotlighting
     down into the site's Deep Ocean navy so every card still reads as "part of
     the site" while staying visually distinct from its neighbours. */
  private get bgclr(): string {
    return this.game?.bgclr || '#00B5D8';
  }

  private get color2(): string {
    return this.game?.color2 || '#023E8A';
  }

  get frameBackground(): string {
    return `linear-gradient(155deg, rgba(255,255,255,.55) 0%, ${this.bgclr} 16%, rgba(10,31,51,.92) 55%, ${this.color2} 86%, rgba(255,255,255,.2) 100%)`;
  }

  get cardBackground(): string {
    return `linear-gradient(160deg, ${this.bgclr} 0%, ${this.color2} 42%, #0A1F33 88%)`;
  }

  get glowBackground(): string {
    return `radial-gradient(circle at center, ${this.bgclr}66, transparent 70%)`;
  }

  get footerBackground(): string {
    return `linear-gradient(180deg, ${this.bgclr}33 0%, #10152488 40%, #05070d 100%)`;
  }

  get dividerBackground(): string {
    return `linear-gradient(90deg, transparent, ${this.color2}, ${this.bgclr}, transparent)`;
  }

  onClick(): void {
    this.cardClick.emit();
  }
}
