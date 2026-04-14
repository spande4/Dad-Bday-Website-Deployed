// ─── Date Setup ─────────────────────────────────────────────────────────────
(function setDate() {
  const now  = new Date();
  const opts = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
  document.getElementById('header-date').textContent =
    now.toLocaleDateString('en-US', opts).toUpperCase();
  document.getElementById('footer-date').textContent = now.getFullYear();
})();

// ─── ESPN API Config ─────────────────────────────────────────────────────────
// Based on https://github.com/pseudo-r/Public-ESPN-API
// Site v2 — scores, teams, schedules (no auth required)
const ESPN_V2   = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba';

// season=2026 = 2025-26 NBA season; seasontype 2=regular 3=postseason
const teamScheduleURL = (teamId, seasontype) =>
  `${ESPN_V2}/teams/${teamId}/schedule?season=2026&seasontype=${seasontype}`;

// ─── Verified 2025-26 Regular Season Averages (source: Basketball Reference) ─
// Regular season is complete — these are the final numbers.
const CURRY_STATS = [
  { label: 'PTS Per Game',  value: '26.6' },
  { label: 'REB Per Game',  value: '3.6'  },
  { label: 'AST Per Game',  value: '4.7'  },
  // { label: 'FG%',  value: '46.8' },
  // { label: '3P%',  value: '39.3' },
  // { label: 'FT%',  value: '92.3' },
];
const JOKIC_STATS = [
  { label: 'PTS Per Game',  value: '27.7' },
  { label: 'REB Per Game',  value: '12.9' },
  { label: 'AST Per Game',  value: '10.7' },
  // { label: 'FG%',  value: '56.9' },
  // { label: '3P%',  value: '38.0' },
  // { label: 'FT%',  value: '83.1' },
];

const WARRIORS_ID = '9';
const NUGGETS_ID  = '7';

async function fetchJSONWithProxy(url) {
  for (const proxy of PROXIES) {
    try {
      const res = await fetch(proxy.url(url), {
        signal: AbortSignal.timeout(9000)
      });
      if (!res.ok) continue;

      const text = await proxy.parse(res);

      // some proxies return string, others return JSON string
      const data = typeof text === 'string' ? JSON.parse(text) : text;

      if (data) return data;
    } catch {
      // try next proxy
    }
  }
  throw new Error(`All proxies failed for ${url}`);
}

// ─── News Feed Config ────────────────────────────────────────────────────────
// CORS proxies tried in order; first success wins.
// corsproxy.io → raw text. allorigins.win → JSON wrapper { contents }.
const PROXIES = [
  // allorigins.win first — tolerates localhost; returns JSON wrapper { contents }
  // { url: u => `https://api.allorigins.win/get?url=${encodeURIComponent(u)}`, parse: r => r.json().then(d => d.contents) },
  // corsproxy.io second — works on deployed HTTPS origins, blocks localhost
  { url: u => `https://corsproxy.io/?${encodeURIComponent(u)}`,            parse: r => r.text() },
];

const FEEDS = {
  tech: [
    // Ars Technica — extremely reliable, covers big tech + science companies
    { url: 'https://feeds.arstechnica.com/arstechnica/index',     label: 'Ars Technica' },
    // Hacker News — catches anything breaking in the tech world
    { url: 'https://hnrss.org/frontpage',                         label: 'Hacker News'  },
    // TechCrunch as bonus if it loads
    { url: 'https://techcrunch.com/feed/',                        label: 'TechCrunch'   },
  ],
  india: [
    // India-specific political / national feeds
    { url: 'https://indianexpress.com/section/political-pulse/feed/', label: 'Indian Express' },
    { url: 'https://www.thehindu.com/news/national/feeder/default.rss', label: 'The Hindu'   },
    { url: 'https://www.hindustantimes.com/feeds/rss/india-news/rssfeed.xml', label: 'Hindustan Times' },
  ],
};

