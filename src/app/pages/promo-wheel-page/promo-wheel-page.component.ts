import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { PromoWheelComponent } from '../../common/promo-wheel/promo-wheel.component';

// Standalone full page for the admin-targeted Promo Wheel
// (/dashboard/promo-wheel), reached via the global popup's "Go to Promo
// Wheel" CTA. Kept fully separate from components/spinner/* (the existing
// daily Free Spin wheel/page) - this just wraps the shared app-promo-wheel
// component with [inline]="true" so it renders the full wheel + history
// panel instead of the small announcement popup.
@Component({
  selector: 'app-promo-wheel-page',
  standalone: true,
  imports: [CommonModule, PromoWheelComponent],
  templateUrl: './promo-wheel-page.component.html',
})
export class PromoWheelPageComponent {}
