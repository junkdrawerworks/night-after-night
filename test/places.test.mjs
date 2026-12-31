// Every place the band has played:  node --test test/places.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import DATA from '../js/data.js';
import SHOWS from '../js/shows.js';
import SINCE from '../js/since.js';
import { build } from '../js/model.js';
import { attachShows, withSince } from '../js/almanac.js';
import { places, regions, neverPlayed, regionOf, yearsInARow, placeStats, apart, neverHere, lastVisit, standouts, findPlaces } from '../js/places.js';
import { STATE } from '../js/find.js';

const M = attachShows(build(DATA), withSince(SHOWS, SINCE));
const P = places(M);
const at = slug => P.bySlug.get(slug);
const gorge = at('the-gorge-amphitheatre-george-wa');
const names = list => list.map(p => p.name);

test('every show with a known venue is at one place, and none is counted twice', () => {
  // Counted again from the two lists the page is made from.
  const raw = new Map();
  const add = (name, town) => name && raw.set(`${name}|${town}`, (raw.get(`${name}|${town}`) || 0) + 1);
  for (const [, v, , band] of SHOWS.shows) if (band) add(...SHOWS.venues[v]);
  for (const [, name, town] of SINCE.shows) add(name, town);
  assert.equal(P.played.length, raw.size);
  for (const p of P.played) assert.equal(p.shows.length, raw.get(`${p.name}|${p.town}`), p.slug);
  assert.equal(new Set(P.all.map(p => p.slug)).size, P.all.length, 'no two pages with one address');
  assert.ok(P.played.every((p, i, all) => !i || all[i - 1].shows.length >= p.shows.length), 'most shows first');
  assert.equal(standouts(M).once, [...raw.values()].filter(n => n === 1).length);
});

test('states and countries', () => {
  assert.deepEqual(['Hershey, PA', 'Toronto, ON, Canada', 'Washington, DC', 'London, England', ''].map(regionOf), ['PA', 'Canada', 'DC', 'England', '']);
  assert.equal(STATE.size, 51);
  const R = regions(M);
  const known = P.played.filter(p => p.region).reduce((n, p) => n + p.shows.length, 0);
  assert.equal(R.reduce((n, r) => n + r.shows, 0), known);
  assert.ok(R.filter(r => !r.state).every(r => !/^[A-Z]{2}$/.test(r.region)), `a state’s letters taken for a country: ${R.filter(r => !r.state).map(r => r.region)}`);
  assert.deepEqual(neverPlayed(M).sort(), [...STATE.keys()].filter(s => !M.bandShows.some(x => x.town.endsWith(`, ${s}`))).sort());
});

test('years in a row skip the years the band didn’t tour', () => {
  const row = yearsInARow(M, gorge.shows);
  const years = [...new Set(gorge.shows.map(s => s.year))];
  assert.equal(row.years, years.length, 'every year since the first');
  assert.ok(!P.touring.includes(2017) && !P.touring.includes(2020));
  assert.equal(row.current, true);
  const fake = ys => ys.map(year => ({ year }));
  assert.equal(yearsInARow(M, fake([2016, 2018, 2019, 2021])).years, 4);
  assert.equal(yearsInARow(M, fake([1995, 1996, 1998])).years, 2);
  assert.deepEqual([yearsInARow(M, fake([1999])).years, yearsInARow(M, fake([1999])).current], [1, false]);
});

test('what sets a place apart is held to more than chance', () => {
  // Shuffle which shows of a year were where: hardly any place should then stand out.
  const all = P.played.filter(p => apart(M, p));
  assert.ok(all.length > 25, `${all.length} places with enough shows`);
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const byYear = new Map();
  for (const s of M.setShows) byYear.set(s.year, [...(byYear.get(s.year) || []), s]);
  let found = 0, looked = 0;
  for (let round = 0; round < 20; round++) {
    const swap = new Map();
    for (const shows of byYear.values()) {
      const mixed = [...shows];
      for (let i = mixed.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [mixed[i], mixed[j]] = [mixed[j], mixed[i]]; }
      shows.forEach((s, i) => swap.set(s, mixed[i]));
    }
    for (const p of all) {
      const a = apart(M, { sets: p.sets.map(s => swap.get(s)) });
      if (!a) continue;
      looked += 2;
      found += a.songs.sure + a.rare.sure;
    }
  }
  assert.ok(found / looked < 0.01, `${found} of ${looked} by chance`);
  // And the ones that do stand out are said to, the right way round.
  const S = standouts(M);
  assert.ok(S.rare.some(x => x.place === gorge), 'the Gorge gets the rarities');
  for (const x of S.rare) assert.ok(x.a.rare.here > x.a.rare.usual && x.a.shows >= 12);
  assert.equal(apart(M, P.played.at(-1)), null, 'nothing said of a place with one show');
});

