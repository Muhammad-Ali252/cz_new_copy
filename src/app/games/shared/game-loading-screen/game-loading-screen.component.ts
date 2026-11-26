import { Component, EventEmitter, Input, OnDestroy, OnInit, Output } from '@angular/core';
import { CommonModule } from '@angular/common';

// Shared "Powered by Zevyro" intro loader for instant games. Sits as a fixed overlay with a
// blurred semi-transparent backdrop so the game's own interface is visible (blurred) behind it,
// instead of hiding the game behind an opaque background image - the game renders normally
// underneath from the start, this overlay just sits on top of it until the player dismisses it.
@Component({
  selector: 'app-game-loading-screen',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="gls-overlay">
      <div class="gls-glow"></div>

      <div class="gls-spacer"></div>

      <div class="gls-center">
        <div class="gls-logo-box">
          <img [src]="logoSrc" [alt]="gameName + ' Logo'" class="gls-logo-img"
               (error)="$any($event.target).style.display='none'" />
        </div>

        <h1 class="gls-title">{{ gameName }}</h1>
        <p *ngIf="tagline" class="gls-tagline">{{ tagline }}</p>

        <div *ngIf="progress < 100" class="gls-progress-wrap">
          <div class="gls-progress-track">
            <div class="gls-progress-fill" [style.width.%]="progress"></div>
          </div>
          <div class="gls-progress-row">
            <span class="gls-progress-label">INITIALIZING...</span>
            <span class="gls-progress-pct">{{ progress }}%</span>
          </div>
        </div>

        <div *ngIf="progress === 100" class="gls-cta-wrap">
          <button (click)="ready.emit()" class="gls-cta-btn">
            <span>{{ ctaLabel }}</span>
            <svg xmlns="http://www.w3.org/2000/svg" class="gls-cta-icon" viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>
          </button>
        </div>
      </div>

      <div class="gls-footer">
        <div class="gls-footer-pill">
          <span class="gls-footer-dot"></span>
          <span class="gls-footer-text">POWERED BY <strong class="gls-footer-brand">ZEVYRO</strong></span>
        </div>
      </div>
    </div>
  `,
  styleUrl: './game-loading-screen.component.css',
})
export class GameLoadingScreenComponent implements OnInit, OnDestroy {
  @Input() gameName = '';
  @Input() logoSrc = '';
  @Input() tagline = '';
  @Input() ctaLabel = 'PLAY NOW';
  // How long the simulated progress bar takes to fill, in ms.
  @Input() durationMs = 1600;
  @Output() ready = new EventEmitter<void>();

  progress = 0;
  private timer: ReturnType<typeof setInterval> | null = null;

  ngOnInit(): void {
    const steps = 25;
    const stepMs = Math.max(20, Math.round(this.durationMs / steps));
    this.timer = setInterval(() => {
      this.progress = Math.min(100, this.progress + Math.ceil(100 / steps));
      if (this.progress >= 100 && this.timer) {
        clearInterval(this.timer);
        this.timer = null;
      }
    }, stepMs);
  }

  ngOnDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }
}
