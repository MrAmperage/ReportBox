import { ChangeDetectionStrategy, Component, ElementRef, computed, input, output, viewChild } from '@angular/core';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzIconModule } from 'ng-zorro-antd/icon';
import type { AuthenticationPrincipal } from '../../services/authentication/authentication.types';
import { UserProfileComponent } from '../../modules/authentication/profile/user-profile.component';
import { organizationLabel } from '../../modules/authentication/profile/profile-labels';

@Component({
    selector: 'app-workspace-header',
    standalone: true,
    imports: [NzButtonModule, NzIconModule, UserProfileComponent],
    changeDetection: ChangeDetectionStrategy.OnPush,
    templateUrl: './workspace-header.component.html',
    styleUrl: './workspace-header.component.css',
})
export class WorkspaceHeaderComponent {
    readonly principal = input.required<AuthenticationPrincipal>();
    readonly pending = input(false);
    readonly collapsed = input(false);
    readonly organizationLabel = computed(() => organizationLabel(this.principal()));
    readonly logout = output<void>();
    readonly toggleNavigation = output<void>();
    private readonly mobileToggle = viewChild<ElementRef<HTMLButtonElement>>('mobileToggle');

    FocusNavigationToggle(): void { this.mobileToggle()?.nativeElement.focus(); }
}
