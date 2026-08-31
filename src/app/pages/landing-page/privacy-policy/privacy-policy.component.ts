import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { SideBarComponent } from '../../../components/side-bar/side-bar.component';
import { HeaderComponent } from '../../../components/header/header.component';
import { FooterComponent } from '../../../components/footer/footer.component';
import { LoaderService } from '../../../Services/loader-service.service';

@Component({
  selector: 'app-privacy-policy',
  standalone: true,
  imports: [CommonModule, SideBarComponent, HeaderComponent, FooterComponent],
  templateUrl: './privacy-policy.component.html',
  styleUrl: './privacy-policy.component.scss',
})
export class PrivacyPolicyComponent {
  constructor(
    // private location: Location,
    private loaderService: LoaderService,
  ) {}
  ngAfterViewInit(): void {
    //Called after ngAfterContentInit when the component's view has been initialized. Applies to components only.
    //Add 'implements AfterViewInit' to the class.
    if (this.layoutMode === 'dashboard') {
      setTimeout(() => {
        this.loaderService.triggerFunction();
        this.loaderService.triggerWalletFunction();
      }, 1000);
    }
  }

  get layoutMode(): 'dashboard' | 'landing' {
    return localStorage.getItem('token') ? 'dashboard' : 'landing';
  }
}
