import { ComponentFixture, TestBed } from '@angular/core/testing';

import { CardBrag3Component } from './card-brag-3.component';

describe('CardBrag3Component', () => {
  let component: CardBrag3Component;
  let fixture: ComponentFixture<CardBrag3Component>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CardBrag3Component]
    })
    .compileComponents();

    fixture = TestBed.createComponent(CardBrag3Component);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
