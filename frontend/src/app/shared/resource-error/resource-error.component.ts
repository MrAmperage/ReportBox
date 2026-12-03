import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzButtonModule } from 'ng-zorro-antd/button';

@Component({
    selector: 'app-resource-error', standalone: true,
    imports: [NzAlertModule, NzButtonModule],
    changeDetection: ChangeDetectionStrategy.OnPush,
    templateUrl: './resource-error.component.html',
    styleUrl: './resource-error.component.css',
})
export class ResourceErrorComponent {
    readonly message = input.required<string>();
    readonly severity = input<'error' | 'warning'>('error');
    readonly retryLabel = input('Повторить');
    readonly retry = output<void>();
}
