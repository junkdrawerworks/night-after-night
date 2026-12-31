// My shows: node --test test/mine.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import DATA from '../js/data.js';
import SHOWS from '../js/shows.js';
import SINCE from '../js/since.js';
import { build } from '../js/model.js';
import { attachShows, withSince, mainShow } from '../js/almanac.js';
import { keyOf, showOf, showsOf, encodeShows, decodeShows, mineStats, nearMisses, oddsOfMissing, findShows } from '../js/mine.js';

const M = attachShows(build(DATA), withSince(SHOWS, SINCE));
// Someone who was in Worcester in 1998, near Pittsburgh in 2016, and at the Gorge twice.
const FAN = ['19981208', '20120902', '20160709', '20180901'];
const fan = showsOf(M, FAN);
// Compared by key: a failed comparison of the shows themselves would print the whole Almanac.
const keys = shows => shows.map(s => keyOf(M, s));
const names = songs => songs.map(s => s.name);
const song = name => M.allSongs.find(s => s.name === name);

test('the shows since the snapshot are added on, and a fresh snapshot takes over', () => {
  const bare = attachShows(build(DATA), SHOWS);
  assert.equal(M.setShows.length, bare.setShows.length + SINCE.shows.length);
  for (const [date, place, town, setlist] of SINCE.shows) {
    const s = mainShow(M, date);
    assert.equal(`${s.place}, ${s.town}`, `${place}, ${town}`);
    assert.deepEqual(s.sequence.map(x => x.song.name), setlist.map(t => t.replace(/ >$/, '')), date);
    assert.deepEqual(s.sequence.map(x => x.segue), setlist.map(t => t.endsWith(' >')), date);
    assert.equal(s.url, SINCE.url);
    assert.equal(s.k, bare.setShows.length + SINCE.shows.findIndex(x => x[0] === date), 'after every show before it');
  }
  // No song or venue is added twice under another spelling: every one but new places and new songs was there before.
  const newSongs = [...new Set(SINCE.shows.flatMap(x => x[3].map(t => t.replace(/ >$/, ''))))].filter(n => !SHOWS.songs.includes(n));
  assert.deepEqual(newSongs, [], 'songs the Almanac spells some other way');
  // The Almanac's own copy of one of them wins.
  const [date] = SINCE.shows[0];
  const later = { ...SHOWS, shows: [...SHOWS.shows, [date, 0, 1, 1, '0,1']] };
  const merged = withSince(later, SINCE);
  assert.equal(merged.shows.filter(s => s[0] === date).length, 1);
  assert.equal(merged.shows.length, SHOWS.shows.length + SINCE.shows.length);
  assert.ok(withSince(SHOWS, { shows: [] }) === SHOWS);
});

test('a show is named by its date, and a day’s other shows by their number too', () => {
  for (const s of M.shows) {
    const key = keyOf(M, s);
    assert.match(key, /^\d{8}(\.[0-9a-z-]+)?$/);
    assert.ok(showOf(M, key) === s, key);
  }
  assert.equal(new Set(M.shows.map(s => keyOf(M, s))).size, M.shows.length, 'no two alike');
  assert.equal(showOf(M, '19981208').town, 'Worcester, MA', 'the band’s show, not the radio that day');
  for (const bad of ['', '1998', '19981301', '19981208.zzz', 'nope', '19000101']) assert.ok(showOf(M, bad) === null, bad);
  assert.deepEqual(showsOf(M, ['20120902', null, 5, '19981208', '20120902', 'junk']).map(s => s.date), ['1998-12-08', '2012-09-02']);
  assert.deepEqual(showsOf(M, 'text'), []);
});

test('a link to someone’s shows round-trips, however a chat app mangles it', () => {
  const code = encodeShows(M, fan);
  assert.equal(code, FAN.join(','));
  assert.deepEqual(keys(decodeShows(M, code)), FAN);
  assert.deepEqual(keys(decodeShows(M, code.replaceAll(',', '%2C'))), FAN);
  assert.deepEqual(keys(decodeShows(M, code + '%2')), FAN);
  assert.deepEqual(keys(decodeShows(M, code.slice(0, -3))), FAN.slice(0, 3), 'cut off in the last one');
  const all = M.shows.filter((s, i) => i % 40 === 0);
  assert.deepEqual(keys(decodeShows(M, encodeShows(M, all))), keys(all));
});

