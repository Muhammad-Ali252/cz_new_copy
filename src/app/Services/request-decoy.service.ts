import { Injectable } from '@angular/core';
import { defer, from, Observable, switchMap } from 'rxjs';

// Wraps every bet call in 250-300 harmless requests so the real one is hard to pick out in the
// browser's network tab: about half the decoys go out first, then the bet, then the other half.
// They only fetch tiny static files from this site's own host (public/s/*), never the backend
// API. This is obscurity only - it makes the bet call harder to spot, it does not protect
// anything; every bet is still validated and decided on the server.
//
// To keep load off the web host, the decoys use a fixed pool of URLs (36 files x 8 variants = 288)
// and 'force-cache': each browser downloads a given URL once, after that the request is answered
// from its own cache (it still shows up in the network tab, but costs the server nothing).
@Injectable({ providedIn: 'root' })
export class RequestDecoyService {
  private readonly files = [
    '023077e8ca', '4c83a58285', 'aa1e510095', '8b4a08d184', '366f98d5e4', '41abde80f8',
    '4345f176d5', '2c717ac8b8', '1377821961', '562d056380', '65d3e5e956', '8a53f3b697',
    'bba0aa50ac', '19673d4ed5', '097fde1821', '6a41ebaca9', 'a7df4fed17', '883c41aaaa',
    '0b0f8045e3', 'db61452bd0', '3367ab29ad', '1d505a5bd5', '2f43c0a22e', '47e1c22288',
    '14c12b8c3b', 'afa3d2d119', '3fb5f84d60', '2b6a3c2925', '5b9ae79c80', 'e327240594',
    '62ed9af931', 'd23432286e', 'bc255c8f51', 'd8e65e9074', 'ba1005d8a9', 'fb448bca52',
  ];
  private readonly variants = 8;
  private readonly urls: string[] = this.files.flatMap((f) =>
    Array.from({ length: this.variants }, (_, v) => `/s/${f}.json?v=${v}`),
  );

  // `send` builds the real bet request and must call `onSent` once that request is certainly on the
  // wire (ApiCallService does it on the first response event; a cross-origin bet sits behind its
  // CORS preflight, so "Sent" is too early). Order on the wire:
  //   1. first half of the decoys - the bet waits until they've all answered (capped at 250ms so a
  //      cold cache or slow host can't hold a bet up),
  //   2. the bet,
  //   3. the second half of the decoys, released only once the bet is really out.
  // Timing by events instead of fixed delays is what keeps the bet in the middle regardless of
  // how long Angular/CORS take to start it.
  wrap<T>(send: (onSent: () => void) => Observable<T>): Observable<T> {
    if (typeof window === 'undefined' || typeof fetch !== 'function') return send(() => { });

    const count = 250 + Math.floor(Math.random() * 38); // 250-287 (pool holds 288)
    const half = Math.floor(count / 2);
    const picks = [...this.urls].sort(() => Math.random() - 0.5).slice(0, count);

    const firstDone = Promise.race([
      Promise.allSettled(picks.slice(0, half).map((u) => this.fire(u))),
      new Promise<void>((resolve) => setTimeout(resolve, 250)),
    ]);

    return from(firstDone).pipe(
      switchMap(() =>
        defer(() => {
          let released = false; // onSent can be called more than once (response event + finalize)
          return send(() => {
            if (released) return;
            released = true;
            picks.slice(half).forEach((u) => this.fire(u));
          });
        }),
      ),
    );
  }

  private fire(url: string): Promise<unknown> {
    return fetch(url, { cache: 'force-cache', credentials: 'omit' }).catch(() => { /* decoy only */ });
  }
}
