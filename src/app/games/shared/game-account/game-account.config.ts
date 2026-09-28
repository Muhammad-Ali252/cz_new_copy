// Instant games that open on the account page (score / Add Score / Redeem / history) when
// "Play Now" is clicked, before the game itself. Keyed by the lower-cased dashboard route.
export interface GameAccountInfo {
  gameCode: string;
  gameName: string;
  image: string;
  route: string; // real (case-sensitive) dashboard route of the game
  bgclr: string; // top banner gradient colour on this game's account/lobby page - same accent as its lobby card
  description: string;
}

const games: GameAccountInfo[] = [
  { gameCode: 'AVIATOR', gameName: 'Aviator', image: 'https://imagesdeployed.pages.dev/assets/Avaitar.png', route: 'aviator', bgclr: '#00E5FF', description: 'Watch the multiplier climb and cash out before the plane flies away.' },
  { gameCode: 'BACCARAT', gameName: 'Baccarat', image: 'https://imagesdeployed.pages.dev/assets/Baccarat.png', route: 'baccarat', bgclr: '#A855F7', description: 'A classic table game - bet Player, Banker or Tie and let the cards decide.' },
  { gameCode: 'TREASUREPICK', gameName: 'Treasure Pick', image: 'https://imagesdeployed.pages.dev/assets/treasure-card.png', route: 'treasure-pick', bgclr: '#90E0EF', description: 'Pick a chest, reveal the prize inside - instant win, instant play.' },
  { gameCode: 'DOUBLE', gameName: 'Double', image: 'https://imagesdeployed.pages.dev/assets/double.png', route: 'double', bgclr: '#A3E635', description: 'Call the colour, double your bet - a fast, simple spin.' },
  { gameCode: 'MINES', gameName: 'Mines', image: 'https://imagesdeployed.pages.dev/assets/mines.png', route: 'mines', bgclr: '#FF5252', description: 'Clear tiles for a growing multiplier - cash out before you hit a mine.' },
  { gameCode: 'PLINKO', gameName: 'Plinko', image: 'https://imagesdeployed.pages.dev/assets/plinko.png', route: 'plinko', bgclr: '#FF4FA3', description: 'Drop the ball and watch it bounce its way to a multiplier.' },
  { gameCode: 'TOSS', gameName: 'Toss', image: 'https://imagesdeployed.pages.dev/assets/toss.png', route: 'toss', bgclr: '#FDE047', description: 'Heads or tails - a quick coin flip for a quick win.' },
  { gameCode: 'SLOTS', gameName: 'Slots', image: 'https://imagesdeployed.pages.dev/assets/slots.png', route: 'slots', bgclr: '#F59E0B', description: 'Spin the reels and line up a winning combo.' },
  { gameCode: 'ROULETTE', gameName: 'Roulette', image: 'https://imagesdeployed.pages.dev/assets/roulet.png', route: 'roulette', bgclr: '#38BDF8', description: 'Place your bets and watch the wheel decide.' },
  { gameCode: 'STACKBUILDER', gameName: 'Stack Builder', image: 'https://imagesdeployed.pages.dev/assets/stack-builder.png', route: 'stack-builder', bgclr: '#FBBF24', description: 'Stack blocks higher for a bigger multiplier - one wrong drop ends the round.' },
  { gameCode: 'KENO', gameName: 'Keno', image: 'https://imagesdeployed.pages.dev/assets/keno.png', route: 'keno', bgclr: '#60A5FA', description: 'Pick your numbers and see how many match the draw.' },
  { gameCode: 'SCRATCH', gameName: 'Scratch', image: 'https://imagesdeployed.pages.dev/assets/sactrach.png', route: 'scratch', bgclr: '#FB923C', description: 'Scratch the card and reveal your prize instantly.' },
  { gameCode: 'ACEWIN', gameName: 'Ace Win', image: 'https://iideployed.pages.dev/assets/ace.png', route: 'ace-win', bgclr: '#818CF8', description: 'A fast-paced instant game with real-time payouts.' },
  { gameCode: 'SLOT777', gameName: 'Slot 777', image: 'https://iideployed.pages.dev/assets/slot777.png', route: 'slot-777', bgclr: '#F472B6', description: 'Classic 7s and bars - spin for the jackpot.' },
  { gameCode: 'CARDBRAG3', gameName: 'Card Brag 3', image: 'https://iideployed.pages.dev/assets/3cardbrag.png', route: 'card-brag-3', bgclr: '#4ADE80', description: 'Three-card brag against the house - best hand wins.' },
  { gameCode: 'SPACEHUNT', gameName: 'Space Hunt', image: 'https://iideployed.pages.dev/assets/space-hunt.png', route: 'space-hunt', bgclr: '#818CF8', description: 'Climb through space for a growing multiplier - land safely or lose it all.' },
  { gameCode: 'LUCKYTRIGGER', gameName: 'Lucky Trigger', image: 'https://iideployed.pages.dev/assets/lucky-trigger.png', route: 'lucky-trigger', bgclr: '#FCA5A5', description: 'Fire off shots for a payout - one bullet is a bomb.' },
  { gameCode: 'CASHBULL', gameName: 'CashBull', image: 'https://iideployed.pages.dev/assets/cashbull.png', route: 'cashbull', bgclr: '#86EFAC', description: 'A high-energy slot with a real chance at a big multiplier.' },
  { gameCode: 'JOKER777', gameName: 'Joker 777', image: 'https://iideployed.pages.dev/assets/joker777.png', route: 'joker-777', bgclr: '#C4B5FD', description: 'Wild jokers, classic reels - spin for a winning line.' },
  { gameCode: 'SUMDICE', gameName: 'Sum Dice', image: 'https://iideployed.pages.dev/assets/dice-roll.png', route: 'sum-dice', bgclr: '#93C5FD', description: 'Roll the dice and bet on the sum - simple, fast, instant.' },
];

export const GAME_ACCOUNT_BY_ROUTE: Record<string, GameAccountInfo> = Object.fromEntries(
  games.map((g) => [g.route.toLowerCase(), g]),
);

export function gameAccountRoute(route: string): string | null {
  const info = GAME_ACCOUNT_BY_ROUTE[(route || '').toLowerCase()];
  return info ? `/dashboard/game-account/${info.gameCode}` : null;
}

// The lobby a game's Back button returns to: that game's account page (score / Add Score / Redeem / history).
export function gameLobbyUrl(gameCode: string): string {
  return `/dashboard/game-account/${gameCode}`;
}
