import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Location } from '@angular/common';
import { SideBarComponent } from '../../../components/side-bar/side-bar.component';
import { FooterComponent } from "../../../components/footer/footer.component";
import { HeaderComponent } from "../../../components/header/header.component";

@Component({
  selector: 'app-terms-and-conditions',
  standalone: true,
  imports: [CommonModule, SideBarComponent, FooterComponent, HeaderComponent],
  templateUrl: './terms-and-conditions.component.html',
  styleUrls: ['./terms-and-conditions.component.scss']
})
export class TermsAndConditionsComponent {

  constructor(private location: Location) { }

  get layoutMode(): 'dashboard' | 'landing' {
    return localStorage.getItem('token') ? 'dashboard' : 'landing';
  }

  CloseModal() {
    this.location.back();
  }

}
