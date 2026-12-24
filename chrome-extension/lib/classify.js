// Classifies a website (URL + page title) into a category, and explains why.
// Pure module: no browser APIs. Order of evidence:
//   1. your own corrections  2. not-suitable signals  3. known sites and paths
//   4. mixed sites (YouTube, Reddit, search…) decided by the page title using the trained model
//   5. domain endings (.edu, .ac.uk, .gov)  6. the page title alone.

import { createModel } from './model.js';

/** Known sites. A key matches the host itself and any subdomain (www.coursera.org, ocw.mit.edu …). */
const SITES = {
  educational: [
    'coursera.org', 'udemy.com', 'edx.org', 'khanacademy.org', 'brilliant.org', 'duolingo.com', 'codecademy.com',
    'freecodecamp.org', 'w3schools.com', 'geeksforgeeks.org', 'leetcode.com', 'hackerrank.com', 'codewars.com',
    'exercism.org', 'theodinproject.com', 'datacamp.com', 'pluralsight.com', 'skillshare.com', 'udacity.com',
    'futurelearn.com', 'open.edu', 'ocw.mit.edu', 'cs50.harvard.edu', 'mit.edu', 'stanford.edu', 'harvard.edu',
    'ox.ac.uk', 'cam.ac.uk', 'quizlet.com', 'chegg.com', 'coursehero.com', 'sparknotes.com', 'cliffsnotes.com',
    'byjus.com', 'vedantu.com', 'unacademy.com', 'physicsandmathstutor.com', 'savemyexams.com', 'mathsisfun.com',
    'desmos.com', 'geogebra.org', 'wolframalpha.com', 'symbolab.com', 'mathway.com', 'ankiweb.net',
    'classroom.google.com', 'moodle.org', 'instructure.com', 'blackboard.com', 'schoology.com', 'edmodo.com',
    'kahoot.it', 'kahoot.com', 'quizizz.com', 'ted.com', 'britannica.com', 'wikipedia.org', 'wikibooks.org',
    'wikiversity.org', 'simple.wikipedia.org', 'developer.mozilla.org', 'docs.python.org', 'learn.microsoft.com',
    'kaggle.com', 'scratch.mit.edu', 'code.org', 'tutorialspoint.com', 'programiz.com', 'javatpoint.com',
    'realpython.com', 'cppreference.com', 'learncpp.com', 'dictionary.com', 'merriam-webster.com',
    'grammarly.com', 'memrise.com', 'busuu.com', 'babbel.com', 'openstax.org', 'ck12.org', 'study.com',
    'masterclass.com', 'linkedin.com/learning', 'nptel.ac.in', 'swayam.gov.in',
  ],
  research: [
    'scholar.google.com', 'arxiv.org', 'biorxiv.org', 'medrxiv.org', 'ssrn.com', 'pubmed.ncbi.nlm.nih.gov',
    'ncbi.nlm.nih.gov', 'nih.gov', 'jstor.org', 'researchgate.net', 'academia.edu', 'semanticscholar.org',
    'ieeexplore.ieee.org', 'ieee.org', 'dl.acm.org', 'acm.org', 'springer.com', 'link.springer.com',
    'sciencedirect.com', 'elsevier.com', 'nature.com', 'science.org', 'cell.com', 'thelancet.com', 'nejm.org',
    'bmj.com', 'plos.org', 'frontiersin.org', 'mdpi.com', 'wiley.com', 'onlinelibrary.wiley.com',
    'tandfonline.com', 'sagepub.com', 'oup.com', 'academic.oup.com', 'cambridge.org', 'jamanetwork.com',
    'doi.org', 'crossref.org', 'orcid.org', 'zotero.org', 'mendeley.com', 'overleaf.com', 'paperswithcode.com',
    'openreview.net', 'aclanthology.org', 'dblp.org', 'europepmc.org', 'core.ac.uk', 'base-search.net',
    'worldcat.org', 'archive.org', 'gutenberg.org', 'statista.com', 'ourworldindata.org', 'data.worldbank.org',
    'connectedpapers.com', 'elicit.com', 'consensus.app', 'scite.ai', 'proquest.com', 'ebsco.com',
    'webofscience.com', 'scopus.com', 'clinicaltrials.gov', 'who.int',
  ],
  work: [
    'mail.google.com', 'docs.google.com', 'drive.google.com', 'sheets.google.com', 'slides.google.com',
    'calendar.google.com', 'meet.google.com', 'keep.google.com', 'forms.google.com', 'outlook.live.com',
    'outlook.office.com', 'outlook.office365.com', 'office.com', 'microsoft365.com', 'sharepoint.com',
    'onedrive.live.com', 'teams.microsoft.com', 'teams.live.com', 'zoom.us', 'webex.com', 'slack.com',
    'notion.so', 'notion.site', 'trello.com', 'asana.com', 'monday.com', 'clickup.com', 'atlassian.net',
    'atlassian.com', 'jira.com', 'linear.app', 'basecamp.com', 'airtable.com', 'miro.com', 'figma.com',
    'canva.com', 'github.com', 'gitlab.com', 'bitbucket.org', 'stackoverflow.com', 'stackexchange.com',
    'superuser.com', 'serverfault.com', 'npmjs.com', 'pypi.org', 'vercel.com', 'netlify.com', 'heroku.com',
    'aws.amazon.com', 'console.aws.amazon.com', 'portal.azure.com', 'console.cloud.google.com',
    'cloud.google.com', 'firebase.google.com', 'digitalocean.com', 'cloudflare.com', 'docker.com',
    'hub.docker.com', 'colab.research.google.com', 'replit.com', 'codesandbox.io', 'codepen.io',
    'jsfiddle.net', 'chatgpt.com', 'chat.openai.com', 'claude.ai', 'gemini.google.com', 'perplexity.ai',
    'copilot.microsoft.com', 'dropbox.com', 'box.com', 'wetransfer.com', 'docusign.com', 'calendly.com',
    'hubspot.com', 'salesforce.com', 'zendesk.com', 'intercom.com', 'quickbooks.intuit.com', 'xero.com',
    'linkedin.com', 'indeed.com', 'glassdoor.com', 'upwork.com', 'fiverr.com', 'workday.com', 'zoho.com',
    'evernote.com', 'todoist.com', 'obsidian.md', 'grammarly.com/app', 'translate.google.com', 'deepl.com',
    'claude.com', 'anthropic.com', 'openai.com',
  ],
  news: [
    'bbc.com', 'bbc.co.uk', 'cnn.com', 'nytimes.com', 'theguardian.com', 'washingtonpost.com', 'reuters.com',
    'apnews.com', 'aljazeera.com', 'bloomberg.com', 'ft.com', 'wsj.com', 'economist.com', 'forbes.com',
    'cnbc.com', 'npr.org', 'nbcnews.com', 'abcnews.go.com', 'cbsnews.com', 'foxnews.com', 'usatoday.com',
    'time.com', 'theatlantic.com', 'newyorker.com', 'axios.com', 'politico.com', 'thehill.com', 'vox.com',
    'independent.co.uk', 'telegraph.co.uk', 'sky.com', 'news.sky.com', 'dw.com', 'france24.com',
    'news.google.com', 'news.yahoo.com', 'msn.com', 'hindustantimes.com', 'thehindu.com',
    'timesofindia.indiatimes.com', 'ndtv.com', 'dailymirror.lk', 'newsfirst.lk', 'adaderana.lk',
    'sundaytimes.lk', 'scmp.com', 'straitstimes.com', 'abc.net.au', 'theverge.com', 'techcrunch.com',
    'wired.com', 'arstechnica.com', 'engadget.com', 'theregister.com', 'weather.com', 'accuweather.com',
    'bbc.co.uk/weather', 'news.ycombinator.com',
  ],
  social: [
    'facebook.com', 'fb.com', 'instagram.com', 'x.com', 'twitter.com', 'threads.net', 'bsky.app',
    'mastodon.social', 'snapchat.com', 'pinterest.com', 'tumblr.com', 'reddit.com', 'quora.com',
    'discord.com', 'discord.gg', 'web.whatsapp.com', 'whatsapp.com', 'web.telegram.org', 'telegram.org',
    'messenger.com', 'wechat.com', 'vk.com', 'weibo.com', 'linktr.ee', 'bereal.com', 'clubhouse.com',
    'nextdoor.com',
  ],
  entertainment: [
    'youtube.com', 'youtu.be', 'music.youtube.com', 'netflix.com', 'primevideo.com', 'disneyplus.com',
    'hotstar.com', 'hulu.com', 'max.com', 'hbomax.com', 'peacocktv.com', 'paramountplus.com', 'tv.apple.com',
    'crunchyroll.com', 'funimation.com', 'tubitv.com', 'pluto.tv', 'twitch.tv', 'kick.com', 'tiktok.com',
    'vimeo.com', 'dailymotion.com', 'spotify.com', 'open.spotify.com', 'soundcloud.com', 'music.apple.com',
    'deezer.com', 'tidal.com', 'pandora.com', 'audible.com', 'steampowered.com', 'store.steampowered.com',
    'steamcommunity.com', 'epicgames.com', 'roblox.com', 'minecraft.net', 'ea.com', 'blizzard.com',
    'xbox.com', 'playstation.com', 'nintendo.com', 'riotgames.com', 'leagueoflegends.com', 'chess.com',
    'lichess.org', 'poki.com', 'crazygames.com', 'miniclip.com', 'coolmathgames.com', 'itch.io',
    'ign.com', 'gamespot.com', 'kotaku.com', 'polygon.com', 'imdb.com', 'rottentomatoes.com',
    'letterboxd.com', 'myanimelist.net', 'goodreads.com', 'webtoons.com', 'wattpad.com', '9gag.com',
    'imgur.com', 'giphy.com', 'buzzfeed.com', 'knowyourmeme.com', 'boredpanda.com', 'espn.com',
    'cricbuzz.com', 'espncricinfo.com', 'goal.com', 'nba.com', 'fifa.com', 'bleacherreport.com',
  ],
  shopping: [
    'amazon.com', 'amazon.co.uk', 'amazon.in', 'amazon.de', 'ebay.com', 'aliexpress.com', 'alibaba.com',
    'temu.com', 'shein.com', 'etsy.com', 'walmart.com', 'target.com', 'bestbuy.com', 'costco.com',
    'ikea.com', 'flipkart.com', 'myntra.com', 'daraz.lk', 'daraz.pk', 'kapruka.com', 'takas.lk',
    'ikman.lk', 'shopee.com', 'lazada.com', 'zalando.com', 'asos.com', 'hm.com', 'zara.com', 'nike.com',
    'adidas.com', 'apple.com/shop', 'store.google.com', 'newegg.com', 'wish.com', 'craigslist.org',
    'booking.com', 'airbnb.com', 'expedia.com', 'agoda.com', 'tripadvisor.com', 'ubereats.com',
    'doordash.com', 'pickme.lk', 'uber.com', 'groupon.com', 'rakuten.com', 'mercadolibre.com',
  ],
};

