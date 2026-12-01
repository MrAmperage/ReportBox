import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({
    standalone: true,
    selector: 'app-login-background',
    templateUrl: './login-background.component.html',
    styleUrl: './login-background.component.css',
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { 'aria-hidden': 'true' },
})
export class LoginBackgroundComponent {}
