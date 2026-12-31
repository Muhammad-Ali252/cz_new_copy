import { Component, OnDestroy, OnInit, PLATFORM_ID, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { MusicService } from '../../Services/music.service';

// The vault door shown once per browser tab on the public home page: the dial turns, then the
// door splits and slides away. index.html hides the page behind it until this component is ready.
const SEEN_KEY = 'ev_vault_opened';

@Component({
  selector: 'app-vault-gate',
  standalone: true,
  templateUrl: './vault-gate.component.html',
  styleUrl: './vault-gate.component.scss',
})
export class VaultGateComponent implements OnInit, OnDestroy {
  private isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private music = inject(MusicService);
  private timer?: ReturnType<typeof setTimeout>;

  readonly visible = signal(false);
  readonly opening = signal(false);

  ngOnInit(): void {
    if (!this.isBrowser) return;
    const root = document.documentElement;
    if (!root.classList.contains('gate-boot')) return;
    this.visible.set(true);
    root.classList.add('gate-on');
    root.classList.remove('gate-boot');
  }

  open(): void {
    if (this.opening()) return;
    this.opening.set(true);
    this.music.playEffect('open');
    try {
      sessionStorage.setItem(SEEN_KEY, '1');
    } catch {
      /* private mode: the door is simply shown again next time */
    }
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.timer = setTimeout(() => this.close(), still ? 0 : 2150);
  }

  private close(): void {
    this.visible.set(false);
    document.documentElement.classList.remove('gate-on');
  }

  ngOnDestroy(): void {
    clearTimeout(this.timer);
    if (this.isBrowser) document.documentElement.classList.remove('gate-on', 'gate-boot');
  }
}