/** Sites that contain both study and fun content: the page title decides. */
const MIXED = {
  'youtube.com': 'entertainment', 'm.youtube.com': 'entertainment', 'youtu.be': 'entertainment',
  'vimeo.com': 'entertainment', 'dailymotion.com': 'entertainment', 'twitch.tv': 'entertainment',
  'reddit.com': 'social', 'quora.com': 'social', 'x.com': 'social', 'twitter.com': 'social',
  'medium.com': 'news', 'substack.com': 'news', 'tiktok.com': 'entertainment', 'pinterest.com': 'social',
  'spotify.com': 'entertainment', 'open.spotify.com': 'entertainment', 'facebook.com': 'social',
};

/** Specific paths that differ from their site, e.g. YouTube Shorts is always entertainment. */
const PATHS = [
  { host: 'youtube.com', path: '/shorts', category: 'entertainment', why: 'YouTube Shorts' },
  { host: 'youtube.com', path: '/feed/trending', category: 'entertainment', why: 'YouTube Trending' },
  { host: 'youtube.com', path: '/gaming', category: 'entertainment', why: 'YouTube Gaming' },
  { host: 'linkedin.com', path: '/learning', category: 'educational', why: 'LinkedIn Learning' },
  { host: 'reddit.com', path: '/r/learnprogramming', category: 'educational', why: 'a learning community on Reddit' },
  { host: 'reddit.com', path: '/r/askscience', category: 'educational', why: 'a science Q&A community on Reddit' },
  { host: 'reddit.com', path: '/r/math', category: 'educational', why: 'a maths community on Reddit' },
  { host: 'apple.com', path: '/shop', category: 'shopping', why: 'the Apple Store' },
  { host: 'bbc.co.uk', path: '/bitesize', category: 'educational', why: 'BBC Bitesize' },
  { host: 'google.com', path: '/maps', category: 'other', why: 'Google Maps' },
];

