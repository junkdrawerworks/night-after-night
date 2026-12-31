// My shows: the page for the shows someone marked with "I was there", and the button itself.
import { dateText } from './model.js';
import { esc, plural, songLink, showLink, showPlace } from './ui.js';
import { keyOf, mineStats, findShows, encodeShows, LATELY } from './mine.js';

const TICK = '<svg class="tick" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5 6.5 12 13 4.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

// The button on a show, on or off. The page's one click listener (js/app.js) looks for data-there.
export function thereButton(M, show, on) {
  return `<button type="button" class="chip there" data-there="${keyOf(M, show)}" aria-pressed="${on}">${TICK}I was there</button>`;
}

const rowText = (show, note) => `<a href="#/night/${show.date}"><span class="dd">${dateText(show.date)}</span>
  <span class="v">${esc(show.night?.place || show.place || 'Venue unknown')}<small>${esc(show.town)}${note ? `${show.town ? ' · ' : ''}${note}` : ''}</small></span></a>`;

const MOST = 60; // rows the search shows before it asks for more to go on
function foundRows(M, text, mine) {
  const found = findShows(M, text);
  if (!found.length) return `<p class="empty-note">No shows match. Try just the town, or just the year.</p>`;
  return `<ul class="mine-list">${found.slice(0, MOST).map(s => `<li>${rowText(s, s.band ? '' : 'outside the band’s tours')}${thereButton(M, s, mine.includes(s))}</li>`).join('')}</ul>
    ${found.length > MOST ? `<p class="muted small">The newest ${MOST} of ${found.length.toLocaleString('en-US')}. Add a year or a town to narrow it down.</p>` : ''}`;
}

const nth = n => `${n}${['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] || 'th'}`;
const bars = (rows, of) => `<ol class="bars">${rows.map(([s, n]) => `<li>${songLink(s)}<span class="b-n">${n}</span><span class="b-bar"><b style="width:${((n / of) * 100).toFixed(1)}%"></b></span></li>`).join('')}</ol>`;

// "the night before", "2 nights after": how far a near miss was from a show they were at.
function apart({ mine, show, off }) {
  const n = Math.abs(off), when = n === 0 ? 'the same day as' : n === 1 ? `the night ${off < 0 ? 'before' : 'after'}` : `${n} nights ${off < 0 ? 'before' : 'after'}`;
  const where = show.venue === mine.venue ? 'same place, ' : '';
  return `${where}${when} ${dateText(mine.date)}`;
}

function chasing(S, whose) {
  const c = S.chasing;
  if (!c) return '';
  const n = S.withSet.filter(s => s.band).length;
  const odds = n < 3 ? '' : c.odds < 0.5 ? ` The odds of missing it at ${n === 2 ? 'both' : `all ${n}`}: about 1 in ${Math.round(1 / c.odds).toLocaleString('en-US')}.` : '';
  return `<section class="chasing">
    <h3 class="section-title">Still chasing</h3>
    <h4>${songLink(c.song)}</h4>
    <p>The band’s ${c.rank === 1 ? 'most' : `${nth(c.rank)} most`} played song, at ${plural(c.song.playCount, 'show')}, and none of ${whose}.${odds}</p>
    ${c.near.length ? `<p class="so-close">So close:</p><ul class="near">${c.near.map(x => `<li>${showLink(x.show)} <span>${esc(showPlace(x.show))}</span><small>${apart(x)}</small></li>`).join('')}</ul>` : ''}
  </section>`;
}

// Every show marked, newest last, with how many songs were new that night. One taken off on this visit keeps its row,
// so a slip can be put right.
function showRows(M, S, mine, off = []) {
  return `<ul class="mine-list">${[...S.shows, ...off].sort((a, b) => a.i - b.i).map(s => {
    const n = s.sequence.length;
    const note = off.includes(s) ? 'taken off' : n ? `${plural(n, 'song')}${S.fresh.get(s) === s.played.length ? '' : `, ${S.fresh.get(s) || 'none'} new`}` : 'no setlist';
    return `<li>${rowText(s, note)}${thereButton(M, s, mine.includes(s))}</li>`;
  }).join('')}</ul>`;
}

