import { ComponentFixture, TestBed } from '@angular/core/testing';

import { BottleShooterComponent } from './bottle-shooter.component';

describe('BottleShooterComponent', () => {
  let component: BottleShooterComponent;
  let fixture: ComponentFixture<BottleShooterComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [BottleShooterComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(BottleShooterComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
