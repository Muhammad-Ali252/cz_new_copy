import { ComponentFixture, TestBed } from '@angular/core/testing';

import { SpaceHuntComponent } from './space-hunt.component';

describe('SpaceHuntComponent', () => {
  let component: SpaceHuntComponent;
  let fixture: ComponentFixture<SpaceHuntComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SpaceHuntComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(SpaceHuntComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
