import { Injectable } from '@angular/core';
import { Inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

@Injectable({
  providedIn: 'root',
})
export class MusicService {
  private audio: any;
  private audioBell: any;
  private isMuted = false;
  private effects: Record<string, HTMLAudioElement> = {};

  constructor(@Inject(PLATFORM_ID) private platformId: Object) {
    if (isPlatformBrowser(this.platformId)) {
      this.audio = new Audio();
      this.audioBell = new Audio();
      // Don't download the sound files until they are first played.
      this.audio.preload = 'none';
      this.audioBell.preload = 'none';
      this.audio.src = 'Audio/vault-music.mp3';
      this.audioBell.src = 'Audio/bell.wav';
      this.audio.loop = true;
      this.audio.volume = 0.32;
    }
  }

  playMusic() {
    if (isPlatformBrowser(this.platformId) && this.audio && !this.isMuted) {
      this.audio
        .play()
        .catch((error: any) => console.error('Error playing audio:', error));
    }
  }
  playBell() {
    if (isPlatformBrowser(this.platformId) && this.audioBell) {
      this.audioBell
        .play()
        .catch((error: any) => console.error('Error playing audio:', error));
    }
  }
  // Short sounds of the vault itself. They follow the same sound button as the music.
  playEffect(name: 'tick' | 'open' | 'win') {
    if (!isPlatformBrowser(this.platformId) || this.isMuted) return;
    const fx = (this.effects[name] ??= new Audio(`Audio/vault-${name}.mp3`));
    fx.volume = name === 'tick' ? 0.35 : 0.6;
    fx.currentTime = 0;
    fx.play().catch(() => undefined); // the browser may still wait for the first touch
  }
  muteUnmute() {
    if (isPlatformBrowser(this.platformId) && this.audio) {
      this.isMuted = !this.isMuted;
      if (this.isMuted) {
        this.audio.pause();
      } else {
        this.audio.play();
      }
    }
  }
  isMusicMuted(): boolean {
    return this.isMuted;
  }
}
