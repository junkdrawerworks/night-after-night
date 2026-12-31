// The shows someone was at, marked with "I was there", and what they add up to: the songs heard, the ones not heard
// yet, and how close they came. No page code, like insights.js.
import { mainShow } from './almanac.js';
import { dateText } from './model.js';

// A show is kept, and named in a link, by its date: 20120902. A day's other shows (an early show, a radio session)
// add their own number from the Almanac: 20020731.abc123.
export function keyOf(M, show) {
  const day = show.date.replaceAll('-', '');
  return show === mainShow(M, show.date) ? day : `${day}.${show.id.toString(36)}`;
}
export function showOf(M, key) {
  const [, y, m, d, id] = /^(\d{4})(\d\d)(\d\d)(?:\.([0-9a-z-]+))?$/.exec(key) || [];
  if (!y) return null;
  const date = `${y}-${m}-${d}`;
  return id ? (M.showsByDate.get(date) || []).find(s => s.id.toString(36) === id) || null : mainShow(M, date);
}
// The shows behind a list of keys, each once, in the order they were played. Anything that isn't a show is left out.
export function showsOf(M, keys) {
  const list = Array.isArray(keys) ? keys : [];
  return [...new Set(list.map(k => (typeof k === 'string' ? showOf(M, k) : null)).filter(Boolean))].sort((a, b) => a.i - b.i);
}
export const encodeShows = (M, shows) => shows.map(s => keyOf(M, s)).join(',');
// A chat app can turn the commas into %2C.
export const decodeShows = (M, code) => showsOf(M, String(code).replace(/%2c/gi, ',').split(/[^0-9a-z.-]+/i));

const DAY = 864e5;
const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);

// The odds of missing a song at all of these shows: at each one, the share of that year's shows without it.
export function oddsOfMissing(M, song, shows) {
  let odds = 1;
  for (const s of shows) {
    const sets = M.showYears.get(s.year)?.sets || 0;
    if (s.band && s.played.length && sets) odds *= 1 - (song.playYears.get(s.year) || 0) / sets;
  }
  return odds;
}

// How close they came to a song they've never heard: for each show, the nearest of the band's shows with it, no more
// than three days either side.
export function nearMisses(M, song, shows, within = 3) {
  const out = [];
  for (const mine of shows) {
    if (!mine.band) continue;
    let best = null;
    for (const show of song.plays) {
      const off = days(mine.date, show.date);
      if (Math.abs(off) <= within && (!best || Math.abs(off) < Math.abs(best.off))) best = { mine, show, off };
    }
    if (best && !out.some(x => x.show === best.show)) out.push(best);
  }
  return out;
}

export const LATELY = 100; // "lately" is the band's last hundred shows
export function mineStats(M, shows) {
  const heard = new Map(); // song → the shows it was heard at
  const fresh = new Map(); // show → how many songs were new
  for (const show of shows) {
    fresh.set(show, show.played.filter(s => !heard.has(s)).length);
    for (const s of show.played) heard.set(s, [...(heard.get(s) || []), show]);
  }
  const byPlays = M.allSongs.filter(s => s.playCount).sort((a, b) => b.playCount - a.playCount || a.name.localeCompare(b.name));
  const lately = new Set(M.setShows.slice(-LATELY));
  const missing = byPlays.map((song, i) => ({ song, rank: i + 1 })).filter(x => !heard.has(x.song))
    .map(x => ({ ...x, lately: x.song.plays.filter(p => lately.has(p)).length }));
  const withSet = shows.filter(s => s.played.length);
  const top = withSet.some(s => s.band) ? missing[0] : null;

  // The nights something happened: the first time the band played a song, or the first in a hundred shows or more, or
  // the last so far, if that was a hundred shows ago or more. It can be more than one of them.
  const moments = [];
  for (const show of withSet.filter(s => s.band)) {
    for (const song of show.played) {
      const k = song.plays.indexOf(show);
      const away = k > 0 ? show.k - song.plays[k - 1].k - 1 : 0;
      const m = { show, song, first: k === 0, away: away >= 100 ? away : 0, since: song.lastPlay === show && song.since >= 100 ? song.since : 0 };
      if (m.first || m.away || m.since) moments.push(m);
    }
  }

  return {
    shows, withSet, heard, fresh, missing, moments,
    places: new Set(shows.map(s => s.venue)).size,
    most: [...heard].filter(([, at]) => at.length > 1).sort((a, b) => b[1].length - a[1].length || b[0].playCount - a[0].playCount || a[0].name.localeCompare(b[0].name)),
    rarest: [...heard].filter(([s]) => s.playCount).sort((a, b) => a[0].playCount - b[0].playCount || a[0].name.localeCompare(b[0].name)),
    chasing: top && { ...top, odds: oddsOfMissing(M, top.song, withSet), near: nearMisses(M, top.song, withSet) },
    albums: M.albums.map(album => ({ album, of: album.songCount, heard: M.songs.filter(s => heard.has(s) && s.albums.some(a => a.album === album)).length }))
      .filter(a => a.of && (a.heard || !a.album.by)),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Finding a show by whatever someone remembers of it: "gorge 2012", "maryland july", "spac", "9/2/2012".

const STATES = 'AL Alabama,AK Alaska,AZ Arizona,AR Arkansas,CA California,CO Colorado,CT Connecticut,DE Delaware,DC District of Columbia,FL Florida,GA Georgia,HI Hawaii,ID Idaho,IL Illinois,IN Indiana,IA Iowa,KS Kansas,KY Kentucky,LA Louisiana,ME Maine,MD Maryland,MA Massachusetts,MI Michigan,MN Minnesota,MS Mississippi,MO Missouri,MT Montana,NE Nebraska,NV Nevada,NH New Hampshire,NJ New Jersey,NM New Mexico,NY New York,NC North Carolina,ND North Dakota,OH Ohio,OK Oklahoma,OR Oregon,PA Pennsylvania,RI Rhode Island,SC South Carolina,SD South Dakota,TN Tennessee,TX Texas,UT Utah,VT Vermont,VA Virginia,WA Washington,WV West Virginia,WI Wisconsin,WY Wyoming';
const STATE = new Map(STATES.split(',').map(s => [s.slice(0, 2), s.slice(3)]));
const plain = text => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f’'.]/g, '').replace(/[^a-z0-9#]+/g, ' ').trim();
// "Saratoga Performing Arts Center (Saratoga Spa State Park)" → "spac"
const initials = name => plain(name.replace(/\(.*?\)/g, '')).split(' ').map(w => w[0]).join('');

function words(show) {
  // Every name the venue has gone by on a release, as well as the Almanac's, so an old or a new name finds it.
  const names = [...new Set([show.place, ...show.venue.shows.map(s => s.night?.place)].filter(Boolean))];
  const [y, m, d] = show.date.split('-');
  return ` ${[...names, ...names.map(initials).filter(s => s.length > 2), show.town, STATE.get(show.town.slice(-2)) || '',
    dateText(show.date, 'long'), dateText(show.date), `${m} ${d} ${y}`, `${+m} ${+d} ${y.slice(2)}`].map(plain).join(' ')} `;
}

export function findShows(M, text) {
  const asked = plain(text).split(' ').filter(Boolean);
  if (!asked.length || asked.join('').length < 2) return [];
  M.showWords ||= new Map(M.shows.map(s => [s, words(s)]));
  return M.shows.filter(s => { const w = M.showWords.get(s); return asked.every(a => w.includes(` ${a}`)); })
    .sort((a, b) => b.band - a.band || b.i - a.i);
}
