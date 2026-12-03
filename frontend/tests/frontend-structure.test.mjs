import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const src = fileURLToPath(new URL('../src/', import.meta.url));
const files = dir => readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? files(path) : [path];
});
const read = path => readFileSync(path, 'utf8');
const styles = ['variables.css', 'base.css', 'layout.css', 'components.css', 'ng-zorro.css'];

test('Angular component templates and styles use external files', () => {
    let components = 0;
    for (const path of files(join(src, 'app')).filter(path => path.endsWith('.ts'))) {
        const source = ts.createSourceFile(path, read(path), ts.ScriptTarget.Latest, true);
        for (const declaration of source.statements.filter(ts.isClassDeclaration)) {
            for (const decorator of ts.getDecorators(declaration) ?? []) {
                const call = decorator.expression;
                if (!ts.isCallExpression(call) || call.expression.getText(source) !== 'Component') continue;
                components++;
                const config = call.arguments[0];
                const label = relative(src, path) + ': ' + declaration.name?.text;
                assert.ok(config && ts.isObjectLiteralExpression(config), label);
                const props = new Map(config.properties.filter(ts.isPropertyAssignment).map(property => [property.name.getText(source), property.initializer]));
                assert.equal(props.has('styles'), false, `${label}: inline styles`);
                const template = props.get('template');
                if (template) {
                    assert.ok(path.endsWith('login-background.component.ts') && ts.isStringLiteral(template) && template.text === '', `${label}: inline template`);
                    assert.equal(props.has('templateUrl'), false, label);
                } else {
                    const url = props.get('templateUrl');
                    assert.ok(url && ts.isStringLiteral(url) && url.text.endsWith('.html') && existsSync(resolve(dirname(path), url.text)), `${label}: missing template`);
                }
                const styleUrl = props.get('styleUrl');
                const styleUrls = props.get('styleUrls');
                if (styleUrls) assert.ok(ts.isArrayLiteralExpression(styleUrls), label);
                for (const url of [styleUrl, ...(styleUrls?.elements ?? [])].filter(Boolean)) {
                    assert.ok(ts.isStringLiteral(url) && url.text.endsWith('.css'), `${label}: invalid CSS reference`);
                    const css = resolve(dirname(path), url.text);
                    assert.ok(existsSync(css) && read(css).trim(), `${label}: missing or empty CSS file`);
                }
            }
        }
    }
    assert.ok(components > 0);
    for (const path of files(join(src, 'app')).filter(path => path.endsWith('.html'))) {
        assert.doesNotMatch(read(path), /\bstyle\s*=\s*["']/i, `${relative(src, path)}: static inline CSS`);
    }
});

test('global CSS has a single ordered entry point and explicit tokens', () => {
    const imports = [...read(join(src, 'styles.css')).matchAll(/@import\s+['"]\.\/styles\/([^'"]+)['"];?/g)].map(match => match[1]);
    assert.deepEqual(imports, styles);
    const variablePath = join(src, 'styles', 'variables.css');
    const declared = [...read(variablePath).matchAll(/(--reportbox-[\w-]+)\s*:/g)].map(match => match[1]);
    const tokens = new Set(declared);
    assert.equal(tokens.size, declared.length, 'duplicate global token');
    assert.ok(tokens.size > 0);
    const used = new Set();
    for (const path of files(src).filter(path => path.endsWith('.css'))) {
        const css = read(path);
        if (path !== variablePath) assert.doesNotMatch(css, /--reportbox-[\w-]+\s*:/, `${relative(src, path)}: token defined outside variables.css`);
        for (const [, token] of css.matchAll(/var\(\s*(--reportbox-[\w-]+)/g)) {
            assert.ok(tokens.has(token), `${relative(src, path)}: unknown token ${token}`);
            used.add(token);
        }
    }
    assert.deepEqual([...used].sort(), [...tokens].sort(), 'unused global token');
});

test('NG-ZORRO sidebar adjustment stays scoped to the first root row', () => {
    const css = read(join(src, 'styles', 'ng-zorro.css'));
    assert.match(css, /app-workspace-sidebar\s+\.rb-workspace-menu\s*>\s*li\[nz-menu-item\]:first-child/);
    assert.match(css, /app-workspace-sidebar\s+\.rb-workspace-menu\s*>\s*li\[nz-submenu\]:first-child\s*>\s*\.ant-menu-submenu-title/);
    const sidebar = read(join(src, 'app/pages/shell/workspace-sidebar.component.html'));
    assert.equal([...sidebar.matchAll(/class="menu rb-workspace-menu(?: menu-collapsed)?"/g)].length, 2);
    assert.doesNotMatch(read(join(src, 'app/pages/shell/workspace-sidebar.component.css')), /::ng-deep/);
});
