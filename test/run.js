// node test/run.js [part of a test's name]   (needs Playwright with Chromium)
const A = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), zlib = require('zlib');
const { openMock } = require('./browser');
const { chromium } = require('playwright');

const START = Date.UTC(2021, 0, 3, 9) / 1000, N = 1500, STEP = 125000;
const people = { 'a@lid': { name: 'Ana' }, 'b@lid': { pushname: 'Bob' }, '331@c.us': { pushname: 'Bob' }, 'me@lid': { name: 'Max' }, 'c@lid': {} };
const alt = { '331@c.us': 'b@lid', '330@c.us': 'me@lid' };
const messages = [...Array(N)].map((_, i) => ({ k: 'M' + i, t: START + i * STEP, from: ['a@lid', i < 700 ? '331@c.us' : 'b@lid', 'me@lid', 'c@lid'][i % 4], type: 'chat', body: `line ${i} <b>é😂` }));
const set = (i, o) => Object.assign(messages[i], o);
set(10, { type: 'image', body: 'BASE64THUMB', caption: 'sunset', directPath: '/x' });
set(11, { type: 'ptt', body: undefined, directPath: '/x', duration: '95' });
set(12, { type: 'poll_creation', body: undefined, pollName: 'Lunch?', pollOptions: [{ name: 'Pizza', localId: 0 }, { name: 'Sushi', localId: 1 }], votes: [['a@lid', [1]], ['331@c.us', [0, 1]], ['c@lid', []]] });
set(13, { type: 'location', body: 'BASE64THUMB', loc: 'Beach', lat: 1.5, lng: 2.5 });
set(14, { type: 'gp2', subtype: 'add', body: undefined, recipients: ['c@lid'] });
set(15, { type: 'e2e_notification', body: undefined });
set(16, { body: 'hey @331 look', mentionedJidList: ['331@c.us'] });
set(17, { quotedStanzaID: 'M10', quotedParticipant: 'a@lid', hasReaction: true, rx: [['b@lid', '😂'], ['330@c.us', '🔥']] });
set(18, { quotedStanzaID: 'GONE', quotedParticipant: 'a@lid' });
set(19, { type: 'ciphertext', body: undefined }); set(20, { hasReaction: true, rx: 'broken' });
set(21, { latestEditMsgKey: {}, isForwarded: true }); set(22, { type: 'revoked', body: undefined });
set(24, { body: 'the plan\n23/05/2026 19:30 party: at the lake\n2026-05-23, 19:30 - Zoe: ok' });   // dated lines inside a message
set(1400, { hasReaction: true, rx: [['331@c.us', '👍']] });
const data = { title: 'Test group 2026', me: 'me@lid', people, alt, messages };

