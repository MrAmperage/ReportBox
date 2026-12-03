import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { draftList, draftText, fieldDefinition, type Definition, type DisplayField, type Draft, type FormOptions } from './schema';

let nextForm = 0;
@Component({
    selector: 'app-dictionary-form', standalone: true, imports: [FormsModule, NzInputModule, NzSelectModule], changeDetection: ChangeDetectionStrategy.OnPush,
    templateUrl: './dictionary-form.component.html', styleUrl: './dictionary-form.component.css'
})
export class DictionaryFormComponent {
    readonly fields = input.required<readonly DisplayField[]>();
    readonly definition = input.required<Definition>();
    readonly draft = input.required<Draft>();
    readonly disabled = input(false);
    readonly options = input<FormOptions>({});
    readonly optionsBusy = input(false);
    readonly changed = output<Draft>();
    private readonly prefix = `dictionary-${++nextForm}-`;
    private readonly zones = ['UTC', ...Intl.supportedValuesOf('timeZone')];
    private readonly baseZones = this.zones.map(v => ({ label: v, value: v }));
    fieldId(key: string): string { return this.prefix + key; }
    meta(key: string) { return fieldDefinition(this.definition(), key); }
    text(key: string): string { return draftText(this.draft(), key); }
    list(key: string): string[] { return draftList(this.draft(), key); }
    zoneOptions(current: string) { return current && !this.zones.includes(current) ? [{ label: current, value: current }, ...this.baseZones] : this.baseZones; }
    change(key: string, value: string | string[]): void { this.changed.emit({ ...this.draft(), [key]: value }); }
}