const RARE = 6, WANT = 10, OFTEN = 8;
function numbers(M, S, mine, whose, off) {
  const n = S.withSet.length;
  const first = S.shows[0], last = S.shows.at(-1);
  const span = first.year === last.year ? `in ${first.year}` : `from ${first.year} to ${last.year}`;
  const moment = m => [m.first && 'the first time the band played it', m.away && `the first time in ${plural(m.away, 'show')}`,
    m.since && `${m.first || m.away ? 'and ' : ''}the last so far, ${plural(m.since, 'show')} ago`].filter(Boolean).join(', ');
  return `<p class="headline">${plural(S.shows.length, 'show')} at ${plural(S.places, 'place')} ${span}${n ? `, and <b>${plural(S.heard.size, 'different song')}</b>` : ''}.</p>
    <div class="mine-top">${chasing(S, whose)}
      <section class="mine-shows"><h3 class="section-title">The shows</h3>${showRows(M, S, mine, off)}</section></div>
    ${n ? `<div class="cols">
      ${S.most.length ? `<section><h3 class="section-title">Heard most</h3>${bars(S.most.slice(0, OFTEN).map(([s, at]) => [s, at.length]), n)}
        <p class="muted small">Out of ${plural(n, 'show')} with a setlist.${S.most.length > OFTEN ? ` ${plural(S.most.length, 'song')} came up more than once.` : ''}</p></section>` : ''}
      <section><h3 class="section-title">Not heard yet</h3>
        <ol class="tally">${S.missing.slice(0, WANT).map(x => `<li>${songLink(x.song)}<span>${plural(x.song.playCount, 'show')}</span><small>${x.lately ? `At ${x.lately} of the band’s last ${LATELY}` : `Not in the band’s last ${LATELY}`}</small></li>`).join('')}</ol></section>
      <section><h3 class="section-title">The rarest heard</h3>
        <ol class="tally">${S.rarest.slice(0, RARE).map(([s, at]) => `<li>${songLink(s)}<span>${s.playCount === 1 ? 'only once' : plural(s.playCount, 'show')}</span><small>${at.map(x => showLink(x)).join('; ')}</small></li>`).join('')}</ol>
        <p class="muted small">By how many shows the band has played it at.</p></section>
      ${S.moments.length ? `<section><h3 class="section-title">There when</h3>
        <ol class="tally">${S.moments.map(m => `<li>${songLink(m.song)}<small>${showLink(m.show)}: ${moment(m)}</small></li>`).join('')}</ol></section>` : ''}
      <section><h3 class="section-title">Album by album</h3>
        <ol class="bars albums">${S.albums.map(a => `<li><span>${esc(a.album.name)}</span><span class="b-n">${a.heard} of ${a.of}</span><span class="b-bar"><b style="width:${Math.min(100, (a.heard / a.of) * 100).toFixed(1)}%"></b></span></li>`).join('')}</ol></section>
    </div>` : ''}`;
}

const HINT = 'Try a place and a year: gorge 2012, spac, colorado july, 9/2/2012';

