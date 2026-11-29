'use client';

// ─────────────────────────────────────────────────────────────────────────────
// monacoSetup — binds @monaco-editor/react to the *bundled* Monaco build.
//
// By default @monaco-editor/react pulls Monaco from a CDN. That breaks behind
// strict CSPs, offline demos and sandboxed previews, so we import the npm build
// directly (worker files are emitted by monaco-editor-webpack-plugin — see
// next.config.mjs) and hand it to the loader once.
// ─────────────────────────────────────────────────────────────────────────────

let readyPromise = null;

export function ensureMonaco() {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (readyPromise) return readyPromise;

  readyPromise = (async () => {
    const [monacoModule, reactModule] = await Promise.all([
      import('monaco-editor'),
      import('@monaco-editor/react'),
    ]);
    const monaco = monacoModule?.default?.editor ? monacoModule.default : monacoModule;
    reactModule.loader.config({ monaco });
    return monaco;
  })().catch((error) => {
    // Reset so a transient chunk failure can be retried on the next mount.
    readyPromise = null;
    console.warn('[sparkpad] Monaco failed to initialise from the local bundle:', error);
    return null;
  });

  return readyPromise;
}

export default ensureMonaco;
