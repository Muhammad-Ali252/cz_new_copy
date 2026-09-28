import { ComponentFixture, TestBed } from '@angular/core/testing';

import { StackbuilderComponent } from './stackbuilder.component';

describe('StackbuilderComponent', () => {
  let component: StackbuilderComponent;
  let fixture: ComponentFixture<StackbuilderComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [StackbuilderComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(StackbuilderComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
