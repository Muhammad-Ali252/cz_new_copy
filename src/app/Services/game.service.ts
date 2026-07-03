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
      name: 'EGame',
      image: 'https://cmax-2.pages.dev/assets/game/Egame.png',
      coverImage: 'https://cmax-2.pages.dev/assets/game/Egame.jpeg',
      offer: 0,
      buttonText: 'Add Player',
      downloadLink: 'https://www.egame99.club/',
      provider: 'Dragon Gaming',
      isHot: false,
      bgclr: "#FDBB2D",
      color2: "#D00000",
      color3: "#7B1FA2"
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
      bgclr: "#00dbde",
      color2: "#4facfe",
      color3: "#00c853"
    },
    {
      id: 3,
      name: 'GoldenTreasure',
      image: 'https://cmax-2.pages.dev/assets/game/GoldenTreasure-game.png',
      coverImage:
        'https://cmax-2.pages.dev/assets/game/GoldenTreasure-game-old.png',
      offer: 0,
      buttonText: 'Add Player',
      downloadLink: 'https://www.goldentreasure.mobi/',
      provider: 'Golden',
      isHot: false,
      bgclr: "#00dbde",
      color2: "#ffcc00",
      color3: "#00c853"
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
      bgclr: "#00dbde",
      color2: "#00c853",
      color3: "#7B1FA2"
    },
    {
      id: 5,
      name: 'UltraPanda',
      image: 'https://cmax-2.pages.dev/assets/game/UltraPanda-game.png',
      coverImage:
        'https://cmax-2.pages.dev/assets/game/UltraPanda-game-old.png',
      offer: 0,
      buttonText: 'Add Player',
      downloadLink: 'https://www.ultrapanda.mobi/',
      provider: 'Master Gaming',
      isHot: false,
      bgclr: "#FF4B6E",
      color2: "#8A4DFF",
      color3: "#2196F3"
    },
    {
      id: 6,
      name: 'VBLink',
      image: 'https://cmax-2.pages.dev/assets/game/Vblink.png',
      coverImage: 'https://cmax-2.pages.dev/assets/game/VbLink-old2.jpg',
      offer: 0,
      buttonText: 'Add Player',
      downloadLink: 'https://www.vblink777.club/',
      provider: 'Master Gaming',
      isHot: false,
      bgclr: '#00dbde',
      color2: '#00d2ff',
      color3: '#7B1FA2'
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
      bgclr: "#8E54E9",
      color2: "#6A11CB",
      color3: "#FF8C00"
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
      bgclr: '#00dbde',
      color2: '#fc00ff',
      color3: '#00c853'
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
      bgclr: '#00dbde',
      color2: '#ffd200',
      color3: '#00c853'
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
      bgclr: '#00dbde',
      color2: '#e100ff',
      color3: '#00c853'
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
      bgclr: '#00dbde',
      color2: '#afa16a',
      color3: '#00c853'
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
      bgclr: '#00dbde',
      color2: '#0575e6',
      color3: '#00c853'
    },
    {
      id: 13,
      name: 'CashMachine',
      image: 'https://cmax-2.pages.dev/assets/game/cash-machine-jackpots.png',
      coverImage:
        'https://cmax-2.pages.dev/assets/game/cash-machine-jackpots-old.jpg',
      offer: 0,
      buttonText: 'Add Player',
      downloadLink: 'https://www.cashmachine777.com/m',
      provider: 'Master Gaming',
      isHot: false,
      bgclr: '#00dbde',
      color2: '#5b86e5',
      color3: '#00c853'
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
      bgclr: '#00dbde',
      color2: '#fa71cd',
      color3: '#00c853'
    },
    // {
    //   id: 15,
    //   name: 'RiverPay',
    //   image: 'https://cmax-2.pages.dev/assets/game/river-pay.png',
    //   coverImage: 'https://cmax-2.pages.dev/assets/game/river-pay-old.jpeg',
    //   offer: 0,
    //   buttonText: 'Add Player',
    //   downloadLink: 'https://bet777.eu/',
    //   provider: 'Master Gaming',
    //   isHot: false,
    // },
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
      bgclr: "#8E54E9",
      color2: "#6A11CB",
      color3: "#FF8C00"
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
      bgclr: '#00dbde',
      color2: '#5fe3fa',
      color3: '#00c853'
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
      bgclr: '#00dbde',
      color2: '#4a00e0',
      color3: '#00c853'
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
      bgclr: '#00dbde',
      color2: '#1E1CB0',
      color3: '#00c853'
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
      bgclr: '#00dbde',
      color2: '#99f2c8',
      color3: '#00c853'
    },
    // {
    //   id: 21,
    //   name: 'Gem',
    //   image: 'https://cmax-2.pages.dev/assets/game/gem.png',
    //   coverImage: 'https://cmax-2.pages.dev/assets/game/gem-old.png',
    //   offer: 0,
    //   buttonText: 'Add Player',
    //   downloadLink: 'https://www.gem77777.com',
    //   provider: 'Master Gaming',
    //   isHot: false,
    // },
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
      bgclr: '#00dbde',
      color2: '#f9d423',
      color3: '#00c853'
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
      bgclr: '#00dbde',
      color2: '#D9ECC7',
      color3: '#00c853'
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
      bgclr: '#00dbde',
      color2: '#00ffe0',
      color3: '#00c853'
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
      bgclr: '#00dbde',
      color2: '#00c853',
      color3: '#7B1FA2'
    },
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
  }
  private systemGames: any[] = [
    {
      id: 25,
      name: 'Aviator',
      image: '/Images/Avaitar.png',
      coverImage: '/Images/Avaitar.png',
      offer: 0,
      buttonText: 'Play Now',
      downloadLink: '/dashboard/Avaitar',
      provider: 'Master Gaming',
      isHot: true,
      bgclr: '#00dbde',
      color2: '#00ffe0'
    },
    {
      id: 26,
      name: 'Bacchrat',
      image: '/Images/Baccarat.png',
      coverImage: '/Images/Baccarat.png',
      offer: 0,
      buttonText: 'Play Now',
      downloadLink: '/dashboard/Baccaret',
      provider: 'Master Gaming',
      isHot: true,
      bgclr: '#00dbde',
      color2: '#00ffe0'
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
      bgclr: '#00dbde',
      color2: '#00ffe0'
    },
    {
      id: 28,
      name: 'Mines',
      image: '/bomb.png',
      coverImage: '/bomb.png',
      offer: 0,
      buttonText: 'Play Now',
      downloadLink: '/dashboard/Mines',
      provider: 'Master Gaming',
      isHot: true,
      bgclr: '#00dbde',
      color2: '#00ffe0'
    },
    {
      id: 29,
      name: 'Plinko',
      image: '/plinko.png',
      coverImage: '/plinko.png',
      offer: 0,
      buttonText: 'Play Now',
      downloadLink: '/dashboard/Plinko',
      provider: 'Master Gaming',
      isHot: true,
      bgclr: '#00dbde',
      color2: '#00ffe0'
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
      bgclr: '#00dbde',
      color2: '#00ffe0'
    },
    // {
    //   id: 31,
    //   name: 'Stack Builder',
    //   image: '/Images/stack-builder.png',
    //   coverImage: '/Images/stack-builder.png',
    //   offer: 0,
    //   buttonText: 'Play Now',
    //   downloadLink: '/dashboard/StackBuilder',
    //   provider: 'Master Gaming',
    //   isHot: true,
    //   bgclr: '#00dbde',
    //   color2: '#00ffe0'
    // },
    {
      id: 32,
      name: 'Kino',
      image: '/Images/keno.png',
      coverImage: '/Images/keno.png',
      offer: 0,
      buttonText: 'Play Now',
      downloadLink: '/dashboard/Keno',
      provider: 'Master Gaming',
      isHot: true,
      bgclr: '#00dbde',
      color2: '#00ffe0'
    },
    {
      id: 33,
      name: 'Scratch',
      image: '/Images/sactrach.png',
      coverImage: '/Images/sactrach.png',
      offer: 0,
      buttonText: 'Play Now',
      downloadLink: '/dashboard/SectrechCards',
      provider: 'Master Gaming',
      isHot: true,
      bgclr: '#00dbde',
      color2: '#00ffe0'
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
      bgclr: '#00dbde',
      color2: '#00ffe0'
    },
  ]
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
  getCustomerID(): number {
    return Number(localStorage.getItem('customerId')?.length);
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
