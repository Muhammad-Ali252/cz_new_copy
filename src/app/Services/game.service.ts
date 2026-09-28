import { EventEmitter, Injectable } from '@angular/core';
import { Observable, Subject, tap } from 'rxjs';
import { ApiCallService } from './api-call-service.service';
import { LoaderService } from './loader-service.service';
// export interface Game {
//   id: number;
//   name: string;
//   image: string;
//   offer: number;
//   buttonText: string;
//   downloadLink: string;
//   provider: string;
//   hot: string;
// }
@Injectable({
  providedIn: 'root',
})
export class GameService {
  private gameData: any;
  getGames(): any[] {
    return this.games;
  }

  getGameById(id: number): any | undefined {
    return this.games.find((game) => game.id === id);
  }
  games: any[] = [
    {
      id: 1,
      name: 'EStar',
      image: 'https://gameslogos.pages.dev/assets/estar.png',
      coverImage: 'https://gameslogos.pages.dev/assets/estar.png',
      offer: 0,
      buttonText: 'Add Player',
      downloadLink: 'https://www.estar88.club',
      provider: 'Dragon Gaming',
      isHot: false,
      bgclr: "#00B5D8",
      color2: "#023E8A",
      color3: "#0A1F33",
      description: 'Classic arcade and slot games with smooth reels and rewarding bonus rounds.'
    },
    {
      id: 2,
      name: 'GameVault',
      image: 'https://cmax-2.pages.dev/assets/game/GameVault-game.png',
      coverImage: 'https://cmax-2.pages.dev/assets/game/GameVault-game-old.png',
      provider: 'Game Vault',
      offer: 0,
      buttonText: 'Add Player',
      downloadLink: 'https://download.gamevault999.com/',
      isHot: false,
      bgclr: "#10B981",
      color2: "#065F46",
      color3: "#0A1F33",
      description: 'A premium vault of high-stakes slots and sweepstakes with real-time multiplayer action.'
    },
    {
      id: 3,
      name: 'RoyalTreasure',
      image: 'https://gameslogos.pages.dev/assets/royaltreasure.png',
      coverImage:
        'https://gameslogos.pages.dev/assets/royaltreasure.png',
      offer: 0,
      buttonText: 'Add Player',
      downloadLink: 'https://www.royaltreasure.mobi/',
      provider: 'Golden',
      isHot: false,
      bgclr: "#2563EB",
      color2: "#1E3A8A",
      color3: "#0A1F33",
      description: 'Uncover lost treasures and golden multipliers with a growing progressive jackpot.'
    },
    {
      id: 4,
      name: 'Juwa',
      image: 'https://cmax-2.pages.dev/assets/game/Juwa-game.png',
      coverImage: 'https://cmax-2.pages.dev/assets/game/Juwa-game-old.png',
      offer: 0,
      buttonText: 'Add Player',
      downloadLink: 'https://dl.juwa777.com/',
      provider: 'Juwa',
      isHot: false,
      bgclr: "#7C3AED",
      color2: "#4C1D95",
      color3: "#0A1F33",
      description: 'Fast-paced fish hunting sweepstakes with upgradeable cannons and live global lobbies.'
    },
    {
    id: 5,
      name: 'UltraThunder',
      image: 'https://gameslogos.pages.dev/assets/ultrathunder.png',
      coverImage:
        'https://gameslogos.pages.dev/assets/ultrathunder.png',
      offer: 0,
      buttonText: 'Add Player',
     downloadLink: 'https://www.ultrathunder.mobi/',
      provider: 'Master Gaming',
      isHot: false,  
       bgclr: '#00B5D8',
      color2: '#023E8A',
      color3: '#0A1F33',
    },
    {
  id: 6,
      name: 'DragonFury',
      image: 'https://gameslogos.pages.dev/assets/dragonfury.png',
      coverImage: 'https://gameslogos.pages.dev/assets/dragonfury.png',
      offer: 0,
      buttonText: 'Add Player',
      downloadLink: 'https://www.dragonfury.club/',
      provider: 'Master Gaming',
      isHot: false,
      bgclr: '#2563EB',
      color2: '#1E3A8A',
      color3: '#0A1F33',
    },
    {
      id: 7,
      name: 'Vegas',
      image: 'https://cmax-2.pages.dev/assets/game/Sweeps.png',
      coverImage: 'https://cmax-2.pages.dev/assets/game/Sweeps-old2.jpeg',
      offer: 0,
      buttonText: 'Add Player',
      downloadLink: 'http://m.lasvegassweeps.com/',
      provider: 'Master Gaming',
      isHot: false,
      bgclr: "#10B981",
      color2: "#065F46",
      color3: "#0A1F33",
      description: 'Classic Las Vegas strip energy with quick game switching and generous welcome rewards.'
    },
    {
      id: 8,
      name: 'GameRoom',
      image: 'https://cmax-2.pages.dev/assets/game/GamerRoom-game.png',
      coverImage: 'https://cmax-2.pages.dev/assets/game/GamerRoom-game-old.png',
      offer: 0,
      buttonText: 'Add Player',
      downloadLink: 'https://www.gameroom777.com/',
      provider: 'Game Vault',
      isHot: false,
      bgclr: '#2563EB',
      color2: '#1E3A8A',
      color3: '#0A1F33',
      description: 'A hub of arcade classics and fish games with leaderboards and precise controls.'
    },
    {
      id: 9,
      name: 'MilkyWay',
      image: 'https://cmax-2.pages.dev/assets/game/MilkyWays.png',
      coverImage: 'https://cmax-2.pages.dev/assets/game/MilkyWays-old2.jpg',
      offer: 0,
      buttonText: 'Add Player',
      downloadLink: 'https://milkywayapp.xyz/',
      provider: 'Milky',
      isHot: false,
      bgclr: '#7C3AED',
      color2: '#4C1D95',
      color3: '#0A1F33',
      description: 'A cosmic slot journey with multiplier cascades and daily mystery spin drops.'
    },
    {
      id: 10,
      name: 'FireKirin',
      image: 'https://cmax-2.pages.dev/assets/game/Fire.png',
      coverImage: 'https://cmax-2.pages.dev/assets/game/Fire-old2.webp',
      offer: 0,
      buttonText: 'Add Player',
      downloadLink: 'http://start.firekirin.xyz:8580/',
      provider: 'Fire Kirin',
      isHot: false,
      bgclr: '#00E5FF',
      color2: '#00838F',
      color3: '#0A1F33',
      description: 'The gold standard in fish hunting — hunt the legendary Kirin dragon for big payouts.'
    },
    {
      id: 11,
      name: 'OrionStar',
      image: 'https://cmax-2.pages.dev/assets/game/OrionStars.png',
      coverImage: 'https://cmax-2.pages.dev/assets/game/OrionStars-old2.jpg',
      offer: 0,
      buttonText: 'Add Player',
      downloadLink: 'http://start.orionstars.vip:8580/',
      provider: 'Orion',
      isHot: false,
      bgclr: '#00B5D8',
      color2: '#023E8A',
      color3: '#0A1F33',
      description: 'A sleek sweepstakes platform with fast bonus re-triggers and near-instant loading.'
    },
    {
      id: 12,
      name: 'Yolo',
      image: 'https://cmax-2.pages.dev/assets/game/yolo.png',
      coverImage: 'https://cmax-2.pages.dev/assets/game/yolo-old.jpeg',
      offer: 0,
      buttonText: 'Add Player',
      downloadLink: 'https://yolo777.game/',
      provider: 'Master Gaming',
      isHot: false,
      bgclr: '#10B981',
      color2: '#065F46',
      color3: '#0A1F33',
      description: 'High-energy neon slots with double-or-nothing modifiers and surprise tournaments.'
    },
    {
      id: 13,
      name: 'CashMachine',
      image: 'https://cmax-2.pages.dev/assets/game/cash-machine-jackpots.png',
      coverImage: 'https://cmax-2.pages.dev/assets/game/cash-machine-jackpots-old.jpg',
      offer: 0,
      buttonText: 'Add Player',
      downloadLink: 'https://www.cashmachine777.com/m',
      provider: 'Master Gaming',
      isHot: false,
      bgclr: '#2563EB',
      color2: '#1E3A8A',
      color3: '#0A1F33',
      description: 'Simple, straight-to-the-point matching slots with instant cash payouts.'
    },
    {
      id: 14,
      name: 'BlueDragon',
      image: 'https://cmax-2.pages.dev/assets/game/blue-dragon.png',
      coverImage: 'https://cmax-2.pages.dev/assets/game/blue-dragon-old.jpeg',
      offer: 0,
      buttonText: 'Add Player',
      downloadLink: 'http://app.bluedragon777.com/',
      provider: 'Master Gaming',
      isHot: false,
      bgclr: '#7C3AED',
      color2: '#4C1D95',
      color3: '#0A1F33',
      description: 'Hunt the mythical blue dragon with freeze power-ups and epic boss fights.'
    },
    {
      id: 16,
      name: 'CashVault',
      image: 'https://cmax-2.pages.dev/assets/game/cash-vault.png',
      coverImage: 'https://cmax-2.pages.dev/assets/game/cash-vault-old.jpeg',
      offer: 0,
      buttonText: 'Add Player',
      downloadLink: 'cashvault777.com',
      provider: 'Master Gaming',
      isHot: false,
      bgclr: "#00E5FF",
      color2: "#00838F",
      color3: "#0A1F33",
      description: 'Crack the vault code to unlock progressive multipliers in this quick-win sweepstakes game.'
    },
    {
      id: 17,
      name: 'MrAll',
      image: 'https://cmax-2.pages.dev/assets/game/mr-all.png',
      coverImage: 'https://cmax-2.pages.dev/assets/game/mr-all-old.jpeg',
      offer: 0,
      buttonText: 'Add Player',
      downloadLink: 'http://www.mrallinone777.com',
      provider: 'Master Gaming',
      isHot: false,
      bgclr: '#00B5D8',
      color2: '#023E8A',
      color3: '#0A1F33',
      description: 'All your favorite slots, keno, and scratchers in one convenient dashboard.'
    },
    {
      id: 18,
      name: 'CashFrenzy',
      image: 'https://cmax-2.pages.dev/assets/game/cash-frenzy.png',
      coverImage: 'https://cmax-2.pages.dev/assets/game/cash-frenzy-old.png',
      offer: 0,
      buttonText: 'Add Player',
      downloadLink: 'http://www.cashfrenzy777.com/',
      provider: 'Master Gaming',
      isHot: false,
      bgclr: '#10B981',
      color2: '#065F46',
      color3: '#0A1F33',
      description: 'Rapid free-spin cycles, hourly bonus tokens, and non-stop mini-game action.'
    },
    {
      id: 19,
      name: 'Mafia',
      image: 'https://cmax-2.pages.dev/assets/game/mafia.png',
      coverImage: 'https://cmax-2.pages.dev/assets/game/mafia-old.jpg',
      offer: 0,
      buttonText: 'Add Player',
      downloadLink: 'http://www.mafia77777.com',
      provider: 'Master Gaming',
      isHot: false,
      bgclr: '#2563EB',
      color2: '#1E3A8A',
      color3: '#0A1F33',
      description: 'Mob-themed slots with high-yield heist and getaway bonus rounds.'
    },
    {
      id: 20,
      name: 'VegasLuck',
      image: 'https://cmax-2.pages.dev/assets/game/vegas-luck.png',
      coverImage: 'https://cmax-2.pages.dev/assets/game/vegas-luck-old.jpeg',
      offer: 0,
      buttonText: 'Add Player',
      downloadLink: 'https://start.vegasluck777.com',
      provider: 'Master Gaming',
      isHot: false,
      bgclr: '#7C3AED',
      color2: '#4C1D95',
      color3: '#0A1F33',
      description: 'A lucky wheel-based slot with clover and horseshoe multipliers, built to run smoothly anywhere.'
    },
    {
      id: 22,
      name: 'WinStar',
      image: 'https://cmax-2.pages.dev/assets/game/win-star.png',
      coverImage: 'https://cmax-2.pages.dev/assets/game/win-star-old.jpeg',
      offer: 0,
      buttonText: 'Add Player',
      downloadLink: 'http://www.winstar99999.com',
      provider: 'Master Gaming',
      isHot: false,
      bgclr: '#00E5FF',
      color2: '#00838F',
      color3: '#0A1F33',
      description: 'Align star constellations for cinematic bonuses and solar-flare wild multipliers.'
    },
    {
      id: 23,
      name: 'AceClub',
      image: 'https://cmax-2.pages.dev/assets/game/ace-club.png',
      coverImage: 'https://cmax-2.pages.dev/assets/game/ace-club-old.jpeg',
      offer: 0,
      buttonText: 'Add Player',
      downloadLink: 'https://www.ace777.club',
      provider: 'Master Gaming',
      isHot: false,
      bgclr: '#00B5D8',
      color2: '#023E8A',
      color3: '#0A1F33',
      description: 'An elite lounge with high-limit blackjack and premium poker rooms, distraction-free.'
    },
    {
      id: 24,
      name: 'LuckyStar',
      image: 'https://cmax-2.pages.dev/assets/game/lucky-star.png',
      coverImage: 'https://cmax-2.pages.dev/assets/game/lucky-star-old.jpeg',
      offer: 0,
      buttonText: 'Add Player',
      downloadLink: 'https://www.luckystars.games/',
      provider: 'Master Gaming',
      isHot: false,
      bgclr: '#10B981',
      color2: '#065F46',
      color3: '#0A1F33',
      description: 'Match celestial icons in any direction for cluster payouts and chain reactions.'
    },
    {
      id: 10014,
      name: 'Juwa2',
      image: 'https://cmax-2.pages.dev/assets/game/juwa2.png',
      coverImage: 'https://cmax-2.pages.dev/assets/game/Juwa-game-old.png',
      offer: 0,
      buttonText: 'Add Player',
      downloadLink: 'https://m.juwa2.com/',
      provider: 'Juwa',
      isHot: false,
      bgclr: '#2563EB',
      color2: '#1E3A8A',
      color3: '#0A1F33',
      description: 'The HD sequel to classic fish hunting, with smarter creatures and epic kraken boss events.'
    }
  ];
  constructor(
    private apiCallService: ApiCallService,
    private loaderService: LoaderService
  ) { }
  showChat: boolean = false;
  // Setter function
  setGameData(data: any): void {
    this.gameData = data;
  }
  get SystemGames() {
    return this.systemGames;
  } private systemGames: any[] = [
    {
      id: 25,
      name: 'Aviator',
      image: 'https://imagesdeployed.pages.dev/assets/Avaitar.png',
      coverImage: 'https://imagesdeployed.pages.dev/assets/Avaitar.png',
      offer: 0,
      buttonText: 'Play Now',
      downloadLink: '/dashboard/Avaitar',
      provider: 'Master Gaming',
      isHot: true,
      bgclr: '#7C3AED', // Vibrant Crimson
      color2: '#4C1D95', // Deep Purple
      color3: '#0A1F33'  // Electric Cyan
    },
    {
      id: 26,
      name: 'Bacchrat',
      image: 'https://imagesdeployed.pages.dev/assets/Baccarat.png',
      coverImage: 'https://imagesdeployed.pages.dev/assets/Baccarat.png',
      offer: 0,
      buttonText: 'Play Now',
      downloadLink: '/dashboard/Baccaret',
      provider: 'Master Gaming',
      isHot: true,
      bgclr: '#00E5FF', // Neon Green
      color2: '#00838F', // Ice Blue
      color3: '#0A1F33'  // Electric Blue
    },
    {
      id: 27,
      name: 'Treasure',
      image: '/Images/treasure-vault.png',
      coverImage: '/Images/treasure-vault.png',
      offer: 0,
      buttonText: 'Play Now',
      downloadLink: '/dashboard/TreasurePick',
      provider: 'Master Gaming',
      isHot: true,
      bgclr: '#00B5D8', // Bright Orange
      color2: '#023E8A', // Hot Pink
      color3: '#0A1F33'  // Dark Violet
    },
    {
      id: 28,
      name: 'Mines',
      image: 'https://imagesdeployed.pages.dev/assets/bomb.png',
      coverImage: 'https://imagesdeployed.pages.dev/assets/bomb.png',
      offer: 0,
      buttonText: 'Play Now',
      downloadLink: '/dashboard/Mines',
      provider: 'Master Gaming',
      isHot: true,
      bgclr: '#10B981', // Laser Yellow
      color2: '#065F46', // Vivid Magenta
      color3: '#0A1F33'  // Intense Blue-Purple
    },
    {
      id: 29,
      name: 'Plinko',
      image: 'https://imagesdeployed.pages.dev/assets/plinko.png',
      coverImage: 'https://imagesdeployed.pages.dev/assets/plinko.png',
      offer: 0,
      buttonText: 'Play Now',
      downloadLink: '/dashboard/Plinko',
      provider: 'Master Gaming',
      isHot: true,
      bgclr: '#2563EB', // Bright Cyan
      color2: '#1E3A8A', // Pure Magenta
      color3: '#0A1F33'  // Deep Ultramarine
    },
    {
      id: 30,
      name: 'Roulette',
      image: '/Rouleet.png',
      coverImage: '/Rouleet.png',
      offer: 0,
      buttonText: 'Play Now',
      downloadLink: '/dashboard/Roulette',
      provider: 'Master Gaming',
      isHot: true,
      bgclr: '#7C3AED', // Flame Red
      color2: '#4C1D95', // Bright Violet
      color3: '#0A1F33'  // Midnight Blue
    },
    {
      id: 32,
      name: 'Kino',
      image: 'https://imagesdeployed.pages.dev/assets/keno.png',
      coverImage: 'https://imagesdeployed.pages.dev/assets/keno.png',
      offer: 0,
      buttonText: 'Play Now',
      downloadLink: '/dashboard/Keno',
      provider: 'Master Gaming',
      isHot: true,
      bgclr: '#00E5FF', // Lime Green
      color2: '#00838F', // Cyan Glow
      color3: '#0A1F33'  // Deep Sea Navy
    },
    {
      id: 33,
      name: 'Scratch',
      image: 'https://imagesdeployed.pages.dev/assets/sactrach.png',
      coverImage: 'https://imagesdeployed.pages.dev/assets/sactrach.png',
      offer: 0,
      buttonText: 'Play Now',
      downloadLink: '/dashboard/SectrechCards',
      provider: 'Master Gaming',
      isHot: true,
      bgclr: '#00B5D8', // Neon Pink
      color2: '#023E8A', // Neon Orange
      color3: '#0A1F33'  // Rich Royal Purple
    },
    {
      id: 34,
      name: 'Spinner',
      image: '/Images/spin.png',
      coverImage: '/Images/spin.png',
      offer: 0,
      buttonText: 'Play Now',
      downloadLink: '/dashboard/spinner',
      provider: 'Master Gaming',
      isHot: true,
      bgclr: '#10B981', // Mint Aqua
      color2: '#065F46', // Dark Velvet Purple
      color3: '#0A1F33'  // Near Black
    },
  ];
  // Getter function
  getGameData(): any {
    return this.gameData;
  }
  //   Funtion call service use
  private triggerSubject = new EventEmitter<void>();