/** Search pages: the search words decide. */
const SEARCH = [
  { host: 'google.com', path: '/search', param: 'q' }, { host: 'bing.com', path: '/search', param: 'q' },
  { host: 'duckduckgo.com', path: '/', param: 'q' }, { host: 'search.yahoo.com', path: '/search', param: 'p' },
  { host: 'youtube.com', path: '/results', param: 'search_query' }, { host: 'ecosia.org', path: '/search', param: 'q' },
];

/* ---------- not suitable ---------- */
const NS_SITES = [
  'pornhub.com', 'xvideos.com', 'xnxx.com', 'xhamster.com', 'redtube.com', 'youporn.com', 'spankbang.com',
  'eporner.com', 'onlyfans.com', 'fansly.com', 'chaturbate.com', 'stripchat.com', 'bongacams.com',
  'livejasmin.com', 'camsoda.com', 'brazzers.com', 'rule34.xxx', 'nhentai.net', 'motherless.com',
  'bet365.com', '1xbet.com', 'betway.com', 'stake.com', 'draftkings.com', 'fanduel.com', 'bovada.lv',
  'pokerstars.com', '888casino.com', 'williamhill.com', 'paddypower.com', 'betfair.com', 'roobet.com',
  'thepiratebay.org', '1337x.to', 'yts.mx', 'fmovies.to', 'soap2day.to', '123movies.to', 'putlocker.vip',
  'kickasstorrents.to', 'rarbg.to', 'torrentgalaxy.to', 'limetorrents.lol', 'myflixer.to', 'gogoanime.gg',
];
/** Words that are a strong sign on their own when they appear inside a site name. */
const NS_HOST_WORDS = /(porn|xxx|hentai|xvideo|xnxx|xhamster|nsfw|onlyfans|camgirl|casino|sportsbook|betting|piratebay|1337x|123movie|fmovies|putlocker|soap2day|torrent)/;
const NS_TITLE_WORDS = /\b(porn|porno|xxx|nsfw|hentai|nude|nudes|onlyfans|18\+ only|sex videos?|casino|online slots?|sportsbook|sports betting|place your bets?|free spins|watch free movies online|torrent download)\b/;

