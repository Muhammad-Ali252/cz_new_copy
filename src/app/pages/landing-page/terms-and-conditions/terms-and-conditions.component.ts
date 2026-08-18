import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Location } from '@angular/common';
import { SideBarComponent } from '../../../components/side-bar/side-bar.component';
import { FooterComponent } from '../../../components/footer/footer.component';
import { HeaderComponent } from '../../../components/header/header.component';
import { LoaderService } from '../../../Services/loader-service.service';

@Component({
  selector: 'app-terms-and-conditions',
  standalone: true,
  imports: [CommonModule, SideBarComponent, FooterComponent, HeaderComponent],
  templateUrl: './terms-and-conditions.component.html',
  styleUrls: ['./terms-and-conditions.component.scss'],
})
export class TermsAndConditionsComponent {
  constructor(
    private location: Location,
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

  CloseModal() {
    this.location.back();
  }
}
