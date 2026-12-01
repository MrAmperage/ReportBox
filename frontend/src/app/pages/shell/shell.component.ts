import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzSpinModule } from 'ng-zorro-antd/spin';
import { AuthenticationService } from '../../services/authentication/authentication.service';

@Component({
    standalone: true,
    selector: 'app-session-workspace',
    imports: [NzButtonModule, NzIconModule, NzSpinModule],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        @if (auth.Principal(); as principal) {
            <header><strong>REPORT <span>BOX</span></strong><div>{{ principal.user.login }} <button nz-button nzType="default" [nzLoading]="pending()" (click)="Logout()"><nz-icon nzType="logout" /> Выйти</button></div></header>
            <main><p>Вы вошли в систему.</p></main>
        } @else { <div class="loading"><nz-spin nzSimple /></div> }
    `,
    styles: [`:host{display:block;min-height:100vh;background:#f5f7fa}header{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;padding:16px 24px;background:#fff;border-bottom:1px solid #e5e7eb}header strong{font-size:20px;color:var(--reportbox-ink)}header strong span{color:var(--reportbox-blue)}header div{display:flex;align-items:center;gap:16px}main{padding:24px}.loading{min-height:100vh;display:grid;place-items:center}`],
})
export class SessionWorkspaceComponent {
    readonly auth = inject(AuthenticationService);
    readonly pending = signal(false);
    async Logout(): Promise<void> {
        if (this.pending()) return;
        this.pending.set(true);
        try { await this.auth.Logout(); } catch { /* Login shows unconfirmed logout warning. */ }
        finally { this.pending.set(false); }
    }
}

/** The track key forces destruction even when the router stays on the same URL.
 * Future tenant data services belong in SessionWorkspaceComponent.providers,
 * and async work must be canceled on SessionInvalidated$ or destruction.
 */
@Component({
    standalone: true,
    imports: [SessionWorkspaceComponent, NzSpinModule],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        @for (epoch of auth.ActiveScope(); track epoch) {
            <app-session-workspace />
        } @empty {
            <div class="loading"><nz-spin nzSimple /></div>
        }
    `,
    styles: [`:host{display:block;min-height:100vh;background:#f5f7fa}.loading{min-height:100vh;display:grid;place-items:center}`],
})
export class ShellComponent {
    readonly auth = inject(AuthenticationService);
}
