/** "Design the data layer for X": four decisions with trade-offs, then capacity numbers from lib/dbms/capacity.ts. */
import { Column, indexBytes, perSecond, tableBytes } from "@/lib/dbms/capacity";

export interface Choice {
  text: string;
  correct?: boolean;
  /** For the right choice, what it costs; for a wrong one, what it is good for and why it loses here. */
  why: string;
}
export interface Decision {
  id: "partition" | "indexes" | "read" | "write";
  question: string;
  choices: Choice[];
}
export interface Estimate {
  id: string;
  question: string;
  unit: string;
  expected: number;
  /** The calculation, shown after answering. */
  working: string;
}
export interface CaseStudy {
  id: string;
  title: string;
  icon: string;
  brief: string;
  assumptions: string[];
  decisions: Decision[];
  estimates: Estimate[];
}

const TB = 1e12;
const fmt = (n: number) => Math.round(n).toLocaleString("en-US");
const tb = (n: number) => (n / TB).toFixed(1);

// Link shortener
const LINKS_PER_DAY = 10e6;
const REDIRECTS_PER_LINK = 100;
const PEAK = 3;
const LINK_ROWS = LINKS_PER_DAY * 365 * 5;
const LINK_COLUMNS: Column[] = [
  { name: "code", type: "text", bytes: 7 },
  { name: "url", type: "text", bytes: 100 },
  { name: "created_at", type: "timestamptz" },
];
const linkHeap = tableBytes(LINK_ROWS, LINK_COLUMNS);
const linkIndex = indexBytes(LINK_ROWS, [LINK_COLUMNS[0]], 0.7);
const linkWrites = perSecond(LINKS_PER_DAY);

// Chat history
const CHAT_USERS = 50e6;
const SENT_PER_USER = 40;
const PAGES_PER_USER = 100;
const CHAT_ROWS = CHAT_USERS * SENT_PER_USER * 365;
const SHARD_BYTES = 2 * TB;
const MESSAGE_COLUMNS: Column[] = [
  { name: "conversation_id", type: "bigint" },
  { name: "message_id", type: "bigint" },
  { name: "sender_id", type: "bigint" },
  { name: "client_msg_id", type: "uuid" },
  { name: "sent_at", type: "timestamptz" },
  { name: "body", type: "text", bytes: 100 },
];
const [CONVERSATION, MESSAGE, , CLIENT_MSG] = MESSAGE_COLUMNS;
const chatHeap = tableBytes(CHAT_ROWS, MESSAGE_COLUMNS);
const chatPk = indexBytes(CHAT_ROWS, [CONVERSATION, MESSAGE], 0.7);
const chatDedupe = indexBytes(CHAT_ROWS, [CONVERSATION, CLIENT_MSG], 0.7);
const chatTotal = chatHeap + chatPk + chatDedupe;
const chatSends = perSecond(CHAT_USERS * SENT_PER_USER);

