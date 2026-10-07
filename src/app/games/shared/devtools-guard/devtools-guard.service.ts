import { Injectable } from '@angular/core';

export interface DevToolsGuardHandle {
  stop(): void;
}

@Injectable({ providedIn: 'root' })
export class DevToolsGuardService {

  start(_isActive: () => boolean, _onViolation: (reason: string) => void): DevToolsGuardHandle {
    return { stop: () => {} };
  }

  isOpenNow(): boolean {
    return false;
  }
}
