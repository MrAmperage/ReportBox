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
    templateUrl: './workspace-header.component.html',
    styleUrl: './workspace-header.component.css',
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
