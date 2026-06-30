import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ViewReferalComponent } from './view-referal.component';

describe('ViewReferalComponent', () => {
  let component: ViewReferalComponent;
  let fixture: ComponentFixture<ViewReferalComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ViewReferalComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(ViewReferalComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
