import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { NzModalModule } from 'ng-zorro-antd/modal';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { newPasswordValidationMessage } from '../../services/authentication/login-validation';
import { DraftProtectionService } from '../../services/drafts/draft-protection.service';
import { AuthenticationService } from '../../services/authentication/authentication.service';
import { effectiveEnterpriseId, isSystemAccount } from '../../services/authentication/session-scope';
import { DataStoreConnection, DataStoreRegistry } from '../../services/data-store/data-store';
import { userErrorMessage } from '../../services/user-messages/user-error-message';
import { ChangeDetectionStrategy, Component, ElementRef, input, output, viewChild, inject, signal, computed, DestroyRef } from '@angular/core';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzIconModule } from 'ng-zorro-antd/icon';
import type { AuthenticationPrincipal, OrganizationContextOption } from '../../services/authentication/authentication.types';

@Component({
    selector: 'app-workspace-header',
    standalone: true,
    imports: [NzButtonModule, NzIconModule, FormsModule, NzModalModule, NzInputModule, NzAlertModule, NzSelectModule],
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
            <button nz-button nzType="text" type="button" class="account" [nzLoading]="pending()"
                [attr.aria-label]="'Профиль пользователя ' + principal().user.login" [attr.title]="accountSubtitle()" (click)="openProfile()">
                <nz-icon nzType="user" class="account-icon" />
                <span class="identity"><span class="login">{{ principal().user.login }}</span><span class="role">{{ accountSubtitle() }}</span></span>
            </button>
        </header>
        @if (dialog(); as kind) {
            <nz-modal [nzVisible]="true" [nzCentered]="true" [nzWidth]="480" [nzTitle]="kind==='profile'?'Профиль':'Смена пароля'"
                [nzMaskClosable]="false" [nzKeyboard]="!busy()" [nzClosable]="!busy()" (nzOnCancel)="close()">
                <ng-container *nzModalContent>
                    @if (kind==='profile') {
                        <dl class="profile"><dt>Логин</dt><dd>{{principal().user.login}}</dd><dt>ФИО</dt><dd>{{fullName() || 'Не указано'}}</dd><dt>Роль</dt><dd>{{roleLabel()}}</dd></dl>
                        @if (systemAccount()) {
                            <div class="context-field">
                                <label for="profile-organization">Организация</label>
                                <nz-select nzId="profile-organization" nzShowSearch [nzOptions]="contextOptions()"
                                    [ngModel]="selectedOrganization()" (ngModelChange)="selectedOrganization.set($event)"
                                    [nzLoading]="contexts.busy()" [nzDisabled]="busy()"
                                    nzPlaceHolder="Выберите организацию" />
                                @if (contexts.error()) {
                                    <nz-alert nzType="error" nzShowIcon [nzMessage]="contexts.error()" />
                                    <button nz-button nzType="link" type="button" [disabled]="busy()" (click)="contexts.retry()">Повторить загрузку</button>
                                }
                            </div>
                        } @else {
                            <dl class="profile organization-value"><dt>Организация</dt><dd>{{organizationLabel()}}</dd></dl>
                        }
                        <div class="security">
                            <h3>Безопасность</h3>
                            <button nz-button type="button" class="password-action" [disabled]="busy()" (click)="openPassword()">
                                <nz-icon nzType="key" /> Сменить пароль
                            </button>
                        </div>
                    } @else {
                        <div class="password-form">
                            <label for="old-password">Текущий пароль</label><input id="old-password" nz-input type="password" [(ngModel)]="oldPassword" autocomplete="current-password" [disabled]="busy()" />
                            <label for="new-password">Новый пароль</label><input id="new-password" nz-input type="password" [(ngModel)]="newPassword" autocomplete="new-password" [disabled]="busy()" />
                            <label for="repeat-password">Повторите пароль</label><input id="repeat-password" nz-input type="password" [(ngModel)]="confirmation" autocomplete="new-password" [disabled]="busy()" />
                            <p>После смены пароля все ваши сеансы завершатся. Потребуется войти снова.</p>
                        </div>
                    }
                    @if(error()){<nz-alert class="profile-error" nzType="error" nzShowIcon [nzMessage]="error()" />}
                </ng-container>
                <div *nzModalFooter class="profile-footer">
                    @if (kind==='profile') {
                        <button nz-button nzDanger type="button" [disabled]="busy()" (click)="logout.emit()"><nz-icon nzType="logout" /> Выйти</button>
                        <div class="footer-actions">
                            @if (systemAccount()) {
                                <button nz-button type="button" [disabled]="busy()" (click)="close()">Отмена</button>
                                <button nz-button nzType="primary" type="button" [nzLoading]="saving()" [disabled]="!canSaveContext()" (click)="submit()">Сохранить</button>
                            } @else {
                                <button nz-button type="button" [disabled]="busy()" (click)="close()">Закрыть</button>
                            }
                        </div>
                    } @else {
                        <button nz-button type="button" [disabled]="busy()" (click)="backToProfile()">Назад</button>
                        <button nz-button nzType="primary" type="button" [nzLoading]="saving()" [disabled]="busy()" (click)="submit()">Сохранить</button>
                    }
                </div>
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
        .profile{display:grid;grid-template-columns:104px minmax(0,1fr);gap:12px;margin:0}.profile dt{color:#626d7a}.profile dd{margin:0;overflow-wrap:anywhere}
        .context-field{display:grid;gap:8px;margin-top:16px}.context-field nz-select{width:100%;min-width:0}.organization-value{margin-top:12px}
        .security{border-top:1px solid #e6e9ed;margin-top:20px;padding-top:16px}.security h3{margin:0 0 12px;font-size:14px;font-weight:600;color:var(--reportbox-ink)}
        .password-action{width:100%;text-align:left;display:flex;align-items:center;gap:8px}
        .profile-error{display:block;margin-top:12px}
        .profile-footer{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap}.footer-actions{display:flex;gap:8px;flex-wrap:wrap}
        .password-form{display:grid;gap:8px}.password-form p{color:#626d7a;margin:8px 0 0}.password-form label{margin-top:4px}
        .mobile-toggle{display:none}
        @media(max-width:767px){.workspace-header{height:56px;padding:0 12px;gap:8px}.mobile-toggle{display:inline-flex;align-items:center;justify-content:center;flex-shrink:0}.brand{font-size:18px}.account{gap:8px;max-width:50%;padding:4px}.account-icon{display:none}}
        @media(max-width:359px){.brand{font-size:16px}}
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
    readonly busy = computed(() => this.saving() || this.pending());
    readonly error = signal('');
    readonly systemAccount = computed(() => isSystemAccount(this.principal()));
    readonly roleLabel = computed(() => this.systemAccount() ? 'Системный администратор' : this.principal().role.kind==='administrator'?'Администратор организации':this.principal().role.name);
    readonly organizationLabel = computed(() => this.principal().activeEnterpriseName || (this.systemAccount()?'Системная область':'Не указано'));
    readonly accountSubtitle = computed(() => `${this.roleLabel()} · ${this.organizationLabel()}`);
    readonly fullName = computed(() => {const u=this.principal().user;return [u.lastName,u.firstName,u.middleName].filter(Boolean).join(' ');});
    readonly selectedOrganization = signal('system');
    readonly contexts = new DataStoreConnection<OrganizationContextOption>(inject(DataStoreRegistry), () =>
        this.dialog() !== null && this.systemAccount() ? {url:'/api/auth/organization-context',events:['enterprise.created','enterprise.updated','enterprise.activity.changed'],order:'name'} : null);
    readonly contextOptions = computed(() => {
        const options = [{label:'Системная область',value:'system'},...this.contexts.rows().map(row=>({label:row.name,value:row.id}))];
        const id = effectiveEnterpriseId(this.principal());
        if (id && !options.some(option=>option.value===id)) options.push({label:this.organizationLabel(),value:id});
        return options;
    });
    readonly canSaveContext = computed(() => this.systemAccount() && !this.busy() && (this.selectedOrganization()==='system' || (this.contexts.ready() && !this.contexts.error() && this.contexts.rows().some(row=>row.id===this.selectedOrganization()))));
    oldPassword=''; newPassword=''; confirmation='';
    constructor() { inject(DestroyRef).onDestroy(() => this.clear()); }
    openProfile():void {
        if(this.busy() || this.dialog()) return;
        this.clear(); this.selectedOrganization.set(effectiveEnterpriseId(this.principal()) ?? 'system'); this.dialog.set('profile');
    }
    openPassword():void { if(!this.busy()){this.clear();this.dialog.set('password');} }
    backToProfile():void { if(!this.busy()){this.clear();this.dialog.set('profile');} }
    private clear():void {this.oldPassword='';this.newPassword='';this.confirmation='';this.error.set('');}
    close():void {if(!this.busy()){this.clear();this.dialog.set(null);}}
    async submit():Promise<void> {
        if(this.busy()) return;
        const kind=this.dialog();
        if (kind==='profile') {
            if(!this.canSaveContext()) return;
            const selected=this.selectedOrganization()==='system'?null:this.selectedOrganization();
            if(selected!==effectiveEnterpriseId(this.principal()) && !this.drafts.confirmLeave()) return;
            const epoch=this.auth.Epoch;
            this.saving.set(true);this.error.set('');
            try{await this.auth.SetOrganizationContext(selected);if(epoch===this.auth.Epoch)this.dialog.set(null);}
            catch(error){if(epoch===this.auth.Epoch){this.error.set(userErrorMessage(error,'mutation'));this.contexts.reset();}}
            finally{this.saving.set(false);}
            return;
        }
        if(kind!=='password') return;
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