// ─── Generic Helpers ──────────────────────────────────────────────────────────
function stripHtml(s = '') {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]*>/g, '')
    .replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>')
    .replace(/&nbsp;/g,' ').replace(/&#\d+;/g,'').trim();
}
function truncate(s, max = 130) {
  const c = stripHtml(s);
  return c.length > max ? c.slice(0, max).trimEnd() + '…' : c;
}
function skeletonHTML() {
  return `<div class="skeleton-loader">
    <div class="skeleton skeleton-title"></div><div class="skeleton skeleton-body"></div>
    <div class="skeleton skeleton-tag"></div><div class="skeleton skeleton-title"></div>
    <div class="skeleton skeleton-body"></div><div class="skeleton skeleton-tag"></div>
    <div class="skeleton skeleton-title"></div><div class="skeleton skeleton-body"></div>
    <div class="skeleton skeleton-tag"></div></div>`;
}
function showError(id, msg = 'Unable to load content right now.') {
  document.getElementById(id).innerHTML = `<div class="error-msg">${msg}</div>`;
}

// ─── RSS / News ───────────────────────────────────────────────────────────────
function parseRSS(xmlText) {
  const xml = new DOMParser().parseFromString(xmlText, 'text/xml');
  if (xml.querySelector('parsererror')) throw new Error('XML parse error');

  // RSS 2.0 — <item>
  const items = xml.querySelectorAll('item');
  if (items.length > 0) {
    return Array.from(items).map(el => ({
      title:       el.querySelector('title')?.textContent || '',
      description: el.querySelector('description')?.textContent || '',
      // <link> in RSS is often a text node sibling, not an element
      link:        el.querySelector('link')?.textContent?.trim() ||
                   el.querySelector('link')?.nextSibling?.textContent?.trim() || '#',
      pubDate:     el.querySelector('pubDate')?.textContent || '',
    }));
  }

  // Atom — <entry>
  const entries = xml.querySelectorAll('entry');
  return Array.from(entries).map(el => ({
    title:       el.querySelector('title')?.textContent || '',
    description: el.querySelector('summary')?.textContent ||
                 el.querySelector('content')?.textContent || '',
    link:        el.querySelector('link[rel="alternate"]')?.getAttribute('href') ||
                 el.querySelector('link')?.getAttribute('href') || '#',
    pubDate:     el.querySelector('published')?.textContent ||
                 el.querySelector('updated')?.textContent || '',
  }));
}

async function fetchFeedXML(feedUrl) {
  for (const proxy of PROXIES) {
    try {
      const res = await fetch(proxy.url(feedUrl), { signal: AbortSignal.timeout(9000) });
      if (!res.ok) continue;
      const text = await proxy.parse(res);
      // Quick sanity check — must look like XML
      if (text && (text.includes('<item') || text.includes('<entry'))) return text;
    } catch { /* try next proxy */ }
  }
  throw new Error(`All proxies failed for ${feedUrl}`);
}

async function fetchFeed(feedUrl, label, count = 5) {
  const xml = await fetchFeedXML(feedUrl);
  return parseRSS(xml).slice(0, count).map(i => ({ ...i, _label: label }));
}

function articleHTML(item) {
  const title   = stripHtml(item.title);
  const summary = truncate(item.description || '', 130);
  const link    = (item.link || '').startsWith('http') ? item.link : '#';
  return `<div class="article">
    <h3 class="article-title"><a href="${link}" target="_blank" rel="noopener">${title}</a></h3>
    ${summary ? `<p class="article-summary">${summary}</p>` : ''}
    <span class="source-tag">${item._label}</span>
  </div>`;
}

async function loadNewsFeed(feedConfigs, containerId) {
  const container = document.getElementById(containerId);
  try {
    const results  = await Promise.allSettled(feedConfigs.map(f => fetchFeed(f.url, f.label, 5)));
    const allItems = results.flatMap(r => r.status === 'fulfilled' ? r.value : []);
    if (allItems.length === 0) throw new Error('All feeds failed');
    allItems.sort((a, b) => new Date(b.pubDate) - new Date(a.pubDate));
    container.innerHTML = allItems.slice(0, 7).map(articleHTML).join('');
  } catch (err) {
    console.warn(containerId, err);
    showError(containerId, 'Unable to load articles — check your connection and try refreshing.');
  }
}

function loadTechNews()  {
  document.getElementById('tech-articles').innerHTML  = skeletonHTML();
  return loadNewsFeed(FEEDS.tech,  'tech-articles');
}
function loadIndiaNews() {
  document.getElementById('india-articles').innerHTML = skeletonHTML();
  return loadNewsFeed(FEEDS.india, 'india-articles');
}

