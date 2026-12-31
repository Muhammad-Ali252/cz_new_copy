import { Injectable, inject } from '@angular/core';
import { EMPTY, Observable, firstValueFrom, from, throwError } from 'rxjs';
import { catchError, filter, finalize, map, shareReplay, switchMap, tap } from 'rxjs/operators';
import { HttpClient, HttpErrorResponse, HttpEventType, HttpHeaders, HttpResponse } from '@angular/common/http';
import { CryptooService } from './cryptoo.service'; // Ensure this path matches your file structure
import { encryptPayload, forgetPayloadSession, KeyExchange } from './payload-crypto';
import { RequestDecoyService } from './request-decoy.service';
import { DemoEngineService } from './demo/demo-engine.service';
import { BET_ROUTES, GAME_EP } from './game-endpoints';
import { GlobalSecurityService } from './global-security.service';

@Injectable({
  providedIn: 'root',
})
export class ApiCallService {

    //  private baseRoute = 'https://154.38.161.3:44364/api/';
     // private baseRoute = 'https://cz.lessonplay.win/api/';
      private baseRoute = 'https://casinozedev.lessonplay.win/api/';
      // private baseRoute = 'https://localhost:7251/api/';

  constructor(
    private http: HttpClient,
    private crypto: CryptooService, // Injecting the time-based crypto engine
    private decoys: RequestDecoyService,
    private demoEngine: DemoEngineService,
    private globalSecurity: GlobalSecurityService,
  ) {}

  /**
   * Last line of defense: re-checks for an open inspector synchronously, right before a request
   * would otherwise leave the browser. Covers the case where devtools was already open before this
   * tab navigated here (e.g. pasted into an already-inspected tab) - the 400ms interval in
   * GlobalSecurityService may not have ticked yet, but no request should still be allowed to hit
   * the network tab. On a hit, runs the full lockdown (wipe storage, overlay, redirect, toast) and
   * returns an observable that errors instead of ever calling HttpClient.
   */
  private inspectionBlocked<T>(): Observable<T> | null {
    if (typeof window === 'undefined') return null;
    if (this.globalSecurity.canProceed()) return null;

    return throwError(() => new HttpErrorResponse({
      status: 403,
      error: { errorMessage: 'Unusual activity detected. Please reload and avoid irregular activity.' },
    })) as Observable<T>;
  }

  /**
   * The home page calls these account-only routes even for visitors who are not logged in.
   * Without a login token the server can only answer 401/500, which shows up as errors in
   * the browser console, so they are skipped until the visitor has a token.
   */
  private static readonly LOGIN_ONLY_ROUTES = [
    'PromoWheel/GetMyPromoWheelHistory',
    'PromoWheel/GetMyActiveWheel',
    'PaymentMethod/GetDirectCreditPromoAvailability',
    'KYC/GetCustomerKYCStatus',
  ];

  private noToken<T>(apiroute: string): Observable<T> | null {
    if (!ApiCallService.LOGIN_ONLY_ROUTES.some((r) => apiroute.startsWith(r))) return null;
    let token: string | null = null;
    try {
      token = typeof localStorage === 'undefined' ? null : localStorage.getItem('token');
    } catch {
      token = null;
    }
    return token ? null : (EMPTY as Observable<T>);
  }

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
    const blocked = this.inspectionBlocked<T>();
    if (blocked) return blocked;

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
    const blocked = this.inspectionBlocked<T>();
    if (blocked) return blocked;

    if (this.demoEngine.intercepts(apiroute)) {
      return this.demoEngine.handle('POST', apiroute, Payload);
    }

    const skip = this.noToken<T>(apiroute);
    if (skip) return skip;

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

    // No calls at all while inspect/devtools is open - covers both plain POSTs and bet routes.
    const blocked = this.inspectionBlocked<T>();
    if (blocked) return blocked;

    if (!BET_ROUTES.has(apiroute)) {
      const headers = this.getHeaders(Payload, true);
      return this.http
        .post<T>(finalroute, Payload, { headers })
        .pipe(catchError(this.handleError), shareReplay());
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
    const blocked = this.inspectionBlocked<T>();
    if (blocked) return blocked;

    const headers = this.getHeaders(null, false);
    const apiurl = this.baseRoute + apiroute;
    return this.http
      .get<T>(apiurl, { headers })
      .pipe(catchError(this.handleError), shareReplay());
  }

  GetCallWithToken<T = any>(apiroute: string): Observable<T> {
    const blocked = this.inspectionBlocked<T>();
    if (blocked) return blocked;

    if (this.demoEngine.intercepts(apiroute)) {
      return this.demoEngine.handle('GET', apiroute, null);
    }

    const skip = this.noToken<T>(apiroute);
    if (skip) return skip;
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
    const blocked = this.inspectionBlocked<T>();
    if (blocked) return blocked;

    const headers = this.getHeaders(null, false);
    const apiurl = this.baseRoute + apiroute;
    return this.http
      .delete<T>(apiurl, { headers })
      .pipe(catchError(this.handleError), shareReplay());
  }

  DeleteCallWithToken<T = any>(apiroute: string): Observable<T> {
    const blocked = this.inspectionBlocked<T>();
    if (blocked) return blocked;

    const skip = this.noToken<T>(apiroute);
    if (skip) return skip;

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
    const blocked = this.inspectionBlocked<T>();
    if (blocked) return blocked;

    const headers = this.getHeaders(Payload, false);
    const finalroute = this.baseRoute + apiroute;
    return this.http
      .put<T>(finalroute, Payload, { headers })
      .pipe(catchError(this.handleError), shareReplay());
  }

  PutCallWithToken<T = any>(Payload: any, apiroute: string): Observable<T> {
    const blocked = this.inspectionBlocked<T>();
    if (blocked) return blocked;

    const skip = this.noToken<T>(apiroute);
    if (skip) return skip;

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
