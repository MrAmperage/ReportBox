import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = extension => readFileSync(new URL(`../src/app/pages/shell/workspace-header.component.${extension}`, import.meta.url), 'utf8');

test('Header shows login and active organization, not the role', () => {
    const [header, profile] = read('html').split('</header>');
    assert.match(header, /class="login rb-ellipsis"[^>]*>\{\{ principal\(\).user.login \}\}/);
    assert.match(header, /class="context-label rb-ellipsis"[^>]*>\{\{ organizationLabel\(\) \}\}/);
    assert.match(header, /\[attr.title\]="organizationLabel\(\)"/);
    assert.match(header, /\(click\)="openProfile\(\)"/);
    assert.doesNotMatch(header, /roleLabel|accountSubtitle|nz-dropdown/);
    assert.match(profile, /<dt>Роль<\/dt><dd>\{\{roleLabel\(\)\}\}<\/dd>/);
    assert.match(read('ts'), /organizationLabel = computed\(\(\) => this.principal\(\).activeEnterpriseName \|\| \(this.systemAccount\(\)\?'Системная область':'Не указано'\)\)/);
});

test('Account width is bounded on desktop and mobile', () => {
    const css = read('css');
    assert.match(css, /\.account\s*\{[^}]*max-width:\s*min\(60%, 256px\)/s);
    assert.match(css, /\.account\s*\{[^}]*max-width:\s*min\(50%, 256px\)/s);
    assert.match(css, /\.identity\s*\{[^}]*min-width:\s*0/s);
});
