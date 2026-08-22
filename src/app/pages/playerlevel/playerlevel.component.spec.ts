import { ComponentFixture, TestBed } from '@angular/core/testing';

import { PlayerlevelComponent } from './playerlevel.component';

describe('PlayerlevelComponent', () => {
  let component: PlayerlevelComponent;
  let fixture: ComponentFixture<PlayerlevelComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PlayerlevelComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(PlayerlevelComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
