import { CommonModule, isPlatformBrowser } from '@angular/common';
import { Component, Inject, OnInit, PLATFORM_ID } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { ErrorhandlingService } from '../../Services/error-handling.service';
import { GameService } from '../../Services/game.service';
import { LoaderService } from '../../Services/loader-service.service';

interface QuickGameCard {
  id: number;
  name: string;
  image: string;
  redirectLink: string;
  bgclr: string;
  color2: string;
  color3: string;
  isSystem: boolean;
  isHot: boolean;
  bonus: number;
  provider: string;
}

@Component({
  selector: 'app-quick-games',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './quick-games.component.html',
  styleUrl: './quick-games.component.scss',
})
export class QuickGamesComponent implements OnInit {
  searchTerm: string = '';
  allGames: QuickGameCard[] = [];
  loading: boolean = false;

  constructor(
    private gameService: GameService,
    private loaderService: LoaderService,
    private errorHandling: ErrorhandlingService,
    private router: Router,
    @Inject(PLATFORM_ID) private platformId: Object
  ) { }

  ngOnInit(): void {
    this.loadGames();
  }

  get filteredGames(): QuickGameCard[] {
    const term = this.searchTerm.trim().toLowerCase();
    if (!term) return this.allGames;
    return this.allGames.filter(
      (g) =>
        g.name.toLowerCase().includes(term) ||
        g.provider?.toLowerCase().includes(term)
    );
  }

  private normalize(name: string): string {
    return (name || '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
  }

  private mapToCard(game: any, isSystem: boolean): QuickGameCard {
    return {
      id: game.id ?? 0,
      name: game.name,
      image: game.image || game.coverImage || '/Images/placeholder.png',
      redirectLink: game.downloadLink || '#',
      bgclr: game.bgclr || '#00dbde',
      color2: game.color2 || '#3333ff',
      color3: game.color3 || '#00c853',
      isSystem,
      isHot: !!game.isHot,
      bonus: game.bonus || 0,
      provider: game.provider || '',
    };
  }

  private loadGames(): void {
    this.loading = true;
    this.loaderService.show();

    const homeGames = this.gameService
      .getGames()
      .filter((g: any) => this.normalize(g.name) !== 'slots')
      .map((g: any) => this.mapToCard(g, false));

    this.allGames = this.mergeUnique(homeGames);

    this.loading = false;
    this.loaderService.hide();
  }

  private mergeUnique(games: QuickGameCard[]): QuickGameCard[] {
    const seen = new Set<string>();
    return games.filter((g) => {
      const key = this.normalize(g.name);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  onSearch(): void {
    // reactive via getter
  }

  getStatus(game: QuickGameCard): { label: string; active: boolean } {
    if (game.isSystem || game.isHot) {
      return { label: 'ACTIVE', active: true };
    }
    return { label: 'PLAY', active: false };
  }

  playGame(game: QuickGameCard): void {
    if (isPlatformBrowser(this.platformId)) {
      localStorage.setItem('GN', game.name);
    }

    const offerData = this.gameService.getArrayInLocalStorage('bis_offer');
    const matchedOffer = offerData.find(
      (g: any) => g.GameName === game.name
    );

    if (matchedOffer?.IsOnUpdate === 'True') {
      this.errorHandling.showAlert(
        'warning',
        'Game is under update!. Please try again later.'
      );
      return;
    }

    this.gameService.setGameData({
      GameName: game.name,
      GameId: game.id,
      IsOnUpdate: matchedOffer?.IsOnUpdate || 'False',
    });

    this.router.navigate(['/dashboard/credentials']);
  }
}
