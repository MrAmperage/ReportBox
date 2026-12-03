import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

test('login SVG asset stays within its independent raw and gzip budgets', () => {
    const svg=readFileSync(new URL('../src/app/pages/login/login-background/login-background.svg',import.meta.url));
    assert.ok(svg.length<=3_600_000,`Login SVG raw size ${svg.length} exceeds 3.6 MB`);
    assert.ok(gzipSync(svg,{level:9}).length<=1_000_000,'Login SVG gzip size exceeds 1 MB');
});
