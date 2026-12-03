import { bootstrapApplication } from '@angular/platform-browser';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideNzI18n, ru_RU } from 'ng-zorro-antd/i18n';
import { provideNzIcons } from 'ng-zorro-antd/icon';
import { UserOutline, LockOutline, EyeOutline, EyeInvisibleOutline, LogoutOutline, DownOutline, MenuFoldOutline, MenuUnfoldOutline, PlusOutline, ArrowLeftOutline, EllipsisOutline, KeyOutline, RightOutline } from '@ant-design/icons-angular/icons';
import { App } from './app/app';
import { routes } from './app/app.routes';
import { NAVIGATION_ICONS } from './app/navigation/navigation.registry';
import { AuthenticationInterceptor, CsrfInterceptor } from './app/services/authentication/authentication.interceptor';

bootstrapApplication(App, { providers: [
    provideZonelessChangeDetection(),
    provideHttpClient(withInterceptors([CsrfInterceptor, AuthenticationInterceptor])),
    provideRouter(routes),
    provideNzI18n(ru_RU),
    provideNzIcons([UserOutline, LockOutline, EyeOutline, EyeInvisibleOutline, LogoutOutline, DownOutline, MenuFoldOutline, MenuUnfoldOutline, PlusOutline, ArrowLeftOutline, EllipsisOutline, KeyOutline, RightOutline, ...NAVIGATION_ICONS]),
] }).catch(console.error);
