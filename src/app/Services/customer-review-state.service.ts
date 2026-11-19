import { Injectable, inject } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';
import { ApiCallService } from './api-call-service.service';

@Injectable({
  providedIn: 'root',
})
export class CustomerReviewStateService {
  private api = inject(ApiCallService);
  private isBannedSubject = new BehaviorSubject<boolean>(false);
  public isBanned$: Observable<boolean> = this.isBannedSubject.asObservable();

  get isBanned(): boolean {
    return this.isBannedSubject.value;
  }

  checkReviewStatus(): void {
    // localStorage only exists in the browser (not during server-side rendering)
    if (typeof localStorage === 'undefined') return;
    const token = localStorage.getItem('token');
    if (!token) return;

    this.api.PostCallWithToken({ PageNumber: 1, PageSize: 10 }, 'CustomerReview/GetMyReviews').subscribe({
      next: (res: any) => {
        if (res?.responseCode === 200 && res.data) {
          const items = res.data.Items ?? [];
          const banned = res.data.IsBanned === true || items.some((r: any) => r.Status === 'Banned');
          this.isBannedSubject.next(banned);
        }
      },
      error: () => {},
    });
  }

  setBanned(banned: boolean): void {
    this.isBannedSubject.next(banned);
  }
}
