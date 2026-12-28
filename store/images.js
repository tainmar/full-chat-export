// node store/images.js [font.woff2]   Makes the icon and the store pictures from the real panel, with an invented group.
const fs = require('fs'), path = require('path'), { chromium } = require('playwright'), { openMock } = require('../test/browser');
const out = f => path.join(__dirname, f), ICONS = path.join(__dirname, '../extension/icons'), INK = '#1f0f1c';
const BARS = `<rect width="64" height="64" rx="16" fill="#ffdc3c"/><path d="M14 46V34h9v12zm13.500 0V18h9v28zM41 46V27h9v19z" fill="${INK}"/>`;
const NAMES = ['Ana', 'Bilal', 'Chloe', 'Dario', 'Esther', 'Finn'], T0 = Date.UTC(2026, 0, 2, 9) / 1000;
const messages = [...Array(1400)].map((_, i) => ({ k: 'M' + i, t: T0 + i * 21000, from: NAMES[(i * 7 + (i >> 3)) % 6] + '@lid', type: 'chat', body: 'message ' + i, ...(i % 3 ? {} : { hasReaction: true, rx: [[NAMES[(i >> 2) % 6] + '@lid', '😂']] }), ...(i % 9 === 8 ? { quotedStanzaID: 'M' + (i - 3) } : {}) }));
const data = { title: 'Lake house crew', me: 'Ana@lid', people: Object.fromEntries(NAMES.map(n => [n + '@lid', { name: n }])), messages };
const p2 = n => String(n).padStart(2, '0'), official = messages.map(m => { const d = new Date((m.t + 3600) * 1000); return `[${p2(d.getUTCDate())}/${p2(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())}] ${m.from.split('@')[0]}: ${m.body}`; }).join('\r\n');
const SHOTS = [
  ['1-save.png', '#ffdc3c', 'Save a group chat with its reactions', async b => { await b.run(/Read this browser/, 'Read from'); await b.run(/Get older/, 'nothing older'); }],
  ['2-check.png', '#8fe3c0', 'Check that nothing is missing', async b => { await b.run(/Read this browser/, 'Read from'); await b.run(/Get older/, 'nothing older'); const f = out('tmp.txt'); fs.writeFileSync(f, official); try { await b.compare(f); } finally { fs.unlinkSync(f); } }],
  ['3-agree.png', '#a9ccff', 'It asks before it reads anything', null]];
(async () => {
  const font = process.argv[2] && [...fs.readFileSync(process.argv[2])];
  // Icons first: Chrome refuses to load the extension without them.
  const br = await chromium.launch(), draw = async (file, w, h, svg, bg) => { const p = await br.newPage({ viewport: { width: w, height: h } }); await p.setContent(`<body style="margin:0;background:${bg || 'transparent'}">${svg}`); await p.screenshot({ path: file, omitBackground: !bg }); await p.close(); };
  fs.mkdirSync(ICONS, { recursive: true });
  for (const [n, pad] of [[16, 0], [48, 0], [128, 16]]) await draw(path.join(ICONS, n + '.png'), n, n, `<svg style="display:block;margin:${pad}px" width="${n - 2 * pad}" height="${n - 2 * pad}" viewBox="0 0 64 64">${BARS}</svg>`);
  await draw(out('small-tile.png'), 440, 280, `<svg width="440" height="280" style="display:block"><g fill="${INK}"><rect x="112" y="152" width="56" height="78" rx="8"/><rect x="192" y="50" width="56" height="180" rx="8"/><rect x="272" y="108" width="56" height="122" rx="8"/></g></svg>`, '#ffdc3c');
  await br.close();
  await Promise.all(SHOTS.map(async ([file, color, words, act]) => {
    const b = await openMock(data, act ? { from: '2026-01-01' } : { stayClosed: true }, 'Europe/Paris', { viewport: { width: 1120, height: 700 }, deviceScaleFactor: 8 / 7 });
    if (act) await act(b); else await b.button('Export group').click();
    await b.page.evaluate(async ({ color, words, font, ink }) => {
      if (font) { const f = new FontFace('Bricolage', new Uint8Array(font).buffer, { weight: '200 800' }); await f.load(); document.fonts.add(f); }
      Object.assign(document.body.style, { margin: 0, background: color }); const h = document.createElement('div'); h.textContent = words;
      Object.assign(h.style, { position: 'fixed', left: '64px', top: 0, bottom: 0, width: '600px', display: 'flex', alignItems: 'center', font: '800 88px/1 Bricolage, system-ui, sans-serif', letterSpacing: '-.03em', color: ink }); document.body.append(h);
      document.activeElement?.blur(); document.documentElement.lastElementChild.shadowRoot.activeElement?.blur();
    }, { color, words, font, ink: INK });
    await b.page.screenshot({ path: out(file) }); await b.ctx.close();
  }));
})();
