import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { NzModalModule } from 'ng-zorro-antd/modal';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { newPasswordValidationMessage } from '../../services/authentication/login-validation';
import { DraftProtectionService } from '../../services/drafts/draft-protection.service';
import { AuthenticationService } from '../../services/authentication/authentication.service';
import { userErrorMessage } from '../../services/user-messages/user-error-message';
import { ChangeDetectionStrategy, Component, ElementRef, input, output, viewChild, inject, signal, computed, DestroyRef } from '@angular/core';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzDropdownModule } from 'ng-zorro-antd/dropdown';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzMenuModule } from 'ng-zorro-antd/menu';
import type { AuthenticationPrincipal } from '../../services/authentication/authentication.types';

@Component({
    selector: 'app-workspace-header',
    standalone: true,
    imports: [NzButtonModule, NzDropdownModule, NzIconModule, NzMenuModule, FormsModule, NzModalModule, NzInputModule, NzAlertModule],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        <header class="workspace-header">
            <div class="brand-area">
                <button nz-button nzType="text" type="button" class="mobile-toggle" #mobileToggle
                    [attr.aria-label]="collapsed() ? 'Открыть меню' : 'Закрыть меню'"
                    [attr.aria-expanded]="!collapsed()" aria-controls="workspace-navigation" (click)="toggleNavigation.emit()">
                    <nz-icon [nzType]="collapsed() ? 'menu-unfold' : 'menu-fold'" />
                </button>
                <span class="brand">REPORT <span>BOX</span></span>
            </div>
            <button nz-button nzType="text" nz-dropdown [nzDropdownMenu]="accountMenu" nzTrigger="click"
                nzPlacement="bottomRight" type="button" class="account" [nzLoading]="pending()"
                [attr.aria-label]="'Меню пользователя ' + principal().user.login">
                <nz-icon nzType="user" class="account-icon" />
                <span class="identity"><span class="login">{{ principal().user.login }}</span><span class="role">{{ roleLabel() }}</span></span>
                <nz-icon nzType="down" class="chevron" />
            </button>
            <nz-dropdown-menu #accountMenu="nzDropdownMenu">
                <ul nz-menu [nzSelectable]="false">
                    <li nz-menu-item [nzDisabled]="pending()" (click)="open('profile')"><nz-icon nzType="user" /> Профиль</li>
                    <li nz-menu-item [nzDisabled]="pending()" (click)="open('password')"><nz-icon nzType="key" /> Сменить пароль</li>
                    <li nz-menu-item [nzDisabled]="pending()" (click)="logout.emit()"><nz-icon nzType="logout" /> Выйти</li>
                </ul>
            </nz-dropdown-menu>
        </header>
        @if (dialog(); as kind) {
            <nz-modal [nzVisible]="true" [nzCentered]="true" [nzWidth]="480" [nzTitle]="kind==='profile'?'Профиль':'Смена пароля'"
                [nzOkText]="kind==='profile'?'Закрыть':'Сохранить'" [nzCancelText]="kind==='profile'?null:'Отмена'" [nzOkLoading]="saving()" [nzMaskClosable]="false" [nzKeyboard]="!saving()" [nzClosable]="!saving()" [nzCancelDisabled]="saving()" (nzOnCancel)="close()" (nzOnOk)="submit()">
                <ng-container *nzModalContent>
                    @if (kind==='profile') {
                        <dl class="profile"><dt>Логин</dt><dd>{{principal().user.login}}</dd><dt>ФИО</dt><dd>{{fullName() || 'Не указано'}}</dd><dt>Роль</dt><dd>{{roleLabel()}}</dd></dl>
                    } @else {
                        <div class="password-form">
                            <label for="old-password">Текущий пароль</label><input id="old-password" nz-input type="password" [(ngModel)]="oldPassword" autocomplete="current-password" [disabled]="saving()" />
                            <label for="new-password">Новый пароль</label><input id="new-password" nz-input type="password" [(ngModel)]="newPassword" autocomplete="new-password" [disabled]="saving()" />
                            <label for="repeat-password">Повторите пароль</label><input id="repeat-password" nz-input type="password" [(ngModel)]="confirmation" autocomplete="new-password" [disabled]="saving()" />
                            <p>После смены пароля все ваши сеансы завершатся. Потребуется войти снова.</p>
                            @if(error()){<nz-alert nzType="error" nzShowIcon [nzMessage]="error()" />}
                        </div>
                    }
                </ng-container>
            </nz-modal>
        }
    `,
    styles: [`
        :host{display:block;min-width:0}
        .workspace-header{height:64px;display:flex;align-items:center;justify-content:space-between;gap:16px;padding:0 24px;background:#fff;border-bottom:1px solid #e6e9ed}
        .brand-area{display:flex;align-items:center;gap:8px;min-width:0}
        .brand{font-size:22px;font-weight:600;white-space:nowrap;color:var(--reportbox-ink)}
        .brand span{color:var(--reportbox-blue)}
        .account{height:48px;display:flex;align-items:center;gap:12px;padding:4px 8px;min-width:0;max-width:60%;text-align:left}
        .account-icon{font-size:20px;flex-shrink:0;color:#586474}
        .identity{display:flex;flex-direction:column;min-width:0;line-height:20px}
        .login{font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
        .role{font-size:12px;color:#626d7a;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
        .chevron{font-size:12px;flex-shrink:0;color:#626d7a}
        .profile{display:grid;grid-template-columns:88px 1fr;gap:12px;margin:0}.profile dt{color:#626d7a}.profile dd{margin:0;overflow-wrap:anywhere}
        .password-form{display:grid;gap:8px}.password-form p{color:#626d7a;margin:8px 0 0}.password-form label{margin-top:4px}
        .mobile-toggle{display:none}
        @media(max-width:767px){.workspace-header{height:56px;padding:0 12px;gap:8px}.mobile-toggle{display:inline-flex;align-items:center;justify-content:center;flex-shrink:0}.brand{font-size:18px}.account{gap:8px;max-width:50%;padding:4px}.account-icon{display:none}}
        @media(max-width:359px){.role{display:none}.brand{font-size:16px}}
    `],
})
export class WorkspaceHeaderComponent {
    readonly principal = input.required<AuthenticationPrincipal>();
    readonly pending = input(false);
    readonly collapsed = input(false);
    private readonly mobileToggle = viewChild<ElementRef<HTMLButtonElement>>('mobileToggle');
    FocusNavigationToggle(): void { this.mobileToggle()?.nativeElement.focus(); }
    private readonly auth = inject(AuthenticationService);
    private readonly drafts = inject(DraftProtectionService);
    readonly dialog = signal<'profile' | 'password' | null>(null);
    readonly saving = signal(false);
    readonly error = signal('');
    readonly roleLabel = computed(() => this.principal().role.kind==='system'?'Системный пользователь':this.principal().role.kind==='administrator'?'Администратор':this.principal().role.name);
    readonly fullName = computed(() => {const u=this.principal().user;return [u.lastName,u.firstName,u.middleName].filter(Boolean).join(' ');});
    oldPassword=''; newPassword=''; confirmation='';
    constructor() { inject(DestroyRef).onDestroy(() => { this.oldPassword='';this.newPassword='';this.confirmation=''; }); }
    open(kind:'profile'|'password'):void { this.clear(); this.dialog.set(kind); }
    private clear():void {this.oldPassword='';this.newPassword='';this.confirmation='';this.error.set('');}
    close():void {if(!this.saving()){this.clear();this.dialog.set(null);}}
    async submit():Promise<void> {
        if(this.dialog()==='profile'){this.close();return;}
        if(this.saving()||this.dialog()!=='password')return;
        if(!this.oldPassword){this.error.set('Введите текущий пароль.');return;}
        const validation = newPasswordValidationMessage(this.newPassword, this.confirmation);
        if (validation) { this.error.set(validation); return; }
        if (!this.drafts.confirmLeave()) return;
        const epoch=this.auth.Epoch;
        this.saving.set(true);this.error.set('');
        try{await this.auth.ChangePassword(this.oldPassword,this.newPassword);this.clear();this.dialog.set(null);}
        catch(error){if(epoch===this.auth.Epoch)this.error.set(error instanceof HttpErrorResponse&&error.status===401?'Не удалось изменить пароль. Проверьте текущий пароль.':userErrorMessage(error,'mutation'));}
        finally{this.saving.set(false);}
    }
    readonly logout = output<void>();
    readonly toggleNavigation = output<void>();
}
