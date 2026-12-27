// node test/run.js   (needs Playwright with Chromium)
const A = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), zlib = require('zlib');
const { openMock } = require('./browser');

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
    A.deepEqual(await b.page.getByLabel('Group').locator('option').allTextContents(), ['Test group 2026']);
    A.match(await b.run(/Read this browser/, 'Read from'), /Older messages are still missing/);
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
    A.equal(await reads(), 0); A.equal(await b.page.getByLabel('Group').isVisible(), false); A.equal(await b.page.getByLabel('Group').locator('option').count(), 0); await b.button('Not now').click(); await b.button('Export group').click(); await b.button('I agree').waitFor(); A.equal(await reads(), 0);
    await b.button('I agree').click(); await b.page.getByLabel('Group').waitFor(); A(await reads() > 0); await b.button('Close').click(); await b.button('Export group').click(); await b.page.getByLabel('Group').waitFor(); A.equal(await b.button('I agree').count(), 0); A.deepEqual(b.errors, []); await b.ctx.close();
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
  async 'says so when the phone stops answering'() {
    const b = await openMock(data, { phoneFails: true }); await b.run(/Read this browser/, 'Read from');
    A.match(await b.run(/Get older/, 'stopped answering'), /still missing/); const j = await b.saveFile(); A.equal(j.coverage.reachedStart, false); A.equal(j.messages.length, 600); await b.ctx.close();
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
  const done = await Promise.all(Object.entries(tests).map(async ([name, f]) => { try { await f(); console.log('ok  ', name); return true; } catch (e) { console.log('FAIL', name, '\n    ', e.message.slice(0, 700)); return false; } }));
  console.log(`${done.filter(Boolean).length} of ${done.length} passed`); process.exit(done.every(Boolean) ? 0 : 1);
})();
