'use strict';

/* =========================================================
   Sizobelle: score keeper for Sizobelle, Leekha and 301
   Lowest score wins. A game ends when the limit is reached.

   Sizobelle is played 2 vs 2 as a match:
     game   = rounds until a team's combined score reaches 101
     partie = first team to win 2 games
     match  = as many parties as you play against one pair
   Finished matches can be published to results.json in the
   GitHub repo, where results.html shows them publicly.
   Our team is published only as "Sizobelle", never by name.
   ========================================================= */

const MODES = {
  sizobelle: {
    name: 'Sizobelle', short: 'SIZ', target: 101, canOpen: false, teams: true, match: true, doublet: true,
    desc: '2 vs 2 · Parties of best of 3 · Queen ♠ 13 · Ten ♦ 10 · Hearts 1 · Doublet 37',
  },
  leekha: {
    name: 'Leekha', short: 'LKH', target: 101, canOpen: false, teams: true, doublet: false,
    desc: '2 vs 2 · Queen ♠ 13 · Ten ♦ 10 · Hearts 1 · Not published',
  },
  '301': {
    name: '301', short: '301', target: 301, canOpen: true, doublet: true,
    desc: 'Open Queen 26 · Open Ten 20 · Doublet 37 / 47 / 50 / 74',
  },
};

// Explicit order: JS puts number-like keys such as '301' first in an object.
const MODE_ORDER = ['sizobelle', 'leekha', '301'];

const HEARTS = 13;
const GAMES_TO_WIN_PARTIE = 2;
const TEAM_NAME = 'Sizobelle';
const KEY = 'sizobelle.v1';

/* ---------- Scoring ---------- */

// Doublet = one player took the Queen, the Ten and all 13 hearts.
// They score the doublet value; everyone else scores 0.
function doubletValue(mode, qOpen, tOpen) {
  if (mode !== '301') return 37;
  if (qOpen && tOpen) return 74;
  if (qOpen) return 50;
  if (tOpen) return 47;
  return 37;
}

function doubletHolder(game, r) {
  if (!game.doublet) return null;
  if (r.queen == null || r.queen !== r.ten) return null;
  return r.hearts[r.queen] === HEARTS ? r.queen : null;
}

function scoreRound(game, r) {
  const open = MODES[game.mode].canOpen;
  const qOpen = open && r.qOpen;
  const tOpen = open && r.tOpen;
  const holder = doubletHolder(game, r);
  if (holder != null) {
    return [0, 1, 2, 3].map((i) => (i === holder ? doubletValue(game.mode, qOpen, tOpen) : 0));
  }
  const qv = qOpen ? 26 : 13;
  const tv = tOpen ? 20 : 10;
  return [0, 1, 2, 3].map((i) =>
    (r.hearts[i] || 0) + (r.queen === i ? qv : 0) + (r.ten === i ? tv : 0));
}

function totals(game) {
  const t = [0, 0, 0, 0];
  for (const r of game.rounds) scoreRound(game, r).forEach((s, i) => { t[i] += s; });
  return t;
}

// Teams: players 0+1 are us (Sizobelle), players 2+3 are the opponents.
function teamTotals(game) {
  const t = totals(game);
  return [t[0] + t[1], t[2] + t[3]];
}

function isOver(game) {
  if (game.teams) {
    const [a, b] = teamTotals(game);
    return (a >= game.target || b >= game.target) && a !== b;
  }
  return totals(game).some((t) => t >= game.target);
}

// 'us' | 'them' for a finished team game (lower total wins).
function teamWinner(game) {
  const [a, b] = teamTotals(game);
  return a < b ? 'us' : 'them';
}

function ranking(game) {
  const t = totals(game);
  return game.players
    .map((name, i) => ({ name, i, score: t[i] }))
    .sort((a, b) => a.score - b.score);
}

/* ---------- Match helpers ---------- */

function partieWins(p) {
  return {
    us: p.games.filter((g) => g.winner === 'us').length,
    them: p.games.filter((g) => g.winner === 'them').length,
  };
}

function partieWinner(p) {
  const w = partieWins(p);
  if (w.us >= GAMES_TO_WIN_PARTIE) return 'us';
  if (w.them >= GAMES_TO_WIN_PARTIE) return 'them';
  return null;
}

function matchScore(m) {
  const done = m.parties.filter((p) => p.winner);
  return {
    us: done.filter((p) => p.winner === 'us').length,
    them: done.filter((p) => p.winner === 'them').length,
  };
}

function matchResult(m) {
  const s = matchScore(m);
  return s.us > s.them ? 'win' : s.us < s.them ? 'loss' : 'draw';
}

function oppLabel(m) { return m.opp.join(' & '); }

// Display names of the two teams: Sizobelle vs opponents in a match, otherwise the partners' names.
function teamNames(g) {
  if (g.match && S.match) return [TEAM_NAME, oppLabel(S.match)];
  return [`${g.players[0]} & ${g.players[1]}`, `${g.players[2]} & ${g.players[3]}`];
}

function currentPartie(m) { return m.parties[m.parties.length - 1]; }

/* ---------- State ---------- */

function freshState() {
  return {
    game: null, past: [], lastNames: ['', '', '', ''],
    match: null, matches: [], lastOpp: ['', ''], lastTeams: ['', '', '', ''],
    settings: { us: ['', ''], owner: 'louaii', repo: 'Sizobelle', token: '' },
  };
}

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (!s || typeof s !== 'object') return freshState();
    const f = freshState();
    return { ...f, ...s, settings: { ...f.settings, ...(s.settings || {}) } };
  } catch {
    return freshState();
  }
}

let S = load();
function save() { localStorage.setItem(KEY, JSON.stringify(S)); }

let view = S.game ? 'game' : 'home';
let setup = null;   // { mode, names, opp, doublet }
let draft = null;   // round being entered
let sheet = null;   // 'round' | 'menu' | 'over' | null
let openMatch = null; // match id expanded in the log
let busy = false;   // publishing in progress

/* ---------- Helpers ---------- */

const $app = document.getElementById('app');
const $sheet = document.getElementById('sheet-root');

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function fmtDate(ts) {
  return new Date(ts).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

function toast(msg, ms = 1800) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), ms);
}

function buzz() { if (navigator.vibrate) navigator.vibrate(10); }