test('one place: its songs, firsts, and the ones it hasn’t had', () => {
  const S = placeStats(M, gorge);
  const sets = gorge.shows.filter(s => s.played.length);
  assert.equal(S.songs, new Set(sets.flatMap(s => s.played.map(x => x.name))).size);
  assert.equal(S.most[0][1], Math.max(...S.most.map(x => x[1])));
  assert.equal(S.most[0][1], sets.filter(s => s.played.includes(S.most[0][0])).length);
  for (const f of S.firsts) assert.ok(f.show.venue === gorge.venue && f.song.plays[0] === f.show, f.song.name);
  for (const { song, expected } of neverHere(M, gorge)) {
    assert.ok(expected >= 1.5 && !sets.some(s => s.played.includes(song)), song.name);
  }
  const total = P.played.reduce((n, p) => n + p.sets.flatMap(s => s.played.filter(x => x.firstPlay === s)).length, 0);
  assert.equal(total, M.allSongs.filter(s => s.firstPlay?.venue.name).length, 'every song was first played at one place');
});

test('the last visit takes in every night of it', () => {
  const L = lastVisit(M, gorge);
  assert.equal(L.shows.length, 3);
  assert.equal(new Set(L.shows.map(s => s.year)).size, 1);
  assert.equal(L.shows.at(-1).date, gorge.sets.at(-1).date);
  const played = new Set(L.shows.flatMap(s => s.played));
  assert.ok(L.missed.length && L.missed.every(x => !played.has(x.song)));
  assert.equal(L.of, M.setShows.filter(s => s.year === L.year).length);
});

// "The band leans away from what it played on its last visit": from one visit to the next at the same place in a
// touring year or two, against what two visits' shows that far apart in the calendar share anywhere.
test('the band does repeat less at a place it has been back to', () => {
  let same = 0, other = 0, n = 0;
  for (const p of P.played) {
    for (let i = 1; i < p.sets.length; i++) {
      const a = p.sets[i - 1], b = p.sets[i], gap = Date.parse(b.date) - Date.parse(a.date);
      if (b.year < 2000 || gap < 200 * 864e5 || gap > 800 * 864e5) continue;
      const near = M.setShows.filter(s => s.venue !== p.venue && s.year === a.year && s !== a);
      const shared = s => s.played.filter(x => b.played.includes(x)).length;
      same += shared(a);
      other += near.reduce((t, s) => t + shared(s), 0) / near.length;
      n++;
    }
  }
  assert.ok(n > 150, `${n} return visits`);
  assert.ok(same / n < 0.85 * (other / n), `${(same / n).toFixed(2)} songs shared with the last visit, ${(other / n).toFixed(2)} with other shows`);
  console.log(`# ${(same / n).toFixed(2)} songs shared with the last visit, ${(other / n).toFixed(2)} with other shows (${n})`);
});

test('finding a place', () => {
  assert.equal(findPlaces(M, '').length, P.played.length);
  assert.ok(names(findPlaces(M, 'xfinity')).includes('The Meadows Music Theatre'), 'a name it’s had since');
  assert.ok(names(findPlaces(M, 'spac')).some(n => /^Saratoga Performing/.test(n)));
  assert.ok(findPlaces(M, 'wisconsin').length > 5 && findPlaces(M, 'wisconsin').some(p => p.name === 'Alpine Valley Music Theatre'));
  assert.equal(findPlaces(M, 'zzzz').length, 0);
});