/* ---------- title hints ---------- */
const RESEARCH_WORDS = /\b(journal|doi|abstract|proceedings|preprint|peer[- ]reviewed|et al\.?|citation|systematic review|meta-analysis|dataset|thesis|dissertation|conference paper|working paper|literature review)\b/;
const WORK_WORDS = /\b(dashboard|invoice|pull request|merge request|issue #?\d+|sprint|backlog|kanban|spreadsheet|meeting notes|inbox|crm|admin panel|console|deployment|jira|confluence|timesheet|payroll)\b/;
const EDU_WORDS = /\b(tutorial|lecture|course|lesson|chapter|how to|explained|crash course|documentation|docs|syllabus|homework|assignment|exam|quiz|revision|past paper|study|learn|learning|guide|introduction to|beginners?|walkthrough|physics|chemistry|biology|mathematics|maths?|calculus|algebra|statistics|programming|python|javascript|java|c\+\+|algorithm|data structures?|machine learning|history of|economics)\b/;
const FUN_WORDS = /\b(trailer|music video|official video|lyrics|full movie|episode|season \d+|gameplay|let'?s play|walkthrough gameplay|funny|memes?|prank|reaction|vlog|asmr|highlights|live stream|compilation|tiktok|shorts|anime|mukbang|unboxing)\b/;

const EDU_TLDS = /(\.edu|\.ac\.[a-z]{2}|\.edu\.[a-z]{2}|\.sch\.[a-z]{2}|\.k12\.[a-z]{2}\.us)$/;
const GOV_TLDS = /(\.gov|\.gov\.[a-z]{2}|\.mil|\.gc\.ca|\.gouv\.fr)$/;

function buildIndex() {
  const hosts = new Map();
  const paths = [];
  for (const [category, list] of Object.entries(SITES)) {
    for (const entry of list) {
      const slash = entry.indexOf('/');
      if (slash > 0) paths.push({ host: entry.slice(0, slash), path: entry.slice(slash), category, why: entry });
      else if (!hosts.has(entry)) hosts.set(entry, category);
    }
  }
  return { hosts, paths: [...PATHS, ...paths] };
}
const INDEX = buildIndex();
const NS_SET = new Set(NS_SITES);

/** Candidate keys for a host: "a.b.example.com" → ["a.b.example.com", "b.example.com", "example.com"]. */
function hostChain(host) {
  const parts = host.split('.');
  const out = [];
  for (let i = 0; i < parts.length - 1; i++) out.push(parts.slice(i).join('.'));
  return out;
}

function lookup(map, host) {
  for (const h of hostChain(host)) if (map.has(h)) return { key: h, value: map.get(h) };
  return null;
}

export function parseUrl(url) {
  try {
    const u = new URL(url);
    return { protocol: u.protocol, host: u.hostname.replace(/^www\./, '').toLowerCase(), path: u.pathname.toLowerCase(), params: u.searchParams, href: u.href };
  } catch {
    return null;
  }
}

/** The key used to remember a correction: the site, or for mixed sites the exact page. */
export function overrideKey(url) {
  const u = parseUrl(url);
  if (!u) return null;
  const mixed = hostChain(u.host).find((h) => MIXED[h]);
  if (!mixed) return u.host;
  const v = u.params.get('v');
  return `${u.host}${u.path}${v ? `?v=${v}` : ''}`;
}

const strip = (title) => String(title || '')
  .replace(/^\(\d+\+?\)\s*/, '') // "(3) YouTube" notification counts
  .replace(/\s*[-|–]\s*(youtube|vimeo|reddit|twitch|dailymotion|medium|quora|x|twitter)\s*$/i, '');

/**
 * @param {{url:string, title?:string}} page
 * @param {{overrides?: Record<string,string>, model?: object}} ctx
 * @returns {{category:string, confidence:'high'|'medium'|'low', reason:string, source:string, host:string}}
 */
export function classify(page, { overrides = {}, model = null } = {}) {
  const u = parseUrl(page.url);
  const title = String(page.title || '');
  const lower = title.toLowerCase();
  const res = (category, confidence, reason, source) => ({ category, confidence, reason, source, host: u ? u.host : '' });

  if (!u || !/^https?:$/.test(u.protocol)) {
    if (u && u.protocol === 'file:') return res('work', 'medium', 'A file on your computer', 'local');
    return res('other', 'high', 'A browser page', 'browser');
  }
  if (/^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])$/.test(u.host) || /\.local$/.test(u.host)) {
    return res('work', 'high', 'A site running on your own computer (development)', 'local');
  }

  // 1. Your corrections.
  const key = overrideKey(page.url);
  if (key && overrides[key]) return res(overrides[key], 'high', 'You set this page’s category', 'yours');
  const siteOverride = hostChain(u.host).find((h) => overrides[h]);
  if (siteOverride) return res(overrides[siteOverride], 'high', `You set ${siteOverride} as this category`, 'yours');

  // 2. Not suitable.
  const ns = hostChain(u.host).find((h) => NS_SET.has(h));
  if (ns) return res('not_suitable', 'high', `${ns} is a known adult, gambling or piracy site`, 'site');
  if (NS_HOST_WORDS.test(u.host)) return res('not_suitable', 'high', 'The site name points to adult, gambling or piracy content', 'site');
  if (NS_TITLE_WORDS.test(lower)) return res('not_suitable', 'medium', 'The page title points to adult, gambling or piracy content', 'title');

  // 3a. Search pages: judge the search words.
  for (const s of SEARCH) {
    if (hostChain(u.host).includes(s.host) && u.path.startsWith(s.path) && u.params.get(s.param)) {
      const q = u.params.get(s.param);
      const r = fromTitle(q, model, null);
      return res(r.category === 'other' ? 'other' : r.category, r.category === 'other' ? 'low' : 'medium',
        r.category === 'other' ? `A web search for “${q}”` : `A search for “${q}” (${r.why})`, 'search');
    }
  }

  // 3b. Known paths, then mixed sites, then known sites.
  const path = INDEX.paths.find((p) => hostChain(u.host).includes(p.host) && u.path.startsWith(p.path));
  if (path) return res(path.category, 'high', `This is ${path.why}`, 'site');

  const mixed = hostChain(u.host).find((h) => MIXED[h]);
  if (mixed) {
    const fallback = MIXED[mixed];
    const t = strip(title);
    const isHome = u.path === '/' || u.path === '' || /^(youtube|reddit|x|twitter|vimeo|twitch|tiktok|medium)$/i.test(t.trim());
    if (!isHome && t.trim()) {
      const r = fromTitle(t, model, fallback);
      if (r.category !== fallback) return res(r.category, r.confidence, `${niceHost(mixed)} page that ${r.why}`, 'title');
    }
    return res(fallback, isHome ? 'high' : 'medium', `${niceHost(mixed)}${isHome ? ' home page' : ' (nothing in the title suggests study or work)'}`, 'site');
  }

  const known = lookup(INDEX.hosts, u.host);
  if (known) return res(known.value, 'high', `${known.key} is a known ${label(known.value)} site`, 'site');

  // 4. Domain endings.
  if (EDU_TLDS.test(u.host)) return res('educational', 'high', 'A school or university website', 'domain');
  if (GOV_TLDS.test(u.host)) return res('news', 'medium', 'A government website', 'domain');

  // 5. The title alone.
  const r = fromTitle(title, model, null);
  if (r.category !== 'other') return res(r.category, r.confidence, `The page ${r.why}`, 'title');
  return res('other', 'low', 'An unfamiliar site with no clear signs', 'none');
}

