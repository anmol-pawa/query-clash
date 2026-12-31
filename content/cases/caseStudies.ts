/** "Design the data layer for X": four decisions with trade-offs, then capacity numbers from lib/dbms/capacity.ts. */
import { Column, indexBytes, perSecond, rowWritesPerSecond, rowsPerPage, tableBytes } from "@/lib/dbms/capacity";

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

// News feed
const FEED_USERS = 100e6;
const POSTS_PER_DAY = 50e6;
const PUSHED_FOLLOWERS = 200;
const FEED_LOADS_PER_USER = 10;
const FEED_KEPT = 500;
const FEED_ROWS = FEED_USERS * FEED_KEPT;
const FEED_COLUMNS: Column[] = [
  { name: "reader_id", type: "bigint" },
  { name: "post_id", type: "bigint" },
];
const feedHeap = tableBytes(FEED_ROWS, FEED_COLUMNS);
const feedPk = indexBytes(FEED_ROWS, FEED_COLUMNS, 0.7);
const feedTotal = feedHeap + feedPk;
const feedPosts = perSecond(POSTS_PER_DAY);
const feedPeakLoads = perSecond(FEED_USERS * FEED_LOADS_PER_USER) * PEAK;

// Driver locations
const DRIVERS_PEAK = 1e6;
const DRIVERS_AVERAGE = 400_000;
const PING_SECONDS = 4;
const HISTORY_DAYS = 7;
const POSITION_FILL = 0.7;
const POSITION_COLUMNS: Column[] = [
  { name: "driver_id", type: "bigint" },
  { name: "cell", type: "bigint" },
  { name: "lat", type: "float8" },
  { name: "lon", type: "float8" },
  { name: "updated_at", type: "timestamptz" },
];
const HISTORY_COLUMNS: Column[] = [
  { name: "driver_id", type: "bigint" },
  { name: "at", type: "timestamptz" },
  { name: "lat", type: "float8" },
  { name: "lon", type: "float8" },
];
const positionHeap = tableBytes(DRIVERS_PEAK, POSITION_COLUMNS, POSITION_FILL);
const pingsPerDay = (DRIVERS_AVERAGE * 86_400) / PING_SECONDS;
const historyRows = pingsPerDay * HISTORY_DAYS;
const historyHeap = tableBytes(historyRows, HISTORY_COLUMNS);

// Payments ledger
const PAYMENTS_PER_DAY = 10e6;
const ENTRIES_PER_PAYMENT = 2;
const LEDGER_YEARS = 7;
const ENTRY_ROWS = PAYMENTS_PER_DAY * ENTRIES_PER_PAYMENT * 365 * LEDGER_YEARS;
const ENTRY_COLUMNS: Column[] = [
  { name: "entry_id", type: "bigint" },
  { name: "transfer_id", type: "bigint" },
  { name: "account_id", type: "bigint" },
  { name: "amount_minor", type: "bigint" },
  { name: "created_at", type: "timestamptz" },
  { name: "currency", type: "text", bytes: 3 },
];
const [ENTRY_ID, , ACCOUNT_ID] = ENTRY_COLUMNS;
const entryHeap = tableBytes(ENTRY_ROWS, ENTRY_COLUMNS);
const entryPk = indexBytes(ENTRY_ROWS, [ENTRY_ID], 0.9);
const entryStatement = indexBytes(ENTRY_ROWS, [ACCOUNT_ID, ENTRY_ID], 0.7);
const entryTotal = entryHeap + entryPk + entryStatement;
const paymentRate = perSecond(PAYMENTS_PER_DAY);

// Product analytics events
const EVENTS_PER_DAY = 2e9;
const RAW_DAYS = 90;
const SOURCES = 5_000;
const EVENT_NAMES = 100;
const EVENT_COLUMNS: Column[] = [
  { name: "event_id", type: "uuid" },
  { name: "source_id", type: "bigint" },
  { name: "at", type: "timestamptz" },
  { name: "name", type: "text", bytes: 20 },
  // jsonb is a variable-length value, laid out like text of the same stored size.
  { name: "props", type: "text", bytes: 200 },
];
const eventDay = tableBytes(EVENTS_PER_DAY, EVENT_COLUMNS);
const rollupRows = SOURCES * EVENT_NAMES * 24;

