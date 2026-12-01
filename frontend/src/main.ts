import { bootstrapApplication } from '@angular/platform-browser';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideNzIcons } from 'ng-zorro-antd/icon';
import { UserOutline, LockOutline, EyeOutline, EyeInvisibleOutline, LogoutOutline } from '@ant-design/icons-angular/icons';
import { App } from './app/app';
import { routes } from './app/app.routes';
import { AuthenticationInterceptor, CsrfInterceptor } from './app/services/authentication/authentication.interceptor';

bootstrapApplication(App, { providers: [
    provideZonelessChangeDetection(),
    provideHttpClient(withInterceptors([CsrfInterceptor, AuthenticationInterceptor])),
    provideRouter(routes),
    provideNzIcons([UserOutline, LockOutline, EyeOutline, EyeInvisibleOutline, LogoutOutline]),
] }).catch(console.error);
