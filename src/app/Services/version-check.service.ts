import { inject, Injectable, NgZone, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

@Injectable({ providedIn: 'root' })
export class VersionCheckService {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly zone = inject(NgZone);
  private currentVersion: number | null = null;

  startChecking(): void {
    if (!isPlatformBrowser(this.platformId)) return;

    this.fetchVersion().then(v => { this.currentVersion = v; });

    this.zone.runOutsideAngular(() => {
      setInterval(() => this.checkAndReload(), 60_000);

      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') this.checkAndReload();
      });
    });
  }

  private async fetchVersion(): Promise<number | null> {
    try {
      const res = await fetch('/version.json?t=' + Date.now(), { cache: 'no-store' });
      if (!res.ok) return null;
      const data = await res.json();
      return data?.version ?? null;
    } catch {
      return null;
    }
  }

  private async checkAndReload(): Promise<void> {
    const latest = await this.fetchVersion();
    if (latest === null) return;
    if (this.currentVersion === null) { this.currentVersion = latest; return; }
    if (latest > this.currentVersion) {
      this.currentVersion = latest;
      this.zone.run(() => window.location.reload());
    }
  }
}