export const CASE_STUDIES: CaseStudy[] = [
  {
    id: "shortener",
    title: "Link shortener",
    icon: "🔗",
    brief: "Design the data layer for a link shortener. People create short links; visitors follow them far more often. A link never changes once made, and codes are 7 random-looking characters.",
    assumptions: [
      "10 million new links a day, 100 redirects for every link created",
      "Peak traffic is 3× the daily average",
      "Links are kept for 5 years; 1 TB = 10¹² bytes",
      "PostgreSQL row: code (7 bytes), url (100 bytes on average), created_at; one unique index on code, about 70% full because keys arrive in random order",
    ],
    decisions: [
      {
        id: "partition",
        question: "If the table has to be split across nodes, what is the partition key?",
        choices: [
          { text: "created_at, by month", why: "Good for dropping old data in one step, but a redirect only knows the code, so it would have to ask every partition, and all new writes land on the newest one." },
          { text: "A hash of code", correct: true, why: "Every redirect carries the code, so it goes to one node and load spreads evenly. The cost: \"all links of one user\" or expiring by date must touch every node." },
          { text: "A hash of the long URL", why: "It would help find an existing link for the same URL, but redirects arrive with a code, not a URL, so each one would fan out to all nodes." },
        ],
      },
      {
        id: "indexes",
        question: "Which index set?",
        choices: [
          { text: "Unique on code, unique on url, and one on created_at", why: "Deduplicating URLs saves some rows, but indexing a 100-byte value costs more space than the codes do, and every insert maintains three trees." },
          { text: "A hash index on code", why: "A hash index is compact for long equality keys, but PostgreSQL hash indexes cannot enforce uniqueness, so two links could get the same code." },
          { text: "A unique B-tree on code only", correct: true, why: "It serves the only hot lookup and stops collisions. The cost: any other question (which codes point at this URL?) is a full scan or a job for another store." },
        ],
      },
      {
        id: "read",
        question: "What serves a redirect?",
        choices: [
          { text: "A cache keyed by code; on a miss, one index lookup on the owning node or its replica, then fill the cache", correct: true, why: "Links never change, so cached entries cannot go stale by update. The cost: deleting an abusive link needs cache invalidation, and a just-created link may miss on a lagging replica (fall back to the primary)." },
          { text: "Always the primary, so a new link is visible at once", why: "Simple and never stale, but every one of the redirects hits the nodes that also take the writes, and read replicas sit unused." },
          { text: "Only the cache; the database is write-only", why: "Fast, but a cache is not durable and cannot be assumed to hold five years of links: a restart or eviction would break them." },
        ],
      },
      {
        id: "write",
        question: "How is a code chosen and stored?",
        choices: [
          { text: "Hash the URL, keep 7 characters, and overwrite on conflict", why: "No coordination needed, but truncated hashes collide, and overwriting silently sends one person's link somewhere else." },
          { text: "Draw from a pre-allocated block of IDs, scramble it into 7 base62 characters, and INSERT under the unique index", correct: true, why: "No two servers can draw the same ID, and 62⁷ is about 3.5 trillion codes. The cost: blocks leave gaps after a restart, and the scrambling must be one-to-one and hard to guess." },
          { text: "SELECT max(id) + 1, then INSERT", why: "Fine on a toy table, but concurrent writers read the same maximum and collide, and it cannot work across nodes." },
        ],
      },
    ],
    estimates: [
      { id: "writes", question: "Average new links per second", unit: "writes/s", expected: linkWrites, working: `10,000,000 ÷ 86,400 s ≈ ${fmt(linkWrites)}` },
      { id: "reads", question: "Peak redirects per second", unit: "reads/s", expected: linkWrites * REDIRECTS_PER_LINK * PEAK, working: `${fmt(linkWrites)} × 100 × 3 ≈ ${fmt(linkWrites * REDIRECTS_PER_LINK * PEAK)}` },
      { id: "rows", question: "Rows after 5 years", unit: "billion rows", expected: LINK_ROWS / 1e9, working: `10 M × 365 × 5 = ${(LINK_ROWS / 1e9).toFixed(2)} billion` },
      { id: "size", question: "Table plus index, one copy", unit: "TB", expected: (linkHeap + linkIndex) / TB, working: `Table ${tb(linkHeap)} TB (55 rows per 8 KB page) + index ${tb(linkIndex)} TB = ${tb(linkHeap + linkIndex)} TB. That fits on very few nodes: replicas and a cache matter more than sharding.` },
    ],
  },
  {
    id: "chat",
    title: "Chat history",
    icon: "💬",
    brief: "Design the data layer for the message history of a chat app with one-to-one and group chats. People open a conversation and scroll back; phones on bad networks resend messages.",
    assumptions: [
      "50 million daily users, each sending 40 messages and loading 100 history pages a day",
      "Peak traffic is 3× the daily average",
      "Messages are kept for 1 year; a node holds up to 2 TB; 1 TB = 10¹² bytes",
      "PostgreSQL row: three bigints, a uuid, a timestamptz and a 100-byte body; two B-tree indexes, each about 70% full",
    ],
    decisions: [
      {
        id: "partition",
        question: "What is the partition key?",
        choices: [
          { text: "conversation_id (hashed)", correct: true, why: "A history page reads one node, and messages of a conversation stay ordered together. The cost: a very busy group can make one node hot, and a user's inbox spans nodes, so it needs its own table keyed by user." },
          { text: "sender_id (hashed)", why: "Writes spread well and \"everything I sent\" is cheap, but opening a group chat must gather from every member's node and merge." },
          { text: "sent_at, by day", why: "Retention becomes dropping a partition, but every live write hits today's node and scrolling one conversation touches many days. Time works well as a second level under the conversation hash." },
        ],
      },
      {
        id: "indexes",
        question: "Which indexes on messages?",
        choices: [
          { text: "Primary key (message_id), plus one on conversation_id and one on sent_at", why: "Flexible, but a history page must fetch every message of the conversation and sort, and the resend rule is not enforced." },
          { text: "Primary key (conversation_id, message_id), plus unique (conversation_id, client_msg_id)", correct: true, why: "The first reads a page in order; the second rejects resends and, holding the partition key, can be enforced on one node. The cost: indexes add about half as much again to the table's size." },
          { text: "Primary key (conversation_id, message_id), plus a full-text index on body", why: "Useful for search, but it is large and expensive to maintain on the write path (search is usually a separate store), and resends still create duplicates." },
        ],
      },
      {
        id: "read",
        question: "How is an older page fetched?",
        choices: [
          { text: "ORDER BY message_id DESC OFFSET n LIMIT 50", why: "Easy to jump to page n, but the database reads and discards n rows, and new messages shift the pages under the reader." },
          { text: "WHERE conversation_id = ? AND message_id < ? ORDER BY message_id DESC LIMIT 50", correct: true, why: "Keyset paging starts at the right index entry, so deep pages cost the same as the first. The cost: no jumping to an arbitrary page number, and IDs must increase within a conversation." },
          { text: "Fetch the whole conversation and page on the phone", why: "Scrolling is instant once loaded and works offline, but long conversations mean huge transfers for messages nobody reads." },
        ],
      },
      {
        id: "write",
        question: "How is a send handled?",
        choices: [
          { text: "Check for the client_msg_id with SELECT, then INSERT", why: "Readable, but two copies of a resend can both pass the check before either commits." },
          { text: "Acknowledge at once, keep it in memory, and write batches every few seconds", why: "Very high throughput, but a crash loses messages the sender was told were delivered. A durable log in front of the database gives the speed without that loss." },
          { text: "INSERT ... ON CONFLICT DO NOTHING on the owning node, then acknowledge after commit", correct: true, why: "The unique index settles races, so a retry is harmless. The cost: each send waits for a durable commit (and a replica too if the commit is synchronous)." },
        ],
      },
    ],
    estimates: [
      { id: "writes", question: "Average messages sent per second", unit: "writes/s", expected: chatSends, working: `50 M × 40 ÷ 86,400 ≈ ${fmt(chatSends)}` },
      { id: "reads", question: "Peak history pages per second", unit: "reads/s", expected: perSecond(CHAT_USERS * PAGES_PER_USER) * PEAK, working: `50 M × 100 ÷ 86,400 × 3 ≈ ${fmt(perSecond(CHAT_USERS * PAGES_PER_USER) * PEAK)}` },
      { id: "rows", question: "Messages kept", unit: "billion rows", expected: CHAT_ROWS / 1e9, working: `50 M × 40 × 365 = ${fmt(CHAT_ROWS / 1e9)} billion` },
      { id: "size", question: "Table plus both indexes, one copy", unit: "TB", expected: chatTotal / TB, working: `Table ${tb(chatHeap)} TB (45 rows per 8 KB page) + primary key ${tb(chatPk)} TB + resend index ${tb(chatDedupe)} TB = ${tb(chatTotal)} TB` },
      { id: "nodes", question: "Data nodes needed for one copy", unit: "nodes", expected: Math.ceil(chatTotal / SHARD_BYTES), working: `${tb(chatTotal)} TB ÷ 2 TB ≈ ${Math.ceil(chatTotal / SHARD_BYTES)}, before replicas and headroom` },
    ],
  },
];
