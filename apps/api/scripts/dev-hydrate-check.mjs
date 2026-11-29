import { JSDOM, VirtualConsole } from 'jsdom';
process.on('unhandledRejection', (e) => console.log('unhandledRejection:', String(e && e.message || e).slice(0,200)));
process.on('uncaughtException', (e) => console.log('uncaught:', String(e && e.message || e).slice(0,200), e && e.errors ? e.errors.map(x=>String(x.message||x).slice(0,200)) : ''));
const errors = [];
const vc = new VirtualConsole();
vc.on('jsdomError', (e) => errors.push('jsdomError: ' + (e.message || e) + '\n' + String((e.detail && (e.detail.stack || e.detail.message)) || e.stack || '').split('\n').slice(0,12).join('\n')));
vc.on('error', (...a) => errors.push('console.error: ' + a.map(String).join(' ').slice(0, 400)));
const url = process.env.URL;
const dom = await JSDOM.fromURL(url, {
  runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc,
  beforeParse(window) {
    window.TextEncoder = globalThis.TextEncoder;
    window.TextDecoder = globalThis.TextDecoder;
    window.ReadableStream = globalThis.ReadableStream;
    window.WritableStream = globalThis.WritableStream;
    window.TransformStream = globalThis.TransformStream;
    window.DOMException = globalThis.DOMException;
    window.AbortController = globalThis.AbortController;
    window.fetch = (input, init) => globalThis.fetch(new URL(input, window.location.href).href, init);
    window.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
    window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
    window.HTMLCanvasElement.prototype.getContext = function () {
      const noop = () => {};
      return {
        setTransform: noop, clearRect: noop, save: noop, restore: noop, beginPath: noop,
        moveTo: noop, lineTo: noop, stroke: noop, fillRect: noop, drawImage: noop,
        canvas: this, measureText: () => ({ width: 10 }),
        createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
        getImageData: (x, y, w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
        putImageData: noop, scale: noop, translate: noop, closePath: noop, rect: noop, fill: noop,
        arc: noop, bezierCurveTo: noop, quadraticCurveTo: noop, clip: noop,
      };
    };
    window.HTMLMediaElement.prototype.play = () => Promise.resolve();
    window.addEventListener('error', (event) => {
      if (event.error && event.error.stack) {
        console.log('WINDOW-ERROR-STACK:', String(event.error.stack).split('\n').slice(0, 14).join('\n'));
      }
    }, true);
    window.document.queryCommandSupported = () => false;
    window.document.queryCommandEnabled = () => false;
    window.HTMLElement.prototype.scrollIntoView = () => {};
    if (!window.crypto) window.crypto = globalThis.crypto;
  },
});
await new Promise((r) => setTimeout(r, 12000));
// Optional: click a tab by its visible text, then wait again.
for (const label of (process.env.CLICK || '').split(',').filter(Boolean)) {
  const nodes = [...dom.window.document.querySelectorAll('button')];
  const target = nodes.find((n) => n.textContent.trim() === label);
  if (target) {
    target.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
    console.log('clicked', label);
  } else {
    console.log('NOT FOUND:', label);
  }
  await new Promise((r) => setTimeout(r, 2500));
}
const text = dom.window.document.body.textContent || '';
console.log('TEXT SAMPLE:', text.replace(/\s+/g, ' ').slice(0, 500));
const crucial = errors.filter((e) => !/fonts.googleapis/i.test(e));
// Full stack of the first real error, before truncation.
if (crucial.length && crucial[0].includes('reading')) console.log('FULL:', crucial[0].slice(0, 2500));
console.log('\n--- non-font errors:', crucial.length);
for (const e of crucial.slice(0, 6)) console.log('>>>', e.slice(0, 400), '\n');
console.log('monaco loaded locally:', /_next\/static/.test(dom.window.document.body.innerHTML) || null);
console.log('cdn referenced:', /jsdelivr/.test(dom.window.document.body.innerHTML));
console.log('editor textarea present:', dom.window.document.querySelectorAll('textarea').length);
const ta = dom.window.document.querySelector('textarea');
console.log('textarea value:', JSON.stringify((ta?.value || '').slice(0, 80)));
console.log('view-lines count:', dom.window.document.querySelectorAll('.view-line').length);
const dl = dom.window.document.querySelector('.view-lines');
console.log('view-lines text:', JSON.stringify((dl?.textContent || '').slice(0, 160)));
console.log('monaco dom present:', Boolean(dom.window.document.querySelector('.monaco-editor')));
process.exit(0);
