import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

@Component({
  selector: 'app-withdraw-otp-popup',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './withdraw-otp-popup.component.html',
  styleUrls: ['./withdraw-otp-popup.component.scss'],
})
export class WithdrawOtpPopupComponent {
  @Input() tagType: string = '';
  @Input() errorMessage: string = '';
  @Input() submitting: boolean = false;
  @Output() verify = new EventEmitter<string>();
  @Output() resend = new EventEmitter<void>();
  @Output() close = new EventEmitter<void>();

  digits: string[] = ['', '', '', '', '', ''];

  // Without this, *ngFor's default trackBy (by value) treats every digit change as "remove
  // this box, insert a new one" since the array holds primitives - that destroys and recreates
  // the <input> DOM node on every keystroke, which is what caused the duplicate-digit and
  // wrong-box-backspace bugs (focus/events landing on a freshly-replaced node).
  trackByIndex(index: number): number {
    return index;
  }

  get otpValue(): string {
    return this.digits.join('');
  }

  onDigitInput(index: number, event: Event) {
    const input = event.target as HTMLInputElement;
    const value = input.value.replace(/\D/g, '').slice(-1);
    this.digits[index] = value;
    // Keep the DOM in sync with state immediately - otherwise a fast keystroke can land in the
    // box before Angular's next change-detection pass re-applies [value], which on some mobile
    // keyboards caused the same digit to also appear in the next box.
    input.value = value;
    if (value && index < this.digits.length - 1) {
      const next = input.parentElement?.querySelectorAll('input')[index + 1] as HTMLInputElement;
      // Defer the focus switch to the next tick - moving focus synchronously, mid-keystroke,
      // makes some mobile keyboards/browsers replay the same keystroke on the newly-focused
      // box, which is what caused one digit to show up in two boxes.
      setTimeout(() => next?.focus(), 0);
    }
  }

  onKeyDown(index: number, event: KeyboardEvent) {
    if (event.key === 'Backspace' && !this.digits[index] && index > 0) {
      const input = event.target as HTMLInputElement;
      const prev = input.parentElement?.querySelectorAll('input')[index - 1] as HTMLInputElement;
      prev?.focus();
    }
  }

  onPaste(event: ClipboardEvent) {
    const pasted = event.clipboardData?.getData('text')?.replace(/\D/g, '') ?? '';
    if (!pasted) return;
    event.preventDefault();
    for (let i = 0; i < this.digits.length; i++) {
      this.digits[i] = pasted[i] ?? '';
    }
  }

  onVerifyClick() {
    if (this.otpValue.length === 6) {
      this.verify.emit(this.otpValue);
    }
  }
}