// The page. `mine` is the shows marked on this phone or computer; `linked`, the ones a link came with.
export function renderMine(view, M, { mine, linked, add, share, q = '' }) {
  if (linked) {
    const fresh = linked.filter(s => !mine.includes(s));
    view.innerHTML = `<article class="mine-page">
      <header class="page-head"><h2>${plural(linked.length, 'show')}</h2>
        <p class="page-lede">From a link to someone’s shows. ${fresh.length ? 'If they’re yours, add them here.' : 'They’re all in My shows already.'}</p></header>
      <div class="row mine-actions">${fresh.length ? `<button type="button" class="btn primary" id="add-linked">Add ${fresh.length === linked.length ? (fresh.length === 1 ? 'it' : 'them') : `the ${fresh.length} new`} to my shows</button>` : ''}<a class="btn" href="#/mine">My shows</a></div>
      ${numbers(M, mineStats(M, linked), mine, 'these')}
    </article>`;
    view.querySelector('#add-linked')?.addEventListener('click', () => add(fresh));
    return;
  }
  view.innerHTML = `<article class="mine-page">
    <header class="page-head"><h2>My shows</h2>
      <p class="page-lede">${mine.length ? 'Mark the rest as you remember them.' : 'Mark the shows you were at and see what you’ve heard, how often, and what you’re still chasing.'}</p></header>
    <div class="finder">
      <label class="section-title" for="mq">Find a show</label>
      <input type="search" id="mq" autocomplete="off" aria-describedby="mq-hint">
      <p class="muted small" id="mq-hint">${HINT}</p>
      <div id="found"></div>
    </div>
    <div id="mine-numbers"></div>
  </article>`;
  const mq = view.querySelector('#mq');
  mq.value = q;
  page = { mine, off: [], share };
  const draw = () => {
    const text = mq.value.trim();
    view.querySelector('#mq-hint').hidden = text.length > 1;
    view.querySelector('#found').innerHTML = text.length > 1 ? foundRows(M, text, page.mine) : '';
  };
  mq.addEventListener('input', draw);
  draw();
  drawNumbers(view, M);
}

// What the page is showing: the shows marked, and the ones taken off since it was opened.
let page = null;
function drawNumbers(view, M) {
  const box = view.querySelector('#mine-numbers'), { mine, off, share } = page;
  box.innerHTML = mine.length ? `${numbers(M, mineStats(M, mine), mine, 'yours', off)}
    <div class="row mine-actions"><button type="button" class="btn" id="share-mine">Copy a link to my shows</button>
      <span class="muted small">Your shows are kept in this browser. Open the link on another phone or computer to bring them there.</span></div>`
    : off.length ? `<section class="mine-shows"><h3 class="section-title">The shows</h3>${showRows(M, { shows: [], fresh: new Map() }, mine, off)}</section>` : '';
  box.querySelector('#share-mine')?.addEventListener('click', () => share(encodeShows(M, page.mine)));
}

// After a show is marked or taken off on this page: the numbers again, leaving the search and its rows where they are.
// False if the page isn't My shows.
export function redrawMine(view, M, mine) {
  if (!view.querySelector('#mine-numbers')) return false;
  page.off = [...page.off, ...page.mine].filter((s, i, all) => !mine.includes(s) && all.indexOf(s) === i);
  page.mine = mine;
  drawNumbers(view, M);
  return true;
}

// On a show's own page: the button, and which of theirs it was.
export function thereLine(M, show, mine) {
  const i = mine.indexOf(show);
  let text = '';
  if (i >= 0) {
    const S = mineStats(M, mine.slice(0, i + 1)), n = S.fresh.get(show);
    text = `${mine.length === 1 ? 'Your first show here' : `Your ${nth(i + 1)} of ${mine.length} shows`}${show.played.length && i ? `, with ${n ? plural(n, 'song') : 'nothing'} you hadn’t heard` : ''}. <a href="#/mine">My shows</a>`;
  }
  return `<div class="row there-line">${thereButton(M, show, i >= 0)}<span class="muted small">${text}</span></div>`;
}

// On a song's page, once some shows are marked: how many of them had it.
export function heardFact(song, mine) {
  const withSet = mine.filter(s => s.played.length);
  if (!withSet.length) return '';
  const at = withSet.filter(s => s.played.includes(song));
  const n = withSet.length;
  if (!at.length) return `<li class="yours">You haven’t heard it at ${n === 1 ? 'the one show you’ve marked' : `any of your ${n} shows`}.</li>`;
  const list = at.length > 8 ? `most recently ${at.slice(-8).map(s => showLink(s)).join('; ')}` : at.map(s => showLink(s)).join('; ');
  return `<li class="yours">You’ve heard it at ${n === 1 ? 'the show you’ve marked' : `${at.length === n ? (n === 2 ? 'both' : 'all') : at.length} of your ${n} shows`}: ${list}.</li>`;
}