function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

/* ---------- GitHub publishing ---------- */

function b64encode(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return btoa(bin);
}

function b64decode(b64) {
  const bin = atob(b64.replace(/\s/g, ''));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

// What the public sees. No names from our team, only "Sizobelle".
function publicMatch(m) {
  const s = matchScore(m);
  return {
    id: m.id,
    date: new Date(m.date).toISOString().slice(0, 10),
    opponents: m.opp,
    score: s,
    result: matchResult(m),
    // Each partie as games won (e.g. 2–1). Individual game scores stay private.
    parties: m.parties.filter((p) => p.winner).map((p) => ({ ...partieWins(p), winner: p.winner })),
  };
}

function ghReady() {
  const st = S.settings;
  return st.owner.trim() && st.repo.trim() && st.token.trim();
}

function publicUrl() {
  const st = S.settings;
  return st.owner ? `https://${st.owner.trim()}.github.io/${st.repo.trim()}/results.html` : '';
}

async function gh(method, path, body) {
  const st = S.settings;
  const res = await fetch(`https://api.github.com/repos/${encodeURIComponent(st.owner.trim())}/${encodeURIComponent(st.repo.trim())}/${path}`, {
    method,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${st.token.trim()}`,
      'X-GitHub-Api-Version': '2022-11-28',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return res;
}

async function publish(matchesToSend) {
  if (!ghReady()) throw new Error('Set up GitHub in Settings first');
  const get = await gh('GET', 'contents/results.json');
  let data = { team: TEAM_NAME, matches: [] };
  let sha;
  if (get.ok) {
    const j = await get.json();
    sha = j.sha;
    try { data = JSON.parse(b64decode(j.content)); } catch { /* start fresh */ }
    if (!Array.isArray(data.matches)) data.matches = [];
  } else if (get.status !== 404) {
    throw new Error(get.status === 401 ? 'GitHub key is wrong or expired' : `GitHub error ${get.status}`);
  }
  for (const m of matchesToSend) {
    const pm = publicMatch(m);
    const i = data.matches.findIndex((x) => x.id === pm.id);
    if (i >= 0) data.matches[i] = pm; else data.matches.push(pm);
  }
  data.team = TEAM_NAME;
  data.updated = new Date().toISOString();
  data.matches.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const put = await gh('PUT', 'contents/results.json', {
    message: `Results: ${matchesToSend.map((m) => `Sizobelle ${matchScore(m).us}-${matchScore(m).them} ${oppLabel(m)}`).join(', ')}`,
    content: b64encode(JSON.stringify(data, null, 2) + '\n'),
    ...(sha ? { sha } : {}),
  });
  if (!put.ok) {
    if (put.status === 403 || put.status === 404) throw new Error('GitHub key can’t write to this repo');
    if (put.status === 409) throw new Error('Repo changed meanwhile, try again');
    throw new Error(`GitHub error ${put.status}`);
  }
  matchesToSend.forEach((m) => { m.published = true; });
  save();
}

async function publishPending() {
  const pending = S.matches.filter((m) => !m.published);
  if (!pending.length || busy) return;
  busy = true; render();
  try {
    await publish(pending);
    toast(`Published ${pending.length} match${pending.length > 1 ? 'es' : ''} ✓`);
  } catch (e) {
    toast(e.message || 'Could not publish', 2600);
  } finally {
    busy = false; render();
  }
}

/* ---------- Views ---------- */

function render() {
  if (view === 'home') renderHome();
  else if (view === 'setup') renderSetup();
  else if (view === 'log') renderLog();
  else if (view === 'settings') renderSettings();
  else renderGame();
  renderSheet();
}

function renderHome() {
  const g = S.game;
  let resume = '';
  if (g) {
    let line;
    if (g.match && S.match) {
      const ms = matchScore(S.match);
      const pw = partieWins(currentPartie(S.match));
      line = `vs ${esc(oppLabel(S.match))} · Parties ${ms.us}–${ms.them} · This partie ${pw.us}–${pw.them}`;
    } else {
      const t = totals(g);
      line = g.players.map((p, i) => `${esc(p)} ${t[i]}`).join(' · ');
    }
    resume = `
      <div class="section-title">In progress</div>
      <button class="mode-card resume" data-a="resume">
        <div class="badge">${MODES[g.mode].short}</div>
        <div class="info">
          <div class="name">${esc(MODES[g.mode].name)}${g.match ? ' match' : ` · Round ${g.rounds.length + 1}`}</div>
          <div class="desc">${line}</div>
        </div>
        <div class="chev">›</div>
      </button>`;
  }

  const modes = MODE_ORDER.map((id) => [id, MODES[id]]).map(([id, m]) => `
    <button class="mode-card" data-a="new" data-mode="${id}">
      <div class="badge">${m.short}</div>
      <div class="info">
        <div class="name">${m.name}</div>
        <div class="desc">${m.desc}<br>Game ends at ${m.target}</div>
      </div>
      <div class="chev">›</div>
    </button>`).join('');

  const rec = record();
  const pending = S.matches.filter((m) => !m.published).length;

  const past = S.past.length
    ? `<div class="past">${S.past.slice(0, 10).map((p) => `
        <div class="past-row">
          <div class="m">${esc(MODES[p.mode]?.name || p.mode)}</div>
          <div class="w">🏆 ${esc(p.winner)} · ${p.scores.join(' / ')}</div>
          <div class="d">${new Date(p.date).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</div>
        </div>`).join('')}</div>`
    : '<div class="past"><div class="empty">No finished Leekha or 301 games yet</div></div>';

  $app.innerHTML = `
    <div class="brand">
      <div class="suits">♠<span class="r">♥</span>♣<span class="r">♦</span></div>
      <h1>Sizobelle</h1>
      <p>Score keeper</p>
    </div>
    ${resume}
    <div class="section-title">Sizobelle log</div>
    <button class="mode-card" data-a="log">
      <div class="badge log-badge">📜</div>
      <div class="info">
        <div class="name">Matches ${rec.matchW}–${rec.matchL}${rec.matchD ? `–${rec.matchD}` : ''} · Parties ${rec.partW}–${rec.partL}</div>
        <div class="desc">${S.matches.length ? `${S.matches.length} match${S.matches.length > 1 ? 'es' : ''} played` : 'No matches yet'}${pending ? ` · ${pending} not published` : ''}</div>
      </div>
      <div class="chev">›</div>
    </button>
    <div class="section-title">New game</div>
    ${modes}
    <div class="section-title">Leekha &amp; 301 games</div>
    ${past}`;
}

function renderSetup() {
  const m = MODES[setup.mode];
  const rules = setup.mode === '301'
    ? `<b>Hearts</b> 1 each · <b>Queen ♠</b> 13, or 26 if opened · <b>Ten ♦</b> 10, or 20 if opened.<br>
       <b>Doublet</b> (one player takes the Queen, the Ten and all hearts): 37 · Ten opened 47 · Queen opened 50 · both opened 74. Everyone else scores 0.<br>
       Game ends at <b>301</b>. Lowest score wins.`
    : m.match
      ? `<b>Hearts</b> 1 each · <b>Queen ♠</b> 13 · <b>Ten ♦</b> 10 · <b>Doublet</b> 37, everyone else 0.<br>
         Partners' points add up. A game ends when a team reaches <b>101</b>; the lower team wins.<br>
         First team to win <b>2 games</b> wins the partie. Play as many parties as you like, then finish the match.`
      : `<b>Hearts</b> 1 each · <b>Queen ♠</b> 13 · <b>Ten ♦</b> 10.<br>
         2 vs 2: partners' points add up. The game ends when a team reaches <b>101</b>; the lower team wins.<br>
         Leekha games stay on this phone and are never published.`;

  const field = (id, val, ph, seat) => `
    <label class="field">
      <span class="seat">${seat}</span>
      <input id="${id}" value="${esc(val)}" placeholder="${ph}"
             maxlength="14" autocomplete="off" autocapitalize="words" enterkeyhint="next">
    </label>`;

  let players;
  if (m.match) {
    players = `<div class="section-title">${TEAM_NAME} (us, hidden in public log)</div>
       ${field('us0', setup.names[0], 'Me', '♠')}
       ${field('us1', setup.names[1], 'Partner', '♠')}
       <div class="section-title">Opponents (shown in public log)</div>
       ${field('opp0', setup.opp[0], 'Opponent 1', '♦')}
       ${field('opp1', setup.opp[1], 'Opponent 2', '♦')}`;
  } else if (m.teams) {
    players = `<div class="section-title">Team 1</div>
       ${field('name0', setup.names[0], 'Player 1', '♠')}
       ${field('name1', setup.names[1], 'Player 2', '♠')}
       <div class="section-title">Team 2</div>
       ${field('name2', setup.names[2], 'Player 3', '♦')}
       ${field('name3', setup.names[3], 'Player 4', '♦')}`;
  } else {
    players = `<div class="section-title">Players</div>
       ${[0, 1, 2, 3].map((i) => field(`name${i}`, setup.names[i], `Player ${i + 1}`, i + 1)).join('')}`;
  }

  const doubletToggle = m.doublet ? `
    <div class="toggle-row" data-a="toggle-doublet">
      <div>
        <div class="t">Doublet scoring</div>
        <div class="s">Taking every scoring card counts as a doublet</div>
      </div>
      <div class="switch ${setup.doublet ? 'on' : ''}"></div>
    </div>` : '';

  $app.innerHTML = `
    <div class="top">
      <button class="icon-btn" data-a="home" aria-label="Back">‹</button>
      <h1>New ${esc(m.name)} ${m.match ? 'match' : 'game'}</h1>
    </div>
    ${players}
    <div class="section-title">Rules</div>
    ${doubletToggle}
    <div class="rules">${rules}</div>
    <div class="dock"><div class="dock-inner">
      <button class="primary" data-a="start">Start ${m.match ? 'match' : 'game'}</button>
    </div></div>`;
}

function statusBar(g) {
  if (!g.match || !S.match) return '';
  const m = S.match;
  const ms = matchScore(m);
  const p = currentPartie(m);
  const pw = partieWins(p);
  return `
    <div class="status">
      <div><span class="lbl">Partie</span><b>${m.parties.length}</b></div>
      <div><span class="lbl">Game</span><b>${p.games.length + 1}</b></div>
      <div><span class="lbl">This partie</span><b>${pw.us}–${pw.them}</b></div>
      <div><span class="lbl">Parties</span><b>${ms.us}–${ms.them}</b></div>
    </div>`;
}

function renderGame() {
  const g = S.game;
  const m = MODES[g.mode];
  const t = totals(g);
  const anyScore = g.rounds.length > 0;
  let board;

  if (g.teams) {
    const tt = teamTotals(g);
    const lead = tt[0] === tt[1] ? -1 : tt[0] < tt[1] ? 0 : 1;
    const names = teamNames(g);
    board = `<div class="board teams">${[0, 1].map((k) => {
      const left = g.target - tt[k];
      const pct = Math.min(100, (tt[k] / g.target) * 100);
      const cls = ['p', 'team', k === 0 ? 'us' : 'them',
        anyScore && lead === k ? 'lead' : '',
        left <= 15 ? 'hot' : pct >= 60 ? 'warn' : ''].join(' ');
      return `
        <div class="${cls}">
          ${anyScore && lead === k ? '<div class="crown">👑</div>' : ''}
          <div class="nm">${esc(names[k])}</div>
          <div class="tot">${tt[k]}</div>
          <div class="left">${left > 0 ? `${left} left` : 'Reached 101'}</div>
          <div class="bar"><i style="width:${pct}%"></i></div>
          <div class="split">${esc(g.players[k * 2])} ${t[k * 2]} · ${esc(g.players[k * 2 + 1])} ${t[k * 2 + 1]}</div>
        </div>`;
    }).join('')}</div>`;
  } else {
    const min = Math.min(...t);
    board = `<div class="board">${g.players.map((name, i) => {
      const left = g.target - t[i];
      const pct = Math.min(100, (t[i] / g.target) * 100);
      const cls = ['p', anyScore && t[i] === min ? 'lead' : '',
        left <= 15 ? 'hot' : pct >= 60 ? 'warn' : ''].join(' ');
      return `
        <div class="${cls}">
          ${anyScore && t[i] === min ? '<div class="crown">👑</div>' : ''}
          <div class="nm">${esc(name)}</div>
          <div class="tot">${t[i]}</div>
          <div class="left">${left > 0 ? `${left} left` : 'Out!'}</div>
          <div class="bar"><i style="width:${pct}%"></i></div>
        </div>`;
    }).join('')}</div>`;
  }

  const rows = g.rounds.map((r, idx) => {
    const sc = scoreRound(g, r);
    const holder = doubletHolder(g, r);
    const opened = m.canOpen && (r.qOpen || r.tOpen);
    return `
      <button class="rr" data-a="edit" data-idx="${idx}">
        <span class="n">${idx + 1}${opened ? `<span class="tags">${(r.qOpen ? '●' : '') + (r.tOpen ? '●' : '')}</span>` : ''}</span>
        ${sc.map((s, i) => `<span class="${holder === i ? 'dbl' : s === 0 ? 'z' : ''} ${g.teams && i >= 2 ? 'them-col' : ''}">${holder === i ? `${s}★` : s}</span>`).join('')}
      </button>`;
  }).reverse().join('');

  $app.innerHTML = `
    <div class="top">
      <button class="icon-btn" data-a="home" aria-label="Home">⌂</button>
      <h1>${esc(m.name)} <span class="sub">· to ${g.target}${g.doublet ? '' : ' · no doublet'}</span></h1>
      <button class="icon-btn" data-a="menu" aria-label="Menu">⋯</button>
    </div>
    ${statusBar(g)}
    ${board}
    <div class="section-title">Rounds</div>
    ${g.rounds.length ? `
      <div class="rounds">
        <div class="rr head"><span>#</span>${g.players.map((p, i) => `<span class="${g.teams && i >= 2 ? 'them-col' : ''}">${esc(p)}</span>`).join('')}</div>
        ${rows}
      </div>
      <div class="hint">Tap a round to fix it · ★ = doublet${m.canOpen ? ' · ● = card opened' : ''}</div>`
      : '<div class="rounds"><div class="empty">No rounds yet. Tap the button below after the first hand.</div></div>'}
    <div class="dock"><div class="dock-inner">
      ${isOver(g)
        ? `<button class="primary" data-a="show-over">Game over · ${g.match ? 'continue' : 'see results'}</button>`
        : `<button class="primary" data-a="add">+ Add round ${g.rounds.length + 1}</button>`}
    </div></div>`;
}

/* ---------- Log & stats ---------- */

function record() {
  const r = { matchW: 0, matchL: 0, matchD: 0, partW: 0, partL: 0, gameW: 0, gameL: 0 };
  for (const m of S.matches) {
    const res = matchResult(m);
    if (res === 'win') r.matchW++; else if (res === 'loss') r.matchL++; else r.matchD++;
    const s = matchScore(m);
    r.partW += s.us; r.partL += s.them;
    for (const p of m.parties) for (const g of p.games) { if (g.winner === 'us') r.gameW++; else r.gameL++; }
  }
  return r;
}

function oppKey(names) { return [...names].map((n) => n.trim().toLowerCase()).sort().join('|'); }

// One group per opponent pair, most recently played first.
function byOpponent() {
  const map = new Map();
  for (const m of S.matches) {
    const key = oppKey(m.opp);
    if (!map.has(key)) map.set(key, { key, label: oppLabel(m), matches: [], w: 0, l: 0, d: 0, last: 0 });
    const o = map.get(key);
    o.matches.push(m);
    const res = matchResult(m);
    if (res === 'win') o.w++; else if (res === 'loss') o.l++; else o.d++;
    o.last = Math.max(o.last, m.date);
  }
  const list = [...map.values()].sort((a, b) => b.last - a.last);
  list.forEach((o) => o.matches.sort((a, b) => b.date - a.date));
  return list;
}

function flag(res, sm) {
  return `<span class="flag ${res} ${sm ? 'sm' : ''}">${res === 'win' ? 'W' : res === 'loss' ? 'L' : 'D'}</span>`;
}

let logTab = null; // selected opponent key in the log

function renderLog() {
  const rec = record();
  const opps = byOpponent();
  const pending = S.matches.filter((m) => !m.published).length;
  const url = publicUrl();
  const cur = opps.find((o) => o.key === logTab) || opps[0];
  if (cur) logTab = cur.key;

  const panel = cur ? `
    <div class="tabs">
      ${opps.map((o) => `
        <button class="tab ${o.key === cur.key ? 'sel' : ''}" data-a="log-tab" data-key="${esc(o.key)}">
          ${esc(o.label)}
          <small><span class="ok">${o.w}W</span> · <span class="bad-t">${o.l}L</span></small>
        </button>`).join('')}
    </div>
    <div class="panel-title">${esc(cur.label)}</div>
    ${cur.matches.map((m) => {
      const s = matchScore(m);
      const open = openMatch === m.id;
      return `
        <div class="m-card ${open ? 'open' : ''}">
          <button class="m-row" data-a="toggle-match" data-id="${m.id}">
            ${flag(matchResult(m))}
            <div class="m-main">
              <div class="m-opp">${esc(cur.label)}</div>
              <div class="m-sub">${fmtDate(m.date)}${m.published ? '' : ' · <span class="warn-t">not published</span>'}</div>
            </div>
            <div class="m-score">${s.us}–${s.them}</div>
            <div class="m-chev">›</div>
          </button>
          ${open ? `
            <div class="m-detail">
              ${m.parties.filter((p) => p.winner).map((p, k) => {
                const w = partieWins(p);
                return `
                  <div class="partie-line">
                    <span class="pn">Partie ${k + 1}</span>
                    <span class="ps">${w.us}–${w.them}</span>
                    ${flag(p.winner === 'us' ? 'win' : 'loss', true)}
                  </div>`;
              }).join('')}
              <div class="m-actions">
                <button class="secondary small danger-btn" data-a="del-match" data-id="${m.id}">Delete from phone</button>
              </div>
            </div>` : ''}
        </div>`;
    }).join('')}`
    : '<div class="past"><div class="empty">No Sizobelle matches yet</div></div>';

  $app.innerHTML = `
    <div class="top">
      <button class="icon-btn" data-a="home" aria-label="Back">‹</button>
      <h1>Sizobelle log</h1>
      <button class="icon-btn" data-a="settings" aria-label="Settings">⚙</button>
    </div>
    <div class="stats two">
      <div class="stat"><div class="sv">${rec.matchW}–${rec.matchL}${rec.matchD ? `–${rec.matchD}` : ''}</div><div class="sl">Matches won–lost</div></div>
      <div class="stat"><div class="sv">${rec.partW}–${rec.partL}</div><div class="sl">Parties won–lost</div></div>
    </div>
    ${pending || !ghReady() ? `
      <div class="publish-box">
        ${ghReady()
          ? `<button class="primary" data-a="publish" ${busy ? 'disabled' : ''}>${busy ? 'Publishing…' : `Publish ${pending} match${pending > 1 ? 'es' : ''}`}</button>`
          : '<button class="secondary" data-a="settings">Set up GitHub to publish results</button>'}
      </div>` : ''}
    ${url ? `<div class="hint">Public page: <a href="${esc(url)}" target="_blank" rel="noopener">${esc(url.replace('https://', ''))}</a></div>` : ''}
    ${panel}`;
}

function renderSettings() {
  const st = S.settings;
  $app.innerHTML = `
    <div class="top">
      <button class="icon-btn" data-a="log" aria-label="Back">‹</button>
      <h1>Settings</h1>
    </div>
    <div class="section-title">${TEAM_NAME} players (never published)</div>
    <label class="field"><span class="seat">♠</span><input id="set-us0" value="${esc(st.us[0])}" placeholder="Me" maxlength="14"></label>
    <label class="field"><span class="seat">♠</span><input id="set-us1" value="${esc(st.us[1])}" placeholder="Partner" maxlength="14"></label>
    <div class="section-title">GitHub publishing</div>
    <label class="field"><span class="seat">👤</span><input id="set-owner" value="${esc(st.owner)}" placeholder="GitHub username" autocapitalize="off" autocorrect="off" spellcheck="false"></label>
    <label class="field"><span class="seat">📁</span><input id="set-repo" value="${esc(st.repo)}" placeholder="Repo name" autocapitalize="off" autocorrect="off" spellcheck="false"></label>
    <label class="field"><span class="seat">🔑</span><input id="set-token" type="password" value="${esc(st.token)}" placeholder="GitHub key (fine-grained token)" autocapitalize="off" autocorrect="off" spellcheck="false"></label>
    <div class="rules">
      The key stays only on this phone. Make it on GitHub: <b>Settings → Developer settings → Fine-grained tokens</b>,
      choose <b>Only select repositories → ${esc(st.repo || 'Sizobelle')}</b>, and give <b>Contents: Read and write</b>.
      The public log only shows "${TEAM_NAME}", the opponents' names and the scores.
    </div>
    <div class="sheet-actions">
      <button class="primary" data-a="save-settings">Save</button>
      <button class="secondary" data-a="test-gh" ${busy ? 'disabled' : ''}>${busy ? 'Checking…' : 'Test connection'}</button>
    </div>`;
}

function readSettings() {
  const v = (id) => (document.getElementById(id)?.value ?? '').trim();
  if (!document.getElementById('set-owner')) return;
  S.settings = {
    us: [v('set-us0') || 'Me', v('set-us1') || 'Partner'],
    owner: v('set-owner'),
    repo: v('set-repo') || 'Sizobelle',
    token: v('set-token'),
  };
  save();
}

/* ---------- Sheets ---------- */

function renderSheet() {
  if (!sheet || view !== 'game' || !S.game) { $sheet.innerHTML = ''; $sheet.dataset.kind = ''; return; }
  let body = '';
  if (sheet === 'round') body = roundSheet();
  else if (sheet === 'menu') body = menuSheet();
  else if (sheet === 'over') body = S.game.match ? teamOverSheet() : S.game.teams ? teamGameOverSheet() : overSheet();
  // Same sheet already open: swap only its contents so it doesn't slide in again.
  const inner = $sheet.querySelector('.sheet-inner');
  if (inner && $sheet.dataset.kind === sheet) {
    inner.innerHTML = `<div class="grab"></div>${body}`;
    return;
  }
  $sheet.dataset.kind = sheet;
  $sheet.innerHTML = `
    <div class="backdrop" data-a="${sheet === 'over' ? '' : 'close'}"></div>
    <div class="sheet"><div class="sheet-inner"><div class="grab"></div>${body}</div></div>`;
}

function draftProblems() {
  const p = [];
  if (draft.queen == null) p.push('who took the Queen ♠');
  if (draft.ten == null) p.push('who took the Ten ♦');
  const h = draft.hearts.reduce((a, b) => a + b, 0);
  if (h !== HEARTS) p.push(`${HEARTS - h} heart${HEARTS - h === 1 ? '' : 's'} not given`);
  return p;
}

function roundSheet() {
  const g = S.game;
  const m = MODES[g.mode];
  const editing = draft.idx != null;
  const heartsLeft = HEARTS - draft.hearts.reduce((a, b) => a + b, 0);
  const problems = draftProblems();
  const valid = problems.length === 0;
  const preview = scoreRound(g, draft);
  const holder = valid ? doubletHolder(g, draft) : null;
  const qv = m.canOpen && draft.qOpen ? 26 : 13;
  const tv = m.canOpen && draft.tOpen ? 20 : 10;
  const themCls = (i) => (g.teams && i >= 2 ? 'them-chip' : '');

  const chips = (field) => `
    <div class="chips">${g.players.map((p, i) => `
      <button class="chip ${themCls(i)} ${draft[field] === i ? 'sel' : ''}" data-a="pick" data-f="${field}" data-i="${i}">${esc(p)}</button>`).join('')}
    </div>`;

  const opens = m.canOpen ? `
    <div class="blk">
      <div class="blk-h"><span>Opened cards</span><span class="meta">optional</span></div>
      <div class="opens">
        <button class="open-btn ${draft.qOpen ? 'sel' : ''}" data-a="open" data-f="qOpen">
          Queen <span>♠</span> opened<small>13 → 26</small></button>
        <button class="open-btn ${draft.tOpen ? 'sel' : ''}" data-a="open" data-f="tOpen">
          Ten <span class="red">♦</span> opened<small>10 → 20</small></button>
      </div>
    </div>` : '';

  const hearts = g.players.map((p, i) => `
    <div class="hrow">
      <div class="who ${themCls(i)}">${esc(p)}</div>
      <button class="step" data-a="h-" data-i="${i}" ${draft.hearts[i] === 0 ? 'disabled' : ''}>−</button>
      <div class="hcount">${draft.hearts[i]}</div>
      <button class="step" data-a="h+" data-i="${i}" ${heartsLeft === 0 ? 'disabled' : ''}>+</button>
      <button class="rest" data-a="h-rest" data-i="${i}" ${heartsLeft === 0 ? 'disabled' : ''}>+${heartsLeft || ''} rest</button>
    </div>`).join('');

  const teamPreview = g.teams && valid ? `
    <div class="team-preview">
      <span>${esc(teamNames(g)[0])} <b>+${preview[0] + preview[1]}</b></span>
      <span>${esc(teamNames(g)[1])} <b>+${preview[2] + preview[3]}</b></span>
    </div>` : '';

  return `
    <h2>${editing ? `Fix round ${draft.idx + 1}` : `Round ${g.rounds.length + 1}`}</h2>
    <div class="sub">Pick who took each card and how many hearts each player took.</div>
    ${opens}
    <div class="blk">
      <div class="blk-h"><span><span class="card-ic">♠</span>Queen of Spades</span><span class="meta">${qv} pts</span></div>
      ${chips('queen')}
    </div>
    <div class="blk">
      <div class="blk-h"><span><span class="card-ic red">♦</span>Ten of Diamonds</span><span class="meta">${tv} pts</span></div>
      ${chips('ten')}
    </div>
    <div class="blk">
      <div class="blk-h"><span><span class="card-ic red">♥</span>Hearts</span>
        <span class="meta ${heartsLeft === 0 ? 'good' : 'bad'}">${heartsLeft === 0 ? 'All 13 given ✓' : `${heartsLeft} left`}</span></div>
      ${hearts}
    </div>
    <div class="blk">
      <div class="blk-h"><span>This round</span></div>
      <div class="preview">${g.players.map((p, i) => `
        <div class="pv"><div class="pn">${esc(p)}</div><div class="ps">${valid ? preview[i] : '–'}</div></div>`).join('')}
      </div>
      ${teamPreview}
      ${holder != null ? `<div class="doublet-banner">★ DOUBLET · ${esc(g.players[holder])} +${preview[holder]} ★</div>` : ''}
      ${valid ? '' : `<div class="err">Still needed: ${problems.join(', ')}</div>`}
    </div>
    <div class="sheet-actions">
      <button class="primary" data-a="save-round" ${valid ? '' : 'disabled'}>${editing ? 'Save changes' : 'Add round'}</button>
      <div class="row2">
        <button class="secondary" data-a="close">Cancel</button>
        ${editing
          ? '<button class="secondary danger-btn" data-a="del-round">Delete round</button>'
          : '<button class="secondary" data-a="clear-round">Clear</button>'}
      </div>
    </div>`;
}

function menuSheet() {
  const g = S.game;
  if (g.match) {
    const ms = matchScore(S.match);
    return `
      <h2>Match options</h2>
      <div class="sub">vs ${esc(oppLabel(S.match))} · Parties ${ms.us}–${ms.them}</div>
      <div class="menu-list">
        <button class="secondary" data-a="undo" ${g.rounds.length ? '' : 'disabled'}>Undo last round</button>
        <button class="secondary" data-a="restart-game" ${g.rounds.length ? '' : 'disabled'}>Restart this game from zero</button>
        <button class="primary" data-a="finish-match">Finish match &amp; save to log</button>
        <button class="secondary danger-btn" data-a="discard-match">Discard whole match</button>
        <button class="secondary" data-a="close">Close</button>
      </div>
      <div class="hint">Finishing keeps only parties that are already decided.</div>`;
  }
  return `
    <h2>Game options</h2>
    <div class="menu-list">
      <button class="secondary" data-a="undo" ${g.rounds.length ? '' : 'disabled'}>Undo last round</button>
      <button class="secondary" data-a="rematch">Restart with same players</button>
      <button class="secondary danger-btn" data-a="abandon">End game without saving</button>
      <button class="secondary" data-a="close">Close</button>
    </div>`;
}

function overSheet() {
  const g = S.game;
  const rank = ranking(g);
  const best = rank[0].score;
  const winners = rank.filter((r) => r.score === best).map((r) => r.name);
  return `
    <div class="winner">
      <div class="trophy">🏆</div>
      <div class="wn">${esc(winners.join(' & '))}</div>
      <div class="ws">${winners.length > 1 ? 'tie for the win' : 'wins'} with ${best} · ${MODES[g.mode].name} · ${g.rounds.length} rounds</div>
    </div>
    <div class="rank">
      ${rank.map((r, k) => `
        <div class="rank-row ${r.score === best ? 'first' : ''} ${r.score >= g.target ? 'bust' : ''}">
          <div class="pos">${k + 1}</div>
          <div class="rn">${esc(r.name)}</div>
          <div class="rs">${r.score}</div>
        </div>`).join('')}
    </div>
    <div class="sheet-actions">
      <button class="primary" data-a="rematch">Play again</button>
      <div class="row2">
        <button class="secondary" data-a="undo">Undo last round</button>
        <button class="secondary" data-a="finish-home">Home</button>
      </div>
    </div>`;
}

// Leekha: a single 2 vs 2 game, lower team wins.
function teamGameOverSheet() {
  const g = S.game;
  const tt = teamTotals(g);
  const names = teamNames(g);
  const w = tt[0] < tt[1] ? 0 : 1;
  return `
    <div class="winner">
      <div class="trophy">🏆</div>
      <div class="wn">${esc(names[w])}</div>
      <div class="ws">win · ${MODES[g.mode].name} · ${g.rounds.length} rounds</div>
    </div>
    <div class="rank">
      ${[w, 1 - w].map((k, pos) => `
        <div class="rank-row ${pos === 0 ? 'first' : 'bust'}">
          <div class="pos">${pos + 1}</div>
          <div class="rn">${esc(names[k])}</div>
          <div class="rs">${tt[k]}</div>
        </div>`).join('')}
    </div>
    <div class="sheet-actions">
      <button class="primary" data-a="rematch">Play again</button>
      <div class="row2">
        <button class="secondary" data-a="undo">Undo last round</button>
        <button class="secondary" data-a="finish-home">Home</button>
      </div>
    </div>`;
}

// Shows what this game means for the partie and match, before it is recorded.
function teamOverSheet() {
  const g = S.game;
  const m = S.match;
  const winner = teamWinner(g);
  const tt = teamTotals(g);
  const p = currentPartie(m);
  const after = { games: [...p.games, { winner }] };
  const pw = partieWins(after);
  const pWinner = partieWinner(after);
  const ms = matchScore(m);
  if (pWinner === 'us') ms.us++; else if (pWinner === 'them') ms.them++;
  const wName = winner === 'us' ? TEAM_NAME : oppLabel(m);

  return `
    <div class="winner">
      <div class="trophy">${winner === 'us' ? '🏆' : '😬'}</div>
      <div class="wn">${esc(wName)}</div>
      <div class="ws">win game ${p.games.length + 1} · ${tt[0]} – ${tt[1]}</div>
    </div>
    <div class="score-line">
      <div><span class="lbl">Partie ${m.parties.length}</span><b>${pw.us}–${pw.them}</b></div>
      <div><span class="lbl">Parties</span><b>${ms.us}–${ms.them}</b></div>
    </div>
    ${pWinner ? `<div class="partie-banner ${pWinner}">${esc(pWinner === 'us' ? TEAM_NAME : oppLabel(m))} win partie ${m.parties.length}!</div>` : ''}
    <div class="sheet-actions">
      <button class="primary" data-a="next-game">${pWinner ? 'Next partie' : `Next game (game ${p.games.length + 2})`}</button>
      <button class="secondary" data-a="finish-match">Finish match &amp; save to log</button>
      <button class="secondary" data-a="undo">Undo last round</button>
    </div>`;
}

/* ---------- Actions ---------- */

function startSetup(mode) {
  const m = MODES[mode];
  if (m.match) {
    setup = { mode, names: [...S.settings.us], opp: [...S.lastOpp], doublet: true };
  } else {
    const last = m.teams ? S.lastTeams : S.lastNames;
    setup = { mode, names: [...(last || ['', '', '', ''])], doublet: m.doublet };
  }
  view = 'setup';
}

function readNames() {
  if (!setup) return;
  if (MODES[setup.mode].match) {
    for (let i = 0; i < 2; i++) {
      const u = document.getElementById(`us${i}`); if (u) setup.names[i] = u.value;
      const o = document.getElementById(`opp${i}`); if (o) setup.opp[i] = o.value;
    }
    return;
  }
  for (let i = 0; i < 4; i++) {
    const el = document.getElementById(`name${i}`);
    if (el) setup.names[i] = el.value;
  }
}

function newGame(mode, players, doublet) {
  S.game = {
    mode, players, doublet,
    teams: !!MODES[mode].teams,
    match: !!MODES[mode].match,
    target: MODES[mode].target,
    rounds: [],
    created: Date.now(),
  };
  save();
}

function archiveGame() {
  const g = S.game;
  if (!g || g.match || !g.rounds.length || !isOver(g)) return;
  if (g.teams) {
    const tt = teamTotals(g);
    const names = teamNames(g);
    S.past.unshift({ mode: g.mode, date: Date.now(), winner: names[tt[0] < tt[1] ? 0 : 1], scores: tt, players: g.players });
    S.past = S.past.slice(0, 50);
    return;
  }
  const rank = ranking(g);
  const best = rank[0].score;
  S.past.unshift({
    mode: g.mode,
    date: Date.now(),
    winner: rank.filter((r) => r.score === best).map((r) => r.name).join(' & '),
    scores: totals(g),
    players: g.players,
  });
  S.past = S.past.slice(0, 50);
}

// Saves the finished team game into the current partie; opens a new partie if decided.
function recordTeamGame() {
  const g = S.game;
  if (!g || !g.match || !isOver(g)) return;
  const tt = teamTotals(g);
  const p = currentPartie(S.match);
  p.games.push({ us: tt[0], them: tt[1], winner: teamWinner(g), rounds: g.rounds });
  p.winner = partieWinner(p);
}

function nextTeamGame() {
  const p = currentPartie(S.match);
  if (p.winner) S.match.parties.push({ games: [], winner: null });
  newGame('sizobelle', S.game.players, S.game.doublet);
}

function finishMatch() {
  const m = S.match;
  if (S.game && S.game.match && isOver(S.game)) recordTeamGame();
  // Keep only decided parties.
  m.parties = m.parties.filter((p) => p.winner);
  m.finished = Date.now();
  m.published = false;
  if (m.parties.length) S.matches.unshift(m);
  S.match = null;
  S.game = null;
  save();
  return m.parties.length > 0;
}

function openRound(idx) {
  if (idx == null) {
    draft = { idx: null, hearts: [0, 0, 0, 0], queen: null, ten: null, qOpen: false, tOpen: false };
  } else {
    const r = S.game.rounds[idx];
    draft = { idx, hearts: [...r.hearts], queen: r.queen, ten: r.ten, qOpen: !!r.qOpen, tOpen: !!r.tOpen };
  }
  sheet = 'round';
}

function saveRound() {
  if (draftProblems().length) return;
  const g = S.game;
  const r = {
    hearts: [...draft.hearts], queen: draft.queen, ten: draft.ten,
    qOpen: MODES[g.mode].canOpen && draft.qOpen,
    tOpen: MODES[g.mode].canOpen && draft.tOpen,
  };
  if (draft.idx == null) g.rounds.push(r);
  else g.rounds[draft.idx] = r;
  save();
  const holder = doubletHolder(g, r);
  draft = null;
  sheet = isOver(g) ? 'over' : null;
  if (holder != null) toast(`★ Doublet for ${g.players[holder]}!`);
  buzz();
}

const actions = {
  resume() { view = 'game'; },
  new(el) {
    const mode = el.dataset.mode;
    const matchBusy = S.match && (S.game?.rounds.length || S.match.parties.some((p) => p.games.length));
    const gameBusy = S.game && !S.game.match && S.game.rounds.length && !isOver(S.game);
    if (matchBusy || gameBusy) {
      const what = matchBusy ? `the match vs ${oppLabel(S.match)}` : 'the current game';
      if (!confirm(`Starting this replaces ${what}. Continue? (To keep it, go back and resume it, or finish the match from its ⋯ menu.)`)) return;
    }
    startSetup(mode);
  },
  home() {
    if (view === 'setup') readNames();
    if (view === 'settings') readSettings();
    view = 'home'; sheet = null;
  },
  log() { if (view === 'settings') readSettings(); view = 'log'; },
  settings() { view = 'settings'; },
  'save-settings'() { readSettings(); toast('Saved'); view = 'log'; },
  async 'test-gh'() {
    readSettings();
    if (!ghReady()) { toast('Fill in username, repo and key', 2400); return; }
    busy = true; render();
    try {
      const res = await gh('GET', '');
      if (res.ok) {
        const j = await res.json();
        toast(j.permissions && j.permissions.push === false ? 'Connected, but the key can’t write' : 'Connected ✓', 2400);
      } else {
        toast(res.status === 401 ? 'Key is wrong or expired' : res.status === 404 ? 'Repo not found (or key can’t see it)' : `GitHub error ${res.status}`, 2600);
      }
    } catch {
      toast('No connection', 2400);
    } finally {
      busy = false; render();
    }
  },
  publish() { publishPending(); },
  'log-tab'(el) { logTab = el.dataset.key; openMatch = null; },
  'toggle-match'(el) { openMatch = openMatch === el.dataset.id ? null : el.dataset.id; },
  'del-match'(el) {
    if (!confirm('Delete this match from the phone? (Already-published results stay on the public page.)')) return;
    S.matches = S.matches.filter((m) => m.id !== el.dataset.id);
    save();
  },
  'toggle-doublet'() { readNames(); setup.doublet = !setup.doublet; },
  start() {
    readNames();
    if (MODES[setup.mode].match) {
      const us = setup.names.map((n, i) => n.trim() || (i ? 'Partner' : 'Me'));
      const opp = setup.opp.map((n, i) => n.trim() || `Opponent ${i + 1}`);
      S.settings.us = us;
      S.lastOpp = opp;
      S.match = {
        id: uid(), date: Date.now(), us, opp, doublet: setup.doublet,
        parties: [{ games: [], winner: null }], published: false,
      };
      newGame('sizobelle', [...us, ...opp], setup.doublet);
    } else {
      const players = setup.names.map((n, i) => n.trim() || `Player ${i + 1}`);
      if (MODES[setup.mode].teams) S.lastTeams = setup.names.map((n) => n.trim());
      else S.lastNames = setup.names.map((n) => n.trim());
      archiveGame();
      S.match = null; // only one thing is played at a time
      newGame(setup.mode, players, setup.doublet);
    }
    save();
    view = 'game';
  },
  add() { openRound(null); },
  edit(el) { openRound(Number(el.dataset.idx)); },
  menu() { sheet = 'menu'; },
  'show-over'() { sheet = 'over'; },
  close() { sheet = null; draft = null; },
  pick(el) {
    const f = el.dataset.f; const i = Number(el.dataset.i);
    draft[f] = draft[f] === i ? null : i;
    buzz();
  },
  open(el) { const f = el.dataset.f; draft[f] = !draft[f]; buzz(); },
  'h+'(el) {
    const i = Number(el.dataset.i);
    if (draft.hearts.reduce((a, b) => a + b, 0) < HEARTS) draft.hearts[i]++;
  },
  'h-'(el) { const i = Number(el.dataset.i); if (draft.hearts[i] > 0) draft.hearts[i]--; },
  'h-rest'(el) {
    const i = Number(el.dataset.i);
    draft.hearts[i] += HEARTS - draft.hearts.reduce((a, b) => a + b, 0);
    buzz();
  },
  'clear-round'() { openRound(null); },
  'save-round'() { saveRound(); },
  'del-round'() {
    if (!confirm(`Delete round ${draft.idx + 1}?`)) return;
    S.game.rounds.splice(draft.idx, 1);
    save(); draft = null; sheet = null;
  },
  undo() {
    if (!S.game.rounds.length) return;
    S.game.rounds.pop();
    save(); sheet = null;
    toast('Last round removed');
  },
  'restart-game'() {
    if (!confirm('Restart this game from zero? Earlier games in the partie are kept.')) return;
    S.game.rounds = []; save(); sheet = null;
  },
  'next-game'() {
    recordTeamGame();
    const p = currentPartie(S.match);
    const decided = p.winner;
    nextTeamGame();
    save();
    sheet = null;
    if (decided) toast(`Partie ${S.match.parties.length} starts`);
  },
  'finish-match'() {
    const ms = matchScore(S.match);
    const extra = S.game && isOver(S.game) ? ' (including this game)' : '';
    if (!confirm(`Finish the match vs ${oppLabel(S.match)}${extra}? Unfinished parties are dropped.`)) return;
    const kept = finishMatch();
    sheet = null;
    view = 'log';
    if (!kept) { toast('No finished parties, nothing saved', 2400); return; }
    openMatch = S.matches[0].id;
    logTab = oppKey(S.matches[0].opp);
    if (ghReady()) publishPending();
    else toast(`Saved to log · Parties ${ms.us}–${ms.them}`);
  },
  'discard-match'() {
    if (!confirm('Discard this whole match? Nothing will be saved.')) return;
    S.match = null; S.game = null; save();
    sheet = null; view = 'home';
  },
  rematch() {
    const g = S.game;
    if (!isOver(g) && g.rounds.length && !confirm('Restart this game from zero?')) return;
    archiveGame();
    newGame(g.mode, g.players, g.doublet);
    sheet = null;
  },
  abandon() {
    if (!confirm('End this game? Its scores will not be saved.')) return;
    S.game = null; save();
    sheet = null; view = 'home';
  },
  'finish-home'() {
    archiveGame();
    S.game = null; save();
    sheet = null; view = 'home';
  },
};

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-a]');
  if (!el || el.disabled) return;
  const fn = actions[el.dataset.a];
  if (!fn) return;
  const out = fn(el);
  render();
  if (out && typeof out.then === 'function') out.then(render);
});

// Enter in a name field jumps to the next field.
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || e.target.tagName !== 'INPUT') return;
  const inputs = [...document.querySelectorAll('#app input')];
  const next = inputs[inputs.indexOf(e.target) + 1];
  if (next) next.focus(); else e.target.blur();
});

/* ---------- Boot ---------- */

render();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
if (navigator.storage && navigator.storage.persist) {
  navigator.storage.persist().catch(() => {});
}