// Flash-sale inventory
const SHOPPERS = 2e6;
const RUSH_SECONDS = 60;
const SALE_STOCK = 10_000;
const LOCK_MS = 4;
const SELL_OUT_SECONDS = 2;
const buyPeak = (SHOPPERS / RUSH_SECONDS) * PEAK;
const oneRowRate = rowWritesPerSecond(LOCK_MS);
const stockBuckets = Math.ceil(SALE_STOCK / SELL_OUT_SECONDS / oneRowRate);

// Game leaderboard
const RANKED_PLAYERS = 20e6;
const DAILY_PLAYERS = 10e6;
const MATCHES_PER_PLAYER = 10;
const VIEWS_PER_PLAYER = 5;
const SCORE_COLUMNS: Column[] = [
  { name: "season_id", type: "int" },
  { name: "player_id", type: "bigint" },
  { name: "score", type: "bigint" },
  { name: "updated_at", type: "timestamptz" },
];
const [SEASON, PLAYER, SCORE] = SCORE_COLUMNS;
const scoreHeap = tableBytes(RANKED_PLAYERS, SCORE_COLUMNS);
const scorePk = indexBytes(RANKED_PLAYERS, [SEASON, PLAYER], 0.7);
const scoreRank = indexBytes(RANKED_PLAYERS, [SEASON, SCORE, PLAYER], 0.7);
const scoreTotal = scoreHeap + scorePk + scoreRank;
const gb = (n: number) => (n / 1e9).toFixed(2);
const scorePeak = perSecond(DAILY_PLAYERS * MATCHES_PER_PLAYER) * PEAK;
const viewPeak = perSecond(DAILY_PLAYERS * VIEWS_PER_PLAYER) * PEAK;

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
  {
    id: "feed",
    title: "News feed",
    icon: "📰",
    brief: "Design the data layer for the home feed of a social app. People follow accounts and open the app to see recent posts, newest first. A few accounts have tens of millions of followers.",
    assumptions: [
      "100 million daily users, each loading the feed 10 times a day; 50 million new posts a day",
      "Peak traffic is 3× the daily average",
      "A post reaches 200 feeds on average; posts from very large accounts are not copied into feeds",
      "Each feed keeps its newest 500 entries; 1 TB = 10¹² bytes",
      "PostgreSQL feed_items row: reader_id and post_id (bigints, post IDs grow with time); one primary-key B-tree about 70% full; dead rows from trimming are not counted",
    ],
    decisions: [
      {
        id: "partition",
        question: "What is the partition key of the precomputed feed?",
        choices: [
          { text: "author_id (hashed)", why: "A new post touches one node, but opening a feed must gather from the nodes of every account the reader follows, and reads far outnumber posts." },
          { text: "The day the post was made", why: "Old entries could be dropped a day at a time, but all of today's writes and most reads would land on one partition." },
          { text: "reader_id (hashed)", correct: true, why: "One feed page reads one node. The cost: publishing one post writes to many nodes, so the copying has to happen in the background." },
        ],
      },
      {
        id: "indexes",
        question: "Which indexes on feed_items and posts?",
        choices: [
          { text: "feed_items: primary key (reader_id, post_id); posts: (author_id, post_id)", correct: true, why: "The first pages one reader's feed in time order and rejects a repeated copy; the second finds a large account's recent posts. The cost: the primary key is nearly as large as the two-column table." },
          { text: "feed_items: primary key (post_id, reader_id); posts: primary key only", why: "It finds every feed holding a post, which helps deletion, but one reader's page would have to search the whole index." },
          { text: "feed_items: one index on reader_id; posts: one on created_at", why: "The index is smaller after PostgreSQL deduplicates repeated keys, but each page fetches all 500 entries and sorts them, and duplicates get in." },
        ],
      },
      {
        id: "read",
        question: "What serves a feed page?",
        choices: [
          { text: "Join follows to posts at request time, ORDER BY created_at DESC LIMIT 50", why: "Nothing to precompute and never stale, but a reader following hundreds of accounts makes every load merge all their posts, tens of thousands of times a second." },
          { text: "Keyset page of feed_items, merged with recent posts of the large accounts followed; then fetch post bodies by ID from a cache", correct: true, why: "The cheap precomputed path covers most posts and the expensive accounts are pulled once and cached. The cost: two sources to merge, and a new post shows only after its copy lands." },
          { text: "One stored document per reader holding the rendered feed, rewritten on each new post", why: "A read is a single lookup, but every post rewrites many large values, and an edited or deleted post must be fixed in every copy." },
        ],
      },
      {
        id: "write",
        question: "How is a new post published?",
        choices: [
          { text: "Insert the post and all follower feed rows in one transaction", why: "Every feed is consistent at commit, but the author waits for all the copies and one transaction spans many nodes." },
          { text: "Copy every post to every follower from a queue, large accounts included", why: "One read path is simpler, but a single post from an account with 50 million followers becomes 50 million inserts and delays everyone else's." },
          { text: "Commit the post with an outbox row; workers copy it to feeds in batches with ON CONFLICT DO NOTHING, skipping large accounts", correct: true, why: "The post cannot be saved without its event, and a retried batch is harmless. The cost: feeds lag by the queue delay." },
        ],
      },
    ],
    estimates: [
      { id: "writes", question: "Average new posts per second", unit: "posts/s", expected: feedPosts, working: `50 M ÷ 86,400 ≈ ${fmt(feedPosts)}` },
      { id: "fanout", question: "Average feed rows inserted per second", unit: "rows/s", expected: feedPosts * PUSHED_FOLLOWERS, working: `${fmt(feedPosts)} posts × 200 feeds ≈ ${fmt(feedPosts * PUSHED_FOLLOWERS)}` },
      { id: "reads", question: "Peak feed loads per second", unit: "reads/s", expected: feedPeakLoads, working: `100 M × 10 ÷ 86,400 × 3 ≈ ${fmt(feedPeakLoads)}` },
      { id: "rows", question: "Feed entries kept", unit: "billion rows", expected: FEED_ROWS / 1e9, working: `100 M × 500 = ${fmt(FEED_ROWS / 1e9)} billion` },
      { id: "size", question: "feed_items table plus its primary key, one copy", unit: "TB", expected: feedTotal / TB, working: `Table ${tb(feedHeap)} TB (${rowsPerPage(FEED_COLUMNS)} rows per 8 KB page) + primary key ${tb(feedPk)} TB = ${tb(feedTotal)} TB. Most of each row is overhead, not the 16 bytes of data.` },
    ],
  },
  {
    id: "drivers",
    title: "Driver locations",
    icon: "🚕",
    brief: "Design the data layer for live driver positions in a ride-hailing app. Drivers' phones report where they are every few seconds, riders ask for free drivers nearby, and past positions are kept for disputes.",
    assumptions: [
      "1 million drivers online at peak, 400,000 on average; each reports every 4 seconds",
      "History is kept for 7 days; 1 TB = 10¹² bytes, 1 MB = 10⁶ bytes",
      "PostgreSQL current-position row: driver_id, cell (a bigint grid cell), lat, lon (double precision), updated_at; fillfactor 70",
      "PostgreSQL history row: driver_id, at, lat, lon; count the table only, without indexes",
    ],
    decisions: [
      {
        id: "partition",
        question: "What is the partition key for current positions?",
        choices: [
          { text: "Region (a city or coarse grid area)", correct: true, why: "A nearby search goes to one node. The cost: busy cities make uneven nodes, a driver who crosses a border moves between them, and searches at the border ask two." },
          { text: "driver_id (hashed)", why: "Position updates spread evenly and a driver never moves, but every nearby search must ask all nodes and merge." },
          { text: "updated_at, by hour", why: "Every live update changes the key, so each one would move the row, and all of them go to the current hour." },
        ],
      },
      {
        id: "indexes",
        question: "Which indexes on the current-position table?",
        choices: [
          { text: "Primary key (driver_id), plus a GiST index on point(lon, lat)", why: "It answers nearest-neighbour queries directly, but every report changes the indexed value, so no update can be HOT and each one adds index entries." },
          { text: "Primary key (driver_id), plus a B-tree on cell", correct: true, why: "While a driver stays in one cell, no indexed value changes and PostgreSQL can do a HOT update with no new index entries. The cost: a cell returns candidates, and distance is filtered afterwards." },
          { text: "Primary key (driver_id), plus B-trees on lat, on lon and on updated_at", why: "Each index narrows only one thing, and since every report changes all three columns, every update must write to all the indexes." },
        ],
      },
      {
        id: "read",
        question: "How are free drivers near a rider found?",
        choices: [
          { text: "Compute the distance to every driver in the region, then ORDER BY distance LIMIT 10", why: "Exact and simple, but it reads hundreds of thousands of rows for each search in a big city." },
          { text: "SELECT from the history table the latest report of each driver, then filter by distance", why: "No second copy of the data, but it sifts through millions of old reports to find where drivers are now." },
          { text: "Look up the rider's cell and its neighbours, drop stale rows, then sort the candidates by distance", correct: true, why: "Only drivers close by are read, and silent phones disappear. The cost: cell size is a compromise between dense centres and empty outskirts, and a sparse area needs a wider ring." },
        ],
      },
      {
        id: "write",
        question: "How is a position report stored?",
        choices: [
          { text: "Upsert the driver's one current row; send the report to an append-only log that loads history in batches", correct: true, why: "The live table stays small and history does not slow the hot path. The cost: history lags and needs a second pipeline. Live positions replace themselves in seconds, so weaker durability there can be acceptable." },
          { text: "In one synchronous transaction, update the current row and insert a history row", why: "Nothing is lost and the two agree, but every report waits for two writes and their indexes, for data that is replaced in 4 seconds." },
          { text: "Insert every report as a new row and search that one table", why: "A plain append is cheap, but the table gains billions of rows a day and each search must work out which row per driver is current." },
        ],
      },
    ],
    estimates: [
      { id: "writes", question: "Peak position reports per second", unit: "writes/s", expected: DRIVERS_PEAK / PING_SECONDS, working: `1,000,000 ÷ 4 s = ${fmt(DRIVERS_PEAK / PING_SECONDS)}` },
      { id: "live", question: "Current-position table at 1 million rows, without indexes", unit: "MB", expected: positionHeap / 1e6, working: `${rowsPerPage(POSITION_COLUMNS, POSITION_FILL)} rows per 8 KB page at fillfactor 70, so about ${fmt(positionHeap / 1e6)} MB. The live data fits in memory: the problem is the write rate, not the size.` },
      { id: "daily", question: "History rows added per day", unit: "billion rows", expected: pingsPerDay / 1e9, working: `400,000 × 86,400 ÷ 4 = ${(pingsPerDay / 1e9).toFixed(2)} billion` },
      { id: "size", question: "History table for 7 days, one copy", unit: "TB", expected: historyHeap / TB, working: `${(historyRows / 1e9).toFixed(1)} billion rows at ${rowsPerPage(HISTORY_COLUMNS)} per page = ${tb(historyHeap)} TB, before any index. Partition it by day and drop old days.` },
    ],
  },
  {
    id: "ledger",
    title: "Payments ledger",
    icon: "💳",
    brief: "Design the data layer for moving money between wallet accounts. Every payment must be recorded exactly once, no account may be overdrawn, and every balance must be explainable years later.",
    assumptions: [
      "10 million payments a day; each writes 2 ledger entries (one debit, one credit)",
      "Peak traffic is 3× the daily average",
      "Entries are kept for 7 years; 1 TB = 10¹² bytes",
      "PostgreSQL entry row: entry_id, transfer_id, account_id, amount_minor (bigints), created_at, currency (3 bytes)",
      "Indexes on entries: (entry_id), about 90% full, and (account_id, entry_id), about 70% full",
    ],
    decisions: [
      {
        id: "partition",
        question: "If the ledger is split across nodes, what is the partition key of the entries and balances?",
        choices: [
          { text: "account_id (hashed)", correct: true, why: "A balance check and a statement each read one node. The cost: the two sides of a payment can sit on different nodes, which needs two-phase commit or a saga through clearing accounts, and a huge merchant account is hot." },
          { text: "transfer_id (hashed)", why: "Both entries of a payment commit on one node, but a statement and a balance need entries from every node, and no node can guard against an overdraft." },
          { text: "currency", why: "Payments rarely cross currencies, but there are only a few values and most traffic uses one or two of them, so load cannot spread." },
        ],
      },
      {
        id: "indexes",
        question: "Which indexes and keys?",
        choices: [
          { text: "Entries: indexes on amount_minor and on created_at; transfers: primary key only", why: "Handy for reports, but a statement cannot find one account's rows, and nothing stops a retried payment from being recorded twice." },
          { text: "Entries: primary key (entry_id) and (account_id, entry_id); transfers: unique (idempotency_key)", correct: true, why: "The composite index pages a statement and the unique key makes retries safe. The cost: indexes add most of the table's size again, and across nodes the key is only unique if transfers is partitioned by it." },
          { text: "Entries: primary key (transfer_id, account_id); transfers: index on idempotency_key (not unique)", why: "It finds both sides of a payment, but statements need a different index, and a plain index does not reject the second copy of a retry." },
        ],
      },
      {
        id: "read",
        question: "How is the spendable balance read?",
        choices: [
          { text: "SUM(amount_minor) over the account's entries on each request", why: "Always consistent with the ledger and nothing extra to maintain, but the cost grows with every payment the account has ever made." },
          { text: "A cached balance refreshed every few seconds", why: "Cheap and fine for a dashboard, but authorising a payment from a stale number lets the same money be spent twice." },
          { text: "A balances row per account, updated in the same transaction as the entries", correct: true, why: "One primary-key lookup, never out of step with what was committed. The cost: busy accounts queue on that row, and a job should still reconcile it against the entries." },
        ],
      },
      {
        id: "write",
        question: "How is a payment written?",
        choices: [
          { text: "One transaction: insert the transfer with its idempotency key, debit with UPDATE ... WHERE balance >= amount, credit, insert both entries", correct: true, why: "The key stops replays, the conditional update cannot overdraw even at Read Committed, and it all commits or none does. The cost: lock accounts in a fixed order to avoid deadlocks, and hot rows limit throughput." },
          { text: "Read the balance, check it in the application, then write the new value at Read Committed", why: "Simple to code, but two payments can read the same balance and both pass; one write then overwrites the other." },
          { text: "Update the two balances only and write entries later from application logs", why: "Fewer writes on the hot path, but a lost log line leaves money that moved with no record to audit." },
        ],
      },
    ],
    estimates: [
      { id: "writes", question: "Average payments per second", unit: "payments/s", expected: paymentRate, working: `10 M ÷ 86,400 ≈ ${fmt(paymentRate)}` },
      { id: "peak", question: "Peak ledger entries inserted per second", unit: "rows/s", expected: paymentRate * ENTRIES_PER_PAYMENT * PEAK, working: `${fmt(paymentRate)} × 2 × 3 ≈ ${fmt(paymentRate * ENTRIES_PER_PAYMENT * PEAK)}` },
      { id: "rows", question: "Entries after 7 years", unit: "billion rows", expected: ENTRY_ROWS / 1e9, working: `10 M × 2 × 365 × 7 = ${(ENTRY_ROWS / 1e9).toFixed(1)} billion` },
      { id: "size", question: "Entries table plus both indexes, one copy", unit: "TB", expected: entryTotal / TB, working: `Table ${tb(entryHeap)} TB (${rowsPerPage(ENTRY_COLUMNS)} rows per 8 KB page) + primary key ${tb(entryPk)} TB + statement index ${tb(entryStatement)} TB = ${tb(entryTotal)} TB. Partition by month so old data can move to cheaper storage.` },
    ],
  },
  {
    id: "events",
    title: "Analytics events",
    icon: "📊",
    brief: "Design the data layer for product analytics. Customers' apps send events, sometimes twice and sometimes late; dashboards chart hourly counts per event name; raw events are kept for a limited time.",
    assumptions: [
      "2 billion events a day; peak traffic is 3× the daily average",
      "5,000 customer apps (sources), up to 100 event names each",
      "Raw events are kept for 90 days; 1 TB = 10¹² bytes",
      "PostgreSQL row: event_id (uuid), source_id (bigint), at (timestamptz), name (20 bytes), props (jsonb, 200 bytes stored); count the table only, without indexes",
      "A retry resends the same source_id, event_id and at",
    ],
    decisions: [
      {
        id: "partition",
        question: "How are raw events partitioned?",
        choices: [
          { text: "Hash of event_id", why: "Writes spread perfectly, but every dashboard query touches every node, and expiring old data means deleting billions of rows." },
          { text: "source_id only", why: "One customer's queries stay on one node, but the biggest customer makes it hot and old data still has to be deleted row by row." },
          { text: "By day of event time, spread across nodes by source_id", correct: true, why: "Expiry drops whole partitions and queries prune by day and source. The cost: large sources still skew nodes, and late events land in older partitions." },
        ],
      },
      {
        id: "indexes",
        question: "Which indexes on raw events?",
        choices: [
          { text: "One unique index on (source_id, at, event_id)", correct: true, why: "It rejects resends, contains both the partition and distribution columns, and serves drill-downs by source and time. The cost: a wide key on the hottest table, and finding an event by event_id alone is not covered." },
          { text: "A BRIN index on at only", why: "Tiny and cheap to maintain when rows arrive roughly in time order, but it cannot be unique, so resent events are stored twice." },
          { text: "A GIN index on props and a B-tree on every other column", why: "Any filter can use an index, but each insert maintains all of them and ingestion falls behind." },
        ],
      },
      {
        id: "read",
        question: "What serves the hourly dashboard?",
        choices: [
          { text: "GROUP BY over the raw events on every page load", why: "Always fresh with no extra storage, but each load reads millions of rows for a busy source." },
          { text: "An hourly rollup table keyed by (source_id, hour, name), updated as batches arrive", correct: true, why: "A chart reads a few thousand small rows. The cost: a second copy to keep correct, and questions about other dimensions still go to raw data." },
          { text: "A materialized view over all raw events, refreshed every minute", why: "Easy to define, but each REFRESH recomputes the whole result, including 89 days that did not change." },
        ],
      },
      {
        id: "write",
        question: "How are events ingested?",
        choices: [
          { text: "One INSERT and commit per event, straight from the API", why: "Each event is durable at once, but a commit per event wastes the database on flushes and a traffic spike hits it directly." },
          { text: "Batch inserts, with a row trigger that increments the matching rollup row", why: "The rollup is always exact, but thousands of events update the same few rows, which serialises writers and creates many dead row versions." },
          { text: "Buffer in a durable queue; insert batches with ON CONFLICT DO NOTHING and add only the returned rows to the rollup, in one transaction", correct: true, why: "Spikes wait in the queue and a replayed batch counts nothing twice. The cost: dashboards lag by the queue delay." },
        ],
      },
    ],
    estimates: [
      { id: "writes", question: "Peak events per second", unit: "events/s", expected: perSecond(EVENTS_PER_DAY) * PEAK, working: `2 B ÷ 86,400 × 3 ≈ ${fmt(perSecond(EVENTS_PER_DAY) * PEAK)}` },
      { id: "daily", question: "Raw table growth per day", unit: "TB", expected: eventDay / TB, working: `2 B rows at ${rowsPerPage(EVENT_COLUMNS)} per 8 KB page ≈ ${(eventDay / TB).toFixed(2)} TB` },
      { id: "size", question: "Raw table for 90 days, one copy", unit: "TB", expected: (eventDay * RAW_DAYS) / TB, working: `${(eventDay / TB).toFixed(2)} TB × 90 = ${tb(eventDay * RAW_DAYS)} TB. A columnar store or compressed files are worth proposing for history.` },
      { id: "rollup", question: "Most rollup rows that can be added per day", unit: "million rows", expected: rollupRows / 1e6, working: `5,000 × 100 × 24 = ${rollupRows / 1e6} million, against 2 billion raw events` },
    ],
  },
  {
    id: "flashsale",
    title: "Flash sale",
    icon: "⚡",
    brief: "Design the inventory data layer for a flash sale. One product with limited stock goes on sale at a fixed time. It must never oversell, each customer gets at most one, and an unpaid reservation is released after 10 minutes.",
    assumptions: [
      "2 million shoppers press Buy in the first 60 seconds; the worst second is 3× the average",
      "10,000 units of one product",
      "A transaction keeps the stock row locked for 4 ms, from its UPDATE to the end of COMMIT",
      "The stock should be able to sell out in about 2 seconds",
      "PostgreSQL at the default Read Committed isolation",
    ],
    decisions: [
      {
        id: "partition",
        question: "What key spreads the stock and its reservations?",
        choices: [
          { text: "Hash of customer_id for reservations, with the stock row elsewhere", why: "Buyers spread evenly, but taking a unit and recording it now spans two nodes, so you need a distributed transaction or risk losing units." },
          { text: "product_id alone", why: "Right for ordinary products and keeps one local transaction, but the sale is one product: every buyer queues on one row on one node." },
          { text: "(product_id, bucket): stock split into rows, bucket chosen by hash of customer_id", correct: true, why: "Writers queue on many rows, and a customer always lands in the same bucket. The cost: one bucket can sell out while others still hold stock, so units must be moved between them." },
        ],
      },
      {
        id: "indexes",
        question: "Which index set?",
        choices: [
          { text: "Stock keyed (product_id, bucket); reservations unique on (product_id, bucket, customer_id), plus a partial index on expires_at for unpaid holds", correct: true, why: "The database enforces one per customer and the expiry job reads only open holds. The cost: every reservation maintains these indexes during the rush." },
          { text: "The same keys, plus a B-tree on stock.available to find buckets with stock", why: "Finding a non-empty bucket gets easy, but every sale changes an indexed column, so updates to the hottest rows can no longer be HOT." },
          { text: "No unique index on reservations; the application looks for an existing one first", why: "Fewer index writes, but two tabs can both find nothing and both insert. Only a constraint closes that race." },
        ],
      },
      {
        id: "read",
        question: "What tells shoppers on the product page whether stock remains?",
        choices: [
          { text: "SUM(available) on the primary for every page view", why: "Always exact, but millions of page views hit the database while it is busiest, and the figure is out of date as soon as it is shown anyway." },
          { text: "A cached sold-out flag and rough count; the database decides at Buy time", correct: true, why: "Page traffic never reaches the stock rows. The cost: a page can show stock for a moment after it is gone, and that buyer is refused." },
          { text: "An asynchronous replica, and the application accepts the order if it shows stock", why: "It offloads the primary, but the replica lags, so trusting it for the decision sells units that no longer exist." },
        ],
      },
      {
        id: "write",
        question: "How is a unit reserved?",
        choices: [
          { text: "SELECT available, check it in the application, then UPDATE to the value read minus 1", why: "Simple, but two buyers read the same value and write the same result: a lost update that oversells." },
          { text: "Lock the stock row with SELECT FOR UPDATE, call the payment provider, then decrement", why: "It cannot oversell, but the lock is held for a payment round trip of seconds, so one buyer at a time gets through." },
          { text: "Insert the reservation with ON CONFLICT DO NOTHING; if it went in, UPDATE ... SET available = available - 1 WHERE available > 0; roll back if no row changed; pay afterwards", correct: true, why: "The condition is re-checked on the latest row version, and the stock lock is taken last and held briefly. The cost: an expiry job must return unpaid units." },
        ],
      },
    ],
    estimates: [
      { id: "writes", question: "Peak Buy requests per second", unit: "requests/s", expected: buyPeak, working: `2 M ÷ 60 × 3 = ${fmt(buyPeak)}` },
      { id: "rowrate", question: "Most sales per second through a single stock row", unit: "sales/s", expected: oneRowRate, working: `1,000 ms ÷ 4 ms held = ${fmt(oneRowRate)}: writers to one row take turns` },
      { id: "drain", question: "Time to sell every unit through that single row", unit: "seconds", expected: SALE_STOCK / oneRowRate, working: `10,000 ÷ ${fmt(oneRowRate)} = ${SALE_STOCK / oneRowRate} s, while everyone else waits or times out` },
      { id: "buckets", question: "Stock buckets needed to sell out in 2 seconds", unit: "buckets", expected: stockBuckets, working: `10,000 ÷ 2 s = 5,000 sales/s; ÷ ${fmt(oneRowRate)} per row = ${stockBuckets}. An admission queue in front is worth proposing too.` },
    ],
  },
  {
    id: "leaderboard",
    title: "Leaderboard",
    icon: "🏆",
    brief: "Design the data layer for a game's weekly leaderboard. Each finished match adds points to a player's season total; players open the global top 100 and their own rank. Match reports can be sent twice.",
    assumptions: [
      "20 million players have a score this season; 10 million play on a given day",
      "A daily player finishes 10 matches and opens the leaderboard 5 times; peak is 3× the average",
      "PostgreSQL row: season_id (int), player_id (bigint), score (bigint), updated_at (timestamptz); 1 GB = 10⁹ bytes",
      "Two B-tree indexes, about 70% full: (season_id, player_id) and (season_id, score, player_id)",
    ],
    decisions: [
      {
        id: "partition",
        question: "If one season must be split across nodes, how?",
        choices: [
          { text: "By season, and within it by hash of player_id", correct: true, why: "Score writes spread evenly and old seasons detach cheaply. The cost: the top 100 and any rank must ask every node and combine the answers." },
          { text: "By score range", why: "The top players sit together, but each match can move a row to another node and the busiest ranges get hot." },
          { text: "By season_id only", why: "Ranking stays on one node, but the current season takes all the traffic, so splitting it achieved nothing." },
        ],
      },
      {
        id: "indexes",
        question: "Which index set on the score table?",
        choices: [
          { text: "Primary key (season_id, player_id) only", why: "Cheapest writes and updates can stay HOT, but every top-100 request sorts the whole season." },
          { text: "Primary key (season_id, player_id) and an index on (season_id, score DESC, player_id)", correct: true, why: "The top 100 is the first 100 index entries, with a stable tie order. The cost: every score change updates an indexed column, so it writes new index entries and is not HOT." },
          { text: "Primary key (season_id, player_id) and an index on (score) alone", why: "It orders scores, but mixes all seasons, so the current top 100 must skip past every higher score from the past." },
        ],
      },
      {
        id: "read",
        question: "What serves the top 100 and a player's own rank?",
        choices: [
          { text: "RANK() over the whole season on each request", why: "Exact and short to write, but it processes 20 million rows to return one." },
          { text: "COUNT(*) of higher scores from the ranking index on each request", why: "Exact, and quick for leaders, but a mid-table player makes it read millions of index entries every time." },
          { text: "A cached top 100, and a rank estimated from counts per score band, exact only near the top", correct: true, why: "Reads stay small at any rank. The cost: ranks are approximate and a few seconds old. An in-memory sorted set is the other common answer, with a second store to rebuild." },
        ],
      },
      {
        id: "write",
        question: "How is a match result applied?",
        choices: [
          { text: "Read the score, add the points in the application, write it back", why: "Easy to follow, but two matches finishing together overwrite each other and points are lost." },
          { text: "Upsert score = score + points for every report received", why: "The addition is atomic, but a resent report is added again." },
          { text: "In one transaction: record (match_id, player_id) under a unique key, and add the points only if that insert went in", correct: true, why: "Resends change nothing and additions cannot be lost. The cost: a results table that grows with every match and needs its own expiry." },
        ],
      },
    ],
    estimates: [
      { id: "writes", question: "Peak score updates per second", unit: "writes/s", expected: scorePeak, working: `10 M × 10 ÷ 86,400 × 3 ≈ ${fmt(scorePeak)}` },
      { id: "reads", question: "Peak leaderboard views per second", unit: "reads/s", expected: viewPeak, working: `10 M × 5 ÷ 86,400 × 3 ≈ ${fmt(viewPeak)}` },
      { id: "counted", question: "Index entries COUNT(*) reads to rank the median player", unit: "million entries", expected: RANKED_PLAYERS / 2 / 1e6, working: `Half of 20 million players are above: ${RANKED_PLAYERS / 2 / 1e6} million` },
      { id: "size", question: "One season: table plus both indexes, one copy", unit: "GB", expected: scoreTotal / 1e9, working: `table ${gb(scoreHeap)} + primary key ${gb(scorePk)} + ranking index ${gb(scoreRank)} = ${gb(scoreTotal)} GB, before dead rows from updates. It fits in memory on one node.` },
    ],
  },
];