const LABELS = { educational: 'educational', research: 'research', work: 'work', news: 'news', social: 'social media', entertainment: 'entertainment', shopping: 'shopping' };
const label = (c) => LABELS[c] || c;
const niceHost = (h) => ({ 'youtube.com': 'YouTube', 'm.youtube.com': 'YouTube', 'youtu.be': 'YouTube', 'reddit.com': 'Reddit', 'x.com': 'X', 'twitter.com': 'X (Twitter)', 'medium.com': 'Medium', 'quora.com': 'Quora', 'vimeo.com': 'Vimeo', 'twitch.tv': 'Twitch', 'tiktok.com': 'TikTok', 'spotify.com': 'Spotify', 'open.spotify.com': 'Spotify', 'facebook.com': 'Facebook', 'pinterest.com': 'Pinterest', 'dailymotion.com': 'Dailymotion', 'substack.com': 'Substack' }[h] || h);

/** Decide from text alone: research/work words, then the trained model, then keyword hints. */
function fromTitle(text, model, fallback) {
  const t = String(text || '');
  const lower = t.toLowerCase();
  if (!lower.trim()) return { category: fallback || 'other', confidence: 'low', why: 'has no title' };
  if (RESEARCH_WORDS.test(lower)) return { category: 'research', confidence: 'medium', why: 'looks like research (journal, paper or study wording)' };
  if (model) {
    const p = model.predict(t);
    if (p.label === 'educational' && p.confidence >= 0.55) {
      return { category: 'educational', confidence: p.confidence >= 0.75 ? 'high' : 'medium', why: `looks educational (${Math.round(p.confidence * 100)}% sure)` };
    }
    if (p.label === 'entertainment' && p.confidence >= 0.6) {
      return { category: 'entertainment', confidence: p.confidence >= 0.8 ? 'high' : 'medium', why: `looks like entertainment (${Math.round(p.confidence * 100)}% sure)` };
    }
  }
  if (EDU_WORDS.test(lower) && !FUN_WORDS.test(lower)) return { category: 'educational', confidence: 'medium', why: 'mentions study topics' };
  if (FUN_WORDS.test(lower)) return { category: 'entertainment', confidence: 'medium', why: 'mentions entertainment' };
  if (WORK_WORDS.test(lower)) return { category: 'work', confidence: 'medium', why: 'looks like a work tool' };
  return { category: fallback || 'other', confidence: 'low', why: 'has no clear signs' };
}

export { createModel };
