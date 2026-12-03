import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = extension => readFileSync(new URL(`../src/app/pages/shell/workspace-header.component.${extension}`, import.meta.url), 'utf8');
const profileRead = extension => readFileSync(new URL(`../src/app/modules/authentication/profile/user-profile.component.${extension}`, import.meta.url), 'utf8');

test('Header shows login and active organization, not the role', () => {
    const header = read('html');
    const profile = profileRead('html');
    assert.match(header, /class="login rb-ellipsis"[^>]*>\{\{ principal\(\).user.login \}\}/);
    assert.match(header, /class="context-label rb-ellipsis"[^>]*>\{\{ organizationLabel\(\) \}\}/);
    assert.match(header, /\[attr.title\]="organizationLabel\(\)"/);
    assert.match(header, /\(click\)="profile\.openProfile\(\)"/);
    assert.doesNotMatch(header, /roleLabel|accountSubtitle|nz-dropdown/);
    assert.match(profile, /class="profile-role"[\s\S]*?<span>\{\{roleLabel\(\)\}\}<\/span>/);
});

test('Account width is bounded on desktop and mobile', () => {
    const css = read('css');
    assert.match(css, /\.account\s*\{[^}]*max-width:\s*min\(60%, 256px\)/s);
    assert.match(css, /\.account\s*\{[^}]*max-width:\s*min\(50%, 256px\)/s);
    assert.match(css, /\.identity\s*\{[^}]*min-width:\s*0/s);
});


test('Profile is compact and keeps account, context and security in separate panels', () => {
    const html = profileRead('html');
    assert.match(html, /\[nzWidth\]="408"/);
    assert.deepEqual([...html.matchAll(/<section class="profile-panel rb-surface" aria-labelledby="([^"]+)"/g)].map(match => match[1]), [
        'profile-account-title', 'profile-context-title', 'profile-security-title',
    ]);
    assert.match(html, /<dd[^>]*>\{\{fullName\(\) \|\| 'Не указано'\}\}<\/dd>/);
    assert.match(html, /@if \(systemAccount\(\)\) \{\s*<div class="context-field">[\s\S]*?\[ngModel\]="selectedOrganization\(\)"/);
    assert.match(html, /@else \{\s*<dl class="profile-details"><dt>Организация<\/dt><dd>\{\{organizationLabel\(\)\}\}/);
    assert.match(html, /nzType="text" type="button" class="password-action"[^>]*\(click\)="openPassword\(\)"/);
    assert.match(html, /nzType="text" nzDanger type="button"[^>]*\(click\)="logout.emit\(\)"/);
    assert.match(html, /\[disabled\]="!canSaveContext\(\)" \(click\)="submit\(\)"/);
});

test('Profile wraps long identity values and stacks context on narrow screens', () => {
    const css = profileRead('css');
    assert.match(css, /\.profile-login\s*\{[^}]*overflow-wrap:\s*anywhere/s);
    assert.match(css, /\.profile-details dd\s*\{[^}]*overflow-wrap:\s*anywhere/s);
    assert.match(css, /@media\s*\(max-width:\s*420px\)\s*\{\s*\.context-row\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\)/s);
    assert.match(css, /\.password-action:focus-visible\s*\{[^}]*outline:/s);
    assert.doesNotMatch(css, /::ng-deep|!important/);
    const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
    assert.match(main, /provideNzIcons\(\[[^\]]*RightOutline/);
});


test('Profile role icon and label are vertically centered without baseline offsets', () => {
    const css = profileRead('css');
    const role = css.match(/\.profile-role\s*\{([^}]*)\}/s)?.[1] ?? '';
    const icon = css.match(/\.profile-role nz-icon\s*\{([^}]*)\}/s)?.[1] ?? '';
    assert.match(role, /display:\s*flex\s*;/);
    assert.match(role, /align-items:\s*center\s*;/);
    assert.match(icon, /display:\s*inline-flex\s*;/);
    assert.match(icon, /align-items:\s*center\s*;/);
    assert.match(icon, /justify-content:\s*center\s*;/);
    assert.match(icon, /flex-shrink:\s*0\s*;/);
    assert.match(icon, /line-height:\s*1\s*;/);
});
