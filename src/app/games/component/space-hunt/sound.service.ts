import { Injectable } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Observable, throwError } from 'rxjs';
import { catchError } from 'rxjs/operators';

export interface StartGameRequest {
  userId: number;
  betAmount: number;
}

@Injectable({
  providedIn: 'root'
})
export class SoundService {
  public isMuted: boolean = false;
  private audioCtx: AudioContext | null = null;

  private initAudio(): void {
    if (!this.audioCtx) {
      const AudioContextClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.audioCtx = new AudioContextClass();
    }
    if (this.audioCtx.state === 'suspended') {
      this.audioCtx.resume();
    }
  }

  toggleMute(): boolean {
    this.isMuted = !this.isMuted;
    return this.isMuted;
  }

  getMuted(): boolean {
    return this.isMuted;
  }

  playClick(): void {
    if (this.isMuted) return;
    this.initAudio();
    if (!this.audioCtx) return;

    const osc = this.audioCtx.createOscillator();
    const gain = this.audioCtx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(600, this.audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(300, this.audioCtx.currentTime + 0.05);

    gain.gain.setValueAtTime(0.15, this.audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, this.audioCtx.currentTime + 0.05);

    osc.connect(gain);
    gain.connect(this.audioCtx.destination);

    osc.start();
    osc.stop(this.audioCtx.currentTime + 0.05);
  }

  playBetChange(): void {
    if (this.isMuted) return;
    this.initAudio();
    if (!this.audioCtx) return;

    const osc = this.audioCtx.createOscillator();
    const gain = this.audioCtx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(440, this.audioCtx.currentTime);
    osc.frequency.setValueAtTime(520, this.audioCtx.currentTime + 0.03);

    gain.gain.setValueAtTime(0.1, this.audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, this.audioCtx.currentTime + 0.06);

    osc.connect(gain);
    gain.connect(this.audioCtx.destination);

    osc.start();
    osc.stop(this.audioCtx.currentTime + 0.06);
  }

  playLaunch(): void {
    if (this.isMuted) return;
    this.initAudio();
    if (!this.audioCtx) return;

    const osc = this.audioCtx.createOscillator();
    const gain = this.audioCtx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(150, this.audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(800, this.audioCtx.currentTime + 0.4);

    gain.gain.setValueAtTime(0.2, this.audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, this.audioCtx.currentTime + 0.4);

    osc.connect(gain);
    gain.connect(this.audioCtx.destination);

    osc.start();
    osc.stop(this.audioCtx.currentTime + 0.4);
  }

  playJump(): void {
    if (this.isMuted) return;
    this.initAudio();
    if (!this.audioCtx) return;

    const osc = this.audioCtx.createOscillator();
    const gain = this.audioCtx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(320, this.audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(650, this.audioCtx.currentTime + 0.2);

    gain.gain.setValueAtTime(0.18, this.audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, this.audioCtx.currentTime + 0.2);

    osc.connect(gain);
    gain.connect(this.audioCtx.destination);

    osc.start();
    osc.stop(this.audioCtx.currentTime + 0.2);
  }

  playLand(step: number = 0): void {
    if (this.isMuted) return;
    this.initAudio();
    if (!this.audioCtx) return;

    const osc = this.audioCtx.createOscillator();
    const gain = this.audioCtx.createGain();

    const baseFreq = 400 + Math.min(step * 45, 600);
    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseFreq, this.audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.5, this.audioCtx.currentTime + 0.15);

    gain.gain.setValueAtTime(0.25, this.audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, this.audioCtx.currentTime + 0.15);

    osc.connect(gain);
    gain.connect(this.audioCtx.destination);

    osc.start();
    osc.stop(this.audioCtx.currentTime + 0.15);
  }

  playLockOn(): void {
    if (this.isMuted) return;
    this.initAudio();
    if (!this.audioCtx) return;

    const osc = this.audioCtx.createOscillator();
    const gain = this.audioCtx.createGain();

    osc.type = 'square';
    osc.frequency.setValueAtTime(900, this.audioCtx.currentTime);
    osc.frequency.setValueAtTime(1100, this.audioCtx.currentTime + 0.08);

    gain.gain.setValueAtTime(0.1, this.audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, this.audioCtx.currentTime + 0.16);

    osc.connect(gain);
    gain.connect(this.audioCtx.destination);

    osc.start();
    osc.stop(this.audioCtx.currentTime + 0.16);
  }

  playCrash(): void {
    if (this.isMuted) return;
    this.initAudio();
    if (!this.audioCtx) return;

    const osc = this.audioCtx.createOscillator();
    const gain = this.audioCtx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(120, this.audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(30, this.audioCtx.currentTime + 0.35);

    gain.gain.setValueAtTime(0.35, this.audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, this.audioCtx.currentTime + 0.35);

    osc.connect(gain);
    gain.connect(this.audioCtx.destination);

    osc.start();
    osc.stop(this.audioCtx.currentTime + 0.35);
  }

  playCashOut(): void {
    if (this.isMuted) return;
    this.initAudio();
    if (!this.audioCtx) return;

    const notes = [523.25, 659.25, 783.99, 1046.5]; // C, E, G, C arpeggio
    notes.forEach((freq, idx) => {
      const startTime = this.audioCtx!.currentTime + idx * 0.07;
      const osc = this.audioCtx!.createOscillator();
      const gain = this.audioCtx!.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, startTime);

      gain.gain.setValueAtTime(0.2, startTime);
      gain.gain.exponentialRampToValueAtTime(0.01, startTime + 0.12);

      osc.connect(gain);
      gain.connect(this.audioCtx!.destination);

      osc.start(startTime);
      osc.stop(startTime + 0.12);
    });
  }
}

export interface StartGameResponse {
  roundId: string;
  userId: number;
  betAmount: number;
  currentBalance: number;
  status: string;
  startedAt: string;
  message: string;
}

export interface CashOutGameRequest {
  roundId: string;
  claimedMultiplier?: number;
}

export interface CashOutGameResponse {
  roundId: string;
  isWin: boolean;
  claimedMultiplier?: number | string;
  crashMultiplier?: number | string;
  payoutAmount: number;
  newBalance: number;
  message: string;
}

export interface CrashGameRequest {
  roundId: string;
}

export interface CrashGameResponse {
  roundId: string;
  isCrashed: boolean;
  crashMultiplier?: number | string;
  message: string;
}

export interface WalletTransactionResponse {
  id: number;
  userId: number;
  roundId?: string;
  transactionType: string | number;
  amount: number;
  balanceBefore: number;
  balanceAfter: number;
  createdAt: string;
}

export interface BalanceResponse {
  userId: number;
  username: string;
  balance: number;
}

@Injectable({ providedIn: 'root' })
export class GameApiService {
  private readonly BASE_URL = 'http://localhost:5172/api';

  constructor(private http: HttpClient) {}

  startGame(request: StartGameRequest): Observable<StartGameResponse> {
    return this.http
      .post<StartGameResponse>(`${this.BASE_URL}/gameplay/start`, request)
      .pipe(catchError(this.handleError));
  }

  cashOut(request: CashOutGameRequest): Observable<CashOutGameResponse> {
    const payload = {
      roundId: request.roundId,
      claimedMultiplier: request.claimedMultiplier ?? 1.0
    };

    return this.http
      .post<CashOutGameResponse>(`${this.BASE_URL}/gameplay/cashout`, payload)
      .pipe(catchError(this.handleError));
  }

  markCrash(request: CrashGameRequest): Observable<CrashGameResponse> {
    return this.http
      .post<CrashGameResponse>(`${this.BASE_URL}/gameplay/crash`, request)
      .pipe(catchError(this.handleError));
  }

  getBalance(userId: number): Observable<BalanceResponse> {
    return this.http
      .get<BalanceResponse>(`${this.BASE_URL}/wallet/user/${userId}/balance`)
      .pipe(catchError(this.handleError));
  }

  deposit(userId: number, amount: number): Observable<WalletTransactionResponse> {
    return this.http
      .post<WalletTransactionResponse>(
        `${this.BASE_URL}/wallet/deposit`,
        { userId, amount }
      )
      .pipe(catchError(this.handleError));
  }

  getUserTransactions(userId: number): Observable<WalletTransactionResponse[]> {
    return this.http
      .get<WalletTransactionResponse[]>(`${this.BASE_URL}/wallet/user/${userId}/transactions`)
      .pipe(catchError(this.handleError));
  }

  private handleError(error: HttpErrorResponse): Observable<never> {
    console.error('API Error:', error);
    let errorMsg = 'Something went wrong. Please try again.';
    if (error.error) {
      if (typeof error.error === 'string') {
        errorMsg = error.error;
      } else if (error.error.message) {
        errorMsg = error.error.message;
      } else if (error.error.title) {
        errorMsg = error.error.title;
      }
    }
    return throwError(() => new Error(errorMsg));
  }
}