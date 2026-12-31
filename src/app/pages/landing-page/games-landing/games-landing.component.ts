import { MusicService } from '../../../Services/music.service';
import { inject,
  Component,
  ViewEncapsulation,
  ElementRef,
  ViewChild,
  AfterViewInit,
} from '@angular/core';
import { CommonModule, NgFor } from '@angular/common';
import { AutoTransparentImgComponent } from '../../../shared/auto-transparent-img/auto-transparent-img.component';
import { isWideLogo } from '../../../shared/auto-transparent-img/wide-logo-urls';
import {
  ActivatedRoute,
  NavigationEnd,
  Router,
  RouterModule,
} from '@angular/router';
import { FontAwesomeModule } from '@fortawesome/angular-fontawesome';
import { ApiCallService } from '../../../Services/api-call-service.service';
import { ErrorhandlingService } from '../../../Services/error-handling.service';
import {
  FormBuilder,
  FormGroup,
  FormsModule,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { LoaderService } from '../../../Services/loader-service.service';
import { faXmark } from '@fortawesome/free-solid-svg-icons';
import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import { TabItem } from '../../../components/tab-navigation/tab-navigation.component';
import { UtilsService } from '../../../Services/utils.service';
import { HotGamesService } from '../../../Services/hot-games.service';


import { filter, Subscription } from 'rxjs';
import { SpinnerComponent } from '../../../components/spinner/spinner.component';
import { GameService } from '../../../Services/game.service';

import { gameAccountRoute, GAME_ACCOUNT_BY_ROUTE } from '../../../games/shared/game-account/game-account.config';
import { GameEngineApiService } from '../../../Services/game-engine-api.service';

@Component({
  selector: 'app-games-landing',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    FormsModule,
    NgFor,
    FontAwesomeModule,
    RouterModule,
    AutoTransparentImgComponent,

    SpinnerComponent,

  ],
  templateUrl: './games-landing.component.html',
  styleUrl: './games-landing.component.scss',
})
export class GamesLandingComponent implements AfterViewInit {
  readonly isWideLogo = isWideLogo;
  // Vault dial: up to 8 games sit on the dial, the one at the top is shown in the centre.
  // The dial turns by dragging, by the arrows, or by tapping a game on it.
  dialRot = 0;
  dialDragging = false;
  private dialHeld = false;
  private music = inject(MusicService);
  private dialMoved = false;
  private dialLast = 0;
  private dialBox = { x: 0, y: 0 };

