import { Injectable, Inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import * as FingerprintJS from '@fingerprintjs/fingerprintjs';

/**
 * Provides a stable per-device identifier. The fingerprint is sent at signup so the
 * backend can limit how many customer accounts one device may create.
 * If fingerprinting fails we return '' (no limit is applied) rather than a weak value
 * that could wrongly block unrelated users.
 */
@Injectable({
  providedIn: 'root'
})
export class DeviceIdService {
  private storageKey = 'device_id';
  private cachedFingerprint = '';
  private isBrowser: boolean;

  constructor(@Inject(PLATFORM_ID) private platformId: object) {
    this.isBrowser = isPlatformBrowser(this.platformId);
  }

  async getDeviceId(): Promise<string> {
    if (!this.isBrowser) {
      return '';
    }
    try {
      let deviceId = localStorage.getItem(this.storageKey);
      if (!deviceId || deviceId.length < 10) {
        deviceId = (typeof crypto !== 'undefined' && (crypto as any).randomUUID)
          ? crypto.randomUUID()
          : `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}-${Math.random().toString(16).slice(2)}`;
        localStorage.setItem(this.storageKey, deviceId);
      }
      return deviceId;
    } catch {
      return '';
    }
  }

  async getDeviceFingerprint(): Promise<string> {
    if (!this.isBrowser) {
      return '';
    }
    if (this.cachedFingerprint) {
      return this.cachedFingerprint;
    }
    try {
      const fp = await FingerprintJS.load({ delayFallback: 50 });
      const result = await fp.get();
      if (result && result.visitorId) {
        this.cachedFingerprint = result.visitorId;
        return this.cachedFingerprint;
      }
    } catch (e) {
      console.warn('Device fingerprint unavailable (blocked by browser/extension).', e);
    }
    return '';
  }
}
