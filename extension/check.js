"use strict";
// Compares a recap file with the export WhatsApp itself makes on the phone ("Export chat").
// That export lists every message but no reactions, so it is an independent count to test against.
window.chatRecapCheck = (() => {
    const MARKS = /[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g;
    const LINE = /^(\[)?(\d{1,4})([./-])(\d{1,2})[./-](\d{1,4})(,)?\s+(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?\s*([ap]\.?\s?m\.?)?(\])?\s*(-\s+)?(.*)$/i;
    // How a line writes its date. One export always uses one layout, so a dated line inside a message is not taken for a new message.
    const layout = (m) => [m[1], m[3], m[6], m[9] && 's', m[10] && 'h', m[11], m[12] && '-'].join('|');
    // ZIP reader for the one text file inside WhatsApp's export.
    async function textFrom(file) {
        const buf = await file.arrayBuffer(), v = new DataView(buf);
        if (v.byteLength < 4 || v.getUint32(0, true) !== 0x04034b50)
            return new TextDecoder().decode(buf);
        let end = v.byteLength - 22;
        while (end >= 0 && v.getUint32(end, true) !== 0x06054b50)
            end--;
        if (end < 0)
            throw new Error('This ZIP is damaged');
        let p = v.getUint32(end + 16, true);
        for (let i = v.getUint16(end + 10, true); i > 0; i--) {
            const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), nameLen = v.getUint16(p + 28, true), at = v.getUint32(p + 42, true);
            const name = new TextDecoder().decode(new Uint8Array(buf, p + 46, nameLen));
            if (/\.txt$/i.test(name)) {
                const from = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), data = new Uint8Array(buf, from, size);
                if (method === 0)
                    return new TextDecoder().decode(data);
                return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
            }
            p += 46 + nameLen + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
        }
        throw new Error('No chat text in this ZIP');
    }
    const plain = (s) => s.replace(MARKS, '').replace(/<[^<>]*>\s*$/, '').replace(/@\S+/g, '@').replace(/\s+/g, ' ').trim();
    function parse(raw, group) {
        const rows = [], lines = raw.split(/\r?\n/);
        const found = lines.map(l => LINE.exec(l.replace(MARKS, '').replace(/[\u00a0\u202f]/g, ' ')));
        const layouts = new Map();
        for (const m of found)
            if (m)
                layouts.set(layout(m), (layouts.get(layout(m)) || 0) + 1);
        const usual = [...layouts].sort((a, b) => b[1] - a[1])[0]?.[0];
        for (const [i, line] of lines.entries()) {
            const m = found[i];
            if (m && layout(m) === usual) {
                rows.push({
                    a: Number(m[2]),
                    b: Number(m[4]),
                    c: Number(m[5]),
                    h: Number(m[7]),
                    mi: Number(m[8]),
                    s: m[9] === undefined ? null : Number(m[9]),
                    half: m[10]?.[0]?.toLowerCase(),
                    rest: m[13] ?? '',
                    marked: line.includes(': \u200e'),
                });
            }
            else {
                const prev = rows.at(-1);
                if (prev)
                    prev.rest += '\n' + line;
            }
        }
        const yearFirst = rows.some(r => r.a > 31), monthFirst = !yearFirst && rows.some(r => r.b > 12);
        const groupPlain = group.replace(MARKS, '');
        return rows.map(r => {
            const [y, mo, d] = yearFirst ? [r.a, r.b, r.c] : monthFirst ? [r.c, r.a, r.b] : [r.c, r.b, r.a];
            const h = r.half ? r.h % 12 + (r.half === 'p' ? 12 : 0) : r.h;
            const cut = r.rest.indexOf(': '), by = cut > 0 ? r.rest.slice(0, cut) : r.rest.endsWith(':') ? r.rest.slice(0, -1) : null;
            return {
                time: new Date(y < 100 ? 2000 + y : y, mo - 1, d, h, r.mi, r.s ?? 0).getTime() / 1000,
                exact: r.s !== null,
                marked: r.marked,
                by,
                text: by === null ? '' : r.rest.slice(cut > 0 ? cut + 2 : r.rest.length),
            };
        }).filter((r) => r.by !== null && r.by !== groupPlain); // the rest are notices such as "X joined"
    }
    const votesIn = (text) => [...text.matchAll(/\((\d+)\s[^()\d]+\)\s*(?:\n|$)/g)].reduce((n, m) => n + Number(m[1]), 0);
    // Pair every official message with one of ours: same text close in time first, then nearest in time.
    function pair(official, ours, shift) {
        const near = 120, used = new Set();
        let offset = shift;
        const from = (t) => {
            let lo = 0, hi = ours.length;
            while (lo < hi) {
                const mid = (lo + hi) >> 1;
                const item = ours[mid];
                if (item && item.time < t)
                    lo = mid + 1;
                else
                    hi = mid;
            }
            return lo;
        };
        const pass = (rows, span, same, mediaOnly = false) => rows.filter(o => {
            let best = -1, gap = Infinity;
            const t = o.time + offset;
            for (let i = from(t - span); i < ours.length; i++) {
                const cur = ours[i];
                if (!cur || cur.time > t + span)
                    break;
                const d = Math.abs(cur.time - t);
                if (!used.has(i) && d < gap && (!mediaOnly || cur.m.type !== 'chat') && (!same || (Boolean(cur.plain) && cur.plain === o.plain))) {
                    best = i;
                    gap = d;
                }
            }
            if (best >= 0) {
                used.add(best);
                o.match = ours[best];
            }
            return best < 0;
        });
        // Also try an hour either side: two time zones do not change their clocks on the same day.
        const span = official.some(o => o.exact) ? 2 : 60;
        let left = official;
        for (const extra of [0, 3600, -3600]) {
            offset = shift + extra;
            left = pass(pass(left, near, true), span, false);
        }
        offset = shift;
        return pass(left, near, false, true); // photos and deleted messages have no text; allow a small clock difference
    }
    function compare(raw, recap) {
        const ours = recap.messages.filter(m => m.type !== 'event').map(m => ({ time: m.time, plain: plain(m.text || ''), m }));
        const { askedFrom, to } = recap.coverage;
        const parsed = parse(raw, recap.group).map(r => ({ ...r, plain: plain(r.text) }));
        if (!parsed.length)
            throw new Error('No messages recognised in this export');
        // The phone and this computer can be set to different time zones.
        const probe = parsed.filter((_, i) => i % Math.ceil(parsed.length / 400) === 0);
        let shift = 0, fewest = Infinity;
        for (const h of [0, ...Array.from({ length: 28 }, (_, i) => (i % 2 ? -1 : 1) * (Math.floor(i / 2) + 1))]) {
            const inside = probe.filter(o => o.time + h * 3600 >= (ours[0]?.time ?? 0));
            const missed = inside.length ? pair(inside.map(o => ({ ...o })), ours, h * 3600).length / inside.length : 1;
            if (missed < fewest - 0.02) {
                fewest = missed;
                shift = h * 3600;
            }
        }
        const official = parsed.filter(o => o.time + shift >= askedFrom && o.time + shift <= (to ?? Infinity) + 60);
        // iPhone exports credit notices ("X added Y", "security code changed") to people, written like
        // "photo omitted" lines. A phrase that never once matches a real message is treated as a notice.
        // The phrases are returned so that a person can judge them.
        const phrase = (o) => o.plain.replace(/https?:\S+|\d+/g, '').trim().split(' ').slice(0, 3).join(' ');
        const left = pair(official, ours, shift), known = new Set(official.filter(o => o.marked && o.match).map(phrase));
        const isNotice = (o) => o.marked && !known.has(phrase(o));
        const notices = {}, months = {};
        for (const o of left.filter(isNotice)) {
            const p = phrase(o);
            notices[p] = (notices[p] || 0) + 1;
        }
        const missing = left.filter(o => !isNotice(o)), total = official.length - (left.length - missing.length);
        for (const o of missing) {
            const k = new Date((o.time + shift) * 1000).toISOString().slice(0, 7);
            months[k] = (months[k] || 0) + 1;
        }
        const polls = official.filter((o) => o.match?.m.type === 'poll_creation');
        return {
            official: total,
            found: total - missing.length,
            missingByMonth: months,
            notices,
            votes: {
                official: polls.reduce((n, o) => n + votesIn(o.text), 0),
                found: polls.reduce((n, o) => n + (o.match.m.votes || []).reduce((k, v) => k + v.options.length, 0), 0),
            },
        };
    }
    return { textFrom, compare };
})();
