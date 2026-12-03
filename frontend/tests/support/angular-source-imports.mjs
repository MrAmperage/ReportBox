import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import './typescript-imports.mjs';

const source = new URL('../../src/', import.meta.url).href;
registerHooks({
    load(url, context, nextLoad) {
        if (url.startsWith(source) && url.endsWith('.ts')) {
            const code = readFileSync(new URL(url), 'utf8');
            // Angular JIT metadata is provided by the original decorators; the TypeScript compiler
            // is already a dev dependency, and compilation is limited to application sources.
            const { outputText } = ts.transpileModule(code, {
                fileName: new URL(url).pathname,
                compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, experimentalDecorators: true },
            });
            return { format: 'module', source: outputText, shortCircuit: true };
        }
        return nextLoad(url, context);
    },
});
