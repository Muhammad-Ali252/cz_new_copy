import { RenderMode, ServerRoute } from '@angular/ssr';

export const serverRoutes: ServerRoute[] = [
  {
    path: 'dashboard/game-account/:gameCode',
    renderMode: RenderMode.Client
  },
  {
    path: 'dashboard/buy-now/:cardData',
    renderMode: RenderMode.Server
  },
  {
    path: 'dashboard/complaints/:id',
    renderMode: RenderMode.Client
  },
  {
    path: '**',
    renderMode: RenderMode.Server
  }
];
