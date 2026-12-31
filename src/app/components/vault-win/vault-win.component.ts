import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { VaultWinService } from '../../Services/vault-win.service';

// The vault door turns, splits and lets the coins out. It never takes a click, so the player can
// go straight on to the next round.
@Component({
  selector: 'app-vault-win',
  standalone: true,
  imports: [DecimalPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './vault-win.component.html',
  styleUrl: './vault-win.component.scss',
})
export class VaultWinComponent {
  readonly win = inject(VaultWinService);

  // Fixed directions spread evenly round the door; x/y in units of the door's size.
  readonly coins = Array.from({ length: 26 }, (_, i) => {
    const angle = (i / 26) * Math.PI * 2 + (i % 3) * 0.13;
    const reach = 0.62 + (i % 4) * 0.17;
    return {
      x: +(Math.cos(angle) * reach).toFixed(3),
      y: +(Math.sin(angle) * reach - 0.18).toFixed(3),
      size: 20 + (i % 4) * 6,
      delay: 0.5 + (i % 6) * 0.045,
      spin: (i % 2 ? 1 : -1) * (540 + (i % 5) * 120),
    };
  });
}
