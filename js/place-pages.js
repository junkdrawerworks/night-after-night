// Places: every venue the band has played, on a map of the states, and a page for each one.
import { dateText } from './model.js';
import { esc, plural, songLink, showLink, showRow, nightsNav, joinWords, OUTSIDE } from './ui.js';
import { places, regions, neverPlayed, regionName, placeStats, standouts, findPlaces } from './places.js';
import { STATE, plain } from './find.js';

export const placeLink = (p, text) => `<a href="#/place/${p.slug}">${esc(text || p.name)}</a>`;
export const placeOf = (M, show) => places(M).byVenue.get(show.venue);
const span = shows => (shows[0].year === shows.at(-1).year ? `in ${shows[0].year}` : `from ${shows[0].year} to ${shows.at(-1).year}`);
const shortSpan = shows => (shows[0].year === shows.at(-1).year ? shows[0].year : `${shows[0].year}–${shows.at(-1).year}`);

// The other names worth showing: not the same one with "Theater" for "Theatre" or a sponsor in front.
function aliases(p) {
  const bare = n => plain(n.replace(/\(.*?\)/g, '')).replace(/theatre/g, 'theater').replace(/^the /, '');
  const kept = [p.name];
  for (const n of p.names) if (!kept.some(k => bare(k).includes(bare(n)) || bare(n).includes(bare(k)))) kept.push(n);
  return kept.slice(1);
}

// ---------------------------------------------------------------------------------------------------------------
// The map: a square for each state, about where it is, darker the more the band has played there.

const GRID = ['AK.........ME', '.........VTNH', 'WAIDMTNDMNILWIMINYRIMA', 'ORNVWYSDIAINOHPANJCT.', 'CAUTCONEMOKYWVVAMDDE.', '.AZNMKSARTNNCSCDC..', '...OKLAMSALGA...', 'HI..TX....FL..'];
// The rows above, read as [state, column, row]: two letters for a state, a dot for a gap.
const TILES = GRID.flatMap((line, row) => {
  const out = [];
  for (let i = 0, col = 0; i < line.length; col++) {
    if (line[i] === '.') { i++; continue; }
    out.push([line.slice(i, i + 2), col + 1, row + 1]);
    i += 2;
  }
  return out;
});
const STEPS = [1, 6, 21, 51, 101];
const step = n => STEPS.filter(s => n >= s).length;

function map(M) {
  const by = new Map(regions(M).map(r => [r.region, r]));
  const abroad = regions(M).filter(r => !r.state);
  return `<figure class="us">
    <div class="us-map">${TILES.map(([s, col, row]) => {
      const n = by.get(s)?.shows || 0;
      return `<a href="#/places/${s}" class="lv${step(n)}" style="grid-area:${row}/${col}" aria-label="${STATE.get(s)}: ${n ? plural(n, 'show') : 'never'}"><b>${s}</b><small>${n || '–'}</small></a>`;
    }).join('')}</div>
    <figcaption class="legend"><span><i class="lv0"></i>Never</span>${STEPS.map((a, i) => `<span><i class="lv${i + 1}"></i>${STEPS[i + 1] ? `${a}–${STEPS[i + 1] - 1}` : `${a} or more`}</span>`).join('')}</figcaption>
    <p class="abroad"><b>Abroad:</b> ${abroad.map(r => `<a href="#/places/${encodeURIComponent(r.region)}">${esc(r.name)} <small>${r.shows}</small></a>`).join(' ')}</p>
  </figure>`;
}

// ---------------------------------------------------------------------------------------------------------------
// The list

