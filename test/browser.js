// Opens real Chrome with the extension on a page served as web.whatsapp.com. All other traffic is blocked.
const { chromium } = require('playwright'), fs = require('fs'), os = require('os'), path = require('path');
const EXT = path.join(__dirname, '../extension'), MOCK = fs.readFileSync(path.join(__dirname, 'mock.js'), 'utf8');
exports.openMock = async (data, options = {}, timezoneId = 'Europe/Paris', look = {}) => {
  const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(os.tmpdir() + '/recap-'), { channel: 'chromium', headless: true, acceptDownloads: true, timezoneId, ...look, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  const urls = [], errors = [];
  const quick = 'const st=setTimeout;window.setTimeout=(f,ms)=>st(f,Math.min(ms,3));';   // no real waiting in tests
  const body = `<!doctype html><meta charset=utf-8><title>mock</title><script nonce=abc>${MOCK};${quick}startMock(${JSON.stringify(data).replace(/</g, '\\u003c')},${JSON.stringify(options)})</script>`;
  await ctx.route('**/*', r => { urls.push(r.request().url()); return r.request().url() === 'https://web.whatsapp.com/' ? r.fulfill({ contentType: 'text/html; charset=utf-8', headers: { 'content-security-policy': "default-src 'self'; script-src 'nonce-abc'; style-src 'self'; connect-src 'self'; require-trusted-types-for 'script'" }, body }) : r.abort(); });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  if (options.today) await ctx.clock.setFixedTime(options.today);
  await page.goto('https://web.whatsapp.com/');
  const button = name => page.getByRole('button', { name }), status = page.getByRole('status');
  const run = async (name, until) => { await button(name).click(); await status.filter({ hasText: until }).waitFor(); return status.textContent(); };
  const saveFile = async () => { const [d] = await Promise.all([page.waitForEvent('download'), button(/Save file/).click()]); return JSON.parse(fs.readFileSync(await d.path(), 'utf8')); };
  const compare = async file => { await page.getByLabel('WhatsApp export').setInputFiles(file); await status.filter({ hasText: /own export were found|missing\.|Could not compare/ }).waitFor(); return status.textContent(); };
  const group = page.getByRole('combobox', { name: 'Group' }), from = page.getByLabel('From');
  if (!options.stayClosed) { await button('Export group').click(); await button('I agree').click(); }
  if (!options.stayClosed && !options.pickNothing) { await page.getByRole('option', { name: data.title }).click(); await from.fill(options.from || '2020-01-01'); }
  return { group, from, ctx, page, urls, errors, button, status, run, saveFile, compare };
};
