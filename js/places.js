// Every place the band has played: how often, what stands out about its shows, and the states and countries. No page
// code, like insights.js. All of it counts the band's own shows; what else Dave played somewhere is kept apart.
import { slugify } from './model.js';
import { STATE, plain, initials, stateOf } from './find.js';

const mean = xs => xs.reduce((a, b) => a + b, 0) / xs.length;
const tally = xs => [...xs.reduce((m, x) => m.set(x, (m.get(x) || 0) + 1), new Map())].sort((a, b) => b[1] - a[1] || a[0].name.localeCompare(b[0].name));
const count = (shows, song) => shows.filter(s => s.played.includes(song)).length;

// A state by its letters, anywhere else by its country: "Hershey, PA" is PA, "Toronto, ON, Canada" Canada.
export function regionOf(town) {
  const last = town.split(', ').at(-1);
  return STATE.has(last) ? last : last || '';
}
export const regionName = r => STATE.get(r) || r;

export function places(M) {
  if (M.places) return M.places;
  const taken = new Set(), list = [], byVenue = new Map(), bySlug = new Map();
  for (const show of M.shows) {
    const v = show.venue;
    if (!v.name || byVenue.has(v)) continue; // a night whose venue isn't known has no place to be listed under
    let slug = slugify(`${v.name} ${v.town}`);
    while (taken.has(slug)) slug += '-2';
    taken.add(slug);
    const shows = v.shows.filter(s => s.band);
    const p = {
      slug, venue: v, name: v.name, town: v.town, region: regionOf(v.town), shows, others: v.shows.filter(s => !s.band),
      sets: shows.filter(s => s.played.length),
      // The names it went by on the releases recorded there, besides the Almanac's.
      names: [...new Set(v.shows.map(s => s.night?.place).filter(n => n && n !== 'Unknown venue' && plain(n) !== plain(v.name)))],
    };
    list.push(p);
    byVenue.set(v, p);
    bySlug.set(slug, p);
  }
  const played = list.filter(p => p.shows.length).sort((a, b) => b.shows.length - a.shows.length || a.name.localeCompare(b.name));
  return M.places = { all: list, played, byVenue, bySlug, touring: [...M.showYears.keys()].sort((a, b) => a - b) };
}

// The states (and DC) and countries, with their shows and places, the most shows first.
export function regions(M) {
  const out = new Map();
  for (const p of places(M).played) {
    const r = out.get(p.region) || { region: p.region, name: regionName(p.region), state: STATE.has(p.region), shows: 0, places: 0 };
    r.shows += p.shows.length;
    r.places++;
    out.set(p.region, r);
  }
  return [...out.values()].filter(r => r.region).sort((a, b) => b.shows - a.shows || a.name.localeCompare(b.name));
}
export const neverPlayed = M => { const been = new Set(regions(M).map(r => r.region)); return [...STATE.keys()].filter(s => !been.has(s)); };

// How many of the years the band toured, without a break, it was here: the longest such run.
export function yearsInARow(M, shows) {
  const been = new Set(shows.map(s => s.year));
  let run = 0, best = { years: 0 };
  for (const y of places(M).touring) {
    run = been.has(y) ? run + 1 : 0;
    if (run && run >= best.years) best = { years: run, to: y };
  }
  return { ...best, current: best.to === places(M).touring.at(-1) };
}

// ---------------------------------------------------------------------------------------------------------------
// What sets a place apart. Each show is held against the same year's others: how many songs it ran, and how many of
// them were rare that year (at fewer than one in ten of its shows). A place's shows are said to be different only when
// the gap is bigger than chance would give: three standard errors, over a dozen shows or more.

const FULL = 10, ENOUGH = 12, SURE = 3;
function measures(M) {
  if (M.showMeasures) return M.showMeasures;
  const out = new Map(), byYear = new Map();
  for (const s of M.setShows) if (s.sequence.length >= FULL) byYear.set(s.year, [...(byYear.get(s.year) || []), s]);
  for (const [, shows] of byYear) {
    const n = shows.length;
    if (n < 9) continue;
    const plays = new Map();
    for (const s of shows) for (const x of s.played) plays.set(x, (plays.get(x) || 0) + 1);
    const rows = shows.map(s => ({ show: s, songs: s.sequence.length, rare: s.played.filter(x => (plays.get(x) - 1) / (n - 1) < 0.1).length }));
    for (const key of ['songs', 'rare']) {
      const m = mean(rows.map(r => r[key])), v = rows.reduce((a, r) => a + (r[key] - m) ** 2, 0) / (n - 1);
      for (const r of rows) { r[key + 'Off'] = r[key] - m; r[key + 'Var'] = v; }
    }
    for (const r of rows) out.set(r.show, r);
  }
  return M.showMeasures = out;
}
export function apart(M, place) {
  const all = measures(M), rows = place.sets.map(s => all.get(s)).filter(Boolean);
  if (rows.length < ENOUGH) return null;
  const of = key => {
    const off = mean(rows.map(r => r[key + 'Off']));
    const z = (off * rows.length) / Math.sqrt(rows.reduce((a, r) => a + r[key + 'Var'], 0));
    const here = mean(rows.map(r => r[key]));
    return { here, usual: here - off, off, sure: Math.abs(z) >= SURE, z };
  };
  return { shows: rows.length, songs: of('songs'), rare: of('rare') };
}

