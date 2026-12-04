// filepath: /H:/WordSense Projects/Social-casino_frontend/src/app/app.config.ts
import {
  ApplicationConfig,
  provideZoneChangeDetection,
  isDevMode,
} from '@angular/core';
import { provideRouter } from '@angular/router';

import { routes } from './app.routes';
import {
  provideClientHydration,
  withEventReplay,
  withHttpTransferCacheOptions,
} from '@angular/platform-browser';
import {
  provideHttpClient,
  withFetch,
  withInterceptors,
  HttpTransferCacheOptions,
} from '@angular/common/http';
import { provideToastr } from 'ngx-toastr';
import { provideServiceWorker } from '@angular/service-worker';
import { tokenRefreshInterceptor } from './Services/interceptors/token-refresh.interceptor';
import { clockDriftRetryInterceptor } from './Services/clock-drift-retry.interceptor';
import { httpErrorInterceptor } from './Services/interceptors/http-error.interceptor';

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(routes),
    provideClientHydration(
      withEventReplay(),
      withHttpTransferCacheOptions({
        includePostRequests: true,
      }),
    ),
    provideHttpClient(
      withFetch(),
      withInterceptors([tokenRefreshInterceptor, clockDriftRetryInterceptor, httpErrorInterceptor]),
    ),
    provideToastr({}),
    // provideServiceWorker('ngsw-worker.js', {
    //   enabled: true,
    //   registrationStrategy: 'registerImmediately',
    // }),
  ],
};
