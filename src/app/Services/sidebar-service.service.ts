import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';

@Injectable({
  providedIn: 'root',
})
export class SidebarService {
  // Mobile par by default close rakhne ke liye initial value false
  private sidebarOpen = new BehaviorSubject<boolean>(false);
  sidebarOpen$ = this.sidebarOpen.asObservable();

  toggleSidebar() {
    if (typeof window !== 'undefined') {
      if (window.innerWidth <= 768) {
        this.sidebarOpen.next(!this.sidebarOpen.value);
      }
    } else {
      this.sidebarOpen.next(!this.sidebarOpen.value);
    }
  }

  openSidebar() {
    this.sidebarOpen.next(true);
  }

  closeSidebar() {
    this.sidebarOpen.next(false);
  }

  setSidebarState(isOpen: boolean) {
    this.sidebarOpen.next(isOpen);
  }
}