// ─── ESPN: Event Extraction ──────────────────────────────────────────────────
// ESPN schedule can return events at the top level OR nested under seasonTypes[].
// This helper handles both, as documented in Public-ESPN-API.
function extractEvents(data) {
  if (!data) return [];

  // Most common: top-level events array
  if (Array.isArray(data.events) && data.events.length > 0) return data.events;

  // Fallback: nested under seasonTypes (e.g. when ?seasontype= is not specified)
  if (Array.isArray(data.seasonTypes)) {
    const flat = data.seasonTypes.flatMap(st => st.events || []);
    if (flat.length > 0) return flat;
  }

  return [];
}

// Fetch regular season + postseason events for a team and merge them.
async function fetchTeamEvents(teamId) {
  const [regRes, postRes] = await Promise.allSettled([
    fetch(teamScheduleURL(teamId, 2)).then(r => r.json()), // regular season
    fetch(teamScheduleURL(teamId, 3)).then(r => r.json()), // postseason
  ]);
  const reg  = regRes.status  === 'fulfilled' ? extractEvents(regRes.value)  : [];
  const post = postRes.status === 'fulfilled' ? extractEvents(postRes.value) : [];
  return [...reg, ...post];
}


// ─── ESPN: Game Card HTML ─────────────────────────────────────────────────────
// ESPN returns score as either a plain string "110" OR an object { value: 110, displayValue: "110" }.
function getScore(competitor) {
  const s = competitor?.score;
  if (s == null) return null;
  if (typeof s === 'string' || typeof s === 'number') return String(s);
  if (typeof s === 'object') return s.displayValue ?? String(s.value ?? '');
  return null;
}

function isCompleted(ev) {
  return ev.status?.type?.completed === true ||
         ev.competitions?.[0]?.status?.type?.completed === true ||
         ev.status?.type?.state === 'post';
}
function isUpcoming(ev) {
  return ev.status?.type?.state === 'pre' ||
         ev.competitions?.[0]?.status?.type?.state === 'pre';
}

function gameCardHTML(ev, label) {
  const comp = ev.competitions?.[0];
  if (!comp) return '';

  const home = comp.competitors?.find(c => c.homeAway === 'home') || comp.competitors?.[0];
  const away = comp.competitors?.find(c => c.homeAway === 'away') || comp.competitors?.[1];
  if (!home || !away) return '';

  const done      = isCompleted(ev);
  const live      = ev.status?.type?.state === 'in';
  const homeScoreStr = getScore(home);
  const awayScoreStr = getScore(away);
  const homeScore = parseInt(homeScoreStr || 0);
  const awayScore = parseInt(awayScoreStr || 0);
  const homeWon   = done && homeScore > awayScore;
  const awayWon   = done && awayScore > homeScore;

  const dateStr = ev.date
    ? new Date(ev.date).toLocaleDateString('en-US', { weekday:'short', month:'short', day:'numeric' })
    : '';
  const statusText = done  ? 'Final'
    : live ? '● LIVE'
    : (comp.status?.type?.shortDetail || ev.status?.type?.shortDetail || dateStr);

  // Is this a playoff game? seasonType 3 = postseason
  const isPlayoff = ev.seasonType?.type === 3 || ev.season?.type === 3 ||
                    comp.status?.type?.description?.includes('Series') ||
                    (ev.name || '').toLowerCase().includes('playoff');

  return `
    ${label ? `<div class="game-section-label">${label}${isPlayoff ? ' <span class="playoff-tag">Playoffs</span>' : ''}</div>` : ''}
    <div class="game-card">
      <div class="game-meta">${dateStr}</div>
      <div class="game-matchup">
        <div class="game-team">
          <span class="team-abbr">${away.team?.abbreviation || 'AWY'}</span>
          <span class="team-score ${done ? (awayWon ? 'winner' : 'loser') : ''}">
            ${done || live ? (awayScoreStr ?? '—') : '—'}
          </span>
        </div>
        <span class="game-vs">${done ? 'vs' : '@'}</span>
        <div class="game-team">
          <span class="team-abbr">${home.team?.abbreviation || 'HME'}</span>
          <span class="team-score ${done ? (homeWon ? 'winner' : 'loser') : ''}">
            ${done || live ? (homeScoreStr ?? '—') : '—'}
          </span>
        </div>
      </div>
      <div class="game-status ${live ? 'live' : ''}">${statusText}</div>
    </div>`;
}

