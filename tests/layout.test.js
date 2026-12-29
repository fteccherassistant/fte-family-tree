// Run: node --test tests/
const test = require('node:test');
const assert = require('node:assert');
const { PEOPLE, COUPLES } = require('../data.js');
const F = require('../family.js');

const LAYOUT = { slot: 160, row: 240, gap: 34 };

function views() {
  return [{ name: 'main', people: PEOPLE, couples: COUPLES, root: 'franklin' }];
}

function siblingGroups(G) {
  const seen = new Set();
  const groups = [];
  G.ids.forEach(id => {
    if (seen.has(id) || !(G.parents[id] || []).length) return;
    const group = [];
    const stack = [id];
    while (stack.length) {
      const n = stack.pop();
      if (seen.has(n)) continue;
      seen.add(n);
      group.push(n);
      (G.siblings[n] || []).forEach(s => stack.push(s));
    }
    if (group.length >= 2) groups.push(group);
  });
  return groups;
}

function marriedOut(G, people, kids, id) {
  return (G.spouses[id] || []).some(s => people[s] && !kids.includes(s));
}

test('adjacent people on every generation keep a full slot of space', () => {
  views().forEach(view => {
    const L = F.layout(view.people, view.couples, { ...LAYOUT, root: view.root });
    const rows = {};
    Object.entries(L.pos).forEach(([id, p]) => (rows[p.gen] = rows[p.gen] || []).push([id, p.x]));
    Object.entries(rows).forEach(([gen, row]) => {
      row.sort((a, b) => a[1] - b[1]);
      for (let i = 1; i < row.length; i++) {
        const gap = row[i][1] - row[i - 1][1];
        assert.ok(gap >= LAYOUT.slot, `${view.name} gen ${gen}: ${row[i - 1][0]} and ${row[i][0]} are ${gap} apart`);
      }
    });
  });
});

test('sibling groups stay in one home run unless a sibling married out', () => {
  views().forEach(view => {
    const G = F.buildGraph(view.people, view.couples);
    const L = F.layout(view.people, view.couples, { ...LAYOUT, root: view.root });
    siblingGroups(G).forEach(group => {
      const kids = group.filter(id => L.pos[id]);
      if (kids.length < 2) return;
      const gen = L.pos[kids[0]].gen;
      const related = new Set(kids);
      kids.forEach(k => (G.spouses[k] || []).forEach(s => {
        if (!L.pos[s] || L.pos[s].gen !== gen) return;
        related.add(s);
        (G.spouses[s] || []).forEach(other => {
          if (L.pos[other] && L.pos[other].gen === gen) related.add(other);
        });
      }));
      const row = G.ids.filter(id => L.pos[id] && L.pos[id].gen === gen).sort((a, b) => L.pos[a].x - L.pos[b].x);
      const runs = [];
      let open = null;
      row.forEach(id => {
        if (!related.has(id)) { open = null; return; }
        if (!open) { open = [id]; runs.push(open); }
        else open.push(id);
      });
      const homeRuns = runs.filter(run => run.some(id => kids.includes(id) && !marriedOut(G, view.people, kids, id)));
      assert.ok(homeRuns.length <= 1, `${view.name}: ${kids.join(', ')} split into ${homeRuns.map(r => r.join('+')).join(' | ')}`);
      if (homeRuns.length === 1) {
        const lo = Math.min(...homeRuns[0].map(id => L.pos[id].x));
        const hi = Math.max(...homeRuns[0].map(id => L.pos[id].x));
        row.forEach(id => {
          if (related.has(id)) return;
          assert.ok(L.pos[id].x < lo || L.pos[id].x > hi, `${view.name}: ${id} sits inside sibling group ${kids.join(', ')}`);
        });
      }
    });
  });
});

test('connectors meet the circles and drop straight to a square bar', () => {
  const G = F.buildGraph(PEOPLE, COUPLES);
  const L = F.layout(PEOPLE, COUPLES, { slot: 160, row: 240, gap: 34, root: 'franklin' });
  const R = 28;
  const routes = F.routeFamilies(G.families, L.pos, { radiusOf: () => R });
  routes.forEach(r => {
    if (r.couple) assert.doesNotMatch(r.couple, /[QC]/, 'couple line is straight');
    if (r.kids) assert.doesNotMatch(r.kids.d, /[QC]/, 'child bus has square corners');
  });
  const parents = routes.find(r => r.kids && r.kids.drops.some(d => d.id === 'franklin'));
  const b = L.pos.douglas_eccher, m = L.pos.lori_tucker;
  const left = b.x <= m.x ? b : m;
  const right = b.x <= m.x ? m : b;
  const r1 = n => Math.round(n * 10) / 10;
  const mid = (b.x + m.x) / 2;
  const bus = r1(parents.kids.bus);
  assert.strictEqual(parents.couple, `M${r1(left.x + R)},${r1(left.y)} H${r1(right.x - R)}`);
  assert.match(parents.kids.d, new RegExp(`M${r1(mid)},${r1(b.y)} V${bus}`));
  const xs = parents.kids.drops.map(d => d.x);
  const lo = Math.min(mid, ...xs), hi = Math.max(mid, ...xs);
  assert.match(parents.kids.d, new RegExp(`M${r1(lo)},${bus} H${r1(hi)}`));
  parents.kids.drops.forEach(d => {
    assert.match(parents.kids.d, new RegExp(`M${r1(d.x)},${bus} V${r1(d.y - R)}`));
  });
  const row = routes.filter(r => r.kids && Math.abs(r.kids.py - parents.kids.py) < 1);
  assert.strictEqual(new Set(row.map(r => r.kids.bus)).size, 1, 'no offset jog on one parent row');
});