// WhatsApp's own export, in three of its real-life layouts, written in Paris time.
const parts = t => Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(t * 1000)).map(p => [p.type, p.value]));
const LAYOUT = {
  iphoneFr: (p, r) => `[${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}:${p.second}] ${r}`,
  iphoneUs: (p, r) => `[${+p.month}/${+p.day}/${p.year.slice(2)}, ${+p.hour % 12 || 12}:${p.minute}:${p.second}\u202f${+p.hour < 12 ? 'AM' : 'PM'}] ${r}`,
  android: (p, r) => `${p.day}/${p.month}/${p.year}, ${p.hour}:${p.minute} - ${r}`,
};
const official = layout => messages.filter(m => m.type !== 'e2e_notification').map(m => {
  const who = m.type === 'gp2' ? data.title : { 'a@lid': 'Ana', 'b@lid': 'Robert', '331@c.us': 'Robert', 'me@lid': 'Max', 'c@lid': '~\u202fCy' }[m.from];
  const text = m.type === 'image' ? '\u200eimage absente' : m.type === 'poll_creation' ? '\u200eSONDAGE  :\nLunch?\n\u200eOPTION  : Pizza (1 vote)\n\u200eOPTION  : Sushi (2 votes)\n' : m.body || '\u200esomething';
  const line = LAYOUT[layout](parts(m.t), `${who}: ${text}`);
  // iPhone credits notices to people. Android writes them without a sender.
  return m.k !== 'M300' ? line : [line, LAYOUT[layout](parts(m.t + 40000), layout === 'android' ? 'Ana added Bob' : 'Ana: \u200eAna added Bob')].join('\r\n');
}).join('\r\n');
const zip = text => {     // smallest valid ZIP holding _chat.txt
  const name = Buffer.from('_chat.txt'), body = zlib.deflateRawSync(Buffer.from(text)), local = Buffer.alloc(30), central = Buffer.alloc(46), end = Buffer.alloc(22);
  local.writeUInt32LE(0x04034b50); local.writeUInt16LE(8, 8); local.writeUInt32LE(body.length, 18); local.writeUInt16LE(name.length, 26);
  central.writeUInt32LE(0x02014b50); central.writeUInt16LE(8, 10); central.writeUInt32LE(body.length, 20); central.writeUInt16LE(name.length, 28);
  end.writeUInt32LE(0x06054b50); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10); end.writeUInt32LE(46 + name.length, 12); end.writeUInt32LE(30 + name.length + body.length, 16);
  return Buffer.concat([local, name, body, central, name, end]);
};
const dir = fs.mkdtempSync(os.tmpdir() + '/recap-in-'), put = (name, b) => { fs.writeFileSync(path.join(dir, name), b); return path.join(dir, name); };

