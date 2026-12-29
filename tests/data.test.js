// Run: node --test tests/
const test = require('node:test');
const assert = require('node:assert');
const { PEOPLE, COUPLES, CLIPPINGS } = require('../data.js');
// Reviewed snapshot. Change it only on purpose, after editing data.js.
const snapshot = require('./data-snapshot.json');
const F = require('../family.js');

test('family data matches the reviewed snapshot (nothing changed by accident)', () => {
  assert.deepStrictEqual(JSON.parse(JSON.stringify({ PEOPLE, COUPLES })), snapshot);
});

test('every relationship points at a real person', () => {
  COUPLES.forEach(([a, b, kids]) => [a, b, ...(kids || [])].filter(Boolean).forEach(id => assert.ok(PEOPLE[id], `unknown id ${id}`)));
});

test('layout places everyone, with no overlaps, children one row below parents', () => {
  const L = F.layout(PEOPLE, COUPLES, { slot: 160, row: 240, gap: 34, root: 'franklin' });
  Object.keys(PEOPLE).forEach(id => assert.ok(L.pos[id], `${id} not placed`));
  const rows = {};
  Object.entries(L.pos).forEach(([id, p]) => (rows[p.y] = rows[p.y] || []).push(p.x));
  Object.values(rows).forEach(xs => { xs.sort((a, b) => a - b); for (let i = 1; i < xs.length; i++) assert.ok(xs[i] - xs[i - 1] >= 159, 'overlapping people'); });
  COUPLES.forEach(([a, b, kids]) => (kids || []).forEach(k => assert.strictEqual(L.pos[k].y - L.pos[a].y, 240, `${k} not one row below ${a}`)));
  const partners = {};
  COUPLES.forEach(([a, b]) => { if (b) { partners[a] = (partners[a] || 0) + 1; partners[b] = (partners[b] || 0) + 1; } });
  COUPLES.forEach(([a, b]) => {
    if (!b) return;
    const dx = Math.round(Math.abs(L.pos[a].x - L.pos[b].x));
    if ((partners[a] || 0) > 2 || (partners[b] || 0) > 2) {
      assert.strictEqual(L.pos[a].y, L.pos[b].y, `${a} and ${b} not on the same row`);
      assert.ok(dx >= 160 && dx % 160 === 0, `${a} and ${b} not on the partner row`);
    } else {
      assert.strictEqual(dx, 160, `${a} and ${b} not side by side`);
    }
  });
});

test('relationship finder names close relatives correctly', () => {
  const G = F.buildGraph(PEOPLE, COUPLES);
  const t = id => F.describe(G, PEOPLE, 'franklin', id).term;
  assert.strictEqual(t('douglas_eccher'), 'father');
  assert.strictEqual(t('lori_tucker'), 'mother');
  assert.strictEqual(t('josephine_eccher'), 'sister');
  assert.strictEqual(t('william_eccher'), 'grandfather');
  assert.strictEqual(t('pauline_eccher'), 'grandmother');
  assert.strictEqual(t('michael_tucker'), 'grandfather');
  assert.strictEqual(t('loretta_sunter'), 'grandmother');
  assert.strictEqual(t('thomas_allred'), '7th great-grandfather');
  assert.strictEqual(F.kinTerm(1, 3, 'M'), 'grandnephew');
  assert.strictEqual(F.kinTerm(3, 1, 'F'), 'great-aunt');
});

test('source notes are a list of names', () => {
  Object.entries(PEOPLE).forEach(([id, p]) => {
    if (p.sources !== undefined) {
      assert.ok(Array.isArray(p.sources) && p.sources.length, `${id}.sources`);
      p.sources.forEach(s => assert.strictEqual(typeof s, 'string', id));
    }
  });
});

