import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Joker777Component } from './joker777.component';

describe('Joker777Component', () => {
  let component: Joker777Component;
  let fixture: ComponentFixture<Joker777Component>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Joker777Component]
    })
    .compileComponents();

    fixture = TestBed.createComponent(Joker777Component);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
