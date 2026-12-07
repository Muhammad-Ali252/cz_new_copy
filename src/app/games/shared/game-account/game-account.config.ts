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
  { gameCode: 'AVIATOR', gameName: 'Aviator', image: '/remote/imagesdeployed.pages.dev/assets/Avaitar.webp', route: 'aviator', bgclr: '#00E5FF', description: 'Watch the multiplier climb and cash out before the plane flies away.' },
  { gameCode: 'BACCARAT', gameName: 'Baccarat', image: '/remote/imagesdeployed.pages.dev/assets/Baccarat.webp', route: 'baccarat', bgclr: '#A855F7', description: 'A classic table game - bet Player, Banker or Tie and let the cards decide.' },
  { gameCode: 'TREASUREPICK', gameName: 'Treasure Pick', image: '/remote/imagesdeployed.pages.dev/assets/treasure-card.webp', route: 'treasure-pick', bgclr: '#90E0EF', description: 'Pick a chest, reveal the prize inside - instant win, instant play.' },
  { gameCode: 'DOUBLE', gameName: 'Double', image: '/remote/imagesdeployed.pages.dev/assets/double.webp', route: 'double', bgclr: '#A3E635', description: 'Call the colour, double your bet - a fast, simple spin.' },
  { gameCode: 'MINES', gameName: 'Mines', image: '/remote/imagesdeployed.pages.dev/assets/mines.webp', route: 'mines', bgclr: '#FF5252', description: 'Clear tiles for a growing multiplier - cash out before you hit a mine.' },
  { gameCode: 'PLINKO', gameName: 'Plinko', image: '/remote/imagesdeployed.pages.dev/assets/plinko.webp', route: 'plinko', bgclr: '#FF4FA3', description: 'Drop the ball and watch it bounce its way to a multiplier.' },
  { gameCode: 'TOSS', gameName: 'Toss', image: '/remote/imagesdeployed.pages.dev/assets/toss.webp', route: 'toss', bgclr: '#FDE047', description: 'Heads or tails - a quick coin flip for a quick win.' },
  { gameCode: 'SLOTS', gameName: 'Slots', image: '/remote/imagesdeployed.pages.dev/assets/slots.webp', route: 'slots', bgclr: '#F59E0B', description: 'Spin the reels and line up a winning combo.' },
  { gameCode: 'ROULETTE', gameName: 'Roulette', image: '/remote/imagesdeployed.pages.dev/assets/roulet.webp', route: 'roulette', bgclr: '#38BDF8', description: 'Place your bets and watch the wheel decide.' },
  { gameCode: 'STACKBUILDER', gameName: 'Stack Builder', image: '/remote/imagesdeployed.pages.dev/assets/stack-builder.webp', route: 'stack-builder', bgclr: '#FBBF24', description: 'Stack blocks higher for a bigger multiplier - one wrong drop ends the round.' },
  { gameCode: 'KENO', gameName: 'Keno', image: '/remote/imagesdeployed.pages.dev/assets/keno.webp', route: 'keno', bgclr: '#60A5FA', description: 'Pick your numbers and see how many match the draw.' },
  { gameCode: 'SCRATCH', gameName: 'Scratch', image: '/remote/imagesdeployed.pages.dev/assets/sactrach.webp', route: 'scratch', bgclr: '#FB923C', description: 'Scratch the card and reveal your prize instantly.' },
  { gameCode: 'ACEWIN', gameName: 'Ace Win', image: '/remote/iideployed.pages.dev/assets/ace.webp', route: 'ace-win', bgclr: '#818CF8', description: 'A fast-paced instant game with real-time payouts.' },
  { gameCode: 'SLOT777', gameName: 'Slot 777', image: '/remote/iideployed.pages.dev/assets/slot777.webp', route: 'slot-777', bgclr: '#F472B6', description: 'Classic 7s and bars - spin for the jackpot.' },
  { gameCode: 'CARDBRAG3', gameName: 'Card Brag 3', image: '/remote/iideployed.pages.dev/assets/3cardbrag.webp', route: 'card-brag-3', bgclr: '#4ADE80', description: 'Three-card brag against the house - best hand wins.' },
  { gameCode: 'SPACEHUNT', gameName: 'Space Hunt', image: '/remote/iideployed.pages.dev/assets/space-hunt.webp', route: 'space-hunt', bgclr: '#818CF8', description: 'Climb through space for a growing multiplier - land safely or lose it all.' },
  { gameCode: 'LUCKYTRIGGER', gameName: 'Lucky Trigger', image: '/remote/iideployed.pages.dev/assets/lucky-trigger.webp', route: 'lucky-trigger', bgclr: '#FCA5A5', description: 'Fire off shots for a payout - one bullet is a bomb.' },
  { gameCode: 'CASHBULL', gameName: 'CashBull', image: '/remote/iideployed.pages.dev/assets/cashbull.webp', route: 'cashbull', bgclr: '#86EFAC', description: 'A high-energy slot with a real chance at a big multiplier.' },
  { gameCode: 'JOKER777', gameName: 'Joker 777', image: '/remote/iideployed.pages.dev/assets/joker777.webp', route: 'joker-777', bgclr: '#C4B5FD', description: 'Wild jokers, classic reels - spin for a winning line.' },
  { gameCode: 'SUMDICE', gameName: 'Sum Dice', image: '/remote/iideployed.pages.dev/assets/dice-roll.webp', route: 'sum-dice', bgclr: '#93C5FD', description: 'Roll the dice and bet on the sum - simple, fast, instant.' },
  { gameCode: 'DARKCASTLE', gameName: 'Dark Castle', image: '/remote/gamelogoo.pages.dev/DarkCastle_logo.webp', route: 'dark-castle', bgclr: '#8B5CF6', description: 'Spin the reels of a haunted castle for a run of escalating prizes.' },
  { gameCode: 'DIAMONDSANDMINES', gameName: 'Diamonds & Mines', image: '/remote/gamelogoo.pages.dev/diamond%20and%20mines_logo.webp', route: 'diamonds-and-mines', bgclr: '#22D3EE', description: 'Clear tiles for a growing multiplier - cash out before you hit a mine.' },
  { gameCode: 'EUROPEANROULETTE', gameName: 'European Roulette', image: '/remote/gamelogoo.pages.dev/europeanRoulette_logo.webp', route: 'european-roulette', bgclr: '#22C55E', description: 'A single-zero wheel, genuinely random every spin - place your bets.' },
  { gameCode: 'HEXAKENO', gameName: 'Hexa Keno', image: '/remote/gamelogoo.pages.dev/HexaKeno_logo.webp', route: 'hexa-keno', bgclr: '#818CF8', description: 'Pick your numbers and see how many match the real draw.' },
  { gameCode: 'PRISMDASH', gameName: 'Prism Dash', image: '/remote/gamelogoo.pages.dev/prismDash_logo.webp', route: 'prism-dash', bgclr: '#F472B6', description: 'Clear checkpoints for an escalating multiplier - cash out before you bust.' },
  { gameCode: 'ROCKETDICE', gameName: 'Rocket Dice', image: '/remote/gamelogoo.pages.dev/RocketDice_logo.webp', route: 'rocket-dice', bgclr: '#FB923C', description: 'Bet over or under on the roll, then risk it for double or nothing.' },
  { gameCode: 'SHININGDIAMOND', gameName: 'Shining Diamond', image: '/remote/gamelogoo.pages.dev/shiningdiamondlogo.webp', route: 'shining-diamond', bgclr: '#38BDF8', description: 'Line up the gems for a shining payout.' },
  { gameCode: 'LUXURYFEAST', gameName: 'Luxury Feast', image: '/remote/gamelogoo.pages.dev/LuxuryFeast_logo.webp', route: 'luxury-feast', bgclr: '#FBBF24', description: 'A lavish feast of reels - spin for a Hold & Win-style jackpot.' },
  { gameCode: 'SUGARPLINKO', gameName: 'Sugar Plinko', image: '/remote/gamelogoo.pages.dev/sugar_plinko_logo.webp', route: 'sugar-plinko', bgclr: '#FB7185', description: 'Drop the ball through the pegs and watch it bounce to a multiplier.' },
  { gameCode: 'LUCKYDUCK', gameName: 'Lucky Duck', image: '/remote/gamelogoo.pages.dev/LuckyDuck_logo.webp', route: 'lucky-duck', bgclr: '#FDE047', description: 'A sunny poolside slot - spin the reels for a lucky payout.' },
  { gameCode: 'LUXURYSLOTS', gameName: 'Luxury Slots', image: '/remote/gamelogoo.pages.dev/LuxurySlots_logo.webp', route: 'luxury-slots', bgclr: '#D4AF37', description: 'High-roller symbols on the reels - spin for the luxury jackpot.' },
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
