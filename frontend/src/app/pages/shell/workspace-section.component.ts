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
    template: `
        @if (view(); as state) {
            @if (state.kind === 'ready') {
                <ng-container *ngComponentOutlet="state.component; inputs: state.inputs"></ng-container>
            } @else {
                <section class="section-state">
                    <h1>{{ section().title }}</h1>
                    @if (state.kind === 'loading') { <div role="status" aria-label="Загрузка раздела"><nz-spin nzSimple /></div> }
                    @else if (state.kind === 'error') { <nz-alert nzType="error" nzShowIcon nzMessage="Не удалось открыть раздел. Обновите страницу и попробуйте ещё раз." /> }
                    @else { <p>Раздел находится в разработке.</p> }
                </section>
            }
        }
    `,
    styles: [`:host{display:block;height:100%;min-width:0}.section-state{padding:24px}.section-state h1{font-size:24px;font-weight:600;line-height:32px;margin:0 0 8px;color:var(--reportbox-ink)}.section-state p{margin:0;color:#626d7a}@media(max-width:767px){.section-state{padding:16px}}`],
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
