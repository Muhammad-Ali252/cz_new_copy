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

  get cardBackground(): string {
    const bg = this.game?.bgclr || '#00dbde';
    const c2 = this.game?.color2 || '#3333ff';
    return `linear-gradient(135deg, ${bg} 0%, ${c2} 100%)`;
  }

  get cardImage(): string {
    return this.game?.image || this.game?.coverImage || '/Images/placeholder.png';
  }

  onClick(): void {
    this.cardClick.emit();
  }
}
