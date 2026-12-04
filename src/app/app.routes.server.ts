import { RenderMode, ServerRoute } from '@angular/ssr';

// The home page ("/") is pre-rendered at build time, so it shows instantly before the
// app's JavaScript runs. Every other page renders in the browser, as before.
export const serverRoutes: ServerRoute[] = [
  {
    path: '',
    renderMode: RenderMode.Prerender
  },
  {
    path: '**',
    renderMode: RenderMode.Client
  }
];
