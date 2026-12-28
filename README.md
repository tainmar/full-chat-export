# Group Chat Exporter

A Chrome extension that saves one WhatsApp group from your own WhatsApp Web tab to a file: messages, replies, reactions and poll votes. It has no server, and the code is short enough to read before you install it.

**Status:** tested against a simulated WhatsApp Web, not yet confirmed on the real one. It handles groups only, not one-to-one chats.

Unofficial: not made by, or affiliated with, WhatsApp or Meta. It saves the file that [the WhatsApp Wrapped website](https://whatswrapped.procrastination.land) turns into a guessing game.

## Why another export extension

WhatsApp's own "Export chat" leaves out reactions, reply links and voter names. We read the code of 10 store extensions: two save who reacted, but none asks the phone for older history or checks whether it reached the start of the chat, so none can tell whether its export is complete.

## Use it

First build the extension with `npm ci && npm run build` (compiles `src/*.ts` into unminified JS in `extension/`).

1. Open `chrome://extensions`, turn on Developer mode, choose **Load unpacked** and pick `extension/`.
2. Open or reload `web.whatsapp.com`, wait for the chats, click **Export group**, read what it says, click **I agree** and choose a group.
3. **Read this browser** takes what the browser already has. It contacts nobody.
4. **Get older messages from my phone** asks the phone for the rest. Keep WhatsApp open on the phone. This may break WhatsApp's terms.
5. **Check nothing is missing** compares the result with the ZIP from "Export chat" on the phone (without media) and lists missing messages by month.
6. **Save file** writes `group-chat-export.json`.

## What is saved

| Saved | Not saved |
|---|---|
| Text, captions, author, time, shared locations | Photos, videos, audio, documents (only their type) |
| Reactions: who, which emoji, when | Phone numbers held as contact ids (a number typed in a message stays) |
| Replies: to which message, from whom | Other chats |
| Polls: options and who voted for what | |
| Voice note and video length, edits, forwards, mentions, people joining and leaving | |

The extension makes no network calls of its own and asks for no Chrome permissions beyond running on `web.whatsapp.com`. The TypeScript source in `src/` compiles cleanly to unminified JavaScript in `extension/`.

## Is it safe?

**What we can promise.** It has no server and contains no code that sends or stores your data. It runs only on `web.whatsapp.com`, reads nothing until you agree, reads messages only from the group you choose, and saves a file only when you click **Save file**. The [privacy policy](PRIVACY.md) says the same in full.

**What to know before installing**

- Any extension that runs on WhatsApp Web could technically see everything open there. That is true of this one too, so read the code first in `src/` (compiled without minification into `extension/`).
- It uses WhatsApp Web in a way WhatsApp doesn't support. That may break its terms, and WhatsApp could restrict your account. If you can't risk that, use WhatsApp's own "Export chat".
- The file holds the messages of everyone in the group. Tell them, share it with care, and delete it when you're done.
- Install it only from this repository. It is not in the Chrome Web Store, so a listing with this name is not ours.
- It never asks for your phone number, a login code or a QR scan.

Found a problem? Open an issue, but never attach a real chat.

## How completeness is checked

- **Reached the start?** `coverage.reachedStart` is true only if the period asked for was reached or the phone said it has nothing older.
- **Every message?** Step 5 pairs each message in WhatsApp's own export with one in the file. The export's notices ("X added Y") are listed separately, not counted as missing. A file saved without message text leaves them out.
- **Reactions?** WhatsApp flags messages that have reactions. The reader tests that flag on a sample and, if it is wrong, asks for every message. Reactions that cannot be read are counted. There is no independent source to compare them with, so spot-check a few by hand.

## File format: `chat-recap-2`

```jsonc
{
  "format": "chat-recap-2", "group": "…", "withText": true,
  "coverage": { "askedFrom": 0, "from": 1609664400, "to": 1796900000, "reachedStart": true, "ended": "start-of-history",
                "reactionsUnreadable": 0, "votesUnreadable": 0, "notDecrypted": 0, "repliesToMissingMessage": 0 },
  "people": [{ "id": "p1", "name": "Ana", "me": true }],
  "messages": [
    { "n": 0, "time": 1609664400, "by": "p1", "type": "chat", "text": "hello",
      "replyTo": null, "replyToBy": "p2", "reactions": [{ "by": "p2", "emoji": "😂", "time": 1609664460 }] },
    { "n": 1, "time": 1609664500, "by": "p2", "type": "poll_creation", "text": "Lunch?",
      "options": ["Pizza", "Sushi"], "votes": [{ "by": "p1", "options": [1] }] }
  ],
  "check": { "official": 1498, "found": 1498, "missingByMonth": {}, "notices": {}, "votes": { "official": 3, "found": 3 } }
}
```

`time` is in seconds. `replyTo` is the `n` of the original message, or `null` if it is not in the file. Optional fields are left out when empty. `check` exists only after step 5.

## Tests

The tests run the extension in Chrome on a simulated WhatsApp Web with invented people. GitHub runs them when a pull request is marked as ready, and again on each change to it. To run them yourself: `npm ci`, `npx playwright install chromium`, then `npm test`.

## Publishing

`store/listing.md` holds the Chrome Web Store text. `node store/images.js` makes the icons and pictures. Run `npm run build`, then zip the content of `extension/`.

## Licence

MIT
