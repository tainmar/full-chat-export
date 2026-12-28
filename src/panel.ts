// The panel in the corner of WhatsApp Web. No innerHTML, so it works under the page's strict rules.
(() => {
  const R = window.chatRecapReader, C = window.chatRecapCheck;
  const day = (t: number): string => new Date(t * 1000).toLocaleDateString();
  const errorMessage = (e: unknown): string => (e instanceof Error ? e.message : String(e));
  const host = document.createElement('div'), root = host.attachShadow({ mode: 'open' });
  const css = new CSSStyleSheet();
  css.replaceSync(`
    :host{position:fixed;right:20px;bottom:20px;z-index:99999;font:15px/1.45 system-ui,sans-serif;color:#1f0f1c}
    .box{width:320px;max-height:calc(100vh - 40px);overflow:auto;box-sizing:border-box;background:#fff;border:2px solid #1f0f1c;border-radius:18px;padding:16px;display:grid;gap:10px;box-shadow:0 6px 24px #0003}
    button,select{font:inherit;min-height:40px;border-radius:20px;border:2px solid #1f0f1c;background:#fff;color:#1f0f1c;padding:4px 14px;cursor:pointer;width:100%}
    button.go{background:#1f0f1c;color:#fff}button:disabled{opacity:.45;cursor:default}
    :focus-visible{outline:3px solid #2b6cff;outline-offset:2px}
    .tab{width:auto;background:#ffdc3c;font-weight:600}p{margin:0;white-space:pre-line}.note{font-size:13px;color:#6a5265}label{display:flex;gap:8px;align-items:center}
    .part{display:grid;gap:10px}h2{margin:0;font-size:18px;line-height:1.2}a{color:inherit}
    [hidden]{display:none!important}`);
  root.adoptedStyleSheets = [css];
  const el = <K extends keyof HTMLElementTagNameMap>(
    tag: K,
    text = '',
    props: Partial<HTMLElementTagNameMap[K]> = {},
  ): HTMLElementTagNameMap[K] => Object.assign(document.createElement(tag), { textContent: text, ...props });
  const open = el('button', 'Export group', { className: 'tab' }), box = el('div', '', { className: 'box', hidden: true });
  const pick = el('select', '', { ariaLabel: 'Group' }), range = el('select', '', { ariaLabel: 'Period' });
  range.append(
    el('option', 'Everything', { value: '0' }),
    el('option', 'Since reactions exist (May 2022)', { value: String(Date.UTC(2022, 4, 1) / 1000) }),
    el('option', 'This year', { value: String(new Date(new Date().getFullYear(), 0, 1).getTime() / 1000) }));
  const text = el('input', '', { type: 'checkbox', checked: true }), textRow = el('label');
  textRow.append(text, el('span', 'Include message text'));
  const read = el('button', '1. Read this browser', { className: 'go' });
  const older = el('button', '2. Get older messages from my phone', { disabled: true });
  const check = el('button', '3. Check nothing is missing', { disabled: true });
  const save = el('button', '4. Save file', { disabled: true });
  const stop = el('button', 'Stop', { hidden: true }), close = el('button', 'Close');
  const file = el('input', '', { type: 'file', accept: '.zip,.txt', hidden: true, ariaLabel: 'WhatsApp export' });
  const status = el('p', 'Choose a group, then read this browser. That step contacts nobody.', { role: 'status' });
  // Asked every time WhatsApp Web is opened, because the extension stores nothing. Until then it reads nothing, not even group names.
  const ask = el('div', '', { className: 'part' }), work = el('div', '', { className: 'part', hidden: true }), title = el('h2', 'Before you start', { tabIndex: -1 }), agree = el('button', 'I agree', { className: 'go' }), no = el('button', 'Not now');
  ask.append(title,
    el('p', 'Group Chat Exporter is unofficial. WhatsApp and Meta didn’t make it.'),
    el('p', 'This extension lists your groups, then reads the one you choose: names, messages, shared locations, replies, reactions and poll votes.'),
    el('p', 'They go into a file on this computer when you click Save, and nowhere else. To get older messages, it can ask your phone through WhatsApp.'),
    el('p', 'WhatsApp doesn’t support this. It may break its terms, and WhatsApp could restrict your account.'),
    el('p', 'The messages belong to everyone in the group, so tell them first.'),
    el('a', 'Privacy policy', { href: 'https://github.com/tainmar/full-chat-export/blob/main/PRIVACY.md', target: '_blank', rel: 'noopener noreferrer' }), agree, no);
  box.append(ask, work);
  work.append(pick, range, textRow, read, older, check, save, stop, status,
    el('p', 'Step 2 asks your phone for this group’s history. It may break WhatsApp’s terms, and WhatsApp could restrict your account. Step 3 compares with the file from “Export chat” on your phone. Your messages are not sent anywhere.', { className: 'note' }), close, file);
  root.append(open, box);
  document.documentElement.append(host);

  const ENDED: Partial<Record<EndReason, string>> = {
    'reached-date': 'Reached the date you asked for.',
    'start-of-history': 'Your phone has nothing older.',
    'stopped': 'Stopped. What was read is kept.',
    'phone-stopped-answering': 'Your phone stopped answering. Open WhatsApp on it and try step 2 again.',
    'request-limit': 'Paused after many requests. Run step 2 again to continue.',
  };
  let groups: GroupEntry[] = [], data: ChatRecap | null = null, stopping = false;
  const chat = (): WaChat => {
    const selected = groups[pick.selectedIndex];
    if (!selected) throw new Error('No group selected');
    return selected.chat;
  };
  const since = (): number => Number(range.value);
  const fail = (e: unknown): void => { status.textContent = `Could not read WhatsApp Web (${errorMessage(e)}). It may have changed, or it is still loading.`; };
  const ready = (): void => { older.disabled = check.disabled = save.disabled = !data; };
  const busy = (on: boolean): void => { for (const b of [read, older, check, save, pick, range, text]) b.disabled = on; stop.hidden = !on; if (!on) ready(); };
  const report = (first: string): void => {
    if (!data) return;
    const c = data.coverage, rx = data.messages.flatMap(m => m.reactions || []);
    const lost = (
      [
        [c.reactionsUnreadable, 'messages with unreadable reactions'],
        [c.votesUnreadable, 'polls with unreadable votes'],
        [c.notDecrypted, 'messages WhatsApp has not decrypted'],
      ] as const
    ).filter(([n]) => n > 0).map(([n, what]) => `${n} ${what}`);
    status.textContent = !data.messages.length ? `${first}\nNo messages found for this period.` : [first,
      `${data.messages.length} messages since ${day(c.from ?? 0)}, ${rx.length} reactions from ${new Set(rx.map(r => r.by)).size} people, ${data.messages.filter(m => 'replyTo' in m).length} replies.`,
      c.reachedStart ? 'The whole period is covered.' : 'Older messages are still missing. Use step 2.', ...lost].join('\n');
  };
  const reset = (): void => { data = null; ready(); status.textContent = 'Now read this browser again.'; };
  pick.onchange = range.onchange = text.onchange = reset;

  const list = (): void => {
    try {
      groups = R.groups().filter(g => g.title).sort((a, b) => a.title.localeCompare(b.title));
      pick.replaceChildren(...groups.map(g => el('option', g.title)));
      if (!groups.length) status.textContent = 'No groups yet. Wait for your chats to load, then reopen this panel.';
      read.disabled = !groups.length;
    } catch (e) { fail(e); }
    data = null; ready(); pick.focus();
  };
  let agreed = false;
  open.onclick = () => { open.hidden = true; box.hidden = false; if (agreed) list(); else title.focus(); };
  agree.onclick = () => { agreed = true; ask.hidden = true; work.hidden = false; list(); };
  close.onclick = no.onclick = () => { box.hidden = true; open.hidden = false; open.focus(); };
  stop.onclick = () => { stopping = true; status.textContent = 'Stopping…'; };
  read.onclick = async () => {
    stopping = false; busy(true); stop.hidden = true; status.textContent = 'Reading this browser…';
    try { await R.local(chat(), since()); data = await R.collect(chat(), since(), text.checked); report('Read from this browser.'); } catch (e) { data = null; fail(e); }
    busy(false);
  };
  older.onclick = async () => {
    stopping = false; busy(true); status.textContent = 'Asking your phone. Keep WhatsApp open on it and leave this tab visible.';
    let why: EndReason, broke = '';
    try {
      why = await R.older(chat(), since(), {
        stopped: () => stopping,
        progress: (n, t) => { if (!stopping) status.textContent = `${n} messages, back to ${day(t)}…`; },
      });
    } catch (e) { why = 'error'; broke = `Asking the phone failed (${errorMessage(e)}).`; }
    try { data = await R.collect(chat(), since(), text.checked, why); report(ENDED[why] || broke); } catch (e) { fail(e); }
    busy(false);
  };
  check.onclick = () => { file.value = ''; file.click(); };
  file.onchange = async () => {
    const selectedFile = file.files?.[0];
    if (!selectedFile || !data) return;
    busy(true); stop.hidden = true; status.textContent = 'Comparing…';
    try {
      const r = C.compare(await C.textFrom(selectedFile), data), gone = r.official - r.found, months = Object.entries(r.missingByMonth), notices = Object.entries(r.notices).sort((a, b) => b[1] - a[1]);
      data.check = data.withText ? r : { ...r, notices: {} };   // the notices quote a few words, so they stay out of a file without text
      status.textContent = [gone ? `${r.found} of ${r.official} messages found, ${gone} missing.` : `Nothing is missing: all ${r.official} messages in WhatsApp’s own export were found.`,
        ...months.slice(0, 6).map(([m, n]) => `${m}: ${n} missing`), months.length > 6 ? `and ${months.length - 6} more months` : '',
        notices.length ? `Not counted, because they look like notices: ${notices.reduce((n, [, c]) => n + c, 0)} lines such as ${notices.slice(0, 3).map(([t, c]) => `“${t}…” (${c})`).join(', ')}.` : '',
        r.votes.official ? `Poll votes: ${r.votes.found} of ${r.votes.official}.` : '',
        `Reactions cannot be compared this way, because WhatsApp’s export leaves them out.`].filter(Boolean).join('\n');
    } catch (e) { status.textContent = `Could not compare (${errorMessage(e)}).`; }
    busy(false);
  };
  save.onclick = () => {
    if (!data) return;
    const a = el('a', '', { download: 'group-chat-export.json', href: URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' })) });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    status.textContent = `Saved group-chat-export.json.${data.withText ? ' It contains the messages of everyone in this group, so share it with care.' : ''}`;
  };
})();
