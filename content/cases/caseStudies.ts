/** "Design the data layer for X": four decisions with trade-offs, then capacity numbers from lib/dbms/capacity.ts. */
import { Column, indexBytes, perSecond, rowsPerPage, tableBytes } from "@/lib/dbms/capacity";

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
];