test('what they add up to, against the setlists counted again by hand', () => {
  const S = mineStats(M, fan);
  // Straight from js/shows.js: every song on each night but the teases and the bits inside another song.
  const nights = ['1998-12-08', '2012-09-02', '2016-07-09', '2018-09-01'].map(d => {
    const [, , , , code] = SHOWS.shows.find(s => s[0] === d && s[3]);
    return new Set([...code.matchAll(/(\.?)(\*?)([0-9a-z]+?)([TPR]?)(?=[>,]|$)/g)].filter(([, sub, star, , tag]) => !star && tag !== 'T' && !(sub && tag === 'P')).map(m => SHOWS.songs[parseInt(m[3], 36)]));
  });
  const count = new Map();
  for (const n of nights) for (const s of n) count.set(s, (count.get(s) || 0) + 1);
  assert.equal(S.heard.size, count.size);
  for (const [s, at] of S.heard) assert.equal(at.length, count.get(s.name), s.name);
  assert.equal([...S.fresh.values()].reduce((a, b) => a + b, 0), count.size, 'every song is new once');
  assert.equal(S.places, 3);
  assert.equal(S.most[0][1].length, Math.max(...count.values()));
  assert.ok(S.most.every(([, at]) => at.length > 1));
  // Nothing on the list of songs not heard was heard, and it runs from the most played.
  assert.ok(S.missing.every(x => !count.has(x.song.name)));
  assert.ok(S.missing.every((x, i, all) => !i || all[i - 1].song.playCount >= x.song.playCount));
  assert.equal(S.chasing.song.name, S.missing[0].song.name);
  assert.equal(S.chasing.rank, 1 + M.allSongs.filter(s => s.playCount > S.chasing.song.playCount).length);
  assert.ok(S.rarest[0][0].playCount <= S.rarest.at(-1)[0].playCount);
  for (const a of S.albums) assert.ok(a.heard <= a.of, `${a.album.name}: ${a.heard} of ${a.of}`);
});

test('the odds of missing a song, and the nights it was close', () => {
  const s = song('Two Step');
  const one = mainShow(M, '2018-09-01');
  const year = M.setShows.filter(x => x.year === 2018);
  assert.ok(Math.abs(oddsOfMissing(M, s, [one]) - (1 - year.filter(x => x.played.includes(s)).length / year.length)) < 1e-12);
  assert.ok(Math.abs(oddsOfMissing(M, s, [one, one]) - oddsOfMissing(M, s, [one]) ** 2) < 1e-12);
  for (const name of ['Two Step', 'Jimi Thing', 'Halloween']) {
    for (const { mine, show, off } of nearMisses(M, song(name), fan)) {
      assert.ok(show.played.includes(song(name)));
      assert.ok(Math.abs(off) <= 3 && Math.abs(off) * 864e5 === Math.abs(Date.parse(mine.date) - Date.parse(show.date)));
      const nearer = M.setShows.filter(x => x.played.includes(song(name)) && Math.abs(Date.parse(x.date) - Date.parse(mine.date)) < Math.abs(off) * 864e5);
      assert.deepEqual(keys(nearer), [], 'nothing nearer');
    }
  }
});

test('firsts, long-awaited returns and last times', () => {
  const first = M.setShows.find(sh => sh.year > 2005 && sh.played.some(s => s.firstPlay === sh));
  const S = mineStats(M, [first]);
  assert.deepEqual(names(S.moments.filter(m => m.first).map(m => m.song)), names(first.played.filter(s => s.firstPlay === first)));
  const back = M.allSongs.find(s => s.gap?.shows > 300);
  const m = mineStats(M, [back.gap.to]).moments.find(x => x.song === back);
  assert.equal(m.away, back.gap.shows);
  assert.equal(new Set(S.moments.map(x => x.song)).size, S.moments.length, 'a song has one line a night');
});

test('no shows, one show, and shows with no setlist', () => {
  const none = mineStats(M, []);
  assert.deepEqual([none.heard.size, none.places, none.chasing], [0, 0, null]);
  const bare = M.shows.find(s => s.band && !s.played.length);
  assert.ok(mineStats(M, [bare]).chasing === null);
  const outside = M.shows.find(s => !s.band && s.played.length > 5);
  assert.ok(mineStats(M, [outside]).heard.size > 5, 'a Dave & Tim show’s songs count as heard');
});

test('finding a show by what someone remembers', () => {
  const dates = q => findShows(M, q).map(s => s.date);
  assert.ok(dates('gorge 2012').includes('2012-09-02'));
  assert.ok(findShows(M, 'gorge 2012').every(s => s.year === 2012 && /Gorge/.test(s.place)));
  assert.ok(findShows(M, 'spac').filter(s => s.town === 'Saratoga Springs, NY').length > 30, 'a venue’s initials');
  assert.ok(findShows(M, 'msg').some(s => s.place === 'Madison Square Garden'));
  assert.ok(findShows(M, 'colorado july').every(s => /, CO$/.test(s.town) && s.date.slice(5, 7) === '07'), 'a state and a month');
  for (const q of ['9/2/2012', '9/2/12', '2012-09-02', 'september 2 2012', 'Sept 2, 2012 gorge']) assert.ok(dates(q).includes('2012-09-02'), q);
  assert.ok(dates("fiddler's green").length && dates('fiddlers green').length === dates('Fiddler’s Green').length, 'with or without the apostrophe');
  assert.ok(findShows(M, 'worcester 1998')[0].band, 'the band’s shows first');
  assert.deepEqual(['', ' ', 'g', 'zzzz'].map(q => findShows(M, q).length), [0, 0, 0, 0]);
});
