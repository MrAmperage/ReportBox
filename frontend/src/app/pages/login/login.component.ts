import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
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
    async Submit(): Promise<void> {
        if (this.pending()) return;
        this.error.set('');
        const request = this.form.getRawValue();
        request.login = request.login.trim();
        if (this.form.invalid || !request.login) {
            this.form.markAllAsTouched();
            this.error.set('Введите логин и пароль');
            return;
        }
        if (Array.from(request.password).length < 4 || new TextEncoder().encode(request.password).length > 1024) {
            this.error.set('Пароль должен содержать от 4 символов до 1024 байт');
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
            const status = error instanceof HttpErrorResponse ? error.status : 0;
            this.error.set(status === 401 ? 'Неверный логин или пароль' : status === 429 ? 'Слишком много попыток. Повторите позже.' : status === 400 ? 'Проверьте введённые данные' : 'Не удалось войти. Повторите попытку.');
        } finally {
            this.form.enable();
            this.pending.set(false);
        }
    }
}
