import { NgComponentOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, effect, input, signal, type Type } from '@angular/core';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzSpinModule } from 'ng-zorro-antd/spin';
import type { NavigationSection } from '../../navigation/navigation';

type View = { kind: 'placeholder' | 'loading' | 'error' } | { kind: 'ready'; component: Type<unknown>; inputs: Record<string, unknown> };

@Component({
    selector: 'app-workspace-section',
    standalone: true,
    imports: [NgComponentOutlet, NzAlertModule, NzSpinModule],
    changeDetection: ChangeDetectionStrategy.OnPush,
    templateUrl: './workspace-section.component.html',
    styleUrl: './workspace-section.component.css',
})
export class WorkspaceSectionComponent {
    readonly section = input.required<NavigationSection>();
    readonly view = signal<View>({ kind: 'placeholder' });
    constructor() {
        effect(onCleanup => {
            const section = this.section();
            const loader = section.loadComponent;
            if (!loader) { this.view.set({ kind: 'placeholder' }); return; }
            this.view.set({ kind: 'loading' });
            let active = true;
            onCleanup(() => { active = false; });
            // Do not create a component or apply a result after route/session destruction.
            void Promise.resolve().then(loader).then(component => {
                if (active) this.view.set({ kind: 'ready', component, inputs: { ...section.componentInputs } });
            }).catch(() => {
                if (active) this.view.set({ kind: 'error' });
            });
        });
    }
}
