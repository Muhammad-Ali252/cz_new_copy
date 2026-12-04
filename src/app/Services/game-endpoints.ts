// Routes of the bet-placing / round APIs. The names are deliberately meaningless - they must match
// the [Route]/[Http*] attributes on the backend controllers (InstantGame, GameRound, Aviator and
// BACCHRAT controllers), so change both sides together. Every other API keeps its readable name.
export const GAME_EP = {
  // InstantGameController
  instantBet: 'cedf03949509/cdff2cfe831d',

  // GameRoundController
  startRound: '456c0fb5d516/43edca9eaf8e',
  revealTile: '456c0fb5d516/1e84b2424ebf',
  cashOutRound: '456c0fb5d516/fcb043fb265c',
  settleRound: '456c0fb5d516/8dd152177ad7',
  roundKey: '456c0fb5d516/b7c41e90d2a5', // session key exchange for the encrypted round calls

  // AviatorController
  aviatorRound: '539fca4a151a/22bf1079c065',
  aviatorBet: '539fca4a151a/f3404cc04be7',
  aviatorCashOut: '539fca4a151a/84a3c37562ce',
  aviatorHistory: '539fca4a151a/9c1f0d7ab3e2',

  // BACCHRATController (older games)
  baccarat: '599fab30baf6/fcaf352a41bd',
  roulette: '599fab30baf6/905500eae152',
  plinko: '599fab30baf6/844b6cb165ad',
  keno: '599fab30baf6/d714a7db309b',
  slots: '599fab30baf6/6d91746049c2',
  double: '599fab30baf6/918906af4687',
  coin: '599fab30baf6/fffa62dd226e',
  treasurePick: '599fab30baf6/177925a09aa2',

  // NewCasualGamesController (European Roulette, Sugar Plinko, Hexa Keno)
  europeanRouletteSpin: 'f7a913c6e208/spin-roulette',
  sugarPlinkoDrop: 'f7a913c6e208/drop-plinko',
  hexaKenoPlay: 'f7a913c6e208/play-hexakeno',
} as const;

// Calls that place a bet or move a round - each one is buried in a burst of decoy requests
// (see RequestDecoyService).
export const BET_ROUTES: ReadonlySet<string> = new Set<string>([
  GAME_EP.instantBet,
  GAME_EP.startRound,
  GAME_EP.revealTile,
  GAME_EP.cashOutRound,
  GAME_EP.settleRound,
  GAME_EP.aviatorBet,
  GAME_EP.aviatorCashOut,
  GAME_EP.baccarat,
  GAME_EP.roulette,
  GAME_EP.plinko,
  GAME_EP.keno,
  GAME_EP.slots,
  GAME_EP.double,
  GAME_EP.coin,
  GAME_EP.treasurePick,
  GAME_EP.europeanRouletteSpin,
  GAME_EP.sugarPlinkoDrop,
  GAME_EP.hexaKenoPlay,
]);
