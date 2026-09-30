import { Injectable, inject } from '@angular/core';
import { Observable, firstValueFrom, from, throwError } from 'rxjs';
import { catchError, filter, finalize, map, shareReplay, switchMap, tap } from 'rxjs/operators';
import { HttpClient, HttpErrorResponse, HttpEventType, HttpHeaders, HttpResponse } from '@angular/common/http';
import { CryptooService } from './cryptoo.service'; // Ensure this path matches your file structure
import { encryptPayload, forgetPayloadSession, KeyExchange } from './payload-crypto';
import { RequestDecoyService } from './request-decoy.service';
import { DemoEngineService } from './demo/demo-engine.service';
import { BET_ROUTES, GAME_EP } from './game-endpoints';
import { DevToolsGuardService } from '../games/shared/devtools-guard/devtools-guard.service';

@Injectable({
  providedIn: 'root',
})
export class ApiCallService {
    
    //  private baseRoute = 'https://154.38.161.3:44364/api/';
    private baseRoute = 'https://cz.lessonplay.win/api/';
      //private baseRoute = 'https://localhost:7251/api/';

  constructor(
    private http: HttpClient,
    private crypto: CryptooService, // Injecting the time-based crypto engine
    private decoys: RequestDecoyService,
    private devToolsGuard: DevToolsGuardService,
    private demoEngine: DemoEngineService,
  ) {}

  /**
   * Helper to construct headers with dynamic time-based HMAC validation signatures
   */
  private getHeaders(payload: any, useToken: boolean): HttpHeaders {
    // 1. Generate rolling dynamic signatures
    const cryptoHeaders = this.crypto.generateSecurityHeaders(payload);

    let headerConfig: { [key: string]: string } = {
      'Content-Type': 'application/json',
      ...cryptoHeaders
    };

    // 2. Safely grab and append Bearer token if required
    if (useToken) {
      const token = localStorage.getItem('token');
      if (token) {
        headerConfig['Authorization'] = `Bearer ${token}`;
      }
    }

    return new HttpHeaders(headerConfig);
  }

  /* ==========================================
      POST CALLS
     ========================================== */
  PostCallWithoutToken<T = any>(Payload: any, apiroute: string): Observable<T> {
    const headers = this.getHeaders(Payload, false);
    const finalroute = this.baseRoute + apiroute;
    return this.http
      .post<T>(finalroute, Payload, { headers })
      .pipe(catchError(this.handleError), shareReplay());
  }

  /**
   * `encryptForCustomerId`: when set, the body is sent as an encrypted { customerId, enc } envelope
   * (see payload-crypto.ts) instead of readable JSON. Play Demo game calls are answered on the
   * device (see demo/demo-engine.service.ts) - nothing is sent to the server for those routes.
   */
  PostCallWithToken<T = any>(Payload: any, apiroute: string, encryptForCustomerId?: string | number): Observable<T> {
    if (this.demoEngine.intercepts(apiroute)) {
      return this.demoEngine.handle('POST', apiroute, Payload);
    }

    if (encryptForCustomerId !== undefined && encryptForCustomerId !== null) {
      const attempt = () =>
        from(encryptPayload(Payload, encryptForCustomerId, this.keyExchange, () => this.crypto.serverNowMs())).pipe(
          switchMap((envelope) => this.sendPost<T>(envelope, apiroute)),
        );
      // 409 = the server no longer knows our session key (restart / expiry): do a new key exchange and
      // send once more. The server answers 409 before it has done anything, so nothing is ever run twice.
      return attempt().pipe(
        catchError((err) => {
          if (err?.status === 409) {
            forgetPayloadSession(encryptForCustomerId);
            return attempt();
          }
          return throwError(() => err);
        }),
      );
    }
    return this.sendPost<T>(Payload, apiroute);
  }

  // Key exchange for the encrypted calls - see payload-crypto.ts.
  private keyExchange: KeyExchange = async (customerId, publicKey) => {
    const r: any = await firstValueFrom(this.sendPost<any>({ customerId, publicKey }, GAME_EP.roundKey));
    const d = r?.data;
    if (r?.responseCode !== 200 || !d?.kid || !d?.serverPublicKey) throw new Error('Key exchange failed');
    return { kid: d.kid, serverPublicKey: d.serverPublicKey };
  };

