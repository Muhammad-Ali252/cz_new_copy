import { Component, Input, OnChanges, SimpleChanges, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ChromaKeyService } from './chroma-key.service';

// Drop-in replacement for <img> that crops the image to its content bounds and centers
// it in a common square canvas client-side - see ChromaKeyService. Use this ONLY for the
// specific logos known to need it (wide "scene" compositions that look small under
// object-contain in a square box); every other image should stay a plain <img>. Callers
// gate on game code, never swap this in as a blanket <img> replacement.
//
// Shows the original src immediately (so nothing waits on canvas processing) and swaps
// to the normalized version once ready. Results are cached per URL for the page's
// lifetime, so the same image is never reprocessed twice.
@Component({
  selector: 'app-auto-transparent-img',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Without this, the host element (an unstyled custom element) defaults to a shrink-to-fit
  // inline box that can end up wider than the <img> inside it, leaving the image hugging the
  // host's left edge instead of centered - this makes the host center its own child regardless.
  host: { class: 'flex items-center justify-center w-full h-full' },
  template: `<img [src]="displaySrc()" [alt]="alt" [class]="imgClass" [attr.loading]="loading" />`,
})
export class AutoTransparentImgComponent implements OnChanges {
  @Input({ required: true }) src!: string;
  @Input() alt = '';
  @Input() imgClass = '';
  @Input() loading: 'lazy' | 'eager' = 'lazy';
  // Fraction of the normalized square the cropped content should fill.
  @Input() fillFraction = 0.88;

  private chroma = inject(ChromaKeyService);
  // A signal (not a plain field) so the OnPush view actually re-renders when the promise
  // below resolves - a plain field mutated inside a .then() callback would silently never
  // repaint under OnPush, since nothing triggers that component's change detection.
  displaySrc = signal('');

  ngOnChanges(changes: SimpleChanges): void {
    if (!changes['src'] || !this.src) return;
    this.displaySrc.set(this.src);
    this.chroma.normalizeToSquare(this.src, this.fillFraction).then((cleaned) => {
      if (cleaned && this.src === changes['src'].currentValue) {
        this.displaySrc.set(cleaned);
      }
    });
  }
}