  triggerFunction() {
    // Check if the function is already in the process of being triggered
    this.triggerSubject.emit();
  }

  getTriggerObservable() {
    return this.triggerSubject.asObservable();
  }
  //   Funtion call service use
  private triggerChatSubject = new EventEmitter<void>();

  triggerShowChatFunction() {
    // Check if the function is already in the process of being triggered
    this.triggerChatSubject.emit();
  }

  getTriggerShowChatObservable() {
    return this.triggerChatSubject.asObservable();
  }
  getCustomerID(): string {
    return localStorage.getItem('customerId') || '';
  }
  setArrayInLocalStorage(data: any[]) {
    localStorage.setItem('bis_data', JSON.stringify(data));
  }
  getArrayInLocalStorage(locale: string): any[] {
    return JSON.parse(localStorage.getItem(locale) || '[]');
  }

  //   Funtion call service use Game Updates
  private triggerGetHotHittingGames = new EventEmitter<void>();

  triggerHotHittingGames() {
    this.triggerGetHotHittingGames.emit();
  }

  getTriggerHotHittingGamesObservable() {
    return this.triggerGetHotHittingGames.asObservable();
  }
  //   Funtion call service use Game Updates
  private triggerGetUpdatedGames = new EventEmitter<void>();

  triggerUpdatedGames() {
    this.triggerGetUpdatedGames.emit();
  }

