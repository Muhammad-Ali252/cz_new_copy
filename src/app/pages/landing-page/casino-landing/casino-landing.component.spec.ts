import { ComponentFixture, TestBed } from '@angular/core/testing';

import { CasinoLandingComponent } from './casino-landing.component';

describe('CasinoLandingComponent', () => {
  let component: CasinoLandingComponent;
  let fixture: ComponentFixture<CasinoLandingComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CasinoLandingComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(CasinoLandingComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
