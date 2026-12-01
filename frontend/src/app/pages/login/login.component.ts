import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzCheckboxModule } from 'ng-zorro-antd/checkbox';
import { NzFormModule } from 'ng-zorro-antd/form';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { LoginBackgroundComponent } from './login-background/login-background.component';
import { AuthenticationService } from '../../services/authentication/authentication.service';
import { loginValidationMessage } from '../../services/authentication/login-validation';
import { sessionWarningMessage } from '../../services/user-messages/api-error-message';
import { userErrorMessage } from '../../services/user-messages/user-error-message';

@Component({
    standalone: true,
    selector: 'app-login',
    imports: [LoginBackgroundComponent, ReactiveFormsModule, NzFormModule, NzInputModule, NzButtonModule, NzCheckboxModule, NzIconModule, NzAlertModule],
    templateUrl: './login.component.html',
    styleUrl: './login.component.css',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoginComponent {
    readonly auth = inject(AuthenticationService);
    private readonly router = inject(Router);
    readonly form = inject(FormBuilder).nonNullable.group({
        login: ['', [Validators.required, Validators.maxLength(100)]],
        password: ['', Validators.required],
        rememberMe: [true],
    });
    readonly pending = signal(false);
    readonly visible = signal(false);
    readonly error = signal('');
    readonly warning = computed(() => sessionWarningMessage(this.auth.Warning()));
    async Submit(): Promise<void> {
        if (this.pending()) return;
        this.error.set('');
        const request = this.form.getRawValue();
        request.login = request.login.trim();
        if (request.login !== this.form.controls.login.value) this.form.controls.login.setValue(request.login);
        const validationMessage = loginValidationMessage(request.login, request.password);
        if (validationMessage || this.form.invalid) {
            this.form.markAllAsTouched();
            this.error.set(validationMessage || 'Проверьте введённые данные.');
            return;
        }
        this.pending.set(true);
        this.form.disable();
        try {
            await this.auth.Login(request);
            if (this.auth.IsAuthenticated()) {
                this.form.controls.password.reset();
                void this.router.navigateByUrl('/', { replaceUrl: true });
            }
        } catch (error) {
            this.error.set(userErrorMessage(error, 'login'));
        } finally {
            this.form.enable();
            this.pending.set(false);
        }
    }
}