  private sendPost<T = any>(Payload: any, apiroute: string): Observable<T> {
    const finalroute = this.baseRoute + apiroute;

    if (!BET_ROUTES.has(apiroute)) {
      const headers = this.getHeaders(Payload, true);
      return this.http
        .post<T>(finalroute, Payload, { headers })
        .pipe(catchError(this.handleError), shareReplay());
    }

    // No bets while inspect/devtools is open (the game guard has already shown its warning).
    if (typeof window !== 'undefined' && this.devToolsGuard.isOpenNow()) {
      return throwError(() => new HttpErrorResponse({
        status: 403,
        error: { errorMessage: 'Close Developer Tools to keep playing.' },
      }));
    }

    // Bet calls: observe the request events so the second half of the decoys is released only once
    // the bet is really on the wire. HttpEventType.Sent fires right after xhr.send(), but a
    // cross-origin bet waits for its CORS preflight first, so the network tab would list the bet
    // after the "second half" decoys. The first response event (headers) is the earliest point
    // that is certainly after the bet started - see RequestDecoyService.wrap.
    return this.decoys.wrap<T>((onSent) => {
      const headers = this.getHeaders(Payload, true);
      return this.http
        .post<T>(finalroute, Payload, { headers, observe: 'events' })
        .pipe(
          tap((e) => { if (e.type === HttpEventType.ResponseHeader || e.type === HttpEventType.Response) onSent(); }),
          finalize(() => onSent()),
          filter((e): e is HttpResponse<T> => e.type === HttpEventType.Response),
          map((r) => r.body as T),
          catchError(this.handleError),
        );
    });
  }

  /* ==========================================
      GET CALLS
     ========================================== */
  GetCallWithoutToken<T = any>(apiroute: string): Observable<T> {
    const headers = this.getHeaders(null, false);
    const apiurl = this.baseRoute + apiroute;
    return this.http
      .get<T>(apiurl, { headers })
      .pipe(catchError(this.handleError), shareReplay());
  }

  GetCallWithToken<T = any>(apiroute: string): Observable<T> {
    if (this.demoEngine.intercepts(apiroute)) {
      return this.demoEngine.handle('GET', apiroute, null);
    }
    const headers = this.getHeaders(null, true);
    const apiurl = this.baseRoute + apiroute;
    return this.http
      .get<T>(apiurl, { headers })
      .pipe(catchError(this.handleError), shareReplay());
  }

  /* ==========================================
      DELETE CALLS
     ========================================== */
  DeleteCallWithoutToken<T = any>(apiroute: string): Observable<T> {
    const headers = this.getHeaders(null, false);
    const apiurl = this.baseRoute + apiroute;
    return this.http
      .delete<T>(apiurl, { headers })
      .pipe(catchError(this.handleError), shareReplay());
  }

  DeleteCallWithToken<T = any>(apiroute: string): Observable<T> {
    const headers = this.getHeaders(null, true);
    const apiurl = this.baseRoute + apiroute;
    return this.http
      .delete<T>(apiurl, { headers })
      .pipe(catchError(this.handleError), shareReplay());
  }

  /* ==========================================
      PUT CALLS
     ========================================== */
  PutCallWithoutToken<T = any>(Payload: any, apiroute: string): Observable<T> {
    const headers = this.getHeaders(Payload, false);
    const finalroute = this.baseRoute + apiroute;
    return this.http
      .put<T>(finalroute, Payload, { headers })
      .pipe(catchError(this.handleError), shareReplay());
  }

  PutCallWithToken<T = any>(Payload: any, apiroute: string): Observable<T> {
    const headers = this.getHeaders(Payload, true);
    const finalroute = this.baseRoute + apiroute;
    return this.http
      .put<T>(finalroute, Payload, { headers })
      .pipe(catchError(this.handleError), shareReplay());
  }

  /* ==========================================
      ERROR HANDLING
     ========================================== */
  /**
   * Changed from "private" to "public" to prevent TS2341 compilation errors
   * when components access this helper directly.
   */
  public handleError(error: HttpErrorResponse) {
    return throwError(() => error);
  }
}
