import { ComponentFixture, TestBed } from '@angular/core/testing';

import { RoyalmatchComponent } from './royalmatch.component';

describe('RoyalmatchComponent', () => {
  let component: RoyalmatchComponent;
  let fixture: ComponentFixture<RoyalmatchComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [RoyalmatchComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(RoyalmatchComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
