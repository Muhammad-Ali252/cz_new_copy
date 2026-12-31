import { Component, Input } from '@angular/core';

// The vault side of the sign-in screens: the engraved dial with one line of text.
// Shown on wide screens only, the form keeps the whole width on a phone.
@Component({
  selector: 'app-auth-art',
  standalone: true,
  template: `
    <img class="art__logo" src="Logo/logo-opt.webp" alt="Embervault" />
    @if (photo) {
      <img class="art__photo" [class]="'art__photo--' + photo" [src]="'/vault/lady-' + photo + '.webp'" alt="" />
    } @else {
      <div class="art__dial" aria-hidden="true">
        <img class="art__ring" src="/vault/dial.webp" alt="" />
        <img class="art__stone" src="/vault/garnet.webp" alt="" />
      </div>
    }
    <p class="art__line">{{ line }}</p>
  `,
  styles: [
    `
      :host { position: relative; display: none; overflow: hidden; border-right: 3px solid var(--v-platinum);
        background: linear-gradient(rgba(38, 3, 11, 0.35), rgba(24, 2, 7, 0.6)), url("/vault/ground.webp") 62% 40% / 1500px, #7d1026; background-blend-mode: normal, hard-light; }
      @media (min-width: 900px) { :host { display: block; } }
      :host::after { content: ""; position: absolute; inset: 45% 0 0; background: linear-gradient(transparent, rgba(24, 2, 7, 0.94) 78%); pointer-events: none; }
      .art__logo { position: absolute; z-index: 2; left: 40px; top: 32px; height: 40px; width: auto; }
      .art__dial { position: absolute; left: 66%; top: 50%; width: min(84vh, 54vw); aspect-ratio: 1; transform: translate(-50%, -50%); display: grid; place-items: center; }
      .art__ring { position: absolute; inset: 0; width: 100%; height: 100%; max-width: none; filter: drop-shadow(0 40px 50px rgba(0, 0, 0, 0.6)); animation: art-turn 1.6s cubic-bezier(0.2, 0.9, 0.25, 1) both; }
      .art__stone { position: relative; width: 38.4%; height: auto; }
      .art__photo { position: absolute; inset: 0; width: 100%; height: 100%; max-width: none; object-fit: cover; animation: art-in 0.9s ease-out both; }
      .art__photo--login { object-position: 78% 30%; }
      .art__photo--key { object-position: 82% 0; }
      .art__photo--signup { object-position: 36% 0; }
      .art__line { position: absolute; z-index: 2; left: 40px; right: 40px; bottom: 36px; margin: 0; max-width: 11ch; font: 500 clamp(44px, 5vw, 76px)/1 var(--font-display); font-optical-sizing: none; color: #fff; text-wrap: balance; }
      @keyframes art-in { from { opacity: 0; transform: scale(1.04); } }
      @keyframes art-turn { from { transform: rotate(-70deg); } }
    `,
  ],
})
export class AuthArtComponent {
  @Input() line = '';
  /** Photo for this screen (public/vault/lady-*.webp); without one the dial is shown. */
  @Input() photo: '' | 'login' | 'signup' | 'key' = '';
}
