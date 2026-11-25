import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiCallService } from './api-call-service.service';
import { GAME_EP } from './game-endpoints';

// Wraps every api/GameEngine, api/GameRound and api/Aviator call behind the shared
// ApiCallService, the same way every other feature in this app talks to the backend - see
// games/services/game.service.ts for the equivalent pattern used by the existing instant games.
@Injectable({
  providedIn: 'root',
})
export class GameEngineApiService {
  private api = inject(ApiCallService);

  // ---------- Deposit / Redeem / Balance (api/GameEngine) ----------

  depositToGame(customerId: string, gameCode: string, amount: number, fundingSource: 'Wallet' | 'BonusWallet'): Observable<any> {
    return this.api.PostCallWithToken(
      { customerId, gameCode, amount, fundingSource },
      'GameEngine/DepositToGame',
    );
  }

  redeemFromGame(customerId: string, gameCode: string, amount: number): Observable<any> {
    return this.api.PostCallWithToken({ customerId, gameCode, amount }, 'GameEngine/RedeemFromGame');
  }

  getGameWalletBalance(customerId: string, gameCode: string): Observable<any> {
    return this.api.GetCallWithToken(`GameEngine/GetGameWalletBalance?customerId=${customerId}&gameCode=${gameCode}`);
  }

  // Deposit ("Score") + Redeem ledger rows for the game's account page history table.
  getGameWalletHistory(customerId: string, gameCode: string): Observable<any> {
    return this.api.GetCallWithToken(`GameEngine/GetGameWalletHistory?customerId=${customerId}&gameCode=${gameCode}`);
  }

  // Read-only preview of the redeem caps (current balance, max real-money payout given the
  // customer's level multiplier and this game's MaxRedeemCap) - mirrors Sp_GameEngine_RedeemFromGame's
  // own cap math without touching any balance, so the Redeem modal can show it before submitting.
  getRedeemLimitInfo(customerId: string, gameCode: string): Observable<any> {
    return this.api.GetCallWithToken(`GameEngine/GetRedeemLimitInfo?customerId=${customerId}&gameCode=${gameCode}`);
  }

  getPlayableInfo(gameCode: string): Observable<any> {
    return this.api.GetCallWithToken(`GameEngine/GetPlayableInfo?gameCode=${gameCode}`);
  }

  getAllPlayableInfo(): Observable<any> {
    return this.api.GetCallWithToken('GameEngine/GetAllPlayableInfo');
  }

  // ---------- Mines / Stack Builder rounds (api/GameRound) ----------

  startRound(customerId: string, gameCode: string, betAmount: number, mineCount: number): Observable<any> {
    // Stack Builder's body is sent encrypted (customer id + shared key); other round games stay readable.
    return this.api.PostCallWithToken(
      { customerId, gameCode, betAmount, mineCount },
      GAME_EP.startRound,
      gameCode === 'STACKBUILDER' ? customerId : undefined,
    );
  }

  revealTile(customerId: string, roundId: number, tileIndex: number): Observable<any> {
    return this.api.PostCallWithToken({ customerId, roundId, tileIndex }, GAME_EP.revealTile);
  }

  cashOutRound(customerId: string, roundId: number): Observable<any> {
    return this.api.PostCallWithToken({ customerId, roundId }, GAME_EP.cashOutRound);
  }

  // Closes a sequential round (Stack Builder/Space Hunt) that was climbed entirely client-side -
  // see stack-builder.component.ts's CLIENT_ONLY_PHYSICS mode. claimedLevel is never trusted past
  // the sealed outcome fixed at StartRound; playerBusted=true is trusted outright since it can
  // only ever cost the player. See GameRoundServices.SettleSequentialRound.
  settleSequentialRound(customerId: string, roundId: number, claimedLevel: number, playerBusted: boolean): Observable<any> {
    // Encrypted like StartRound (Stack Builder and Space Hunt both close their rounds through here).
    return this.api.PostCallWithToken(
      { customerId, roundId, claimedLevel, playerBusted },
      GAME_EP.settleRound,
      customerId,
    );
  }

  // ---------- Instant family (api/InstantGame) ----------

  // One endpoint for every one-bet-one-result game (slots, Ace Win, Sum Dice, Card Brag 3 ...),
  // selected by gameCode. betType is only read by games with several bet modes (Sum Dice).
  // Resolves to { isWin, outcomeKey, multiplier, winAmount, currentBalance } - see
  // InstantGameServices.PlaceBet.
  placeInstantBet(customerId: string, gameCode: string, betAmount: number, betType?: string): Observable<any> {
    return this.api.PostCallWithToken({ customerId, gameCode, betAmount, betType }, GAME_EP.instantBet);
  }

  // ---------- European Roulette / Sugar Plinko / Hexa Keno (api/NewCasualGames) ----------

  // bets: each entry is { numbers: number[] (0-36 pockets covered), amount }. Resolves to
  // { winningPocket, isWin, winAmount, totalStaked, currentBalance } - see EuropeanRouletteServices.Spin.
  spinEuropeanRoulette(customerId: string, bets: { numbers: number[]; amount: number }[]): Observable<any> {
    return this.api.PostCallWithToken(
      { customerId, bets: bets.map((b) => ({ numbers: b.numbers, amount: b.amount })) },
      GAME_EP.europeanRouletteSpin,
    );
  }

  // Resolves to { bucket, rows, multiplier, isWin, payoutAmount, currentBalance } - see SugarPlinkoServices.Drop.
  dropSugarPlinko(customerId: string, betAmount: number, rows: number): Observable<any> {
    return this.api.PostCallWithToken({ customerId, betAmount, rows }, GAME_EP.sugarPlinkoDrop);
  }

  // Resolves to { spots, hits, multiplier, isWin, payoutAmount, currentBalance } - see HexaKenoServices.Play.
  // Only the spot COUNT is sent - which specific numbers the player picked never leaves the
  // client, the server only needs to know how many to run the real hypergeometric draw.
  playHexaKeno(customerId: string, betAmount: number, spots: number): Observable<any> {
    return this.api.PostCallWithToken({ customerId, betAmount, spots }, GAME_EP.hexaKenoPlay);
  }

  // ---------- Aviator (api/Aviator) ----------

  getCurrentAviatorRound(): Observable<any> {
    return this.api.GetCallWithToken(GAME_EP.aviatorRound);
  }

  // The customer's own recent Aviator bets (newest first) for the History panel.
  getAviatorHistory(customerId: string): Observable<any> {
    return this.api.GetCallWithToken(`${GAME_EP.aviatorHistory}?customerId=${customerId}`);
  }

  placeAviatorBet(customerId: string, betAmount: number): Observable<any> {
    return this.api.PostCallWithToken({ customerId, betAmount }, GAME_EP.aviatorBet);
  }

  cashOutAviator(customerId: string, roundId: number): Observable<any> {
    return this.api.PostCallWithToken({ customerId, roundId }, GAME_EP.aviatorCashOut);
  }
}
