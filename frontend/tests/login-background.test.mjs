import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const dir = new URL('../src/app/pages/login/login-background/', import.meta.url);
const read = name => readFileSync(new URL(name, dir), 'utf8');

test('login background is a decorative external SVG rather than an Angular geometry template', () => {
    const component = read('login-background.component.ts');
    const css = read('login-background.component.css');
    assert.match(component, /template:\s*''/);
    assert.doesNotMatch(component, /templateUrl\s*:/);
    assert.match(component, /['"]aria-hidden['"]:\s*['"]true['"]/);
    assert.match(css, /url\(['"]\.\/login-background\.svg['"]\)\s+center\s*\/\s*cover\s+no-repeat/);
    assert.match(css, /pointer-events:\s*none/);
});

test('SVG keeps all definitions local and contains no raster or executable content', () => {
    const svg = read('login-background.svg');
    assert.match(svg, /^<svg\b[^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    assert.doesNotMatch(svg, /<(?:image|script|foreignObject)\b|\b(?:href|src)="(?:https?:|data:|\/\/)/i);
    const ids = [...svg.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
    const unique = new Set(ids);
    assert.equal(unique.size, ids.length);
    for (const match of svg.matchAll(/(?:url\(#|href="#)([^)"\s]+)/g)) {
        assert.ok(unique.has(match[1]), `unresolved SVG reference: ${match[1]}`);
    }
});
