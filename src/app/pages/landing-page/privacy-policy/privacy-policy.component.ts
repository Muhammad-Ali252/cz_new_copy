import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { SideBarComponent } from '../../../components/side-bar/side-bar.component';
import { HeaderComponent } from "../../../components/header/header.component";
import { FooterComponent } from "../../../components/footer/footer.component";


@Component({
  selector: 'app-privacy-policy',
    standalone: true,
  imports: [CommonModule, SideBarComponent, HeaderComponent, FooterComponent],
  templateUrl: './privacy-policy.component.html',
  styleUrl: './privacy-policy.component.scss'
})
export class PrivacyPolicyComponent {

  get layoutMode(): 'dashboard' | 'landing' {
    return localStorage.getItem('token') ? 'dashboard' : 'landing';
  }

}
