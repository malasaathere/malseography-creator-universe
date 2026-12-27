// Two people, or two devices, may change the works at once. Compared with the version both started from (base):
// what was changed here stays, and everything else follows the site. Works are matched by id, so moving one never mixes them up.
const eq = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const works = d => new Map(d.galleries.flatMap(g => g.items.filter(Boolean).map(w => [w.id, w])));
const layout = d => d.galleries.map(g => [g.id, g.items.map(w => w?.id ?? null)]);
const PICTURES = ['image', 'thumb', 'cover'];                           // framed together, so they travel together

function mergeWork(base, mine, site) {
    const out = { ...site }, take = keys => keys.forEach(k => { if (k in mine) out[k] = mine[k]; else delete out[k]; });
    if (PICTURES.some(k => !eq(mine[k], base[k]))) take(PICTURES);
    for (const k of new Set([...Object.keys(mine), ...Object.keys(base)])) if (!PICTURES.includes(k) && !eq(mine[k], base[k])) take([k]);
    return out;
}
export function merge(base, mine, site) {
    const B = works(base), M = works(mine), S = works(site), all = new Map();
    for (const id of new Set([...M.keys(), ...S.keys()])) {
        const b = B.get(id), m = M.get(id), s = S.get(id);
        if (m && s) all.set(id, mergeWork(b ?? s, m, s));
        else if (m && (!b || !eq(m, b))) all.set(id, m);                // new here, or removed on the site but edited here
        else if (s && !b) all.set(id, s);                               // new on the site
    }
    const moved = !eq(layout(mine), layout(base)), lead = moved ? mine : site, rest = moved ? site : mine, left = new Map(all);
    const galleries = lead.galleries.map(g => ({ ...g, items: g.items.map(w => { const x = w && left.get(w.id); if (x) left.delete(w.id); return x || null; }) }));
    for (const g of rest.galleries) for (const w of g.items) if (w && left.has(w.id)) {
        const to = galleries.find(x => x.id === g.id).items, k = to.indexOf(null);
        if (k < 0) to.push(left.get(w.id)); else to[k] = left.get(w.id);
        left.delete(w.id);
    }
    const orbit = (eq(mine.orbit, base.orbit) ? site : mine).orbit.filter(id => all.has(id));
    return { ...site, galleries, orbit };
}
