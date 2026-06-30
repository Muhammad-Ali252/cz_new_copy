import { ComponentFixture, TestBed } from '@angular/core/testing';

import { GamesLandingComponent } from './games-landing.component';

describe('GamesLandingComponent', () => {
  let component: GamesLandingComponent;
  let fixture: ComponentFixture<GamesLandingComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [GamesLandingComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(GamesLandingComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