const ORDER = {
  most: ['Most shows', (a, b) => b.shows.length - a.shows.length || a.name.localeCompare(b.name)],
  last: ['Played most recently', (a, b) => b.shows.at(-1).i - a.shows.at(-1).i],
  ago: ['Longest since', (a, b) => a.shows.at(-1).i - b.shows.at(-1).i],
  az: ['A to Z', (a, b) => a.name.localeCompare(b.name, 'en', { numeric: true })],
};
const FIRST = 12;
const listRow = p => `<li><a href="#/place/${p.slug}"><span class="v">${esc(p.name)}<small>${esc(p.town || 'Town not listed')}</small></span>
  <span class="n"><b>${plural(p.shows.length, 'show')}</b><small>${shortSpan(p.shows)}</small></span></a></li>`;

let listState = { q: '', order: 'most', all: false }; // kept, so Back comes back to the same list
export function renderPlaces(view, M, region) {
  if (region) { renderRegion(view, M, region); return; }
  const { played } = places(M), S = standouts(M);
  const towns = new Set(M.bandShows.map(s => s.town).filter(t => t.includes(', '))).size;
  view.innerHTML = `<article class="places-page">
    ${nightsNav('places')}
    <header class="page-head"><h2>Places</h2>
      <p class="headline">The band has played ${plural(played.length, 'place')} in ${plural(towns, 'town')}, and ${S.once.toLocaleString('en-US')} of them only once.</p></header>
    <div class="list-tools">
      <input type="search" id="pq" placeholder="Find a venue, town or state" aria-label="Find a venue, town or state" autocomplete="off">
      <select id="porder" aria-label="Order">${Object.entries(ORDER).map(([k, [t]]) => `<option value="${k}">${t}</option>`).join('')}</select>
    </div>
    <div class="places-top"><div id="pmap">${map(M)}</div><div id="plist"></div></div>
    <div id="pstand">${stand(M, S)}</div>
  </article>`;
  const pq = view.querySelector('#pq'), order = view.querySelector('#porder');
  pq.value = listState.q; order.value = listState.order;
  const draw = () => {
    listState = { ...listState, q: pq.value, order: order.value };
    const { all } = listState;
    const looking = !!pq.value.trim();
    view.querySelector('#pmap').hidden = view.querySelector('#pstand').hidden = looking;
    view.querySelector('.places-top').classList.toggle('whole', looking || all);
    const found = [...findPlaces(M, pq.value)].sort(ORDER[order.value][1]);
    const rows = all || looking ? found : found.slice(0, FIRST);
    view.querySelector('#plist').innerHTML = rows.length ? `<ul class="place-list">${rows.map(listRow).join('')}</ul>
      ${rows.length < found.length ? `<button type="button" class="btn" id="pall">Show all ${found.length}</button>` : ''}` : '<p class="empty-note">No places match.</p>';
    view.querySelector('#pall')?.addEventListener('click', () => { listState.all = true; draw(); });
  };
  pq.addEventListener('input', draw);
  order.addEventListener('change', draw);
  draw();
}

function stand(M, S) {
  const { touring } = places(M), off = [];
  for (let y = touring[0]; y < touring.at(-1); y++) if (!touring.includes(y)) off.push(y);
  const rows = (list, right, small = p => esc(p.town)) => `<ol class="tally">${list.map(x => `<li>${placeLink(x.place)}<span>${right(x)}</span><small>${small(x.place, x)}</small></li>`).join('')}</ol>`;
  return `<h3 class="stand-title">What stands out</h3><div class="cols">
    <section><h3 class="section-title">Years in a row</h3>${rows(S.rows.slice(0, 5), x => plural(x.row.years, 'year'), (p, x) => (x.row.current ? 'and counting' : `to ${x.row.to}`))}
      <p class="muted small">Counting the years the band toured${off.length ? `, so not ${joinWords(off)}` : ''}.</p></section>
    <section><h3 class="section-title">Where the rarities come out</h3>${rows(S.rare, x => `${x.a.rare.here.toFixed(1)} a night`, (p, x) => `${x.a.rare.usual.toFixed(1)} at an average show those years`)}
      <p class="muted small">Rare songs are ones played at fewer than one in ten of that year’s shows. These are the only places where the difference is more than chance. Playing several nights there with hardly a repeat is part of it.</p></section>
    <section><h3 class="section-title">The longest nights</h3>${rows(S.long, x => `${x.a.songs.here.toFixed(1)} songs`, (p, x) => `${x.a.songs.usual.toFixed(1)} at an average show those years`)}
      <p class="muted small">Only where the difference is more than chance.</p></section>
    <section><h3 class="section-title">Where songs were first played</h3>${rows(S.firsts.slice(0, 6), x => plural(x.n, 'song'))}</section>
    <section><h3 class="section-title">A long time coming</h3>
      <ol class="tally">${S.waits.slice(0, 6).map(w => `<li><b>${esc(w.from.town)}</b><span>${Math.floor(w.years)} years</span><small>${showLink(w.from)} to ${showLink(w.to)}</small></li>`).join('')}</ol>
      <p class="muted small">The longest the band stayed away from a town before coming back.</p></section>
  </div>`;
}