test('relationship labels follow the focused person', () => {
  const G = F.buildGraph(PEOPLE, COUPLES);
  const norm = s => s.toLowerCase().replace(/-/g, ' ').replace(/\b(aunt\/uncle|aunt|uncle|grandparent|grandmother|grandfather)\b/g, 'X').replace(/\s+/g, ' ').trim();
  const known = ['douglas_eccher', 'lori_tucker', 'josephine_eccher', 'william_eccher', 'pauline_eccher', 'michael_tucker', 'loretta_sunter', 'thomas_allred'];
  assert.strictEqual(F.relLabel(G, PEOPLE, 'franklin', 'franklin'), 'YOU');
  known.forEach(id => {
    const got = F.relLabel(G, PEOPLE, 'franklin', id);
    assert.strictEqual(got, F.describe(G, PEOPLE, 'franklin', id).term, id);
    assert.strictEqual(norm(got), norm(PEOPLE[id].rel), `${id} stored ${PEOPLE[id].rel}`);
  });
  assert.strictEqual(F.relLabel(G, PEOPLE, 'pauline_eccher', 'franklin'), 'grandson');
  assert.strictEqual(F.relLabel(G, PEOPLE, 'pauline_eccher', 'william_eccher'), 'husband');
  assert.strictEqual(F.relLabel(G, PEOPLE, 'william_eccher', 'douglas_eccher'), 'son');
});

test('links are {label,url} with https URLs, and photos exist on disk', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  Object.entries(PEOPLE).forEach(([id, p]) => {
    if (p.links !== undefined) {
      assert.ok(Array.isArray(p.links) && p.links.length, `${id}.links should be a non-empty array`);
      p.links.forEach(l => {
        assert.ok(l.label && typeof l.label === 'string', `${id} link label`);
        const url = String(l.url || '');
        const ok = /^https?:\/\//i.test(url) || (/^[a-z0-9][a-z0-9._\/-]*\/?$/i.test(url) && !url.includes('..'));
        assert.ok(ok, `${id} link url`);
      });
    }
    if (p.photo) {
      assert.ok(fs.existsSync(path.join(__dirname, '..', p.photo)), `${id} photo missing: ${p.photo}`);
      assert.match(p.photoSource || '', /^https?:\/\//, `${id} photo needs a photoSource URL`);
    }
  });
});

test('newspaper clippings point at real people', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  CLIPPINGS.forEach(c => {
    assert.ok(PEOPLE[c.person_id], c.person_id);
    assert.ok(c.publication && c.text_excerpt);
    if (c.image_file) assert.ok(fs.existsSync(path.join(__dirname, '..', c.image_file)), c.image_file);
    if (c.source_url) assert.match(c.source_url, /^https?:\/\//);
  });
});

test('every person is connected to Franklin', () => {
  const G = F.buildGraph(PEOPLE, COUPLES);
  Object.keys(PEOPLE).forEach(id => {
    assert.ok(F.findPath(G, 'franklin', id), `${id} is not connected to Franklin`);
  });
});

test('birth dates and places are only recorded for people who have died', () => {
  Object.entries(PEOPLE).forEach(([id, p]) => {
    if (p.born) assert.ok(p.died, `${id} has a birth date or place without a death record`);
  });
});

test('Pauline is recorded under her maiden name McNeal', () => {
  const p = PEOPLE.pauline_eccher;
  assert.ok(p, 'pauline_eccher id is kept so ?root= links keep working');
  assert.strictEqual(p.name, 'Pauline McNeal');
  assert.strictEqual(p.initials, 'PM');
  assert.strictEqual(p.branch, 'pauline');
  assert.strictEqual(p.notes, 'Married name Eccher.');
  assert.ok(!p.born && !p.died, 'privacy rule: no birth dates or places for Pauline');
  assert.deepStrictEqual(p.sources, [
    '23andMe family tree',
    'Obituary of Shirley Jean McNeal Wagner, Alva Review-Courier, Oct 8, 2021',
    'Obituary of Freddie McNeal, Post Independent, Feb 3, 2022',
  ]);
  assert.deepStrictEqual(p.links, [
    { label: 'Obituary of Shirley Jean McNeal Wagner, Alva Review-Courier, Oct 8, 2021', url: 'https://www.okcemeteries.net/woods/freedom/wagnersjmmore.htm' },
    { label: 'Obituary of Freddie McNeal, Post Independent, Feb 3, 2022', url: 'https://www.postindependent.com/news/obituaries/obituary-freddie-mcneal/' },
  ]);
  assert.doesNotMatch(JSON.stringify(PEOPLE), /maiden name isn't recorded|Maiden name not recorded/i);
});
