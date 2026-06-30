import { ComponentFixture, TestBed } from '@angular/core/testing';

import { VerifypaymentstripeComponent } from './verifypaymentstripe.component';

describe('VerifypaymentstripeComponent', () => {
  let component: VerifypaymentstripeComponent;
  let fixture: ComponentFixture<VerifypaymentstripeComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [VerifypaymentstripeComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(VerifypaymentstripeComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