  get dialGames(): any[] {
    return (this.hotGames.length > 4 ? this.hotGames : this.displayedGames).slice(0, 8);
  }
  get dialStep(): number {
    return 360 / (this.dialGames.length || 1);
  }
  get dialIndex(): number {
    const n = this.dialGames.length || 1;
    return ((-Math.round(this.dialRot / this.dialStep) % n) + n) % n;
  }
  get dialCurrent(): any {
    return this.dialGames[this.dialIndex];
  }
  dialTransform(i: number): string {
    const a = i * this.dialStep - 90 + this.dialRot;
    return `rotate(${a}deg) translateX(14em) rotate(${-a}deg)${i === this.dialIndex ? ' scale(1.08)' : ''}`;
  }
  dialTurn(steps: number): void {
    if (steps) this.music.playEffect('tick');
    this.dialRot = (Math.round(this.dialRot / this.dialStep) - steps) * this.dialStep;
  }
  dialPick(i: number): void {
    if (this.dialMoved) return;
    const n = this.dialGames.length;
    let d = (i - this.dialIndex + n) % n;
    if (d > n / 2) d -= n;
    this.dialTurn(d);
  }
  dialPlay(): void {
    if (!this.dialMoved && this.dialCurrent) this.playGame(this.dialCurrent);
  }
  private dialAngle(e: PointerEvent): number {
    return (Math.atan2(e.clientY - this.dialBox.y, e.clientX - this.dialBox.x) * 180) / Math.PI;
  }
  dialDown(e: PointerEvent): void {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    this.dialBox = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    this.dialLast = this.dialAngle(e);
    this.dialHeld = true;
    this.dialMoved = false;
  }
  dialMove(e: PointerEvent): void {
    if (!this.dialHeld) return;
    let d = this.dialAngle(e) - this.dialLast;
    d = ((d + 540) % 360) - 180;
    if (!this.dialMoved) {
      if (Math.abs(d) < 4) return;
      this.dialMoved = true;
      this.dialDragging = true;
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    }
    this.dialLast += d;
    const before = this.dialIndex;
    this.dialRot += d;
    if (this.dialIndex !== before) this.music.playEffect('tick');
  }
  dialUp(): void {
    if (!this.dialHeld) return;
    this.dialHeld = false;
    if (!this.dialMoved) return;
    this.dialDragging = false;
    this.dialTurn(0);
    // the click that follows a drag must not open a game
    setTimeout(() => (this.dialMoved = false), 60);
  }
  scrollToSpin(): void {
    document.getElementById('spin-scrolling-id')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  scoreForm!: FormGroup;
  scoreCaptchaForm!: FormGroup;
  searchTerm: string = '';
  selectedMainTab: string = 'games';
  isLandingPage: boolean = true;
  // selectedLotteryTab: string = 'lotteries';

  mainTabs: TabItem[] = [
    { id: 1, label: 'Games', value: 'games', scrollingId: 'games-scroll-id' },
    {
      id: 2,
      label: 'Quick Games',
      value: 'quick',
      scrollingId: 'quick-scrolling-id',
    },
    {
      id: 3,
      label: 'Lotteries',
      value: 'lotteries',
      scrollingId: 'lottriesScrollSection',
    },
    {
      id: 4,
      label: 'Scratch Cards',
      value: 'scratch-cards',
      scrollingId: 'scratchScrollSection',
    },
    { id: 5, label: 'Spin', value: 'spin', scrollingId: 'spin-scrolling-id' },
  ];

  displayMainTabs: TabItem[] = [];

  lotteryTab: TabItem[] = [{ id: 2, label: 'Lotteries', value: 'lotteries' }];

  ScratchTab: TabItem[] = [
    { id: 3, label: 'Scratch Cards', value: 'Scratch Cards' },
  ];

  SpinnerTab: TabItem[] = [
    { id: 4, label: 'Spin', value: 'spin', scrollingId: 'spin-scrolling-id' },
  ];

  QuickgameTab: TabItem[] = [
    {
      id: 1,
      label: 'Quick Games',
      value: 'quick',
      scrollingId: 'quick-scrolling-id',
    },
  ];

  // quickGames: any[] = [
  //   {
  //     id: 5,
  //     name: 'Aviator',
  //     lookup: 'aviator',
  //     image: '/remote/imagesdeployed.pages.dev/assets/Avaitar.webp',
  //     redirectLink: '/dashboard/Avaitar',
  //     bgclr: '#00dbde',
  //     color2: '#00a0a0',
  //     color3: '#004a4a',
  //     bonus: 0,
  //     isHot: false,
  //     buttonText: 'Play'
  //   },
  //   {
  //     id: 6,
  //     name: 'Baccarat',
  //     lookup: 'bacchrat',
  //     image: '/remote/imagesdeployed.pages.dev/assets/Baccarat.webp',
  //     redirectLink: '/dashboard/Baccaret',
  //     bgclr: '#7c3aed',
  //     color2: '#6d28d9',
  //     color3: '#5b21b6',
  //     bonus: 0,
  //     isHot: false,
  //     buttonText: 'Play'
  //   },
  //   {
  //     id: 4,
  //     name: 'Treasure',
  //     lookup: 'Treasure',
  //     image: 'Images/treasure-vault.webp',
  //     redirectLink: '/dashboard/TreasurePick',
  //     bgclr: '#f59e0b',
  //     color2: '#d97706',
  //     color3: '#b45309',
  //     bonus: 0,
  //     isHot: true,
  //     buttonText: 'Play'
  //   },
  //   {
  //     id: 8,
  //     name: 'Mines',
  //     lookup: 'Mines',
  //     image: '/remote/imagesdeployed.pages.dev/assets/bomb.webp',
  //     redirectLink: '/dashboard/Mines',
  //     bgclr: '#ef4444',
  //     color2: '#dc2626',
  //     color3: '#b91c1c',
  //     bonus: 0,
  //     isHot: false,
  //     buttonText: 'Play'
  //   },
  //   {
  //     id: 9,
  //     name: 'Plinko',
  //     lookup: 'Plinko',
  //     image: '/remote/imagesdeployed.pages.dev/assets/plinko.webp',
  //     redirectLink: '/dashboard/Plinko',
  //     bgclr: '#ec4899',
  //     color2: '#db2777',
  //     color3: '#be185d',
  //     bonus: 0,
  //     isHot: false,
  //     buttonText: 'Play'
  //   },
  //   {
  //     id: 7,
  //     name: 'Roulette',
  //     lookup: 'roulette',
  //     image: '/Rouleet.webp',
  //     redirectLink: '/dashboard/Roulette',
  //     bgclr: '#06b6d4',
  //     color2: '#0891b2',
  //     color3: '#0e7490',
  //     bonus: 0,
  //     isHot: false,
  //     buttonText: 'Play'
  //   },
  //   {
  //     id: 1,
  //     name: 'Spin',
  //     lookup: 'spinner',
  //     image: 'Images/spin.webp',
  //     redirectLink: '/dashboard/spinner',
  //     bgclr: '#10b981',
  //     color2: '#059669',
  //     color3: '#047857',
  //     bonus: 0,
  //     isHot: true,
  //     buttonText: 'Play'
  //   },
  //   {
  //     id: 11,
  //     name: 'Kino',
  //     lookup: 'kino',
  //     image: '/remote/imagesdeployed.pages.dev/assets/keno.webp',
  //     redirectLink: '/dashboard/Keno',
  //     bgclr: '#3b82f6',
  //     color2: '#2563eb',
  //     color3: '#1d4ed8',
  //     bonus: 0,
  //     isHot: false,
  //     buttonText: 'Play'
  //   },
  //   {
  //     id: 3,
  //     name: 'Scratch',
  //     lookup: 'scratch',
  //     image: '/remote/imagesdeployed.pages.dev/assets/sactrach.webp',
  //     redirectLink: '/dashboard/SectrechCards',
  //     bgclr: '#f97316',
  //     color2: '#ea580c',
  //     color3: '#c2410c',
  //     bonus: 0,
  //     isHot: false,
  //     buttonText: 'Play'
  //   },
  // ];
  // redirectTo(link: string) {
  //   if (link.startsWith('http')) {
  //     window.open(link, '_blank');
  //   } else {
  //     this.router.navigate([link]);
  //   }
  // }
  quickGames: any[] = [
    {
      id: 5,
      name: 'Aviator',
      lookup: 'aviator',
      image: '/remote/imagesdeployed.pages.dev/assets/Avaitar.webp',
      redirectLink: '/dashboard/aviator',
      bgclr: '#00E5FF',
      color2: '#00B8D4',
      color3: '#006064',
      bonus: 0,
      isHot: false,
      buttonText: 'Play',
    },
    {
      id: 6,
      name: 'Baccarat',
      lookup: 'bacchrat',
      image: '/remote/imagesdeployed.pages.dev/assets/Baccarat.webp',
      redirectLink: '/dashboard/baccarat',
      bgclr: '#A855F7',
      color2: '#7E22CE',
      color3: '#4C1D95',
      bonus: 0,
      isHot: false,
      buttonText: 'Play',
    },
    {
      id: 4,
      name: 'Treasure',
      lookup: 'Treasure',
      image: '/remote/imagesdeployed.pages.dev/assets/treasure-card.webp',
      redirectLink: '/dashboard/treasure-pick',
      bgclr: '#90E0EF',
      color2: '#F59E0B',
      color3: '#B45309',
      bonus: 0,
      isHot: false,
      buttonText: 'Play',
    },
    {
      id: 8,
      name: 'Mines',
      lookup: 'Mines',
      image: '/remote/imagesdeployed.pages.dev/assets/mines.webp',
      redirectLink: '/dashboard/mines',
      bgclr: '#FF5252',
      color2: '#E53935',
      color3: '#8B0000',
      bonus: 0,
      isHot: false,
      buttonText: 'Play',
    },
    {
      id: 9,
      name: 'Plinko',
      lookup: 'Plinko',
      image: '/remote/imagesdeployed.pages.dev/assets/plinko.webp',
      redirectLink: '/dashboard/plinko',
      bgclr: '#FF4FA3',
      color2: '#EC4899',
      color3: '#9D174D',
      bonus: 0,
      isHot: false,
      buttonText: 'Play',
    },
    {
      id: 7,
      name: 'Roulette',
      lookup: 'roulette',
      image: '/remote/imagesdeployed.pages.dev/assets/roulet.webp',
      redirectLink: '/dashboard/roulette',
      bgclr: '#38BDF8',
      color2: '#0284C7',
      color3: '#075985',
      bonus: 0,
      isHot: false,
      buttonText: 'Play',
    },
    {
      id: 1,
      name: 'Spin',
      lookup: 'spinner',
      image: 'Images/spin.webp',
      redirectLink: '/dashboard/spinner',
      bgclr: '#34D399',
      color2: '#10B981',
      color3: '#065F46',
      bonus: 0,
      isHot: false,
      buttonText: 'Play',
    },
    {
      id: 11,
      name: 'Keno',
      lookup: 'kino',
      image: '/remote/imagesdeployed.pages.dev/assets/keno.webp',
      redirectLink: '/dashboard/keno',
      bgclr: '#60A5FA',
      color2: '#2563EB',
      color3: '#1E3A8A',
      bonus: 0,
      isHot: false,
      buttonText: 'Play',
    },
    {
      id: 3,
      name: 'Scratch',
      lookup: 'scratch',
      image: '/remote/imagesdeployed.pages.dev/assets/sactrach.webp',
      redirectLink: '/dashboard/SectrechCards',
      bgclr: '#FB923C',
      color2: '#F97316',
      color3: '#9A3412',
      bonus: 0,
      isHot: false,
      buttonText: 'Play',
    },
    {
      id: 21,
      name: 'Double',
      lookup: 'double',
      image: '/remote/imagesdeployed.pages.dev/assets/double.webp',
      redirectLink: '/dashboard/double',
      bgclr: '#A3E635',
      color2: '#65A30D',
      color3: '#365314',
      bonus: 0,
      isHot: false,
      buttonText: 'Play',
    },
    {
      id: 22,
      name: 'Toss',
      lookup: 'toss',
      image: '/remote/imagesdeployed.pages.dev/assets/toss.webp',
      redirectLink: '/dashboard/toss',
      bgclr: '#FDE047',
      color2: '#CA8A04',
      color3: '#713F12',
      bonus: 0,
      isHot: false,
      buttonText: 'Play',
    },
    {
      id: 23,
      name: 'Slots',
      lookup: 'slots',
      image: '/remote/imagesdeployed.pages.dev/assets/slots.webp',
      redirectLink: '/dashboard/slots',
      bgclr: '#F59E0B',
      color2: '#D97706',
      color3: '#78350F',
      bonus: 0,
      isHot: false,
      buttonText: 'Play',
    },
    {
      id: 10,
      name: 'Stack Builder',
      lookup: 'stackbuilder',
      image: '/remote/imagesdeployed.pages.dev/assets/stack-builder.webp',
      redirectLink: '/dashboard/stack-builder',
      bgclr: '#FBBF24',
      color2: '#B45309',
      color3: '#78350F',
      bonus: 0,
      isHot: false,
      buttonText: 'Play',
    },
    {
      id: 24,
      name: 'Ace Win',
      lookup: 'acewin',
      image: '/remote/iideployed.pages.dev/assets/ace.webp',
      redirectLink: '/dashboard/ace-win',
      bgclr: '#818CF8',
      color2: '#4F46E5',
      color3: '#312E81',
      bonus: 0,
      isHot: false,
      buttonText: 'Play',
    },
    {
      id: 25,
      name: 'Slot 777',
      lookup: 'slot777',
      image: '/remote/iideployed.pages.dev/assets/slot777.webp',
      redirectLink: '/dashboard/slot-777',
      bgclr: '#F472B6',
      color2: '#DB2777',
      color3: '#831843',
      bonus: 0,
      isHot: false,
      buttonText: 'Play',
    },
    {
      id: 26,
      name: 'Card Brag 3',
      lookup: 'cardbrag3',
      image: '/remote/iideployed.pages.dev/assets/3cardbrag.webp',
      redirectLink: '/dashboard/card-brag-3',
      bgclr: '#4ADE80',
      color2: '#16A34A',
      color3: '#14532D',
      bonus: 0,
      isHot: false,
      buttonText: 'Play',
    },
    {
      id: 27,
      name: 'Space Hunt',
      lookup: 'spacehunt',
      image: '/remote/iideployed.pages.dev/assets/space-hunt.webp',
      redirectLink: '/dashboard/space-hunt',
      bgclr: '#818CF8',
      color2: '#6366F1',
      color3: '#312E81',
      bonus: 0,
      isHot: false,
      buttonText: 'Play',
    },
    {
      id: 28,
      name: 'Lucky Trigger',
      lookup: 'luckytrigger',
      image: '/remote/iideployed.pages.dev/assets/lucky-trigger.webp',
      redirectLink: '/dashboard/lucky-trigger',
      bgclr: '#FCA5A5',
      color2: '#DC2626',
      color3: '#7F1D1D',
      bonus: 0,
      isHot: false,
      buttonText: 'Play',
    },
    {
      id: 29,
      name: 'CashBull',
      lookup: 'cashbull',
      image: '/remote/iideployed.pages.dev/assets/cashbull.webp',
      redirectLink: '/dashboard/cashbull',
      bgclr: '#86EFAC',
      color2: '#22C55E',
      color3: '#14532D',
      bonus: 0,
      isHot: false,
      buttonText: 'Play',
    },
    {
      id: 30,
      name: 'Joker 777',
      lookup: 'joker777',
      image: '/remote/iideployed.pages.dev/assets/joker777.webp',
      redirectLink: '/dashboard/joker-777',
      bgclr: '#C4B5FD',
      color2: '#7C3AED',
      color3: '#4C1D95',
      bonus: 0,
      isHot: false,
      buttonText: 'Play',
    },
    {
      id: 31,
      name: 'Sum Dice',
      lookup: 'sumdice',
      image: '/remote/iideployed.pages.dev/assets/dice-roll.webp',
      redirectLink: '/dashboard/sum-dice',
      bgclr: '#93C5FD',
      color2: '#3B82F6',
      color3: '#1E3A8A',
      bonus: 0,
      isHot: false,
      buttonText: 'Play',
    },
    {
      id: 32,
      name: 'Dark Castle',
      lookup: 'darkcastle',
      image: '/remote/gamelogoo.pages.dev/DarkCastle_logo.webp',
      redirectLink: '/dashboard/dark-castle',
      bgclr: '#C4B5FD',
      color2: '#8B5CF6',
      color3: '#4C1D95',
      bonus: 0,
      isHot: false,
      buttonText: 'Play',
    },
    {
      id: 33,
      name: 'Diamonds & Mines',
      lookup: 'diamondsandmines',
      image: '/remote/gamelogoo.pages.dev/diamond%20and%20mines_logo.webp',
      redirectLink: '/dashboard/diamonds-and-mines',
      bgclr: '#A5F3FC',
      color2: '#22D3EE',
      color3: '#0E7490',
      bonus: 0,
      isHot: false,
      buttonText: 'Play',
    },
    {
      id: 34,
      name: 'European Roulette',
      lookup: 'europeanroulette',
      image: '/remote/gamelogoo.pages.dev/europeanRoulette_logo.webp',
      redirectLink: '/dashboard/european-roulette',
      bgclr: '#86EFAC',
      color2: '#22C55E',
      color3: '#14532D',
      bonus: 0,
      isHot: false,
      buttonText: 'Play',
    },
    {
      id: 35,
      name: 'Hexa Keno',
      lookup: 'hexakeno',
      image: '/remote/gamelogoo.pages.dev/HexaKeno_logo.webp',
      redirectLink: '/dashboard/hexa-keno',
      bgclr: '#C7D2FE',
      color2: '#818CF8',
      color3: '#3730A3',
      bonus: 0,
      isHot: false,
      buttonText: 'Play',
    },
    {
      id: 36,
      name: 'Prism Dash',
      lookup: 'prismdash',
      image: '/remote/gamelogoo.pages.dev/prismDash_logo.webp',
      redirectLink: '/dashboard/prism-dash',
      bgclr: '#FBCFE8',
      color2: '#F472B6',
      color3: '#9D174D',
      bonus: 0,
      isHot: false,
      buttonText: 'Play',
    },
    {
      id: 37,
      name: 'Rocket Dice',
      lookup: 'rocketdice',
      image: '/remote/gamelogoo.pages.dev/RocketDice_logo.webp',
      redirectLink: '/dashboard/rocket-dice',
      bgclr: '#FED7AA',
      color2: '#FB923C',
      color3: '#9A3412',
      bonus: 0,
      isHot: false,
      buttonText: 'Play',
    },
    {
      id: 38,
      name: 'Shining Diamond',
      lookup: 'shiningdiamond',
      image: '/remote/gamelogoo.pages.dev/shiningdiamondlogo.webp',
      redirectLink: '/dashboard/shining-diamond',
      bgclr: '#BAE6FD',
      color2: '#38BDF8',
      color3: '#075985',
      bonus: 0,
      isHot: false,
      buttonText: 'Play',
    },
    {
      id: 39,
      name: 'Luxury Feast',
      lookup: 'luxuryfeast',
      image: '/remote/gamelogoo.pages.dev/LuxuryFeast_logo.webp',
      redirectLink: '/dashboard/luxury-feast',
      bgclr: '#FDE68A',
      color2: '#FBBF24',
      color3: '#92400E',
      bonus: 0,
      isHot: false,
      buttonText: 'Play',
    },
    {
      id: 40,
      name: 'Sugar Plinko',
      lookup: 'sugarplinko',
      image: '/remote/gamelogoo.pages.dev/sugar_plinko_logo.webp',
      redirectLink: '/dashboard/sugar-plinko',
      bgclr: '#FECDD3',
      color2: '#FB7185',
      color3: '#9F1239',
      bonus: 0,
      isHot: false,
      buttonText: 'Play',
    },
    {
      id: 41,
      name: 'Lucky Duck',
      lookup: 'luckyduck',
      image: '/remote/gamelogoo.pages.dev/LuckyDuck_logo.webp',
      redirectLink: '/dashboard/lucky-duck',
      bgclr: '#FEF08A',
      color2: '#FDE047',
      color3: '#854D0E',
      bonus: 0,
      isHot: false,
      buttonText: 'Play',
    },
    {
      id: 42,
      name: 'Luxury Slots',
      lookup: 'luxuryslots',
      image: '/remote/gamelogoo.pages.dev/LuxurySlots_logo.webp',
      redirectLink: '/dashboard/luxury-slots',
      bgclr: '#FDE68A',
      color2: '#D4AF37',
      color3: '#78350F',
      bonus: 0,
      isHot: false,
      buttonText: 'Play',
    },
  ];
  redirectTo(game: any) {
    if (!this.isToken) {
      this.redirectToSignUp();
      return;
    }
    // 1. Handle external links
    if (game.redirectLink.startsWith('http')) {
      window.open(game.redirectLink, '_blank');
      return;
    }
    // 2. Retrieve and parse data from LocalStorage
    const storedGames = JSON.parse(localStorage.getItem('bis_offer') || '[]');
    // 3. Find the specific game in the stored array
    // Ensure the name in quickGames matches the GameName in your local storage
    const gameStatus = storedGames.find((g: any) => g.GameName === game.lookup);
    // 4. Check if game is on update
    if (gameStatus && gameStatus.IsOnUpdate === 'True') {
      // Show error (e.g., Alert, Snackbar, or Toast)
      this.errorHandling.showAlert(
        'warning',
        'Game is under update!. Please try again later.',
      );
      return;
    }

    // 5. If everything is fine, proceed to navigate. Game Engine games (Aviator, Mines, ...) open
    // their account lobby first (Add Score / Redeem / Play Now / Play Demo), same as the old panel
    // games do their own way - gameAccountRoute() only matches those, so panel games (GameVault,
    // Juwa, ...) are untouched and keep going straight to game.redirectLink.
    const lobbyRoute = gameAccountRoute(game.redirectLink.replace('/dashboard/', ''));
    this.router.navigate([lobbyRoute ?? game.redirectLink]);
  }

  constructor(
    public router: Router,
    private route: ActivatedRoute,
    private apiCallService: ApiCallService,
    private errorHandling: ErrorhandlingService,
    private _loaderService: LoaderService,
    private fb: FormBuilder,
    private gameService: GameService,
    private breakpointObserver: BreakpointObserver,
    private _utilsService: UtilsService,
    private engine: GameEngineApiService,
    private hotGamesService: HotGamesService,
  ) {
    this.isLandingPage = this.router.url === '/';

    this.routeSub = this.router.events
      .pipe(filter((event) => event instanceof NavigationEnd))
      .subscribe(() => {
        this.checkCurrentRoute();
      });

    // Run once initially
    this.checkCurrentRoute();
    this.filterGames = [...this.allGames];
  }
  AddCaptchaPlayerModal: boolean = false;
  CloseCaptchaAddPlayer() {
    this.AddCaptchaPlayerModal = false;
    this.NewPlayerAddPayload.login_pwd = '';
    this.NewPlayerAddPayload.check_pwd = '';
    this.NewPlayerAddPayload.t = 0;
    this.NewPlayerAddPayload.account = '';
    this.NewPlayerAddPayload.agentcode = '';
  }
  // Games that carry the HOT tag, shown again in their own section below all games
  get hotGames() {
    return [
      ...this.filteredGames.filter((game: any) => !!game.isHot),
      ...this.quickGames.filter((game: any) => !game.hidden && !!game.isHot),
    ];
  }

  // Shared card click: instant games open their own route/lobby, panel games go through the Add Player / credentials flow
  playGame(game: any) {
    if (this.quickGames.includes(game)) {
      if (game.maintenance) {
        this.errorHandling.showAlert('warning', 'Game is under update!. Please try again later.');
        return;
      }
      this.redirectTo(game);
      return;
    }
    this.OnPlayNow(game);
  }

  // Tell the sidebar whether to show the "Hot Games" tab
  private lastHotCount = -1;
  ngDoCheck() {
    const count = this.hotGames.length;
    if (count !== this.lastHotCount) {
      this.lastHotCount = count;
      // deferred so the sidebar isn't changed in the middle of a change detection pass
      Promise.resolve().then(() => this.hotGamesService.setHotCount(count));
    }
  }

  get filteredGames() {
    return this.games.filter((game: any) => {
      const matchesSearch =
        !this.searchTerm ||
        game.name.toLowerCase().includes(this.searchTerm.toLowerCase()) ||
        game.provider
          .toString()
          .toLowerCase()
          .includes(this.searchTerm.toLowerCase());

      return matchesSearch;
    });
  }

  filterGames: any[] = [];
  allGames: any[] = []; // sab games
  onSearch(): void {
    const term = this.searchTerm.trim().toLowerCase();

    if (term === '') {
      // agar search empty hai to sab games wapas show karo
      this.filterGames = [...this.allGames];
    } else {
      // otherwise filter karo by name
      this.filterGames = this.allGames.filter((game) =>
        game.name.toLowerCase().includes(term),
      );
    }

    // search hone ke baad showAllGames reset kar do (taake limit se start ho)
    this.showAllGames = false;
  }

  games: any[] = [];

  private routeSub!: Subscription;
  ngOnInit() {
    // this.scoreCaptchaForm = this.fb.group({
    //   captchaCode: ['', Validators.required],
    // });

    this.games = this.gameService.getGames();
    // if (
    //   this._loaderService.getArrayInLocalStorage() &&
    //   this._loaderService.getArrayInLocalStorage()?.length > 0
    // ) {
    //   this.gameAccounts = this._loaderService.getArrayInLocalStorage();
    // } else
    this.getGameNews();
    if (this.isToken) {
      this.getGameAccount(0);
      this.loadInstantGameBadges();
    }
    this.breakpointObserver
      .observe([Breakpoints.Handset])
      .subscribe((result: any) => {
        this.isMobileScreen = result.matches;
        this.updateDisplayedTabs();
      });
    this.games.forEach((game: any) => {
      const getPlayerGames = this._loaderService.getArrayInLocalStorage();
      const matchedGame = getPlayerGames.find(
        (matchingGame: any) => matchingGame.GameName === game.name,
      );
      game.buttonText = matchedGame
        ? 'Play Now'
        : game.IsOnUpdate
          ? 'On Update'
          : 'Play';
    });
    this.scoreForm = this.fb.group({
      PlayerName: ['', Validators.required],
    });
    this.scoreCaptchaForm = this.fb.group({
      captchaCode: ['', Validators.required],
    });

    this._utilsService.getTriggerOfferHistoryObservable().subscribe(() => {
      this.getGameNews();
      if (this.isToken) this.loadInstantGameBadges();
    });
  }

  updateDisplayedTabs() {
    this.displayMainTabs = this.isMobileScreen
      ? this.mainTabs.slice(0, 2)
      : this.mainTabs;
  }

  toggleShowAllScratch() {
    this.router.navigate(['/dashboard/SectrechCards']);
  }
  checkCurrentRoute() {
    // Get current route path
    const currentUrl = this.router.url;
    const dashboardRoutes = ['/dashboard/home'];
    this.isDashboardPage = dashboardRoutes.some((path) =>
      currentUrl.includes(path),
    );
  }
  visibleGamesCount = 8;
  isDashboardPage: boolean = false;
  @ViewChild('gamesContainer') gamesContainer!: ElementRef;
  @ViewChild('miniSliderTrack') miniSliderTrack?: ElementRef<HTMLDivElement>;

  private autoSlideRafId: any;
  private autoSlideLastTs = 0;
  private isAutoSlidePaused = false;
  private readonly autoSlideSpeed = 130; // px per second

  get sliderGames() {
    return [...this.displayedGames, ...this.displayedGames];
  }

  ngAfterViewInit() {
    if (typeof requestAnimationFrame === 'undefined') return; // server pre-render
    this.autoSlideRafId = requestAnimationFrame(this.autoSlideStep);
  }

  private autoSlideStep = (timestamp: number) => {
    if (!this.autoSlideLastTs) this.autoSlideLastTs = timestamp;
    const deltaMs = timestamp - this.autoSlideLastTs;
    this.autoSlideLastTs = timestamp;

    const el = this.miniSliderTrack?.nativeElement;
    if (el && !this.isAutoSlidePaused) {
      const halfWidth = el.scrollWidth / 2;
      if (halfWidth > el.clientWidth) {
        el.scrollLeft += (this.autoSlideSpeed * deltaMs) / 1000;
        if (el.scrollLeft >= halfWidth) {
          el.scrollLeft -= halfWidth;
        }
      }
    }

    this.autoSlideRafId = requestAnimationFrame(this.autoSlideStep);
  };

  pauseAutoSlide() {
    this.isAutoSlidePaused = true;
  }

  resumeAutoSlide() {
    this.isAutoSlidePaused = false;
  }

  showMoreGames() {
    const increment = 4;
    this.visibleGamesCount = Math.min(
      this.visibleGamesCount + increment,
      this.games.length,
    );
  }

  showLessGames() {
    this.visibleGamesCount = 8;
    this.scrollToTop();
  }

  scrollToTop() {
    this.gamesContainer.nativeElement.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    });
  }

  get isToken(): boolean {
    return !!localStorage.getItem('token'); // returns true if token exists, false otherwise
  }

  redirectToSignUp() {
    const token = localStorage.getItem('token');
    if (token) {
      this.router.navigate(['/dashboard/home']);
    } else {
      this.router.navigate(['/login']);
    }
  }

  ngOnDestroy() {
    if (this.routeSub) this.routeSub.unsubscribe();
    if (this.autoSlideRafId && typeof cancelAnimationFrame !== 'undefined') cancelAnimationFrame(this.autoSlideRafId);
  }
  getGameOffers() {
    this.apiCallService
      .GetCallWithoutToken('Public/GetOfferPercentage')
      .subscribe({
        next: (response) => {
          if (response && response.responseCode === 200) {
            const apiGameData = response.data;

            this.games.forEach((game: any) => {
              const matchingOffer = apiGameData?.find(
                (offer: any) => offer.GameName === game.name,
              );

              if (matchingOffer) {
                game.offer = matchingOffer.Percentage;
              }
            });
          } else {
            this.errorHandling.handleResponseError(response);
          }
        },
        error: (error) => {
          this.errorHandling.handleHttpError(error);
        },
      });
  }

  private getInitialVisibleCount(): number {
    try {
      const w = window.innerWidth || 0;
      if (w >= 1900) {
        return 20; // lg
      }
      if (w >= 1200) {
        return 16; // lg
      }
      return 9; // small / default
    } catch (e) {
      return 10;
    }
  }

  // Load more / pagination for featured games
  showAllGames: boolean = true;
  get displayedGames() {
    const sortedGames = [...this.filteredGames].sort(
      (a, b) => b.isHot - a.isHot,
    );
    if (this.showAllGames) return sortedGames;
    const count = this.getInitialVisibleCount();
    return sortedGames.slice(0, count);
  }

  // Same hot-first ordering as displayedGames above, for the Instant Games grid.
  get displayedQuickGames() {
    return [...this.quickGames]
      .filter((g) => !g.hidden)
      .sort((a, b) => (b.isHot ? 1 : 0) - (a.isHot ? 1 : 0));
  }

  // HOT tag and bonus % on the instant game cards come from the game engine config (set by staff
  // in the admin panel's Game Engine Config screen) - never hardcoded, so a card only shows HOT or
  // a bonus badge when staff actually turned that on for that game.
  private loadInstantGameBadges(): void {
    this.engine.getAllPlayableInfo().subscribe({
      next: (r: any) => {
        if (r?.responseCode !== 200 || !Array.isArray(r.data)) return;
        const byCode = new Map<string, any>(r.data.map((x: any) => [String(x.gameCode ?? x.GameCode).toUpperCase(), x]));

        for (const game of this.quickGames) {
          const route = String(game.redirectLink || '').replace('/dashboard/', '').toLowerCase();
          const code = GAME_ACCOUNT_BY_ROUTE[route]?.gameCode;
          const cfg = code ? byCode.get(code) : undefined;
          game.isHot = !!(cfg?.isHot ?? cfg?.IsHot);
          game.hidden = !!cfg && (cfg.isActive ?? cfg.IsActive) === false;
          game.maintenance = !!cfg && (cfg.isUnderMaintenance ?? cfg.IsUnderMaintenance) === true;
          const bonus = Number(cfg?.bonusPercentage ?? cfg?.BonusPercentage ?? 0);
          game.bonus = bonus > 0 ? bonus : 0;
        }
      },
      error: () => { /* cards just show without tags */ },
    });
  }

  getCustomerID(): string | null {
    return localStorage.getItem('customerId');
  }
  getCustomerName(): string {
    return localStorage.getItem('userName') || '';
  }

  gameOffers: any;
  getGameOffersWithToken() {
    this._loaderService.show();
    this.apiCallService
      .GetCallWithToken(
        'Offer/GetOfferPercentage?customerId=' + this.getCustomerID(),
      )
      .subscribe(
        (response) => {
          if (response && response.responseCode === 200) {
            this.gameOffers = response.data;
            this._loaderService.hide();
            // Assuming `this.games` is the array where you want to patch the Percentage
            this.games.forEach((game: any) => {
              const matchingOffer = this.gameOffers.find(
                (offer: any) => offer.GameName === game.name,
              );
              // const getPlayerGames = this._loaderService.getArrayInLocalStorage();
              // const matchedGame = getPlayerGames.find(
              //   (matchingGame: any) => matchingGame.GameName === game.name
              // );
              // game.buttonText = matchedGame ? 'Play Now' : 'Add Player';
              if (matchingOffer) {
                game.offer = matchingOffer.Percentage; // Patch the percentage
              }
            });
            this._loaderService.setArrayInLocalStorage(
              'bis_offer',
              this.gameOffers,
            );
          } else {
            this._loaderService.hide();
            this.errorHandling.handleResponseError(response);
          }
        },
        (error) => {
          this._loaderService.hide();
          this.errorHandling.handleHttpError(error);
        },
      );
  }

  loadMoreGames() {
    this.showAllGames = true;
  }

  // Toggle show all / show less
  toggleShowAll() {
    this.showAllGames = !this.showAllGames;
  }

  // whether there are more games than initial visible count
  get hasMoreGames(): boolean {
    return this.filteredGames.length > this.getInitialVisibleCount();
  }
  isMobileScreen: boolean = false;
  isMobile(): boolean {
    return this.isMobileScreen;
  }
  openAddScoreModal(): void {
    this.AddPlayerNameModal = true;
  }
  AddPlayerNameModal: boolean = false;
  closeAddScoreModal(): void {
    this.AddPlayerNameModal = false;
    this.scoreForm.reset();
  }
  gameAccounts: any;

  allowedGames: string[] = [];
  getGameAccount(isAddPlayer: any) {
    const customerID = localStorage.getItem('customerId');

    const payload = 'Game/GetGameUserInfo?CustomerId=' + customerID;
    this.apiCallService.GetCallWithToken(payload).subscribe(
      (response) => {
        if (response && response.responseCode === 200) {
          this.gameAccounts = response.data;
          this._loaderService.setArrayInLocalStorage('bis_data', response.data);
          this.allowedGames = this.gameAccounts.map(
            (game: any) => game.GameName,
          );
          this.games.forEach((game: any) => {
            const getPlayerGames = response.data;
            const matchedGame = getPlayerGames.find(
              (matchingGame: any) => matchingGame.GameName === game.name,
            );
            game.buttonText = matchedGame ? 'Play Now' : 'Play';
            game.IsOnUpdate = matchedGame ? matchedGame.IsOnUpdate : 'False';
          });
          if (isAddPlayer != 0) {
            const gameOffer =
              this._loaderService.getArrayInLocalStorage('bis_offer');
            const matchedGameOffer = gameOffer.find(
              (game: any) => game.GameName === isAddPlayer,
            );
            const matchedGame = this.gameAccounts.find(
              (game: any) => game.GameName === isAddPlayer,
            );
            matchedGame.IsOnUpdate = matchedGameOffer
              ? matchedGameOffer.IsOnUpdate
              : 'False';
            this.OnPlayNow(matchedGame);
          }
        } else {
          this.errorHandling.handleResponseError(response);
        }
      },
      (error) => {
        this.errorHandling.handleHttpError(error);
      },
    );
  }
  gamename: any;
  OnPlayNow(details: any): void {
    this.gamename = details.name;
    if (!this.isToken) {
      this.redirectToSignUp();
      return;
    }

    const matchedGame = this.gameAccounts.find(
      (game: any) =>
        game.GameName === details.name || game.GameName == details.GameName,
    );

    const gameOffer = this._loaderService.getArrayInLocalStorage('bis_offer');
    const matchedGameOffer = gameOffer.find(
      (game: any) =>
        game.GameName === details.name || game.GameName == details.GameName,
    );
    // const specialGames = ['GameVault', 'Juwa', 'Vegas', 'GameRoom'];

    if (matchedGame) {
      matchedGame.IsOnUpdate = matchedGameOffer
        ? matchedGameOffer.IsOnUpdate
        : 'False';
      // Game mil gaya, ab redirect
      localStorage.setItem('GN', matchedGame.GameName);
      this.matchedGameDetails = {
        SerialNumber: matchedGame.SerialNumber,
        PlayerId: matchedGame.PlayerId,
        PlayerName: matchedGame.PlayerName,
        PlayerPassword: matchedGame.PlayerPassword,
        GameName: matchedGame.GameName,
        GameID: matchedGame.GameID,
        IsOnUpdate: matchedGame.IsOnUpdate,
      };

      this.gameService.setGameData(this.matchedGameDetails);
      this.RedirecttoCredentials();
    } else {
      if (matchedGameOffer?.IsOnUpdate === 'True') {
        this.errorHandling.showAlert(
          'warning',
          'Game is under update!. Please try again later.',
        );
        return;
      }
      // Open credentials screen so the user can create an account from the new panel
      localStorage.setItem('GN', details.name);
      this.gameService.setGameData({
        GameName: details.name,
        GameId: details.id,
        IsOnUpdate: matchedGameOffer?.IsOnUpdate || 'False',
      });
      this.RedirecttoCredentials();
    }
  }
  croswsIcon = faXmark;
  AddPlayerModal = false;
  CloseAddPlayer() {
    this.AddPlayerModal = false;
  }
  matchedGameDetails: any = null;
  NewPlayerAddPayload: any = {
    id: 0,
    // customerId: this.getCustomerID(),
    // agentcode: '',
    // t: 0,
    // account: '',
    // nickname: '',
    // rechargeAmount: '',
    // login_pwd: '',
    // check_pwd: '',
    // gameName: '',
    // gameUserID: 0,
    gameName: '',
    customerID: this.getCustomerID(),
    playerUserName: '',
    playerPassword: '',
    rechargeBalance: 0,
    gameId: 0,
  };
  OpenAddPlayer(details: any) {
    this.AddPlayerModal = true;
    this.NewPlayerAddPayload.playerUserName = '';
    this.NewPlayerAddPayload.playerPassword = '';
    // this.NewPlayerAddPayload.t = 0;
    // this.NewPlayerAddPayload.account = '';
    // this.NewPlayerAddPayload.agentcode = '';
    // this.payloadaddnewPlayer(details)
    this.NewPlayerAddPayload.gameName = details.name;
    this.NewPlayerAddPayload.id = details.id;
    this.NewPlayerAddPayload.gameId = details.id;
    this.selectedGameData = details;
  }
  selectedGameData: any;
  RedirectToSpinner() {
    this.router.navigate(['/dashboard/spinner']);
  }
  RedirecttoCredentials() {
    this.router.navigate(['/dashboard/credentials']);
  }

  onTabChange(selectedTab: TabItem) {
    this.selectedMainTab = selectedTab.value;

    // Scroll to the section smoothly
    const target = document.getElementById(selectedTab.scrollingId || '');
    if (target) {
      const offset = 90;

      const elementPosition =
        target.getBoundingClientRect().top + window.scrollY;
      const offsetPosition = elementPosition - offset;

      window.scrollTo({
        top: offsetPosition,
        behavior: 'smooth',
      });
    }
  }
  captchaImages: any;
  onPlayerSubmit() {
    this._loaderService.show();
    const payload = this.NewPlayerAddPayload;
    if (payload.playerUserName == '') {
      payload.playerUserName = this.generateGameAccountIdentifier(
        this.getCustomerName(),
        payload.gameName,
      );
    }
    if (payload.playerPassword == '') {
      this.NewPlayerAddPayload.playerPassword = this.generateGameIdentifier(
        payload.gameName,
      );
    }
    if (this.selectedGameData?.IsOnUpdate == 'True') {
      this.errorHandling.showAlert(
        'warning',
        'Game is under update!. Please try again later.',
      );
      return;
    }
    this.apiCallService
      .PostCallWithToken(payload, 'AddGameScore/CreatePanelPlayer')
      .subscribe(
        (response) => {
          if (response && response.responseCode === 200) {
            this.AddPlayerModal = false;
            // this.CloseCaptchaAddPlayer();
            this.getGameAccount(payload.gameName);
            this._loaderService.hide();
          } else {
            this.errorHandling.handleResponseError(response);
            this.AddPlayerModal = false;
            this._loaderService.hide();
          }
        },
        (error) => {
          this.errorHandling.handleHttpError(error);
          this._loaderService.hide();
          this.AddPlayerModal = false;
        },
      );
  }

  generateGameIdentifier(gameId: any): string {
    let prefix: string = this._utilsService.gameNameInitials(gameId);
    const randomDigits = Math.floor(1000 + Math.random() * 9000); // Generates a random 4-digit number
    const randomLetters =
      String.fromCharCode(97 + Math.floor(Math.random() * 26)) +
      String.fromCharCode(97 + Math.floor(Math.random() * 26)); // Generates 2 random lowercase letters

    // return `${prefix}${randomLetters}${randomDigits}`;
    const combined = `${prefix}${randomLetters}${randomDigits}`;
    return combined.charAt(0).toUpperCase() + combined.slice(1); // Ensure first character is uppercase
  }

  //   generateGameAccountIdentifier(CustomerName: string, gameId: any): string {
  //     // 1. Clean the name: Remove anything that isn't a letter or number
  //     let cleanedName = CustomerName.replace(/[^a-zA-Z0-9]/g, () => {
  //       return String.fromCharCode(97 + Math.floor(Math.random() * 26));
  //     });

  //     // --- NEW FIX START ---
  //     // if only numbers
  //     if (/^\d+$/.test(cleanedName)) {
  //       // replce first 2 with alpahbet
  //       const randomChar1 = String.fromCharCode(97 + Math.floor(Math.random() * 26));
  //       const randomChar2 = String.fromCharCode(97 + Math.floor(Math.random() * 26));

  //       cleanedName = randomChar1 + randomChar2 + cleanedName.slice(2);
  //     }
  //     // --- NEW FIX END ---

  //     // Then take the first 5 chars
  //     let prefix: string = cleanedName.slice(0, 5).toLowerCase();

  //     // 2. Pad if shorter than 5
  //     if (prefix.length < 5) {
  //       const charsNeeded = 5 - prefix.length;
  //       for (let i = 0; i < charsNeeded; i++) {
  //         prefix += String.fromCharCode(97 + Math.floor(Math.random() * 26));
  //       }
  //     }

  //     // 3. Get game initials
  //     let gameInitials: string = this._utilsService.gameNameInitials(gameId);

  //     // 4. Generate the 3 random components (2 digits, 1 letter)
  //     const digit1 = Math.floor(Math.random() * 10).toString();
  //     const digit2 = Math.floor(Math.random() * 10).toString();
  //     const letter = String.fromCharCode(97 + Math.floor(Math.random() * 26));

  //     // 5. Place them in an array and shuffle
  //     let components = [digit1, digit2, letter];
  //     for (let i = components.length - 1; i > 0; i--) {
  //       const j = Math.floor(Math.random() * (i + 1));
  //       [components[i], components[j]] = [components[j], components[i]];
  //     }

  //     // 6. Join the shuffled components and return
  //     const randomPart = components.join('');
  //     return `${prefix}${randomPart}${gameInitials}`;
  // }

  generateGameAccountIdentifier(CustomerName: string, gameId: any): string {
    // 1. Clean the name: Replace special characters with random letters
    let cleanedName = CustomerName.replace(/[^a-zA-Z0-9]/g, () => {
      return String.fromCharCode(97 + Math.floor(Math.random() * 26));
    });

    // If username starts with a number,
    // replace first 2 characters with random letters
    if (/^\d/.test(cleanedName)) {
      const randomChar1 = String.fromCharCode(
        97 + Math.floor(Math.random() * 26),
      );
      const randomChar2 = String.fromCharCode(
        97 + Math.floor(Math.random() * 26),
      );

      if (cleanedName.length >= 2) {
        cleanedName = randomChar1 + randomChar2 + cleanedName.slice(2);
      } else {
        cleanedName = randomChar1 + randomChar2;
      }
    }

    // Then take the first 5 chars
    let prefix: string = cleanedName.slice(0, 5).toLowerCase();

    // Pad if shorter than 5
    while (prefix.length < 5) {
      prefix += String.fromCharCode(97 + Math.floor(Math.random() * 26));
    }

    // Get game initials
    const gameInitials: string = this._utilsService.gameNameInitials(gameId);

    // Generate the 3 random components (2 digits, 1 letter)
    const digit1 = Math.floor(Math.random() * 10).toString();
    const digit2 = Math.floor(Math.random() * 10).toString();
    const letter = String.fromCharCode(97 + Math.floor(Math.random() * 26));

    // Shuffle components
    const components = [digit1, digit2, letter];

    for (let i = components.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [components[i], components[j]] = [components[j], components[i]];
    }

    const randomPart = components.join('');

    return `${prefix}${randomPart}${gameInitials}`;
  }

  ///////////////////////////Hitting Hot Games

  HotLottery: any;
  HotSctrach: any;
  HotSpinner: any;
  getGameNews() {
    if (this.isToken) {
      this._loaderService.show();
      this.apiCallService
        .GetCallWithToken('TestImonials/GetHotHittingGames')
        .subscribe(
          (response) => {
            if (response && response.responseCode === 200) {
              this.gameOffers = response.data;
              this._loaderService.hide();
              // Assuming `this.games` is the array where you want to patch the Percentage
              this.games.forEach((game: any) => {
                const matchingOffer = this.gameOffers.find(
                  (offer: any) => offer.GameName === game.name,
                );
                if (matchingOffer) {
                  game.isHot = matchingOffer.IsHot;
                  game.bonus = matchingOffer.Bonus;
                  game.IsOnUpdate = matchingOffer.IsOnUpdate || 'False';
                  if (matchingOffer.GameName === 'Spinner') {
                    this.HotSpinner = matchingOffer.IsHot;
                  } else if (matchingOffer.GameName === 'Lottery') {
                    this.HotLottery = matchingOffer.IsHot;
                  } else if (matchingOffer.GameName === 'ScratchCard') {
                    this.HotSctrach = matchingOffer.IsHot;
                  }
                }
              });
              this._loaderService.setArrayInLocalStorage(
                'bis_offer',
                this.gameOffers,
              );
              this.gameService.triggerUpdatedGames();
            } else {
              this._loaderService.hide();
              // this.errorHandling.handleResponseError(response);
            }
          },
          (error) => {
            this._loaderService.hide();
            // this.errorHandling.handleHttpError(error);
          },
        );
    }
  }
}
