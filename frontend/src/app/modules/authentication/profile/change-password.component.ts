import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NzInputModule } from 'ng-zorro-antd/input';

@Component({
    selector: 'app-change-password',
    standalone: true,
    imports: [FormsModule, NzInputModule],
    changeDetection: ChangeDetectionStrategy.OnPush,
    templateUrl: './change-password.component.html',
    styleUrl: './change-password.component.css',
})
export class ChangePasswordComponent {
    readonly disabled = input(false);
    readonly oldPassword = model('');
    readonly newPassword = model('');
    readonly confirmation = model('');
}
