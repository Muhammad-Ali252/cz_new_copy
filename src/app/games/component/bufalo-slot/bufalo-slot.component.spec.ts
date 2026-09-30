import { ComponentFixture, TestBed } from '@angular/core/testing';

import { BufaloSlotComponent } from './bufalo-slot.component';

describe('BufaloSlotComponent', () => {
  let component: BufaloSlotComponent;
  let fixture: ComponentFixture<BufaloSlotComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [BufaloSlotComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(BufaloSlotComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
