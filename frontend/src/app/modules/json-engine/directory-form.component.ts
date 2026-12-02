import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { fieldDefinition, type Definition, type DisplayField, type Draft } from './schema';
@Component({ selector: 'app-directory-form', standalone: true, imports: [FormsModule, NzInputModule, NzSelectModule], changeDetection: ChangeDetectionStrategy.OnPush,
    template: `@for(f of fields();track f.field){@if(meta(f.field);as m){<div class="field"><label [for]="'directory-'+f.field">{{f.label}} @if(m.required){<span class="required">*</span>}</label>
@if(m.type==='textarea'){<textarea nz-input [id]="'directory-'+f.field" rows="4" [ngModel]="draft()[f.field]??''" (ngModelChange)="change(f.field,$event)" [maxlength]="m.maxLength||2000" [disabled]="disabled()"/>}
@else if(m.type==='timezone'){<nz-select [nzId]="'directory-'+f.field" nzShowSearch [nzOptions]="zoneOptions(draft()[f.field])" [ngModel]="draft()[f.field]" (ngModelChange)="change(f.field,$event)" [nzDisabled]="disabled()"/>}
@else{<input nz-input [id]="'directory-'+f.field" [ngModel]="draft()[f.field]??''" (ngModelChange)="change(f.field,$event)" [maxlength]="m.maxLength||200" [disabled]="disabled()"/>}
</div>}}`, styles: [`:host{display:grid;gap:16px}.field{display:grid;gap:6px}.field label{font-weight:500}.required{color:#cf1322}nz-select{width:100%}`] })
export class DirectoryFormComponent {
    readonly fields = input.required<readonly DisplayField[]>();
    readonly definition = input.required<Definition>();
    readonly draft = input.required<Draft>();
    readonly disabled = input(false);
    readonly changed = output<Draft>();
    private readonly zones = ['UTC', ...Intl.supportedValuesOf('timeZone')];
    meta(key: string) { return fieldDefinition(this.definition(), key); }
    zoneOptions(current: string | undefined) { return (current && !this.zones.includes(current) ? [current, ...this.zones] : this.zones).map(v => ({ label: v, value: v })); }
    change(key: string, value: string): void { this.changed.emit({ ...this.draft(), [key]: value }); }
}
