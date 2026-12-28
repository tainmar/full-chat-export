# Chrome Web Store listing

Copy each block into the matching field. Submit it as Private first. After a successful test on the real WhatsApp Web, remove "not yet confirmed" from the README and make it Unlisted.

## Store listing

**Name and summary** come from `extension/manifest.json`.

**Description**

```
Unofficial: not made by, or affiliated with, WhatsApp or Meta.

Save one WhatsApp group to a file on your computer, with what WhatsApp's own export leaves out: who reacted, who replied to whom, and who voted for what.

HOW IT WORKS
1. Open WhatsApp Web and click "Export group".
2. Read what the extension does and agree.
3. Search for a group, choose a start date and read what your browser already has.
4. If you need more, ask your phone for older messages. It stops where WhatsApp Web can't go further back, and tells you which dates are missing.
5. Compare the result with WhatsApp's own export to see if anything is missing.
6. Save the file.

WHAT YOU GET
One file with messages, times, replies, reactions, polls and votes. You can leave the message text out. Photos, videos and voice notes are not included.

YOUR PRIVACY
The file stays on your computer. There is no server, no account and no tracking. The extension reads nothing until you agree. The code is public and short enough to read.

BEFORE YOU INSTALL
- WhatsApp doesn't support this kind of tool. Using it may break WhatsApp's terms, and WhatsApp could restrict your account.
- The messages belong to everyone in the group. Tell them first.
- WhatsApp Web often doesn't hold a group's full history. Older messages can stay on your phone only.
- Groups with WhatsApp's advanced chat privacy turned on can't be exported. Disappearing and "view once" messages are left out.
- It works with groups only, not one-to-one chats.
```

**Category:** Communication. **Language:** English.

**Store icon:** `extension/icons/128.png`. **Screenshots:** `store/1-save.png`, `store/2-check.png`, `store/3-agree.png`. **Small promo tile:** `store/small-tile.png`.

**Homepage URL:** https://github.com/tainmar/group-chat-exporter
**Support URL:** https://github.com/tainmar/group-chat-exporter/issues
**Mature content:** no.

## Privacy

**Single purpose**

```
Save one WhatsApp group, chosen by the user, from their own WhatsApp Web tab to a file on their computer.
```

**Host permission justification** (web.whatsapp.com)

```
The extension reads the group the user chooses from their open WhatsApp Web tab, so it must run on web.whatsapp.com. It runs on no other site and asks for no other permission. It runs in the page's own context because reactions, replies and poll votes are only available there.
```

**Remote code:** No, I am not using remote code.

**Data usage:** Google wants data declared even if it never leaves the computer. Tick:

- Personally identifiable information (names)
- Personal communications (messages)
- Location (locations shared in the group)
- Website content (text on WhatsApp Web)

Tick all three certifications. They are true: data is not sold, not used for anything else, and not used for credit decisions.

**Privacy policy URL:** https://github.com/tainmar/group-chat-exporter/blob/main/PRIVACY.md

## Distribution

Free. All regions. Visibility: **Private** first (only the trusted testers named in the settings), then **Unlisted** once it works on the real WhatsApp Web, so that anyone with the link can install it.

## Test instructions

At most 500 characters.

```
Needs a WhatsApp account linked to WhatsApp Web, in at least one group. The extension has no login of its own.
1. Open https://web.whatsapp.com and wait for the chats.
2. Click "Export group" at the bottom right, then "I agree".
3. Choose a group and click "1. Read this browser".
4. Click "4. Save file". It saves group-chat-export.json.
Panel step 2 is optional and needs the phone online. Step 3 is optional and needs WhatsApp's own "Export chat" file.
```
