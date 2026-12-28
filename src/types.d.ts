// Shared types for the chat-recap-2 export format, extension globals, and WhatsApp Web internals.

type EndReason =
  | 'reached-date'
  | 'start-of-history'
  | 'stopped'
  | 'phone-stopped-answering'
  | 'only-on-phone'
  | 'needs-permission'
  | 'still-loading'
  | 'paused-by-whatsapp'
  | 'request-limit'
  | 'error';

interface RecapPerson {
  id: string;
  name: string;
  me?: true;
}

interface RecapReaction {
  by: string | null;
  emoji: string;
  time: number | null;
}

interface RecapVote {
  by: string | null;
  options: number[];
}

interface RecapMessage {
  n: number;
  time: number;
  by: string | null;
  type: string;
  event?: string;
  who?: (string | null)[];
  text?: string;
  mentions?: (string | null)[];
  replyTo?: number | null;
  replyToBy?: string | null;
  seconds?: number;
  edited?: true;
  forwarded?: true;
  options?: (string | null)[];
  votes?: RecapVote[];
  reactions?: RecapReaction[];
}

interface RecapCoverage {
  askedFrom: number;
  from: number | null;
  to: number | null;
  reachedStart: boolean;
  ended: EndReason | null;
  reactionsUnreadable: number;
  votesUnreadable: number;
  notDecrypted: number;
  repliesToMissingMessage: number;
  leftOut: number;        // disappearing and "view once" messages, never saved
}

interface CheckResult {
  official: number;
  found: number;
  missingByMonth: Record<string, number>;
  notices: Record<string, number>;
  votes: {
    official: number;
    found: number;
  };
}

interface ChatRecap {
  format: 'chat-recap-2';
  group: string;
  withText: boolean;
  coverage: RecapCoverage;
  people: RecapPerson[];
  messages: RecapMessage[];
  check?: CheckResult;
}

interface WaWid {
  _serialized?: string;
  $1?: string;
}

interface WaMsgKey extends WaWid {
  id?: string;
  fromMe?: boolean;
}

type WaId = string | WaWid | null | undefined;

interface WaContact {
  name?: string;
  pushname?: string;
  verifiedName?: string;
}

interface WaPollOption {
  name: string;
  localId: number;
}

interface WaMessage {
  id: WaMsgKey;
  t: number;
  type?: string;
  subtype?: string;
  author?: WaId;
  from?: WaId;
  body?: string;
  caption?: string;
  directPath?: string;
  mediaKey?: unknown;
  loc?: string;
  lat?: number | null;
  lng?: number | null;
  vcardFormattedName?: string;
  pollName?: string;
  eventName?: string;
  pollOptions?: WaPollOption[];
  mentionedJidList?: WaId[];
  recipients?: WaId[];
  quotedStanzaID?: string;
  quotedParticipant?: WaId;
  duration?: string | number;
  latestEditMsgKey?: unknown;
  isForwarded?: boolean;
  isViewOnce?: boolean;
  ephemeralDuration?: number | null;
  hasReaction?: boolean;
}

interface WaChat {
  id: WaWid;
  formattedTitle?: string;
  name?: string;
  t?: number;
  endOfHistoryTransferType?: number | null;
  limitSharing?: { sharingLimited?: boolean } | null;
  acp2Setting?: { enabled?: boolean } | null;
  msgs: {
    getModelsArray(): WaMessage[];
    msgLoadState?: {
      noEarlierMsgs?: boolean;
    };
  };
}

interface WaReactionSender {
  senderUserJid: WaId;
  reactionText?: string;
  timestamp?: number;
}

interface WaReactionGroup {
  senders: WaReactionSender[];
}

interface WaReactionRecord {
  reactions?: {
    serialize(): WaReactionGroup[];
  };
}

interface WaPollVoteRow {
  sender: WaId;
  selectedOptionLocalIds: ArrayBuffer;
}

interface WaModules {
  WAWebCollections: {
    Chat: { getModelsArray(): WaChat[] };
    Contact: { get(id: string): WaContact | null | undefined };
    Reactions: { find(key: string): Promise<WaReactionRecord | null | undefined> };
  };
  WAWebChatLoadMessages: {
    loadEarlierMsgs(args: { chat: WaChat }): Promise<WaMessage[] | null | undefined>;
  };
  WAWebSendNonMessageDataRequest: {
    sendPeerDataOperationRequest(type: number, options: { chatId: WaWid }): Promise<void>;
  };
  WAWebSyncGatingUtils: {
    isHistorySyncOnDemandEnabled(): boolean;
    isHistorySyncOnDemandCompleteCompanionEnabled(): boolean;
  };
  WAWebLimitSharingUIUtils: {
    isLimitSharingReceiverEnabled(chat: WaChat): boolean;
  };
  WAWebNonMessageDataRequestHistorySyncOnDemandUtils: {
    historySyncOnDemandRequestsFailureRecord: { disableRequestSending: boolean };
  };
  WAWebWidFactory: {
    createWid(id: string): WaWid;
  };
  WAWebApiContact: {
    getAlternateUserWid(wid: WaWid): WaWid | null | undefined;
  };
  WAWebUserPrefsMeUser: {
    getMaybeMeLidUser(): WaId;
    getMaybeMePnUser(): WaId;
  };
  WAWebPollsVotesSchema: {
    getTable(): {
      equals(index: string[], key: string): Promise<WaPollVoteRow[]>;
    };
  };
}

interface GroupEntry {
  title: string;
  last: number;
  chat: WaChat;
}

interface OlderOptions {
  progress?: (count: number, oldestTime: number) => void;
  stopped?: () => boolean;
}

interface ChatRecapReader {
  groups(): GroupEntry[];
  local(chat: WaChat, since: number): Promise<void>;
  older(chat: WaChat, since: number, options?: OlderOptions): Promise<Exclude<EndReason, 'error'>>;
  restricted(chat: WaChat): boolean;
  blocked(chat: WaChat): EndReason | '';
  collect(chat: WaChat, since: number, withText: boolean, ended?: EndReason | null): Promise<ChatRecap>;
}

type ChatRecapFind = <T>(query: string, items: readonly T[], name: (item: T) => string) => T[];

interface ChatRecapCheck {
  textFrom(file: Blob): Promise<string>;
  compare(raw: string, recap: ChatRecap): CheckResult;
}

interface Window {
  chatRecapReader: ChatRecapReader;
  chatRecapCheck: ChatRecapCheck;
  chatRecapFind: ChatRecapFind;
  require<K extends keyof WaModules>(name: K): WaModules[K];
}