// stats: [{ label: 'PTS', value: '26.6' }, ...]
function playerSpotlightHTML(name, season, stats) {
  const items = stats.map(s =>
    `<div class="stat-item">
       <span class="stat-value">${s.value}</span>
       <span class="stat-label">${s.label}</span>
     </div>`
  ).join('');
  return `<div class="player-spotlight">
    <div class="player-name">${name} <span class="player-season">${season} Avg</span></div>
    <div class="stat-row">${items}</div>
  </div>`;
}

// ─── Warriors + Curry ─────────────────────────────────────────────────────────
async function loadWarriors() {
  const container = document.getElementById('warriors-content');
  container.innerHTML = skeletonHTML();
  try {
    const [eventsRes] = await Promise.allSettled([
      fetchTeamEvents(WARRIORS_ID),
    ]);

    let html = '';

    if (eventsRes.status === 'fulfilled') {
      const events = eventsRes.value;

      const lastGame = events
        .filter(isCompleted)
        .sort((a, b) => new Date(b.date) - new Date(a.date))[0];

      const nextGame = events
        .filter(isUpcoming)
        .sort((a, b) => new Date(a.date) - new Date(b.date))[0];

      if (lastGame) html += gameCardHTML(lastGame, 'Last Game');

      if (nextGame) {
        html += gameCardHTML(nextGame, 'Next Game');
      } else if (lastGame) {
        html += `<div class="status-note">Regular season complete — did not advance to playoffs</div>`;
      }
    }

    html += playerSpotlightHTML('Stephen Curry', '2025–26', CURRY_STATS);

    container.innerHTML = html || `<div class="error-msg">No Warriors data available.</div>`;
  } catch (err) {
    console.warn('Warriors', err);
    showError('warriors-content', 'Warriors data unavailable right now.');
  }
}

// ─── Nuggets + Jokic ─────────────────────────────────────────────────────────
async function loadNuggets() {
  const container = document.getElementById('nuggets-content');
  container.innerHTML = skeletonHTML();
  try {
    const [eventsRes] = await Promise.allSettled([
      fetchTeamEvents(NUGGETS_ID),
    ]);

    let html = '';

    if (eventsRes.status === 'fulfilled') {
      const events = eventsRes.value;

      const lastGame = events
        .filter(isCompleted)
        .sort((a, b) => new Date(b.date) - new Date(a.date))[0];

      const nextGame = events
        .filter(isUpcoming)
        .sort((a, b) => new Date(a.date) - new Date(b.date))[0];

      if (lastGame) html += gameCardHTML(lastGame, 'Last Game');
      if (nextGame) html += gameCardHTML(nextGame, 'Next Game');
    }

    html += playerSpotlightHTML('Nikola Jokić', '2025–26', JOKIC_STATS);

    container.innerHTML = html || `<div class="error-msg">No Nuggets data available.</div>`;
  } catch (err) {
    console.warn('Nuggets', err);
    showError('nuggets-content', 'Nuggets data unavailable right now.');
  }
}

// ─── Cricket ─────────────────────────────────────────────────────────────────
async function loadCricket() {
  const container = document.getElementById('cricket-content');
  container.innerHTML = skeletonHTML();

  try {
    // simple working fallback: ESPNcricinfo RSS via proxy
    const url = 'https://www.espncricinfo.com/rss/content/story/feeds/0.xml';

    const res = await fetch(
      `https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`
    );

    if (!res.ok) throw new Error('RSS failed');

    const xmlText = await res.text();
    const xml = new DOMParser().parseFromString(xmlText, 'text/xml');

    const items = [...xml.querySelectorAll('item')].slice(0, 5);

    container.innerHTML = items.map(item => {
      const title = item.querySelector('title')?.textContent || '';
      const link  = item.querySelector('link')?.textContent || '#';

      return `
        <div class="cricket-match">
          <div class="cricket-teams">
            <a href="${link}" target="_blank" rel="noopener">${title}</a>
          </div>
          <div class="cricket-status">ESPNcricinfo update</div>
        </div>
      `;
    }).join('');

  } catch (e) {
    console.warn(e);
    container.innerHTML = `
      <div class="cricket-match">
        <div class="cricket-teams">Cricket feed unavailable</div>
      </div>`;
  }
}


// ─── Init ─────────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  loadTechNews();
  loadIndiaNews();
  loadWarriors();
  loadNuggets();
  loadCricket();
});