function renderRegion(view, M, region) {
  let code = region;
  try { code = decodeURIComponent(region); } catch { /* as it came */ }
  const here = places(M).played.filter(p => p.region === code);
  const without = places(M).all.filter(p => p.region === code).flatMap(p => p.others).sort((a, b) => a.i - b.i);
  const top = `<a class="back" href="#/places">← Places</a>`;
  if (!here.length && !STATE.has(code)) { view.innerHTML = `<p class="empty-note">The band hasn’t played there, or there’s no such place here. <a href="#/places">All the places</a></p>`; return; }
  const shows = here.flatMap(p => p.shows).sort((a, b) => a.i - b.i);
  view.innerHTML = `<article class="places-page">${top}
    <header class="page-head"><h2>${esc(regionName(code))}</h2>
      <p class="headline">${shows.length ? `${plural(shows.length, 'show')} at ${plural(here.length, 'place')}, ${span(shows)}. The latest: ${showLink(shows.at(-1))}.` : `The band has never played ${esc(regionName(code))}.${without.length ? ' Dave has, or someone from the band, without it.' : ''}`}</p></header>
    ${here.length ? `<ul class="place-list">${here.map(listRow).join('')}</ul>` : ''}
    ${!here.length && without.length ? `<section class="year-nights"><h3 class="section-title">Without the band (${without.length})</h3><ul class="night-list">${without.map(s => showRow(s, true)).join('')}</ul></section>` : ''}
    ${!here.length ? `<p class="muted">Also never: ${joinWords(neverPlayed(M).filter(s => s !== code).map(s => `<a href="#/places/${s}">${STATE.get(s)}</a>`))}.</p>` : ''}
  </article>`;
}

// ---------------------------------------------------------------------------------------------------------------
// One place

// A column for each year since the band began, as tall as the shows it played here.
function yearsStrip(M, byYear) {
  const { touring } = places(M), from = touring[0], to = touring.at(-1), max = Math.max(...byYear.values());
  const cells = [];
  for (let y = from; y <= to; y++) {
    const n = byYear.get(y) || 0;
    cells.push(`<a${n ? ` href="#/year/${y}"` : ''} class="${touring.includes(y) ? '' : 'off'}" title="${y}: ${n ? plural(n, 'show') : touring.includes(y) ? 'not here' : 'the band didn’t tour'}"><i style="height:${n ? Math.max(12, (n / max) * 100) : 0}%"></i>${y % 5 === 0 ? `<small>’${String(y).slice(2)}</small>` : ''}</a>`);
  }
  return `<figure class="strip"><div class="strip-cols" role="img" aria-label="Shows here each year, ${from} to ${to}; the most in a year was ${max}">${cells.join('')}</div>
    <figcaption class="muted small">Shows here each year${max > 1 ? `; the most in one was ${max}` : ''}.</figcaption></figure>`;
}