  getTriggerUpdatedGamesObservable() {
    return this.triggerGetUpdatedGames.asObservable();
  }
  getHotHittingGames(): void {
    this.apiCallService
      .GetCallWithToken('TestImonials/GetHotHittingGames')
      .subscribe({
        next: (response: any) => {
          if (response?.responseCode === 200) {
            this.loaderService.setArrayInLocalStorage(
              'bis_offer',
              response.data ?? []
            );

            this.triggerUpdatedGames(); // runtime update
          }
        },
        error: (error) => {
          console.error('Failed to load hot hitting games', error);
        },
      });
  }

  /////////////////////geter setter for balance

  private _balance!: number;

  // Getter to retrieve the balance
  get balance(): number {
    return this._balance;
  }

  // Setter to update the balance
  set balance(value: number) {
    this._balance = value;
  }

  // Function to handle wallet values Start
  // private actionSource = new Subject<void>(); // Can pass data if needed
  // action$ = this.actionSource.asObservable();

  // triggerAction() {
  //   this.actionSource.next(); // Notify subscribers
  // }
  // Function to handle wallet values End

  saveTotalBalance(totalBalance: number) {
    localStorage.setItem('totalBalance', totalBalance.toString());
  }

  getTotalBalance(): number {
    const totalBalance = localStorage.getItem('totalBalance');
    return totalBalance ? parseFloat(totalBalance) : 0;
  }
}
