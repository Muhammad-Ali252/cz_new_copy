import { Component, EventEmitter, Input, OnChanges, OnInit, Output, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiCallService } from '../../../Services/api-call-service.service';
import { ToastrService } from 'ngx-toastr';
import { WithdrawOtpPopupComponent } from './withdraw-otp-popup.component';

@Component({
  selector: 'app-withdraw-tag',
  standalone: true,
  imports: [CommonModule, FormsModule, WithdrawOtpPopupComponent],
  templateUrl: './withdraw-tag.component.html',
  styleUrls: ['./withdraw-tag.component.scss'],
})
export class WithdrawTagComponent implements OnInit, OnChanges {
  @Input() tagType: string = 'Chime';
  @Input() customerId: string = '';
  @Output() verifiedChange = new EventEmitter<{ tag: string; accountTitle: string } | null>();

  savedTag: { tag: string; accountTitle: string } | null = null;
  editing = false;
  tagInput = '';
  accountTitleInput = '';
  showOtpPopup = false;
  otpError = '';
  submitting = false;
  loaded = false;

  constructor(
    private apiCallService: ApiCallService,
    private toastr: ToastrService,
  ) {}

  ngOnInit() {
    this.fetchTag();
  }

  ngOnChanges(changes: SimpleChanges) {
    if ((changes['customerId'] || changes['tagType']) && this.customerId) {
      this.fetchTag();
    }
  }

  // Same field names/labels the old free-text inputs used, so returning customers see no
  // change other than it now being saved instead of retyped every time.
  get tagLabel(): string {
    return 'ACCOUNT NAME';
  }

  get tagPlaceholder(): string {
    return 'Full Name';
  }

  get accountTitleLabel(): string {
    return this.tagType === 'Paypal' ? 'YOUR PAYPAL EMAIL' : 'EMAIL / ACCOUNT TITLE';
  }

  get accountTitlePlaceholder(): string {
    return this.tagType === 'Paypal' ? 'yourname@email.com' : 'Enter account title';
  }

  fetchTag() {
    if (!this.customerId) return;
    this.apiCallService
      .GetCallWithToken(`WithdrawTag/GetMyWithdrawTags?customerId=${this.customerId}`)
      .subscribe({
        next: (response: any) => {
          this.loaded = true;
          const data = response?.data;
          const mine = this.tagType === 'Paypal' ? data?.paypal : data?.chime;
          this.savedTag = mine ?? null;
          this.editing = !this.savedTag;
          this.verifiedChange.emit(this.savedTag);
        },
        error: () => {
          this.loaded = true;
        },
      });
  }

  onEditClick() {
    this.tagInput = this.savedTag?.tag ?? '';
    this.accountTitleInput = this.savedTag?.accountTitle ?? '';
    this.editing = true;
  }

  onCancelEdit() {
    if (this.savedTag) {
      this.editing = false;
    }
  }

  onSaveClick() {
    if (!this.accountTitleInput.trim() || !this.tagInput.trim()) {
      this.toastr.info(
        'Please enter a valid amount and provide account details.',
        'Validation',
      );
      return;
    }
    this.requestOtp();
  }

  requestOtp() {
    this.submitting = true;
    this.apiCallService
      .PostCallWithToken(
        {
          customerId: this.customerId,
          tagType: this.tagType,
          tag: this.tagInput.trim(),
          accountTitle: this.accountTitleInput.trim(),
          brand: 'Casinoze',
        },
        'WithdrawTag/RequestOtp',
      )
      .subscribe({
        next: (response: any) => {
          this.submitting = false;
          if (response && response.responseCode === 200) {
            this.otpError = '';
            this.showOtpPopup = true;
          } else {
            this.toastr.error(response?.errorMessage || 'Could not send OTP.', 'Error');
          }
        },
        error: () => {
          this.submitting = false;
          this.toastr.error('Could not send OTP.', 'Error');
        },
      });
  }

  onVerifyOtp(otp: string) {
    this.submitting = true;
    this.apiCallService
      .PostCallWithToken(
        { customerId: this.customerId, tagType: this.tagType, otp },
        'WithdrawTag/VerifyOtp',
      )
      .subscribe({
        next: (response: any) => {
          this.submitting = false;
          if (response && response.responseCode === 200) {
            this.savedTag = response.data;
            this.editing = false;
            this.showOtpPopup = false;
            this.otpError = '';
            this.toastr.success(response.responseMessage || 'Tag saved.', 'Success');
            this.verifiedChange.emit(this.savedTag);
          } else {
            this.otpError = response?.errorMessage || 'Invalid OTP.';
            this.toastr.error(this.otpError, 'Verification failed');
          }
        },
        error: () => {
          this.submitting = false;
          this.otpError = 'Invalid OTP.';
          this.toastr.error(this.otpError, 'Verification failed');
        },
      });
  }

  onResendOtp() {
    this.requestOtp();
  }

  onClosePopup() {
    this.showOtpPopup = false;
    this.otpError = '';
  }
}