// One of the shows here: they're all at the same place, so each says how it began and ended instead.
const SOME = 24;
const visitRow = s => `<li${s.night ? ' class="released"' : ''}><a href="#/night/${s.date}"><span class="dd">${dateText(s.date)}</span>
  <span class="v">${s.sequence.length > 1 ? `${esc(s.sequence[0].song.name)} <span class="to">to</span> ${esc(s.sequence.at(-1).song.name)}` : s.sequence.length ? esc(s.sequence[0].song.name) : 'No setlist'}${s.night ? `<small>${esc(s.night.release.label)}</small>` : ''}</span>
  <span class="n">${s.sequence.length ? plural(s.sequence.length, 'song') : ''}</span></a></li>`;

const bars = (rows, of) => `<ol class="bars">${rows.map(([s, n]) => `<li>${songLink(s)}<span class="b-n">${n}</span><span class="b-bar"><b style="width:${((n / of) * 100).toFixed(1)}%"></b></span></li>`).join('')}</ol>`;
const LATELY = 2; // "if they come back" is for places played in the last couple of years

function different(P, S) {
  const a = S.apart, out = [];
  if (a) {
    if (a.rare.sure) out.push(`About ${a.rare.here.toFixed(1)} rare songs a night, against ${a.rare.usual.toFixed(1)} at an average show those years. <span class="muted">Rare is at fewer than one in ten of the year’s shows.</span>`);
    if (a.songs.sure) out.push(`${a.songs.off > 0 ? 'Longer' : 'Shorter'} nights: ${a.songs.here.toFixed(1)} songs, against ${a.songs.usual.toFixed(1)} at an average show those years.`);
    if (!out.length) out.push('A night here runs about as long as a night anywhere, with about as many rare songs.');
  }
  out.push(`${plural(S.songs, 'different song')} at ${plural(P.sets.length, 'show')} with a setlist.`);
  if (S.gap?.days >= 365.25 * 4) out.push(`The longest the band stayed away: ${Math.floor(S.gap.days / 365.25)} years, from ${showLink(S.gap.from)} to ${showLink(S.gap.to)}.`);
  return `<ul class="facts">${out.map(t => `<li>${t}</li>`).join('')}</ul>`;
}

