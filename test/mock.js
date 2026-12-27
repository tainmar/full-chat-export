// A stand-in for WhatsApp Web with invented people. Runs inside the test page.
// data: { title, me, people: {id:{name|pushname}}, alt: {phoneId: anonymousId}, messages: [...] }
window.startMock = (data, { inBrowser = 300, batch = 300, phoneFails = false } = {}) => {
  const id = s => ({ _serialized: s, toString: () => s });
  const phone = data.messages.map(m => ({ ...m, id: { _serialized: 'true_1@g.us_' + m.k, id: m.k, fromMe: m.from === data.me }, author: id(m.from) }));
  let held = phone.slice(-inBrowser), shown = held.slice(-50);
  const chat = { id: { _serialized: '1@g.us' }, formattedTitle: data.title, endOfHistoryTransferType: 0, msgs: { getModelsArray: () => shown, msgLoadState: { noEarlierMsgs: false } } };
  window.mock = { requests: 0, reads: 0, phone };
  const by = new Map(phone.map(m => [m.id._serialized, m]));
  const flip = Object.fromEntries(Object.entries(data.alt || {}).flatMap(([a, b]) => [[a, b], [b, a]]));
  const mods = {
    WAWebCollections: {
      Chat: { getModelsArray: () => [chat, { id: { _serialized: '9@c.us' }, name: 'Private person' }] },
      Contact: { get: i => data.people[i._serialized || i] },
      Reactions: { find: async k => { const r = by.get(k).rx; if (r === 'broken') throw Error('x'); return r ? { reactions: { serialize: () => r.map(([who, e]) => ({ senders: [{ senderUserJid: who, reactionText: e, timestamp: (by.get(k).t + 60) * 1000 }] })) } } : undefined; } },
    },
    WAWebWidFactory: { createWid: id }, WAWebApiContact: { getAlternateUserWid: w => flip[w._serialized] && id(flip[w._serialized]) },
    WAWebUserPrefsMeUser: { getMaybeMeLidUser: () => id(data.me), getMaybeMePnUser: () => id(flip[data.me] || data.me) },
    WAWebPollsVotesSchema: { getTable: () => ({ equals: async (_, k) => (by.get(k).votes || []).map(([who, picks]) => ({ sender: id(who), selectedOptionLocalIds: Uint8Array.from(picks).buffer })) }) },
    WAWebChatLoadMessages: { loadEarlierMsgs: async () => {
      const s = chat.msgs.msgLoadState; if (s.noEarlierMsgs) return [];
      const k = held.length - shown.length; if (k <= 0) { s.noEarlierMsgs = true; return []; }
      const more = held.slice(Math.max(0, k - 50), k); shown = [...more, ...shown]; return more; } },
    WAWebSendNonMessageDataRequest: { sendPeerDataOperationRequest: async (type, o) => {
      if (type !== 3 || o.chatId !== chat.id) throw Error('bad request');
      window.mock.requests++; if (phoneFails && window.mock.requests > 1) return;
      const h = phone.length - held.length; if (h <= 0) { chat.endOfHistoryTransferType = 1; return; }
      held = [...phone.slice(Math.max(0, h - batch), h), ...held]; } },
  };
  window.require = k => { window.mock.reads++; if (!mods[k]) throw Error('no module ' + k); return mods[k]; };
};
