import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'shui-demo-footer',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './demo-footer.component.html',
  styleUrl: './demo-footer.component.scss',
})
export class DemoFooterComponent {
  @Input() text = 'Synthetic demo data · For clinical simulation only';
}