export function renderPlace(view, M, slug, { mine, build, ticks }) {
  const P = places(M).bySlug.get(slug);
  if (!P) { view.innerHTML = '<p class="empty-note">There’s no place by that name here. <a href="#/places">All the places</a></p>'; return; }
  const S = P.shows.length ? placeStats(M, P) : null;
  const been = mine.filter(s => s.venue === P.venue), other = aliases(P);
  const { touring } = places(M), n = P.shows.length;
  const row = S && S.row.years >= 5 ? (S.row.current ? ` Every year the band has toured since ${touring[touring.indexOf(S.row.to) - S.row.years + 1]}.` : ` At its steadiest, ${S.row.years} touring years in a row, to ${S.row.to}.`) : '';
  const released = P.venue.shows.map(s => s.night?.venue).find(v => v && v.nights.length > 1);
  const back = S?.last && touring.at(-1) - S.last.shows.at(-1).year < LATELY && S.last.missed.length;
  const days = shows => joinWords(shows.map(s => showLink(s)));
  view.innerHTML = `<article class="place">
    <a class="back" href="#/places">← Places</a>
    <header class="night-head">
      ${P.region ? `<p class="kicker"><a href="#/places/${encodeURIComponent(P.region)}">${esc(regionName(P.region))}</a></p>` : ''}
      <h2>${esc(P.name)}</h2>
      <p class="where">${esc(P.town || 'Town not listed')}${other.length ? ` · also ${esc(joinWords(other))}` : ''}</p>
      <p class="headline">${n ? `${n === 1 ? `One show, ${showLink(P.shows[0])}` : `${plural(n, 'show')} ${span(P.shows)}`}.${row}` : 'The band hasn’t played here; what’s below was without it.'}</p>
      ${been.length ? `<p class="been"><span class="was-there" aria-hidden="true">✓</span> You were here ${been.length === 1 ? 'once' : been.length === 2 ? 'twice' : `${been.length} times`}: ${days(been)}.</p>` : ''}
    </header>
    ${S && n > 1 ? yearsStrip(M, S.byYear) : ''}
    ${S && P.sets.length > 1 ? `<div class="cols">
      <section><h3 class="section-title">The nights here</h3>${different(P, S)}</section>
      ${back ? `<section><h3 class="section-title">If they come back</h3>
        <p class="small" style="margin:0 0 6px">The band leans away from what it played on its last visit, so these are the better bets: in the ${S.last.year} shows, but not here on ${days(S.last.shows)}.</p>
        <ol class="tally">${S.last.missed.slice(0, 8).map(x => `<li>${songLink(x.song)}<span>${x.n} of ${S.last.of}</span></li>`).join('')}</ol></section>` : ''}
      <section><h3 class="section-title">Played here most</h3>${bars(S.most.filter(([, k]) => k > 1 || P.sets.length < 3).slice(0, 8), P.sets.length)}</section>
      ${P.sets.length >= 5 ? `<section><h3 class="section-title">How the nights began</h3>${bars(S.openers.slice(0, 4), P.sets.length)}
        <h3 class="section-title" style="margin-top:18px">How they ended</h3>${bars(S.closers.slice(0, 4), P.sets.length)}</section>` : ''}
      ${S.firsts.length ? `<section><h3 class="section-title">First played here (${S.firsts.length})</h3>
        <ul class="firsts">${S.firsts.slice(0, 14).map(f => `<li>${songLink(f.song)}<small>${showLink(f.show)}</small></li>`).join('')}</ul>${S.firsts.length > 14 ? `<p class="muted small">And ${S.firsts.length - 14} more.</p>` : ''}</section>` : ''}
      ${S.never.length ? `<section><h3 class="section-title">Never played here</h3>
        <ol class="tally">${S.never.slice(0, 6).map(x => `<li>${songLink(x.song)}<span>${plural(x.song.playCount, 'show')} elsewhere</span></li>`).join('')}</ol>
        <p class="muted small">Songs you’d expect to have come up here by now, from how often the band played them in the years it was here.</p></section>` : ''}
    </div>` : S && S.firsts.length ? `<p>First played here: ${joinWords(S.firsts.map(f => songLink(f.song)))}.</p>` : ''}
    ${released ? `<div class="row" style="margin-top:24px"><button type="button" class="btn primary" id="from-place">Build a show from ${esc(released.name)}</button></div>` : ''}
    ${n ? `<section class="year-nights"><h3 class="section-title">Every show here (${n})</h3><ul class="night-list visits" id="visits"></ul></section>` : ''}
    ${P.others.length ? `<section class="year-nights"><h3 class="section-title">Outside the band’s tours (${P.others.length})</h3>
      <p class="muted small" style="margin:0 0 8px">Shows the DMB Almanac files outside the band’s tours: ${OUTSIDE}.</p>
      <ul class="night-list visits">${[...P.others].reverse().map(visitRow).join('')}</ul></section>` : ''}
  </article>`;
  view.querySelector('#from-place')?.addEventListener('click', () => build(released));
  const list = view.querySelector('#visits'), visits = [...P.shows].reverse();
  if (!list) return;
  const draw = some => {
    list.innerHTML = some.map(visitRow).join('');
    ticks();
  };
  draw(visits.length > SOME + 6 ? visits.slice(0, SOME) : visits);
  if (visits.length <= SOME + 6) return;
  list.insertAdjacentHTML('afterend', `<button type="button" class="btn" id="more-visits" style="margin-top:14px">Show all ${visits.length}</button>`);
  view.querySelector('#more-visits').addEventListener('click', e => { e.currentTarget.remove(); draw(visits); });
}
