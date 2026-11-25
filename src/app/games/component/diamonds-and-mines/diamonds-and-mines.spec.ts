import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DiamondsAndMines } from './diamonds-and-mines';

describe('DiamondsAndMines', () => {
  let component: DiamondsAndMines;
  let fixture: ComponentFixture<DiamondsAndMines>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DiamondsAndMines]
    })
      .compileComponents();

    fixture = TestBed.createComponent(DiamondsAndMines);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
