import { ComponentFixture, TestBed } from '@angular/core/testing';

import { LuckyDuckComponent } from './lucky-duck.component';

describe('LuckyDuckComponent', () => {
  let component: LuckyDuckComponent;
  let fixture: ComponentFixture<LuckyDuckComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [LuckyDuckComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(LuckyDuckComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
