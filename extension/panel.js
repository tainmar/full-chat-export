"use strict";
// The panel in the corner of WhatsApp Web. No innerHTML, so it works under the page's strict rules.
(() => {
    const R = window.chatRecapReader, C = window.chatRecapCheck, search = window.chatRecapFind;
    const day = (t) => new Date(t * 1000).toLocaleDateString();
    // 1 January of last year. From November it is 1 January of this year, because the year is nearly complete.
    const firstDay = (now) => `${now.getFullYear() - (now.getMonth() < 10 ? 1 : 0)}-01-01`;
    const errorMessage = (e) => (e instanceof Error ? e.message : String(e));
    const host = document.createElement('div'), root = host.attachShadow({ mode: 'open' });
    const css = new CSSStyleSheet();
    css.replaceSync(`
    :host{position:fixed;right:20px;bottom:20px;z-index:99999;font:15px/1.45 system-ui,sans-serif;color:#1f0f1c}
    .box{width:320px;max-height:calc(100vh - 40px);overflow:auto;box-sizing:border-box;background:#fff;border:2px solid #1f0f1c;border-radius:18px;padding:16px;display:grid;gap:10px;box-shadow:0 6px 24px #0003}
    button,.field{font:inherit;min-height:40px;border-radius:20px;border:2px solid #1f0f1c;background:#fff;color:#1f0f1c;padding:4px 14px;box-sizing:border-box;width:100%}button{cursor:pointer}
    label .field{flex:1;min-width:0}ul{list-style:none;margin:0;padding:4px;max-height:200px;overflow:auto;border:2px solid #1f0f1c;border-radius:14px}
    li{padding:6px 10px;border-radius:9px;cursor:pointer;overflow-wrap:anywhere}li:hover{background:#f3eef1}li[aria-selected=true]{background:#ffdc3c}
    button.go{background:#1f0f1c;color:#fff}button:disabled,.field:disabled{opacity:.45;cursor:default}
    :focus-visible{outline:3px solid #2b6cff;outline-offset:2px}
    .tab{width:auto;background:#ffdc3c;font-weight:600}p{margin:0;white-space:pre-line}.note{font-size:13px;color:#6a5265}label{display:flex;gap:8px;align-items:center}
    .part{display:grid;gap:10px}h2{margin:0;font-size:18px;line-height:1.2}a{color:inherit}
    [hidden]{display:none!important}`);
    root.adoptedStyleSheets = [css];
    const el = (tag, text = '', props = {}) => Object.assign(document.createElement(tag), { textContent: text, ...props });
    const open = el('button', 'Export group', { className: 'tab' }), box = el('div', '', { className: 'box', hidden: true });
    const pick = el('input', '', { className: 'field', type: 'text', role: 'combobox', ariaLabel: 'Group', ariaAutoComplete: 'list', ariaExpanded: 'false', placeholder: 'Search your groups', autocomplete: 'off', spellcheck: false });
    const found = el('ul', '', { id: 'found', role: 'listbox', ariaLabel: 'Groups found', hidden: true });
    pick.setAttribute('aria-controls', 'found');
    const from = el('input', '', { className: 'field', type: 'date', min: '2009-01-01', value: firstDay(new Date()) }), fromRow = el('label');
    fromRow.append(el('span', 'From'), from);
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
    ask.append(title, el('p', 'Group Chat Exporter is unofficial. WhatsApp and Meta didn’t make it.'), el('p', 'This extension lists your groups, then reads the one you choose: names, messages, shared locations, replies, reactions and poll votes.'), el('p', 'They go into a file on this computer when you click Save, and nowhere else. To get older messages, it can ask your phone through WhatsApp.'), el('p', 'WhatsApp doesn’t support this. It may break its terms, and WhatsApp could restrict your account.'), el('p', 'The messages belong to everyone in the group, so tell them first.'), el('a', 'Privacy policy', { href: 'https://github.com/tainmar/group-chat-exporter/blob/main/PRIVACY.md', target: '_blank', rel: 'noopener noreferrer' }), agree, no);
    box.append(ask, work);
    work.append(pick, found, fromRow, textRow, read, older, check, save, stop, status, el('p', 'Step 2 asks your phone for this group’s history. It may break WhatsApp’s terms, and WhatsApp could restrict your account. Step 3 compares with the file from “Export chat” on your phone. Your messages are not sent anywhere.', { className: 'note' }), close, file);
    root.append(open, box);
    document.documentElement.append(host);
    for (const type of ['keydown', 'keypress', 'keyup', 'paste'])
        host.addEventListener(type, e => e.stopPropagation()); // typing here must not trigger WhatsApp's shortcuts
    const ENDED = {
        'reached-date': 'Reached the date you asked for.',
        'start-of-history': 'Your phone has nothing older.',
        'stopped': 'Stopped. What was read is kept.',
        'only-on-phone': 'WhatsApp Web can’t go further back in this group. Older messages are only on your phone. “Export chat” there has them, without reactions.',
        'needs-permission': 'Your phone keeps older messages from this browser. In WhatsApp on your phone, open Linked devices, choose this browser, then Chat history, and turn on All chat history. Then try step 2 again.',
        'still-loading': 'WhatsApp Web is still loading this group’s history. Wait a few minutes, then read this browser again.',
        'paused-by-whatsapp': 'WhatsApp Web has paused these requests after too many failures. Try step 2 again in a few hours.',
        'phone-stopped-answering': 'Your phone didn’t send anything older. Open WhatsApp on it and try step 2 again.',
        'request-limit': 'Paused after many requests. Run step 2 again to continue.',
    };
    const PRIVATE = 'Someone turned on advanced chat privacy in this group, which blocks exporting. This extension respects that and doesn’t read the group.';
    let groups = [], shown = [], active = 0;
    let chosen = null, data = null, stopping = false, running = false;
    const chat = () => {
        if (!chosen)
            throw new Error('No group selected');
        return chosen.chat;
    };
    const dated = () => Boolean(from.value) && from.checkValidity();
    const since = () => {
        const [y = 0, m = 1, d = 1] = from.value.split('-').map(Number);
        return new Date(y, m - 1, d).getTime() / 1000;
    };
    const isPrivate = () => Boolean(chosen && R.restricted(chosen.chat));
    const fail = (e) => { status.textContent = isPrivate() ? PRIVATE : `Could not read WhatsApp Web (${errorMessage(e)}). It may have changed, or it is still loading.`; };
    const ready = () => {
        if (data && isPrivate())
            data = null; // turned on after reading: nothing is kept
        read.disabled = !chosen || !dated() || isPrivate();
        check.disabled = save.disabled = !data;
        older.disabled = !data || data.coverage.reachedStart || data.coverage.ended === 'only-on-phone'; // asking again cannot help
    };
    const busy = (on) => { running = on; for (const b of [read, older, check, save, pick, from, text])
        b.disabled = on; stop.hidden = !on; if (!on)
        ready(); };
    const leftOut = (n) => `${n} disappearing or “view once” message${n === 1 ? '' : 's'} left out on purpose.`;
    // `asked` is true after step 2, when the first line already says why it stopped.
    const report = (first, asked = false) => {
        if (!data)
            return;
        const c = data.coverage, rx = data.messages.flatMap(m => m.reactions || []);
        const next = c.reachedStart || asked ? '' : (c.ended && ENDED[c.ended]) || 'Use step 2.';
        const lost = [
            [c.reactionsUnreadable, 'messages with unreadable reactions'],
            [c.votesUnreadable, 'polls with unreadable votes'],
            [c.notDecrypted, 'messages WhatsApp has not decrypted'],
        ].filter(([n]) => n > 0).map(([n, what]) => `${n} ${what}`);
        if (c.leftOut)
            lost.push(leftOut(c.leftOut));
        const start = day(c.from ?? 0);
        status.textContent = (!data.messages.length ? [first, 'No messages to save for this period.', next, ...lost] : [first,
            `${data.messages.length} messages since ${start}, ${rx.length} reactions from ${new Set(rx.map(r => r.by)).size} people, ${data.messages.filter(m => 'replyTo' in m).length} replies.`,
            c.reachedStart ? 'The whole period is covered.' : `Messages before ${start} are missing. ${next}`.trim(), ...lost]).filter(Boolean).join('\n');
    };
    const reset = () => { data = null; ready(); status.textContent = isPrivate() ? PRIVATE : !dated() ? 'Choose a start date, today or earlier.' : chosen ? 'Now read this browser.' : 'Choose a group.'; };
    from.oninput = text.onchange = reset;
    // The group search. The list opens as you type, and the arrow keys, Enter and Escape work in it.
    const shut = () => { found.hidden = true; pick.ariaExpanded = 'false'; pick.removeAttribute('aria-activedescendant'); };
    const mark = (n) => {
        active = Math.max(0, Math.min(n, shown.length - 1));
        [...found.children].forEach((li, i) => { li.ariaSelected = String(i === active); });
        found.children[active]?.scrollIntoView({ block: 'nearest' });
        pick.setAttribute('aria-activedescendant', `g${active}`);
    };
    const choose = (g) => { chosen = g; pick.value = g.title; pick.select(); shut(); reset(); }; // selected, so typing starts a new search
    const offer = (query) => {
        shown = search(query, groups, g => g.title);
        found.replaceChildren(...shown.map((g, i) => el('li', g.title, { id: `g${i}`, role: 'option', onclick: () => choose(g) })));
        if (!shown.length)
            return shut();
        found.hidden = false;
        pick.ariaExpanded = 'true';
        mark(0);
    };
    pick.oninput = () => {
        chosen = null;
        reset();
        offer(pick.value);
        if (!shown.length && groups.length)
            status.textContent = 'No group has a name like that.';
    };
    pick.onfocus = pick.onclick = () => { if (chosen)
        pick.select(); if (found.hidden)
        offer(chosen ? '' : pick.value); };
    pick.onblur = shut;
    found.onmousedown = e => e.preventDefault(); // keeps the focus in the search field, so the list stays open
    pick.onkeydown = e => {
        if (e.isComposing)
            return;
        const current = shown[active];
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            if (found.hidden)
                offer(chosen ? '' : pick.value);
            else
                mark(active + (e.key === 'ArrowDown' ? 1 : -1));
        }
        else if (e.key === 'Enter' && !found.hidden && current) {
            e.preventDefault();
            choose(current);
        }
        else if (e.key === 'Escape')
            shut();
    };
    const list = () => {
        from.max = new Date().toLocaleDateString('sv'); // Swedish dates are written the way this field needs them: 2026-12-28
        chosen = data = null;
        pick.value = '';
        groups = [];
        try {
            groups = R.groups().filter(g => g.title).sort((a, b) => b.last - a.last || a.title.localeCompare(b.title));
            status.textContent = groups.length ? 'Choose a group, then read this browser. That step contacts nobody.' : 'No groups yet. Wait for your chats to load, then reopen this panel.';
        }
        catch (e) {
            fail(e);
        }
        ready();
        pick.focus();
    };
    let agreed = false;
    open.onclick = () => { open.hidden = true; box.hidden = false; if (!agreed)
        title.focus();
    else if (!running && !data)
        list(); }; // reopening keeps what was read
    agree.onclick = () => { agreed = true; ask.hidden = true; work.hidden = false; list(); };
    close.onclick = no.onclick = () => { box.hidden = true; open.hidden = false; open.focus(); };
    stop.onclick = () => { stopping = true; status.textContent = 'Stopping…'; };
    read.onclick = async () => {
        stopping = false;
        busy(true);
        stop.hidden = true;
        status.textContent = 'Reading this browser…';
        try {
            await R.local(chat(), since());
            data = await R.collect(chat(), since(), text.checked);
            report('Read from this browser.');
        }
        catch (e) {
            data = null;
            fail(e);
        }
        busy(false);
    };
    older.onclick = async () => {
        stopping = false;
        busy(true);
        status.textContent = 'Asking your phone. Keep WhatsApp open on it and leave this tab visible.';
        let why, broke = '';
        try {
            why = await R.older(chat(), since(), {
                stopped: () => stopping,
                progress: (n, t) => { if (!stopping)
                    status.textContent = `${n} messages, back to ${day(t)}…`; },
            });
        }
        catch (e) {
            why = 'error';
            broke = `Asking the phone failed (${errorMessage(e)}).`;
        }
        try {
            data = await R.collect(chat(), since(), text.checked, why);
            report(ENDED[why] || broke, true);
        }
        catch (e) {
            fail(e);
        }
        busy(false);
    };
    check.onclick = () => { file.value = ''; file.click(); };
    file.onchange = async () => {
        const selectedFile = file.files?.[0];
        if (!selectedFile || !data)
            return;
        busy(true);
        stop.hidden = true;
        status.textContent = 'Comparing…';
        try {
            const r = C.compare(await C.textFrom(selectedFile), data), gone = r.official - r.found, months = Object.entries(r.missingByMonth), notices = Object.entries(r.notices).sort((a, b) => b[1] - a[1]);
            data.check = data.withText ? r : { ...r, notices: {} }; // the notices quote a few words, so they stay out of a file without text
            status.textContent = [gone ? `${r.found} of ${r.official} messages found, ${gone} missing.` : `Nothing is missing: all ${r.official} messages in WhatsApp’s own export were found.`,
                ...months.slice(0, 6).map(([m, n]) => `${m}: ${n} missing`), months.length > 6 ? `and ${months.length - 6} more months` : '',
                gone && data.coverage.leftOut ? leftOut(data.coverage.leftOut) : '',
                notices.length ? `Not counted, because they look like notices: ${notices.reduce((n, [, c]) => n + c, 0)} lines such as ${notices.slice(0, 3).map(([t, c]) => `“${t}…” (${c})`).join(', ')}.` : '',
                r.votes.official ? `Poll votes: ${r.votes.found} of ${r.votes.official}.` : '',
                `Reactions cannot be compared this way, because WhatsApp’s export leaves them out.`].filter(Boolean).join('\n');
        }
        catch (e) {
            status.textContent = `Could not compare (${errorMessage(e)}).`;
        }
        busy(false);
    };
    save.onclick = () => {
        if (isPrivate())
            return reset();
        if (!data)
            return;
        const a = el('a', '', { download: 'group-chat-export.json', href: URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' })) });
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 10000);
        status.textContent = `Saved group-chat-export.json.${data.withText ? ' It contains the messages of everyone in this group, so share it with care.' : ''}`;
    };
})();
