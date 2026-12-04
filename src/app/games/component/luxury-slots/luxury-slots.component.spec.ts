import { ComponentFixture, TestBed } from '@angular/core/testing';

import { LuxurySlotsComponent } from './luxury-slots.component';

describe('LuxurySlotsComponent', () => {
  let component: LuxurySlotsComponent;
  let fixture: ComponentFixture<LuxurySlotsComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [LuxurySlotsComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(LuxurySlotsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