const tests = {
  async 'reads everything, once, with the right people'() {
    const b = await openMock(data);
    A.match(await b.run(/Read this browser/, 'Read from'), /Messages before .* are missing\. Use step 2/);
    A.equal(await b.page.evaluate(() => mock.requests), 0);
    A.match(await b.run(/Get older/, 'nothing older'), /whole period is covered.*1 messages with unreadable reactions.*1 messages WhatsApp has not decrypted/s);
    const j = await b.saveFile(), at = i => j.messages.find(m => m.time === messages[i].t), who = id => j.people.find(p => p.id === id)?.name;
    A.equal(j.messages.length, N - 1); A.equal(j.coverage.reachedStart, true); A.equal(j.coverage.ended, 'start-of-history'); A.equal(j.coverage.repliesToMissingMessage, 1);
    A.deepEqual(j.people.map(p => p.name).sort(), ['Ana', 'Bob', 'Max', 'Unknown 1']);
    A.equal(j.people.filter(p => p.me).length, 1);
    A.deepEqual(at(17).reactions.map(r => [who(r.by), r.emoji, r.time - at(17).time]), [['Bob', '😂', 60], ['Max', '🔥', 60]]);
    A.equal(at(2).by, at(17).reactions[1].by, 'own messages and own reactions are one person');
    A.equal(at(1).by, at(1401).by, 'phone number and anonymous id are one person');
    A.equal(j.messages[at(17).replyTo].text, 'sunset'); A.equal(at(18).replyTo, null);
    A.deepEqual(at(12).votes.map(v => [who(v.by), v.options]), [['Ana', [1]], ['Bob', [0, 1]]]);
    A.equal(at(11).seconds, 95); A.equal(at(13).text, 'Beach 1.5,2.5'); A.equal(at(14).event, 'add'); A.equal(who(at(14).who[0]), 'Unknown 1');
    A.equal(at(16).text, 'hey @Bob look'); A(at(21).edited && at(21).forwarded); A.equal(at(22).type, 'revoked');
    const raw = JSON.stringify(j); A(!/BASE64THUMB|@lid|@c\.us|331/.test(raw.replace(/line \d+/g, '').replace(/"(n|time|from|to|replyTo)":\d+/g, '')), 'no thumbnails, ids or numbers in the file');
    A.deepEqual([...new Set(b.urls.map(u => new URL(u).host))], ['web.whatsapp.com']); A.deepEqual(b.errors, []);
    await b.ctx.close();
  },
  async 'reads nothing, not even group names, until you agree'() {
    const b = await openMock(data, { stayClosed: true }), reads = () => b.page.evaluate(() => mock.reads); await b.button('Export group').click(); await b.page.getByText('Group Chat Exporter is unofficial').waitFor(); await b.page.getByRole('heading', { name: 'Before you start' }).waitFor();
    A.equal(await reads(), 0); A.equal(await b.group.count(), 0); A.equal(await b.page.getByRole('option', { includeHidden: true }).count(), 0); await b.button('Not now').click(); await b.button('Export group').click(); await b.button('I agree').waitFor(); A.equal(await reads(), 0);
    await b.button('I agree').click(); await b.group.waitFor(); A(await reads() > 0); await b.button('Close').click(); await b.button('Export group').click(); await b.group.waitFor(); A.equal(await b.button('I agree').count(), 0); A.deepEqual(b.errors, []); await b.ctx.close();
  },
  async 'finds reactions even when WhatsApp forgets to flag them'() {
    const some = messages.map((m, i) => i % 3 ? m : { ...m, hasReaction: false, rx: [['a@lid', '👍']] });
    const b = await openMock({ ...data, messages: some }); await b.run(/Read this browser/, 'Read from');
    const j = await b.saveFile(); A.equal(j.messages.filter(m => m.reactions).length, some.slice(-300).filter(m => m.rx).length); await b.ctx.close();
  },
  async 'leaves text out when asked'() {
    const b = await openMock(data); await b.page.getByLabel('Include message text').uncheck(); await b.run(/Read this browser/, 'Read from'); await b.run(/Get older/, 'nothing older');
    const j = await b.saveFile(); A(j.messages.length > 1000 && j.messages.every(m => !('text' in m))); A(!/Pizza|line \d/.test(JSON.stringify(j)));
    await b.compare(put('noText.txt', official('iphoneFr'))); const after = JSON.stringify((await b.saveFile()).check); A.match(after, /"official":1498/); A(!/Pizza|line|Ana|Bob/.test(after), after); await b.ctx.close();
  },
  async 'leaves out disappearing and view-once messages, and says how many'() {
    const vanish = { 30: { isViewOnce: true, type: 'image', caption: 'SECRET' }, 31: { ephemeralDuration: 86400, body: 'SECRET' }, 32: { ephemeralDuration: 0 }, 33: { quotedStanzaID: 'M31', quotedParticipant: 'a@lid' } };
    const b = await openMock({ ...data, messages: messages.map((m, i) => ({ ...m, ...vanish[i] })) });
    await b.run(/Read this browser/, 'Read from'); A.match(await b.run(/Get older/, 'nothing older'), /2 disappearing or “view once” messages left out on purpose/);
    const j = await b.saveFile(); A.equal(j.coverage.leftOut, 2); A(!JSON.stringify(j).includes('SECRET'));
    A(j.messages.some(m => /^line 32 /.test(m.text))); const reply = j.messages.find(m => /^line 33 /.test(m.text)); A.equal(reply.replyTo, null);
    A.match(await b.compare(put('v.txt', official('iphoneFr'))), /2 missing.*2 disappearing or “view once” messages left out on purpose/s); await b.ctx.close();
    const all = await openMock({ ...data, messages: messages.map(m => ({ ...m, ephemeralDuration: 604800 })) });
    A.match(await all.run(/Read this browser/, 'Read from'), /No messages to save for this period.*disappearing/s); await all.ctx.close();
  },
  async 'says so when the phone stops answering'() {
    const b = await openMock(data, { phoneFails: true }); await b.run(/Read this browser/, 'Read from');
    A.match(await b.run(/Get older/, 'didn’t send anything older'), /Messages before .* are missing\.(?! Use step 2)/); const j = await b.saveFile(); A.equal(j.coverage.reachedStart, false); A.equal(j.messages.length, 600); await b.ctx.close();
  },
  async 'starts on 1 January of last year, or of this year from November'() {
    const first = async (today, zone) => { const b = await openMock(data, { today, pickNothing: true }, zone); const v = await b.from.inputValue(); await b.ctx.close(); return v; };
    A.deepEqual(await Promise.all([first('2027-01-01T12:00:00Z'), first('2027-10-31T12:00:00Z'), first('2027-11-01T12:00:00Z'), first('2026-12-28T12:00:00Z'), first('2026-12-31T23:30:00Z', 'Asia/Tokyo')]), ['2026-01-01', '2026-01-01', '2027-01-01', '2026-01-01', '2026-01-01']);
  },
  async 'reads from the date you type, and no earlier'() {
    const b = await openMock(data, { from: '2025-03-15' }), midnight = Date.UTC(2025, 2, 14, 23) / 1000; await b.run(/Read this browser/, 'Read from'); A.match(await b.run(/Get older/, 'Reached the date'), /whole period is covered/);
    const j = await b.saveFile(); A.equal(j.coverage.askedFrom, midnight, 'midnight in Paris'); A.equal(j.messages.length, messages.filter(m => m.t >= midnight).length); A(j.messages.length < N - 1);
    A.equal(await b.button(/Get older/).isDisabled(), true); await b.from.fill(''); await b.status.filter({ hasText: 'Choose a start date' }).waitFor(); A.equal(await b.button(/Read this browser/).isDisabled(), true);
    await b.from.fill('2999-01-01'); A.equal(await b.button(/Read this browser/).isDisabled(), true); await b.from.fill('2026-01-01'); A.equal(await b.button(/Read this browser/).isDisabled(), false); A.equal(await b.button(/Save file/).isDisabled(), true); await b.ctx.close();
  },
  async 'finds a group from a few letters, even with mistakes'() {
    const others = ['Vacances Été 🏖️', 'Lake house crew', 'Famille Durand', 'Foot du jeudi', 'Boulot', 'Les amis de Zoé'], b = await openMock({ ...data, others }, { pickNothing: true });
    const names = () => b.page.getByRole('option').allTextContents(), find = async q => { await b.group.fill(q); return names(); };
    A.deepEqual(await names(), ['Vacances Été 🏖️', 'Test group 2026', 'Boulot', 'Famille Durand', 'Foot du jeudi', 'Lake house crew', 'Les amis de Zoé'], 'the latest first, and no one-to-one chat');
    for (const [q, want] of [['ete', 0], ['vacnaces', 0], ['🏖️', 0], ['house lake', 1], ['lakehouse', 1], ['lhc', 1], ['LAKE HOSUE', 1], ['fmll', 2], ['durant', 2], ['jeudi', 3], ['zoe', 5]]) A.deepEqual(await find(q), [others[want]], q);
    A.deepEqual(await find('xyzxyz'), []); A.match(await b.status.textContent(), /No group has a name like that/); A.equal(await b.button(/Read this browser/).isDisabled(), true);
    // By keyboard. Typing here must not reach WhatsApp's own shortcuts.
    await b.group.fill(''); await b.page.keyboard.type('e'); A((await names()).length > 1); await b.page.keyboard.press('ArrowDown'); const second = (await names())[1]; A.equal(await b.page.getByRole('option', { selected: true }).textContent(), second);
    await b.page.keyboard.press('Enter'); A.equal(await b.group.inputValue(), second); A.equal((await names()).length, 0); A.equal(await b.button(/Read this browser/).isDisabled(), false); A.equal(await b.page.evaluate(() => mock.keys), 0);
    await b.page.keyboard.type('test'); A.equal(await b.button(/Read this browser/).isDisabled(), true, 'typing again clears the choice'); await b.page.keyboard.press('Escape'); A.equal((await names()).length, 0); await b.page.keyboard.press('ArrowDown'); await b.page.keyboard.press('Enter');
    await b.run(/Read this browser/, 'Read from'); A.equal((await b.saveFile()).group, 'Test group 2026'); A.deepEqual(b.errors, []); await b.ctx.close();
  },
  async 'stops where WhatsApp Web stops, and keeps what it got'() {
    const asked = b => b.page.evaluate(() => mock.requests), locked = async b => A.equal(await b.button(/Get older/).isDisabled(), true);
    const at = async (options, f) => { const b = await openMock(data, options); await f(b); A.deepEqual(b.errors, []); await b.ctx.close(); };
    await Promise.all([
      at({ wall: 900 }, async b => {   // the phone gives some history, then WhatsApp Web closes the door
        await b.run(/Read this browser/, 'Read from'); const said = await b.run(/Get older/, 'can’t go further back'); A.match(said, /900 messages.*Messages before .* are missing/s); A.equal(await asked(b), 2); await locked(b);
        const j = await b.saveFile(); A.equal(j.messages.length, 900); A.equal(j.coverage.reachedStart, false); A.equal(j.coverage.ended, 'only-on-phone');
      }),
      at({ state: 4 }, async b => { A.match(await b.run(/Read this browser/, 'Read from'), /300 messages.*can’t go further back.*Export chat/s); await locked(b); A.equal(await asked(b), 0); A.equal((await b.saveFile()).messages.length, 300); }),
      ...[3, 5, 99, null].map(state => at({ state }, async b => { await b.run(/Read this browser/, 'can’t go further back'); await locked(b); A.equal(await asked(b), 0); })),
      at({ state: 2 }, async b => { await b.run(/Read this browser/, 'still loading'); await b.run(/Get older/, 'still loading'); A.equal(await asked(b), 0); }),
      at({ paused: true }, async b => { await b.run(/Read this browser/, 'has paused these requests'); A.equal(await asked(b), 0); }),
      at({ state: 5, unlocked: true }, async b => { await b.run(/Read this browser/, 'Use step 2'); await b.run(/Get older/, 'turn on All chat history'); A.equal(await asked(b), 1); }),
      at({ state: 1 }, async b => { A.match(await b.run(/Read this browser/, 'Read from'), /whole period is covered/); await locked(b); }),
    ]);
  },
  async 'refuses groups with advanced chat privacy, and never looks at their messages'() {
    const says = b => b.status.filter({ hasText: 'advanced chat privacy' }).waitFor(), off = async (b, ...names) => { for (const n of names) A.equal(await b.button(n).isDisabled(), true, String(n)); };
    const at = async (options, f) => { const b = await openMock({ ...data, others: ['Open group'] }, options); await f(b); await says(b); await off(b, /Read this browser/, /Get older/, /Check nothing/, /Save file/); A.deepEqual(b.errors, []); await b.ctx.close(); };
    await Promise.all([
      ...[{ privacy: 'old' }, { privacy: 'new' }, { privacy: 'rule' }, { state: 6 }].map(o => at(o, async b => {
        await says(b); await b.from.fill('2026-01-01'); await b.page.getByLabel('Include message text').uncheck();
        const refused = await b.page.evaluate(async () => { const R = chatRecapReader, tries = [() => R.local(mock.chat, 0), () => R.older(mock.chat, 0), () => R.collect(mock.chat, 0, true)]; let n = 0; for (const t of tries) await t().catch(e => { if (/advanced chat privacy/.test(e.message)) n++; }); return n; });
        A.equal(refused, 3, 'the reader refuses too, not only the panel'); A.deepEqual(await b.page.evaluate(() => [mock.touched, mock.requests]), [0, 0], JSON.stringify(o));
        await b.group.fill('open'); await b.page.keyboard.press('Enter'); await b.status.filter({ hasText: 'Now read this browser' }).waitFor(); A.equal(await b.button(/Read this browser/).isDisabled(), false, 'other groups still work');
        await b.group.fill('test'); await b.page.keyboard.press('Enter');
      })),
      at({}, async b => {   // switched on after reading: nothing can be saved any more
        await b.run(/Read this browser/, 'Read from'); await b.page.evaluate(() => { mock.chat.acp2Setting = { enabled: true }; }); let saved = false; b.page.on('download', () => { saved = true; });
        await b.button(/Save file/).click(); await says(b); A.equal(saved, false);
      }),
      at({ wall: 900, wallState: 6 }, async b => { await b.run(/Read this browser/, 'Read from'); await b.button(/Get older/).click(); await says(b); }),   // switched on while the phone answers
    ]);
  },
  async 'installs from the downloaded folder and from the extension folder inside it'() {
    const root = path.join(__dirname, '..'), read = f => JSON.parse(fs.readFileSync(path.join(root, f), 'utf8'));
    const inner = read('extension/manifest.json'), at = f => `extension/${f}`;
    A.deepEqual(read('manifest.json'), {   // the same extension, whichever folder people pick
      ...inner, icons: Object.fromEntries(Object.entries(inner.icons).map(([k, f]) => [k, at(f)])), content_scripts: inner.content_scripts.map(c => ({ ...c, js: c.js.map(at) })),
    });
    for (const folder of [root, path.join(root, 'extension')]) {
      const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'profile-'));
      const ctx = await chromium.launchPersistentContext(profile, { channel: 'chromium', args: [`--disable-extensions-except=${folder}`, `--load-extension=${folder}`] });
      await ctx.route('**/*', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html><p>chats' }));
      const page = await ctx.newPage(); await page.goto('https://web.whatsapp.com/');
      await page.getByRole('button', { name: 'Export group' }).waitFor({ timeout: 10000 });
      await ctx.close(); fs.rmSync(profile, { recursive: true, force: true });
    }
  },
  async 'proves completeness against WhatsApp’s own export, in every layout'() {
    const b = await openMock(data); await b.run(/Read this browser/, 'Read from'); await b.run(/Get older/, 'nothing older');
    for (const l of Object.keys(LAYOUT)) A.match(await b.compare(put(l + '.zip', zip(official(l)))), /Nothing is missing: all 1498 .*Poll votes: 3 of 3/s, l);
    A.match(await b.compare(put('plain.txt', official('iphoneFr'))), /Nothing is missing/); A.match(await b.compare(put('bad.txt', 'hello')), /Could not compare/);
    await b.ctx.close();
  },
  async 'reports exactly what is missing'() {
    const drop = new Set([100, 101, 640, 641, 642, 1300]), b = await openMock({ ...data, messages: messages.filter((_, i) => !drop.has(i)) });
    await b.run(/Read this browser/, 'Read from'); await b.run(/Get older/, 'nothing older'); A.match(await b.compare(put('d.zip', zip(official('iphoneFr')))), /1492 of 1498 messages found, 6 missing/);
    const j = await b.saveFile(); A.equal(Object.values(j.check.missingByMonth).reduce((a, c) => a + c), 6); await b.ctx.close();
  },
  async 'copes with a computer in another time zone'() {
    const b = await openMock(data, {}, 'America/New_York'); await b.run(/Read this browser/, 'Read from'); await b.run(/Get older/, 'nothing older');
    A.match(await b.compare(put('tz.zip', zip(official('iphoneFr')))), /Nothing is missing/); await b.ctx.close();
  },
};
(async () => {
  const done = await Promise.all(Object.entries(tests).filter(([name]) => name.includes(process.argv[2] || '')).map(async ([name, f]) => { try { await f(); console.log('ok  ', name); return true; } catch (e) { console.log('FAIL', name, '\n    ', e.message.slice(0, 700)); return false; } }));
  console.log(`${done.filter(Boolean).length} of ${done.length} passed`); process.exit(done.every(Boolean) ? 0 : 1);
})();
