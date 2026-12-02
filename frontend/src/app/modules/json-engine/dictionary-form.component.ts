import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { draftList, draftText, fieldDefinition, type Definition, type DisplayField, type Draft, type FormOptions } from './schema';

let nextForm = 0;
@Component({
    selector: 'app-dictionary-form', standalone: true, imports: [FormsModule, NzInputModule, NzSelectModule], changeDetection: ChangeDetectionStrategy.OnPush,
    template: `@for(f of fields();track f.field){@if(meta(f.field);as m){<div class="field"><label [for]="fieldId(f.field)">{{f.label}} @if(m.required){<span class="required">*</span>}</label>
@switch(m.type){
 @case('textarea'){<textarea nz-input [id]="fieldId(f.field)" rows="4" [ngModel]="text(f.field)" (ngModelChange)="change(f.field,$event)" [maxlength]="m.maxLength||2000" [disabled]="disabled()"></textarea>}
 @case('timezone'){<nz-select [nzId]="fieldId(f.field)" nzShowSearch [nzOptions]="zoneOptions(text(f.field))" [ngModel]="text(f.field)" (ngModelChange)="change(f.field,$event)" [nzDisabled]="disabled()"/>}
 @case('reference'){<nz-select [nzId]="fieldId(f.field)" nzShowSearch nzPlaceHolder="Выберите значение" [nzOptions]="options()[f.field]||[]" [ngModel]="text(f.field)||null" (ngModelChange)="change(f.field,$event??'')" [nzDisabled]="disabled()||optionsBusy()" [nzLoading]="optionsBusy()"/>}
 @case('multiselect'){<nz-select [nzId]="fieldId(f.field)" nzMode="multiple" nzShowSearch nzPlaceHolder="Выберите значения" [nzOptions]="options()[f.field]||[]" [ngModel]="list(f.field)" (ngModelChange)="change(f.field,$event)" [nzDisabled]="disabled()||optionsBusy()" [nzLoading]="optionsBusy()" [nzMaxTagCount]="3"/>}
 @case('password'){<input nz-input type="password" [id]="fieldId(f.field)" [ngModel]="text(f.field)" (ngModelChange)="change(f.field,$event)" autocomplete="new-password" [disabled]="disabled()"/>}
 @default{<input nz-input [id]="fieldId(f.field)" [ngModel]="text(f.field)" (ngModelChange)="change(f.field,$event)" [maxlength]="m.maxLength||200" [disabled]="disabled()" autocapitalize="none"/>}
}
@if(m.hint){<span class="hint">{{m.hint}}</span>}
</div>}}`, styles: [`:host{display:grid;gap:16px}.field{display:grid;gap:6px;min-width:0}.field label{font-weight:500}.required{color:#cf1322}.hint{font-size:12px;color:#626d7a}nz-select{width:100%}`]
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
