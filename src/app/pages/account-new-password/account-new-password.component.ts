import { AuthArtComponent } from '../../components/auth-art/auth-art.component';
import {
  Component,
  OnInit,
  Inject,
  PLATFORM_ID,
  ChangeDetectorRef,
} from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { Location } from '@angular/common';
import {
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { Router } from '@angular/router';
import { ApiCallService } from '../../Services/api-call-service.service';
import { LoaderService } from '../../Services/loader-service.service';
import { ErrorhandlingService } from '../../Services/error-handling.service';
import { ToastrService } from 'ngx-toastr';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { SignUpPopUpComponent } from '../signup/sign-up-pop-up/sign-up-pop-up.component';

@Component({
  selector: 'app-account-new-password',
  standalone: true,
  imports: [AuthArtComponent, CommonModule, ReactiveFormsModule],
  templateUrl: './account-new-password.component.html',
  styleUrls: ['./account-new-password.component.scss'],
})
export class AccountNewPasswordComponent implements OnInit {
  passwordForm!: FormGroup;
  isBrowser: boolean;
  showPassword: boolean = false;
  email: string = '';
  username: string = '';

  constructor(
    private location: Location,
    private fb: FormBuilder,
    private router: Router,
    private apiCallService: ApiCallService,
    private loaderService: LoaderService,
    private errorHandler: ErrorhandlingService,
    private toaster: ToastrService,
    private cdr: ChangeDetectorRef,
    private dialog: MatDialog,
    @Inject(PLATFORM_ID) private platformId: Object,
  ) {
    this.isBrowser = isPlatformBrowser(this.platformId);
  }

  ngOnInit(): void {
    this.email = localStorage.getItem('email') || '';
    this.username = localStorage.getItem('userName') || '';

    this.passwordForm = this.fb.group({
      email: [this.email, [Validators.required, Validators.email]],
      username: [this.username, [Validators.required]],
      password: ['', [Validators.required, Validators.minLength(6)]],
    });
  }

  get f() {
    return this.passwordForm.controls;
  }

  togglePassword() {
    this.showPassword = !this.showPassword;
  }

  onSubmit() {
    if (this.passwordForm.invalid) {
      this.passwordForm.markAllAsTouched();
      return;
    }

    const payload = {
      email: this.passwordForm.get('email')?.value,
      username: this.passwordForm.get('username')?.value,
      password: this.passwordForm.get('password')?.value,
    };

    this.loaderService.show();
    this.cdr.detectChanges();
    this.cdr.markForCheck();

    this.apiCallService
      .PostCallWithoutToken(payload, 'User/SendMailToVerifyUser')
      .subscribe({
        next: (response: any) => {
          this.loaderService.hide();
          if (response?.responseCode === 200) {
            this.toaster.success(
              response?.responseMessage ||
                'Verification code sent to your email.',
              'Success',
            );
            localStorage.setItem('isAccountVerified', 'true');
            this.openOtpPopup();
          } else {
            this.errorHandler.handleResponseError(response);
          }
        },
        error: (error: any) => {
          this.loaderService.hide();
          this.errorHandler.handleHttpError(error);
        },
      });
  }

  openOtpPopup() {
    const dialogRef = this.dialog.open(SignUpPopUpComponent, {
      width: '400px',
      disableClose: true,
      panelClass: 'otp-verification-dialog',
      data: {
        email: this.passwordForm.get('email')?.value,
        isGoogleLogin: false,
        isAccountVerified: true,
      },
    });

    dialogRef.afterClosed().subscribe(() => {
      this.location.back();
    });
  }

  goBack() {
    this.location.back();
  }
}
