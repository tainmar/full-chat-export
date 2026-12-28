"use strict";
// Reads one group from the open WhatsApp Web tab and turns it into plain data.
// It contacts no server and sends no chat message. The only outgoing action is older(),
// which asks the user's own phone for older messages of the chosen group.
window.chatRecapReader = (() => {
    const PAUSE = 4000; // between two requests to the phone
    const PATIENCE = 30000; // WhatsApp ignores answers after 10 seconds, then needs time to store them
    const MAX_REQUESTS = 1000;
    const SAMPLE = 100; // unflagged messages checked for missed reactions
    const wait = (ms) => new Promise(r => setTimeout(r, ms));
    const key = (x) => (typeof x === 'object' && x !== null ? (x._serialized || x.$1 || '') : (typeof x === 'string' ? x : ''));
    const mod = (name) => window.require(name);
    const store = () => mod('WAWebCollections');
    const attempt = (f, fallback) => { try {
        return f() ?? fallback;
    }
    catch {
        return fallback;
    } };
    const title = (c) => c.formattedTitle || c.name || '';
    const all = (chat) => chat.msgs.getModelsArray();
    const oldest = (chat) => all(chat).reduce((t, m) => Math.min(t, m.t || Infinity), Infinity);
    const groups = () => store().Chat.getModelsArray().filter(c => key(c.id).endsWith('@g.us')).map(chat => ({ title: title(chat), last: chat.t || 0, chat }));
    // Is "Advanced chat privacy" on? It blocks exporting. This is the rule WhatsApp uses for its own export, plus the
    // settings behind it, so that one missing piece is not taken for a "no". Every step below refuses such a group.
    const PAUSED_BY_PRIVACY = 6; // a value of endOfHistoryTransferType, see blocked()
    const restricted = (chat) => chat.limitSharing?.sharingLimited === true || chat.acp2Setting?.enabled === true || chat.endOfHistoryTransferType === PAUSED_BY_PRIVACY
        || attempt(() => mod('WAWebLimitSharingUIUtils').isLimitSharingReceiverEnabled(chat), false);
    const refuse = (chat) => { if (restricted(chat))
        throw new Error('advanced chat privacy is on'); };
    // Load what this browser already holds.
    async function local(chat, since) {
        refuse(chat);
        const { loadEarlierMsgs } = mod('WAWebChatLoadMessages');
        while (oldest(chat) > since) {
            const state = chat.msgs.msgLoadState;
            if (state && state.noEarlierMsgs)
                state.noEarlierMsgs = false;
            const before = all(chat).length;
            const got = await loadEarlierMsgs({ chat });
            if (!got || !got.length || all(chat).length === before)
                break;
        }
    }
    // How far WhatsApp Web says it can go back in a chat (its own numbers, from WAWebChatConstants).
    const MORE = 0, START = 1, LOADING = 2, LOCKED = 5;
    const history = (chat) => chat.endOfHistoryTransferType ?? null;
    const allows = (name, unknown) => attempt(() => mod('WAWebSyncGatingUtils')[name](), unknown);
    // Why asking the phone is useless now, or '' if WhatsApp Web itself would ask. In any other state it shows
    // "Use WhatsApp on your phone to see older messages" and ignores what the phone sends.
    function blocked(chat) {
        const state = history(chat);
        if (state === START)
            return 'start-of-history';
        if (state === LOADING)
            return 'still-loading';
        const can = state === MORE || (state === LOCKED && allows('isHistorySyncOnDemandCompleteCompanionEnabled', false));
        if (!can || !allows('isHistorySyncOnDemandEnabled', true))
            return 'only-on-phone';
        const paused = attempt(() => mod('WAWebNonMessageDataRequestHistorySyncOnDemandUtils').historySyncOnDemandRequestsFailureRecord.disableRequestSending, false);
        return paused ? 'paused-by-whatsapp' : '';
    }
    // Ask the phone for older messages until `since`. Returns why it ended.
    async function older(chat, since, { progress = () => { }, stopped = () => false } = {}) {
        refuse(chat);
        const { sendPeerDataOperationRequest } = mod('WAWebSendNonMessageDataRequest');
        let why = '';
        for (let requests = 0; !why; requests++) {
            refuse(chat); // someone can turn it on while this runs
            const before = oldest(chat);
            why = before <= since ? 'reached-date' : stopped() ? 'stopped' : blocked(chat) || (requests >= MAX_REQUESTS ? 'request-limit' : '');
            if (why)
                break;
            await sendPeerDataOperationRequest(3, { chatId: chat.id }); // 3 = older history of one chat
            for (let waited = 0; waited < PATIENCE && oldest(chat) >= before && !stopped() && !blocked(chat); waited += 2000) {
                await wait(2000);
                await local(chat, since);
            }
            if (oldest(chat) < before) {
                progress(all(chat).length, oldest(chat));
                await wait(PAUSE);
            }
            else if (!stopped() && !blocked(chat)) {
                why = history(chat) === LOCKED ? 'needs-permission' : 'phone-stopped-answering';
            }
        }
        await local(chat, since); // the last messages can arrive together with the refusal
        return oldest(chat) <= since ? 'reached-date' : why || 'stopped';
    }
    // One entry per human. WhatsApp can know the same person by a phone number and by an
    // anonymous id, so both are merged. Neither is written to the file.
    function directory() {
        const people = [], byId = new Map();
        const bare = (id) => key(id).replace(/:\d+(?=@)/, '');
        const other = (id) => attempt(() => bare(mod('WAWebApiContact').getAlternateUserWid(mod('WAWebWidFactory').createWid(id))), '');
        const contact = (id) => attempt(() => store().Contact.get(id), null);
        const nameOf = (c) => c ? (c.name || c.pushname || c.verifiedName) : undefined;
        const own = ['getMaybeMeLidUser', 'getMaybeMePnUser']
            .map(f => attempt(() => bare(mod('WAWebUserPrefsMeUser')[f]()), ''))
            .filter(Boolean);
        let unknown = 0;
        const add = (ids, me) => {
            const name = ids.map(i => nameOf(contact(i))).find(Boolean);
            const p = me
                ? { id: `p${people.length + 1}`, name: name || 'Me', me: true }
                : { id: `p${people.length + 1}`, name: name || `Unknown ${++unknown}` };
            people.push(p);
            ids.forEach(i => byId.set(i, p));
            return p;
        };
        if (own.length)
            add(own, true);
        const me = () => people.find(p => p.me) || add(['me'], true);
        const find = (raw) => {
            const id = bare(raw);
            if (!id)
                return null;
            const existing = byId.get(id);
            if (existing)
                return existing;
            const alt = other(id);
            const altPerson = alt ? byId.get(alt) : undefined;
            if (altPerson) {
                byId.set(id, altPerson);
                return altPerson;
            }
            return add([id, alt].filter(Boolean), false);
        };
        return { people, me: () => me().id, id: raw => find(raw)?.id ?? null, name: raw => find(raw)?.name ?? '' };
    }
    // Mentions are stored in the text as numbers. Show the name instead.
    const withNames = (text, jids, dir) => jids.reduce((t, j) => t.replaceAll('@' + (key(j).split(/[:@]/)[0] ?? ''), '@' + dir.name(j)), text);
    const readReactions = async (m, dir) => {
        const found = await store().Reactions.find(key(m.id));
        const list = found && found.reactions ? found.reactions.serialize() : [];
        return list.flatMap(g => g.senders
            .filter((s) => Boolean(s.reactionText))
            .map(s => ({
            by: dir.id(s.senderUserJid),
            emoji: s.reactionText,
            time: s.timestamp ? Math.round(s.timestamp / 1000) : null,
        })));
    };
    const readVotes = async (m, dir) => {
        const rows = await mod('WAWebPollsVotesSchema').getTable().equals(['parentMsgKey'], key(m.id));
        return rows
            .map(r => ({
            by: dir.id(r.sender),
            options: Array.from(new Uint8Array(r.selectedOptionLocalIds))
                .map(id => (m.pollOptions || []).findIndex(o => o.localId === id))
                .filter(i => i >= 0),
        }))
            .filter(v => v.options.length > 0);
    };
    const EVENTS = ['gp2', 'group_notification'];
    const SKIP = ['e2e_notification', 'notification', 'notification_template', 'broadcast_notification', 'protocol', 'debug', 'reaction', 'album'];
    function textOf(m, dir) {
        const media = Boolean(m.directPath || m.mediaKey);
        const raw = media ? m.caption
            : m.type === 'chat' || !m.type ? m.body
                : m.type === 'location' ? [m.loc, m.lat != null ? `${m.lat},${m.lng}` : ''].filter(Boolean).join(' ')
                    : m.type === 'vcard' ? m.vcardFormattedName
                        : m.pollName || m.eventName; // other bodies can be a base64 thumbnail, never copy them
        return raw ? withNames(raw, m.mentionedJidList || [], dir) : '';
    }
    // Disappearing and "view once" messages were sent on the understanding that they don't stay, so they are only counted.
    // This is the rule WhatsApp Web uses for its own export.
    const vanishes = (m) => m.isViewOnce === true || Boolean(m.ephemeralDuration);
    // Everything in the period, in the "chat-recap-2" format described in the README.
    async function collect(chat, since, withText, ended = blocked(chat) || null) {
        refuse(chat);
        const dir = directory(), seen = new Set();
        const found = all(chat)
            .filter(m => m.t >= since && !SKIP.includes(m.type || '') && !seen.has(key(m.id)) && Boolean(seen.add(key(m.id))))
            .sort((a, b) => a.t - b.t);
        const list = found.filter(m => !vanishes(m));
        const at = new Map(list.map((m, i) => [m.id.id || key(m.id), i]));
        const messages = [];
        const problems = { reactionsUnreadable: 0, votesUnreadable: 0, notDecrypted: 0, repliesToMissingMessage: 0, leftOut: found.length - list.length };
        // WhatsApp flags messages that have reactions. Test that flag on a sample before trusting it.
        const unflagged = list.filter(m => !m.hasReaction && !EVENTS.includes(m.type || ''));
        const step = Math.max(1, Math.floor(unflagged.length / SAMPLE));
        let trustFlag = true;
        for (let i = 0; i < unflagged.length && trustFlag; i += step) {
            const sampleMsg = unflagged[i];
            if (!sampleMsg)
                continue;
            const hit = await readReactions(sampleMsg, dir).catch(() => []);
            if (hit.length)
                trustFlag = false;
        }
        for (const [n, m] of list.entries()) {
            const out = { n, time: m.t, by: m.id.fromMe ? dir.me() : dir.id(m.author || m.from), type: m.type || 'unknown' };
            messages.push(out);
            if (EVENTS.includes(m.type || '')) {
                Object.assign(out, { type: 'event', event: m.subtype || 'unknown' });
                if (m.recipients?.length)
                    out.who = m.recipients.map(dir.id);
                if (withText && m.subtype === 'subject' && m.body)
                    out.text = m.body;
                continue;
            }
            if (m.type === 'ciphertext')
                problems.notDecrypted++;
            if (withText) {
                const text = textOf(m, dir);
                if (text)
                    out.text = text;
            }
            if (m.mentionedJidList?.length)
                out.mentions = m.mentionedJidList.map(dir.id);
            if (m.quotedStanzaID) {
                out.replyTo = at.get(m.quotedStanzaID) ?? null;
                if (m.quotedParticipant)
                    out.replyToBy = dir.id(m.quotedParticipant);
                if (out.replyTo === null)
                    problems.repliesToMissingMessage++;
            }
            if (m.duration && ['ptt', 'audio', 'video'].includes(m.type || ''))
                out.seconds = Number(m.duration);
            if (m.latestEditMsgKey)
                out.edited = true;
            if (m.isForwarded)
                out.forwarded = true;
            if (m.type === 'poll_creation') {
                out.options = (m.pollOptions || []).map(o => withText ? o.name : null);
                try {
                    out.votes = await readVotes(m, dir);
                }
                catch {
                    problems.votesUnreadable++;
                }
            }
            if (m.hasReaction || !trustFlag) {
                try {
                    const r = await readReactions(m, dir);
                    if (r.length)
                        out.reactions = r;
                }
                catch {
                    if (m.hasReaction)
                        problems.reactionsUnreadable++;
                }
            }
        }
        const start = oldest(chat);
        const reachedStart = start <= since || history(chat) === START;
        return {
            format: 'chat-recap-2',
            group: title(chat),
            withText,
            coverage: { askedFrom: since, from: list[0]?.t ?? null, to: list.at(-1)?.t ?? null, reachedStart, ended, ...problems },
            people: dir.people,
            messages,
        };
    }
    return { groups, local, older, restricted, blocked, collect };
})();
