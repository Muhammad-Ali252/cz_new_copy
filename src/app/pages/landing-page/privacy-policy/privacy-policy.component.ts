import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { SideBarComponent } from '../../../components/side-bar/side-bar.component';

@Component({
  selector: 'app-privacy-policy',
    standalone: true,
  imports: [CommonModule, SideBarComponent],
  templateUrl: './privacy-policy.component.html',
  styleUrl: './privacy-policy.component.scss'
})
export class PrivacyPolicyComponent {

}
