// Pure family logic: graph, generations, layout and relationship naming.
// No DOM here, so tests can run it in Node.
(function (root) {
  // People that the data does not connect to anyone in the main tree.
  // Layout only: puts each loose group next to a sensible neighbor in the
  // right row. This does not change any relationship.
  const LOOSE_ANCHORS = {};
  const BRANCH_ORDER = ['eccher', 'pauline', 'center', 'tucker', 'osborne', 'allred', 'sunter', 'sterlaker'];

  function buildGraph(PEOPLE, COUPLES) {
    const ids = Object.keys(PEOPLE);
    const parents = {}, children = {}, spouses = {};
    ids.forEach(id => { parents[id] = []; children[id] = []; spouses[id] = []; });
    const families = COUPLES.map(([a, b, kids], i) => ({ i, a, b, kids: kids || [] }));
    families.forEach(({ a, b, kids }) => {
      if (b) { if (!spouses[a].includes(b)) spouses[a].push(b); if (!spouses[b].includes(a)) spouses[b].push(a); }
      kids.forEach(k => {
        [a, b].forEach(p => { if (p) { if (!parents[k].includes(p)) parents[k].push(p); if (!children[p].includes(k)) children[p].push(k); } });
      });
    });
    const siblings = {};
    ids.forEach(id => {
      const s = new Set();
      parents[id].forEach(p => children[p].forEach(c => { if (c !== id) s.add(c); }));
      siblings[id] = [...s];
    });
    return { ids, parents, children, spouses, siblings, families };
  }

  // Generation number: Franklin = 0, parents = 1, grandparents = 2 ...
  function generations(G, start = 'franklin') {
    const gen = {};
    const flood = (seed, g0) => {
      gen[seed] = g0; const q = [seed];
      while (q.length) {
        const x = q.shift();
        const nb = [...G.spouses[x].map(y => [y, 0]), ...G.parents[x].map(y => [y, 1]), ...G.children[x].map(y => [y, -1])];
        nb.forEach(([y, d]) => { if (gen[y] === undefined) { gen[y] = gen[x] + d; q.push(y); } });
      }
    };
    flood(start, 0);
    let guard = 0;
    while (guard++ < 50) {
      let progressed = false;
      for (const [id, [anchor, off]] of Object.entries(LOOSE_ANCHORS)) {
        if (G.parents[id] && gen[id] === undefined && gen[anchor] !== undefined) { flood(id, gen[anchor] + off); progressed = true; }
      }
      if (!progressed) break;
    }
    G.ids.forEach(id => { if (gen[id] === undefined) flood(id, 0); });
    return gen;
  }

  // Least-squares placement of ordered blocks with fixed widths (no overlap).
  function packBlocks(desired, widths, gap) {
    // block i has center desired[i]; convert to left-edge offsets
    const n = desired.length; const off = []; let acc = 0;
    for (let i = 0; i < n; i++) { off.push(acc + widths[i] / 2); acc += widths[i] + gap; }
    const y = desired.map((d, i) => d - off[i]);
    const stack = []; // pool adjacent violators
    y.forEach(v => { stack.push({ sum: v, n: 1 }); while (stack.length > 1 && stack[stack.length - 2].sum / stack[stack.length - 2].n > stack[stack.length - 1].sum / stack[stack.length - 1].n) { const t = stack.pop(); stack[stack.length - 1].sum += t.sum; stack[stack.length - 1].n += t.n; } });
    const out = []; stack.forEach(s => { for (let k = 0; k < s.n; k++) out.push(s.sum / s.n); });
    return out.map((v, i) => v + off[i]);
  }

  function layout(PEOPLE, COUPLES, opts = {}) {
    const SLOT = opts.slot || 150, ROW = opts.row || 230, GAP = opts.gap || 30;
    const G = buildGraph(PEOPLE, COUPLES);
    const focus = opts.root || 'franklin';
    const gen = generations(G, focus);
    const index = new Map(G.ids.map((id, i) => [id, i]));
    const parentsOfFocus = G.parents[focus] || [];
    const dad = parentsOfFocus.find(p => PEOPLE[p] && PEOPLE[p].gender === 'M') || parentsOfFocus[0] || null;
    const mom = parentsOfFocus.find(p => p !== dad) || null;
    const ancestorsOf = id => {
      const s = new Set();
      const walk = x => { if (!x || s.has(x)) return; s.add(x); (G.parents[x] || []).forEach(walk); };
      walk(id); return s;
    };
    const patAnc = dad ? ancestorsOf(dad) : new Set();
    const matAnc = mom ? ancestorsOf(mom) : new Set();

    const birthFam = {};
    G.families.forEach(f => (f.kids || []).forEach(k => { if (!birthFam[k]) birthFam[k] = f; }));
    const couplePrimary = (a, b) => {
      if (!b) return a;
      if (a === dad || b === dad) return dad;
      const aP = (G.parents[a] || []).length, bP = (G.parents[b] || []).length;
      if (aP && !bP) return a;
      if (bP && !aP) return b;
      if (patAnc.has(a) && !patAnc.has(b)) return a;
      if (patAnc.has(b) && !patAnc.has(a)) return b;
      return index.get(a) <= index.get(b) ? a : b;
    };
    const birthPrimary = id => {
      const f = birthFam[id];
      if (!f) return null;
      return couplePrimary(f.a, f.b);
    };

    // One node per primary person. Spouses sit beside them. Children keep data.js order.
    const isSecondaryOnly = id => {
      const fams = G.families.filter(f => f.a === id || f.b === id);
      if (!fams.length) return false;
      return fams.every(f => f.b && couplePrimary(f.a, f.b) !== id);
    };
    // Someone who is the secondary partner in any couple joins that partner's
    // node. Their own other partners (where they are primary) come along.
    const isSecondary = id => isSecondaryOnly(id) || G.families.some(f => f.b && (f.a === id || f.b === id) && couplePrimary(f.a, f.b) !== id);
    const nodeOf = {};
    const makeNode = id => {
      if (nodeOf[id]) return nodeOf[id];
      const spouses = [];
      G.families.forEach(f => {
        if (f.b && couplePrimary(f.a, f.b) === id) {
          const other = f.a === id ? f.b : f.a;
          if (!spouses.includes(other)) spouses.push(other);
        }
      });
      spouses.sort((a, b) => index.get(a) - index.get(b));
      let members;
      // Two partners sit either side; any further partners continue to the right.
      if (spouses.length >= 2) members = [spouses[0], id, ...spouses.slice(1)];
      else if (spouses.length === 1) members = index.get(spouses[0]) < index.get(id) ? [spouses[0], id] : [id, spouses[0]];
      else members = [id];
      const kids = [];
      const heads = [id];
      spouses.slice().forEach(sp => {
        G.families.forEach(f => {
          if (f.b && (f.a === sp || f.b === sp) && couplePrimary(f.a, f.b) === sp) {
            const other = f.a === sp ? f.b : f.a;
            if (!members.includes(other)) members.push(other);
          }
        });
        heads.push(sp);
      });
      G.families.forEach(f => {
        if (!f.b && heads.includes(f.a)) kids.push(...f.kids);
        else if (f.b && heads.includes(couplePrimary(f.a, f.b))) kids.push(...f.kids);
      });
      const node = { id, members, kids: [], kidIds: kids };
      nodeOf[id] = node;
      members.forEach(m => { if (m !== id) nodeOf[m] = node; });
      return node;
    };
    G.ids.forEach(id => { if (!isSecondary(id) && !nodeOf[id]) makeNode(id); });
    Object.values(nodeOf).forEach(node => {
      if (node._wired) return;
      node._wired = true;
      const seen = new Set();
      node.kidIds.forEach(k => {
        const child = nodeOf[k];
        if (child && child !== node && !seen.has(child)) { seen.add(child); node.kids.push(child); }
      });
    });
    const nodes = [...new Set(Object.values(nodeOf))];
    const roots = nodes.filter(n => !birthPrimary(n.id) || !nodeOf[birthPrimary(n.id)] || nodeOf[birthPrimary(n.id)] === n);

    const measure = node => {
      node.kids.forEach(measure);
      const pW = node.members.length * SLOT;
      if (!node.kids.length) { node.w = pW; node.pad = 0; return; }
      let cursor = 0;
      node.kids.forEach(k => { k.off = cursor; cursor += k.w + GAP; });
      const cW = cursor - GAP;
      if (cW <= pW) {
        const extra = (pW - cW) / 2;
        node.kids.forEach(k => { k.off += extra; });
        node.w = pW; node.pad = 0;
      } else {
        node.w = cW; node.pad = (cW - pW) / 2;
      }
    };
    const x = {};
    const assign = (node, left) => {
      node.members.forEach((id, i) => { x[id] = left + node.pad + SLOT / 2 + i * SLOT; });
      node.kids.forEach(k => assign(k, left + k.off));
    };
    // Place the focus line first (paternal ancestors through the father), then
    // attach every other tree beside the spouse who joins it, so maternal
    // ancestors sit to the right and branches stay contiguous.
    const containsFocusLine = node => {
      const seen = new Set();
      const walk = n => {
        if (!n || seen.has(n)) return false;
        seen.add(n);
        if (n.members.includes(focus) || n.members.includes(dad)) return true;
        return n.kids.some(walk);
      };
      return walk(node);
    };
    roots.forEach(measure);
    const focusRoots = roots.filter(containsFocusLine).sort((a, b) => index.get(a.id) - index.get(b.id));
    const otherRoots = roots.filter(n => !focusRoots.includes(n)).sort((a, b) => index.get(a.id) - index.get(b.id));
    let cursor = 0;
    focusRoots.forEach(n => { assign(n, cursor); cursor += n.w + GAP; });
    const placed = new Set(Object.keys(x));
    const shiftTree = (node, delta) => {
      const seen = new Set();
      const walk = n => {
        if (!n || seen.has(n)) return;
        seen.add(n);
        n.members.forEach(id => { if (x[id] !== undefined) x[id] += delta; });
        n.kids.forEach(walk);
      };
      walk(node);
    };
    const attach = node => {
      assign(node, 0);
      const link = node.members.find(id => (G.spouses[id] || []).some(s => placed.has(s)));
      if (link) {
        const partner = G.spouses[link].find(s => placed.has(s));
        const want = x[partner] + (index.get(link) < index.get(partner) ? -SLOT : SLOT);
        shiftTree(node, want - x[link]);
      } else {
        const min = Math.min(...node.members.map(id => x[id]));
        const right = Math.max(...Object.values(x), 0);
        shiftTree(node, right + GAP + SLOT - min);
      }
      node.members.forEach(id => placed.add(id));
      const addKids = n => { n.members.forEach(id => placed.add(id)); n.kids.forEach(addKids); };
      addKids(node);
    };
    otherRoots.forEach(attach);
    G.ids.forEach(id => { if (x[id] === undefined) x[id] = cursor; });
    // Keep partners adjacent and stop people from sitting on top of each other.
    const genKeys = [...new Set(Object.values(gen))].sort((a, b) => b - a);
    genKeys.forEach(g => {
      const row = G.ids.filter(id => gen[id] === g);
      const seen = new Set();
      const blocks = [];
      row.forEach(id => {
        if (seen.has(id)) return;
        const block = [];
        const st = [id];
        while (st.length) {
          const n = st.pop();
          if (seen.has(n) || gen[n] !== g) continue;
          seen.add(n); block.push(n);
          (G.spouses[n] || []).forEach(s => { if (gen[s] === g) st.push(s); });
        }
        block.sort((a, b) => x[a] - x[b]);
        blocks.push(block);
      });
      blocks.sort((a, b) => x[a[0]] - x[b[0]]);
      for (let i = 1; i < blocks.length; i++) {
        const prevRight = Math.max(...blocks[i - 1].map(id => x[id]));
        const left = Math.min(...blocks[i].map(id => x[id]));
        const need = prevRight + SLOT;
        if (left < need - 0.1) {
          const delta = need - left;
          for (let j = i; j < blocks.length; j++) blocks[j].forEach(id => { x[id] += delta; });
        }
      }
    });
    const compact = () => {
      const all = [...new Set(Object.values(x).map(v => Math.round(v)))].sort((a, b) => a - b);
      const maxGap = SLOT * 1.6;
      const cuts = [];
      for (let i = 1; i < all.length; i++) { const gap = all[i] - all[i - 1]; if (gap > maxGap) cuts.push([all[i - 1], gap - maxGap]); }
      if (!cuts.length) return;
      Object.keys(x).forEach(id => { let d = 0; cuts.forEach(([at, by]) => { if (x[id] > at + 1) d += by; }); x[id] -= d; });
    };
    compact();
    const minX = Math.min(...Object.values(x));
    const pos = {}; const top = genKeys[0];
    G.ids.forEach(id => { pos[id] = { x: x[id] - minX + SLOT, y: (top - gen[id]) * ROW + 120, gen: gen[id] }; });
    return { G, gen, pos, genKeys, SLOT, ROW };
  }

  const ord = n => n === 1 ? '' : n === 2 ? '2nd ' : n === 3 ? '3rd ' : n + 'th ';
  const greats = n => n <= 0 ? '' : n === 1 ? 'great-' : ord(n) + 'great-';
  function kinTerm(up, down, gender) {
    const F = gender === 'F', M = gender === 'M';
    const g = (m, f, x) => M ? m : F ? f : x;
    if (up === 0 && down === 0) return 'self';
    if (down === 0) return up === 1 ? g('father', 'mother', 'parent') : greats(up - 2) + g('grandfather', 'grandmother', 'grandparent');
    if (up === 0) return down === 1 ? g('son', 'daughter', 'child') : greats(down - 2) + g('grandson', 'granddaughter', 'grandchild');
    if (up === 1 && down === 1) return g('brother', 'sister', 'sibling');
    if (up === 1) return (down === 2 ? '' : greats(down - 3) + 'grand') + g('nephew', 'niece', 'niece/nephew');
    if (down === 1) return greats(up - 2) + g('uncle', 'aunt', 'aunt/uncle');
    const deg = Math.min(up, down) - 1, rem = Math.abs(up - down);
    const remTxt = rem === 0 ? '' : rem === 1 ? ' once removed' : rem === 2 ? ' twice removed' : ` ${rem} times removed`;
    return `${deg === 1 ? '1st' : ord(deg).trim()} cousin${remTxt}`;
  }

  // Shortest path between two people over parent/child/partner links.
  function findPath(G, from, to) {
    if (from === to) return [{ id: from }];
    const prev = { [from]: null }; const q = [from];
    while (q.length) {
      const x = q.shift();
      const nb = [...G.parents[x].map(y => [y, 'parent']), ...G.children[x].map(y => [y, 'child']), ...G.spouses[x].map(y => [y, 'partner'])];
      for (const [y, how] of nb) {
        if (y in prev) continue; prev[y] = { x, how };
        if (y === to) { const path = [{ id: to, how }]; let c = x; while (c !== from) { path.unshift({ id: c, how: prev[c].how }); c = prev[c].x; } path.unshift({ id: from }); return path; }
        q.push(y);
      }
    }
    return null;
  }

  // Blood relationship via nearest common ancestor; returns null if none.
  function bloodRelation(G, PEOPLE, from, to) {
    const depth = (s) => { const d = { [s]: 0 }; const q = [s]; while (q.length) { const x = q.shift(); G.parents[x].forEach(p => { if (!(p in d)) { d[p] = d[x] + 1; q.push(p); } }); } return d; };
    const a = depth(from), b = depth(to);
    let best = null;
    Object.keys(a).forEach(k => { if (k in b) { const s = a[k] + b[k]; if (!best || s < best.s) best = { s, up: a[k], down: b[k], via: k }; } });
    if (!best) return null;
    let term = kinTerm(best.up, best.down, PEOPLE[to].gender);
    // half relation: siblings-level share only one parent
    if (best.up >= 1 && best.down >= 1) {
      const shared = Object.keys(a).filter(k => k in b && a[k] === best.up && b[k] === best.down);
      if (shared.length === 1 && G.spouses[best.via].length) {
        const sp = G.spouses[best.via];
        const coupleKnown = sp.some(s => s in a && s in b && a[s] === best.up && b[s] === best.down);
        if (!coupleKnown) term = 'half ' + term;
      }
    }
    return { term, up: best.up, down: best.down, via: best.via };
  }

  function describe(G, PEOPLE, from, to) {
    const blood = bloodRelation(G, PEOPLE, from, to);
    const path = findPath(G, from, to);
    let term = blood ? blood.term : null;
    if (!term && path) term = path.some(s => s.how === 'partner') ? 'related by marriage' : 'related';
    return { term, blood, path };
  }

  // One grandparent's side: their ancestors, those ancestors' descendants
  // (siblings, cousins, and their own children), plus spouses of that blood
  // family. A spouse's own parents and other lines stay out.
  function sideOf(PEOPLE, COUPLES, roots) {
    const G = buildGraph(PEOPLE, COUPLES);
    const ancestors = new Set();
    const up = id => {
      if (!id || ancestors.has(id)) return;
      ancestors.add(id);
      (G.parents[id] || []).forEach(up);
    };
    roots.forEach(up);
    const blood = new Set();
    const down = id => {
      if (!id || blood.has(id)) return;
      blood.add(id);
      (G.children[id] || []).forEach(down);
    };
    ancestors.forEach(id => {
      if (!(G.parents[id] || []).some(p => ancestors.has(p))) down(id);
    });
    const keep = new Set(blood);
    blood.forEach(id => (G.spouses[id] || []).forEach(s => keep.add(s)));
    const people = {};
    Object.keys(PEOPLE).forEach(id => { if (keep.has(id)) people[id] = PEOPLE[id]; });
    const couples = [];
    COUPLES.forEach(([a, b, kids]) => {
      let A = a, B = b;
      if (!keep.has(A) && B && keep.has(B)) { A = B; B = a; }
      if (!keep.has(A)) return;
      couples.push([A, B && keep.has(B) ? B : null, (kids || []).filter(k => keep.has(k))]);
    });
    return { people, couples, ids: Object.keys(people) };
  }

  // Spouse / in-law of someone whose blood term to the root is `blood`.
  function inLawFromKin(blood, gender, asPartner) {
    const pick = (m, f, x) => gender === 'M' ? m : gender === 'F' ? f : x;
    if (blood.up === 0 && blood.down === 1) return pick('son-in-law', 'daughter-in-law', 'child-in-law');
    if (blood.up === 0 && blood.down > 1) return greats(blood.down - 2) + pick('grandson-in-law', 'granddaughter-in-law', 'grandchild-in-law');
    if (blood.up === 1 && blood.down === 1) return pick('brother-in-law', 'sister-in-law', 'sibling-in-law');
    if (blood.down === 1) return greats(blood.up - 2) + pick('uncle by marriage', 'aunt by marriage', 'relative by marriage');
    if (blood.up > 1 && blood.down > 1) return blood.term + "'s " + (asPartner ? 'partner' : pick('husband', 'wife', 'spouse'));
    return asPartner ? 'partner' : 'relative by marriage';
  }

  // Kinship of id as seen from root. Blood terms match describe(); spouses and
  // in-laws are named too. The root is YOU.
  function relLabel(G, PEOPLE, root, id) {
    if (!PEOPLE[root] || !PEOPLE[id]) return 'not linked';
    if (id === root) return 'YOU';
    const blood = bloodRelation(G, PEOPLE, root, id);
    if (blood) return blood.term;
    const g = PEOPLE[id].gender;
    const pick = (m, f, x) => g === 'M' ? m : g === 'F' ? f : x;
    const rootSpouses = G.spouses[root] || [];
    const asPartner = !!PEOPLE[id].partner;
    if (rootSpouses.includes(id)) return asPartner ? 'partner' : pick('husband', 'wife', 'spouse');
    for (const s of (G.spouses[id] || [])) {
      const b = bloodRelation(G, PEOPLE, root, s);
      if (b) return inLawFromKin(b, g, asPartner);
    }
    for (const sib of (G.siblings[id] || [])) {
      if (sib === root || rootSpouses.includes(sib)) return pick('brother-in-law', 'sister-in-law', 'sibling-in-law');
    }
    for (const child of (G.children[id] || [])) {
      if (rootSpouses.includes(child)) return pick('father-in-law', 'mother-in-law', 'parent-in-law');
    }
    for (const p of (G.parents[id] || [])) {
      if (rootSpouses.includes(p)) return pick('stepson', 'stepdaughter', 'stepchild');
    }
    if (findPath(G, root, id)) return 'relative by marriage';
    return 'not linked';
  }

  // Optional side-trees (see Max Greenwald's original for examples). None yet.
  const GIFT_VIEWS = {};

  // One bus per family. The parent stem drops straight down to a horizontal
  // sibling bar (square corner). Lines stop at each circle's edge.
  function familyBusPath(k) {
    const bus = round1(k.bus);
    const top = round1(k.stemTop);
    const px = round1(k.px);
    let d = `M${px},${top} V${bus}`;
    if (k.hi - k.lo > 0.5) d += ` M${round1(k.lo)},${bus} H${round1(k.hi)}`;
    k.drops.forEach(p => {
      const end = round1(p.y - p.r);
      if (end > bus + 0.5) d += ` M${round1(p.x)},${bus} V${end}`;
    });
    return d;
  }

  function routeFamilies(families, pos, opts = {}) {
    const radiusOf = opts.radiusOf || (() => opts.nodeRadius == null ? 28 : opts.nodeRadius);
    const CLEAR = opts.clearBelow == null ? 112 : opts.clearBelow;
    const routes = (families || []).map(f => {
      const a = pos[f.a];
      const b = f.b ? pos[f.b] : null;
      let couple = null;
      if (b) {
        const leftId = a.x <= b.x ? f.a : f.b;
        const rightId = a.x <= b.x ? f.b : f.a;
        const left = pos[leftId];
        const right = pos[rightId];
        const x1 = left.x + radiusOf(leftId);
        const x2 = right.x - radiusOf(rightId);
        if (x2 > x1 + 0.5) couple = `M${round1(x1)},${round1(left.y)} H${round1(x2)}`;
      }
      let kids = null;
      if (f.kids && f.kids.length) {
        const px = b ? (a.x + b.x) / 2 : a.x;
        const py = a.y;
        const drops = f.kids.map(id => ({ id, x: pos[id].x, y: pos[id].y, r: radiusOf(id) }));
        const xs = drops.map(p => p.x);
        kids = {
          px, py,
          ky: Math.min(...drops.map(p => p.y)),
          lo: Math.min(px, ...xs),
          hi: Math.max(px, ...xs),
          drops,
          row: Math.round(py),
          stemTop: b ? py : py + radiusOf(f.a),
        };
      }
      return { i: f.i, couple, kids };
    });
    const rows = {};
    routes.forEach(r => { if (r.kids) (rows[r.kids.row] = rows[r.kids.row] || []).push(r); });
    Object.values(rows).forEach(list => {
      const py = list[0].kids.py;
      const ceiling = Math.min(...list.flatMap(r => r.kids.drops.map(p => p.y - p.r))) - 12;
      let y = py + CLEAR;
      if (y > ceiling) y = ceiling;
      const stem = Math.max(...list.map(r => r.kids.stemTop));
      if (y < stem + 8) y = stem + 8;
      list.forEach(r => {
        r.kids.bus = y;
        r.kids.d = familyBusPath(r.kids);
      });
    });
    return routes;
  }

  function round1(n) { return Math.round(n * 10) / 10; }

  // First view. The main tree frames Franklin. A gift tree frames its center
  // couple (the filter roots) at that same zoom, not the whole tree.
  function openingFrame(view, pos, opts = {}) {
    const k = opts.mobile ? 0.62 : 0.8;
    if (!view) {
      const id = opts.person;
      const row = opts.row || 240;
      return { x: pos[id].x, y: pos[id].y - row * 0.45, k };
    }
    const ids = (view.filterRoots || [view.root]).filter(id => pos[id]);
    const use = ids.length ? ids : [view.root];
    const x = use.reduce((s, id) => s + pos[id].x, 0) / use.length;
    const y = use.reduce((s, id) => s + pos[id].y, 0) / use.length;
    return { x, y, k };
  }

  const api = { buildGraph, generations, layout, packBlocks, kinTerm, findPath, bloodRelation, describe, sideOf, relLabel, routeFamilies, openingFrame, GIFT_VIEWS, LOOSE_ANCHORS, BRANCH_ORDER };
  if (typeof module !== 'undefined') module.exports = api; else root.Family = api;
})(this);
