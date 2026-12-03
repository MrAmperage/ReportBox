import { registerHooks } from 'node:module';

// Node strips types but does not resolve Angular's extensionless source imports.
// Restrict this resolver to relative imports originating in our TypeScript source.
const source = new URL('../../src/', import.meta.url).href;
registerHooks({
    resolve(specifier, context, nextResolve) {
        if (context.parentURL?.startsWith(source) && context.parentURL.endsWith('.ts') && specifier.startsWith('.')) {
            const url = new URL(specifier, context.parentURL);
            if (url.href.startsWith(source) && !url.pathname.endsWith('.ts') && !url.pathname.endsWith('.js') && !url.pathname.endsWith('.json')) {
                try { return nextResolve(url.href + '.ts', context); }
                catch (error) { if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error; }
                return nextResolve(url.href.replace(/\/$/, '') + '/index.ts', context);
            }
        }
        return nextResolve(specifier, context);
    },
});
