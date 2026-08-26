import { HttpInterceptorFn, HttpErrorResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { ErrorhandlingService } from '../error-handling.service'; 
import { Router } from '@angular/router';

export const httpErrorInterceptor: HttpInterceptorFn = (req, next) => {
  const errorService = inject(ErrorhandlingService);
  const router = inject(Router);

  return next(req).pipe(
    catchError((error: HttpErrorResponse) => {
      
  //    console.log('HTTP Error Status:', error.status);
 
      if (error.status === 401) {
        // errorService.showAlert('warning', 'Session expired. Please login again.');
        // router.navigate(['/login']);   // optional redirect
      }

      if (error.status === 404) {
        // errorService.showAlert('warning', 'Resource not found.');
      }

      if (error.status === 500) {
        // errorService.showAlert('error', 'Server error occurred.');
      }

      return throwError(() => error);
    })
  );
};