// ---------------------------------------------------------------------------------------------------------------
// One place

// Songs you'd expect to have come up here by now, from how often the band played them in the years it was here, that
// never have.
export function neverHere(M, place, least = 1.5) {
  const here = new Set(place.sets.flatMap(s => s.played));
  const years = place.sets.reduce((m, s) => m.set(s.year, (m.get(s.year) || 0) + 1), new Map());
  const out = [];
  for (const song of M.allSongs) {
    if (!song.playCount || here.has(song)) continue;
    let expected = 0;
    for (const [y, n] of years) expected += n * (song.playYears.get(y) || 0) / M.showYears.get(y).sets;
    if (expected >= least) out.push({ song, expected });
  }
  return out.sort((a, b) => b.expected - a.expected);
}

// The last visit: the show, or the run of shows on nights close together, and the songs in rotation it went without.
// From one visit to the next the band repeats about a fifth fewer songs than two shows that far apart share anywhere
// (test/places.test.mjs), so these are the better bets there.
export function lastVisit(M, place) {
  const visit = [];
  for (const s of [...place.sets].reverse()) {
    if (visit.length && Date.parse(visit.at(-1).date) - Date.parse(s.date) > 3 * 864e5) break;
    visit.push(s);
  }
  visit.reverse();
  if (!visit.length) return null;
  const played = new Set(visit.flatMap(s => s.played));
  const recent = M.setShows.filter(s => s.year === M.setShows.at(-1).year);
  const missed = tally(recent.flatMap(s => s.played)).filter(([song]) => !played.has(song)).map(([song, n]) => ({ song, n }));
  return { shows: visit, songs: played.size, missed, of: recent.length, year: recent[0].year };
}

export function placeStats(M, place) {
  const { sets, shows } = place;
  const long = sets.filter(s => s.sequence.length >= 5);
  let gap = null;
  for (let i = 1; i < shows.length; i++) {
    const days = (Date.parse(shows[i].date) - Date.parse(shows[i - 1].date)) / 864e5;
    if (!gap || days > gap.days) gap = { days, from: shows[i - 1], to: shows[i] };
  }
  return {
    row: yearsInARow(M, shows),
    years: new Set(shows.map(s => s.year)).size,
    byYear: shows.reduce((m, s) => m.set(s.year, (m.get(s.year) || 0) + 1), new Map()),
    songs: new Set(sets.flatMap(s => s.played)).size,
    most: tally(sets.flatMap(s => s.played)),
    openers: tally(long.map(s => s.sequence[0].song)),
    closers: tally(long.map(s => s.sequence.at(-1).song)),
    firsts: sets.flatMap(s => s.played.filter(x => x.firstPlay === s).map(song => ({ song, show: s }))),
    never: neverHere(M, place),
    apart: apart(M, place),
    last: lastVisit(M, place),
    gap,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// What stands out, across all of them

export function standouts(M) {
  if (M.placeStandouts) return M.placeStandouts;
  const P = places(M).played;
  const sure = key => P.map(place => ({ place, a: apart(M, place) })).filter(x => x.a?.[key].sure && x.a[key].off > 0).sort((a, b) => b.a[key].off - a.a[key].off);
  const firsts = tally(M.allSongs.filter(s => s.firstPlay?.venue.name).map(s => s.firstPlay.venue)).map(([v, n]) => ({ place: places(M).byVenue.get(v), n }));
  // The longest the band stayed away from a town and then came back.
  const towns = new Map();
  for (const s of M.bandShows) if (s.town.includes(', ')) towns.set(s.town, [...(towns.get(s.town) || []), s]);
  const waits = [...towns.values()].flatMap(shows => shows.slice(1).map((to, i) => ({ from: shows[i], to, years: (Date.parse(to.date) - Date.parse(shows[i].date)) / 864e5 / 365.25 })))
    .sort((a, b) => b.years - a.years);
  return M.placeStandouts = {
    rare: sure('rare'), long: sure('songs'), firsts, waits,
    rows: P.map(place => ({ place, row: yearsInARow(M, place.shows) })).filter(x => x.row.years > 1).sort((a, b) => b.row.years - a.row.years || b.place.shows.length - a.place.shows.length),
    once: P.filter(p => p.shows.length === 1).length,
  };
}

// By any name it's gone by, its initials, its town or its state: "spac", "xfinity", "wisconsin".
export function findPlaces(M, text) {
  const asked = plain(text).split(' ').filter(Boolean);
  const { played } = places(M);
  if (!asked.length) return played;
  for (const p of played) {
    p.words ||= ` ${[p.name, ...p.names, ...[p.name, ...p.names].map(initials).filter(s => s.length > 2), p.town, stateOf(p.town)].map(plain).join(' ')} `;
  }
  return played.filter(p => asked.every(a => p.words.includes(` ${a}`)));
}
