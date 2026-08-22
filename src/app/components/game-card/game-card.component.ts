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

  private get bgclr(): string {
    return this.game?.bgclr || '#ef3d67';
  }

  private get color2(): string {
    return this.game?.color2 || '#7b5cff';
  }

  private get color3(): string {
    return this.game?.color3 || '#1db8ff';
  }

  get frameBackground(): string {
    return `linear-gradient(155deg, rgba(255,226,160,.6) 0%, ${this.bgclr} 20%, rgba(20,24,38,.9) 50%, ${this.color3} 82%, rgba(255,226,160,.5) 100%)`;
  }

  get cardBackground(): string {
    return `linear-gradient(180deg, ${this.bgclr} 0%, ${this.color2} 55%, ${this.color3} 100%)`;
  }

  get glowBackground(): string {
    return `radial-gradient(circle at center, ${this.color2}55, transparent 70%)`;
  }

  get footerBackground(): string {
    return `linear-gradient(180deg, ${this.bgclr}33 0%, #10152488 40%, #05070d 100%)`;
  }

  get dividerBackground(): string {
    return `linear-gradient(90deg, transparent, ${this.color3}, ${this.bgclr}, transparent)`;
  }

  onClick(): void {
    this.cardClick.emit();
  }
}
