// The works studio: arrange, frame and publish the works on the site. Nothing here changes the site until Publish.
import * as gh from './github.js?v=3';
import * as crop from './crop.js?v=3';
import { merge } from './merge.js?v=3';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const COVER = 3 / 2;                                                    // the shape of the panels in orbit
const RING_MIN = 3, RING_MAX = 12;
const thumbShape = gid => gid === 'photography' ? 4 / 5 : 4 / 3;        // the shape of the gallery tiles
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
// the parts of a work's story, with headings that suit a photograph (journey-content.js shows the same ones)
const STORY = [['problem', 'The problem', 'The moment'], ['requirements', 'What it needed', 'The light'], ['approach', 'How I approached it', 'The frame'], ['outcome', 'What came out of it', 'The result']];

let doc = null, published = '', baseRev = '', view = 'orbit', busy = false;
const blobs = new Map(), urls = new Map(), past = [];

// ---------- pictures: the ones waiting on this device, or the ones already on the site ----------
function srcOf(path) {
    if (!path) return '';
    if (blobs.has(path)) { if (!urls.has(path)) urls.set(path, URL.createObjectURL(blobs.get(path))); return urls.get(path); }
    return '../' + path;
}
const rawOf = path => `https://raw.githubusercontent.com/${gh.OWNER}/${gh.REPO}/${gh.BRANCH}/${path}`;
// a picture published a moment ago may not be on the site yet, so fall back to the repository's own copy
document.addEventListener('error', e => { const i = e.target; if (i.tagName === 'IMG' && i.dataset.path && !i.dataset.raw) { i.dataset.raw = '1'; i.src = rawOf(i.dataset.path); } }, true);
const openPic = path => crop.open(srcOf(path)).catch(() => crop.open(rawOf(path)));
const pic = path => `<img src="${esc(srcOf(path))}" data-path="${esc(path)}" alt="" draggable="false">`;
function keep(blob, id, kind) {
    const path = `${gh.PIC_DIR}${id}-${kind}-${uid()}.${blob.type === 'image/webp' ? 'webp' : 'jpg'}`;
    blobs.set(path, blob); return path;
}

// ---------- the works ----------
const gal = id => doc.galleries.find(g => g.id === id);
function find(id) { for (const g of doc.galleries) { const i = g.items.findIndex(w => w?.id === id); if (i >= 0) return { g, i, w: g.items[i] }; } return null; }
const thumbOf = w => w.thumb?.file || w.image, coverOf = w => w.cover?.file || w.image;
const usedPics = d => { const s = new Set(); for (const g of d.galleries) for (const w of g.items) if (w) [w.image, w.thumb?.file, w.thumb?.src, w.cover?.file, w.cover?.src].forEach(p => p && s.add(p)); return s; };
// every tile of a gallery is a real place, so a work can sit anywhere among the empty ones
function normal(d) { for (const g of d.galleries) while (g.items.length < g.slots) g.items.push(null); return d; }
function forSite(d) {
    const out = structuredClone(d);
    for (const g of out.galleries) { g.slots = g.items.length; while (g.items.length && !g.items.at(-1)) g.items.pop(); }
    return out;
}
const same = () => { const d = forSite(doc); d.rev = baseRev; return JSON.stringify(d) === published; };

function change(fn, message) {
    past.push(JSON.stringify(doc)); if (past.length > 60) past.shift();
    fn(); draw(); save();
    if (message) toast(message, true);
}
function undo() { if (!past.length) return; doc = JSON.parse(past.pop()); draw(); save(); hideToast(); }

// ---------- unfinished work stays on this device ----------
const db = new Promise((ok, no) => { const r = indexedDB.open('works-studio', 1); r.onupgradeneeded = () => r.result.createObjectStore('draft'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const inDb = async (mode, fn) => { const s = (await db).transaction('draft', mode).objectStore('draft'); return new Promise((ok, no) => { const r = fn(s); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); };
let saving = Promise.resolve();
function save() {
    const used = usedPics(doc), clean = same();
    const draft = { doc: structuredClone(doc), baseRev, base: published, blobs: [...blobs].filter(([p]) => used.has(p)) };
    saving = saving.then(() => inDb('readwrite', s => clean ? s.delete('now') : s.put(draft, 'now')))
        .catch(() => toast('This browser couldn’t save your unfinished changes. Publish before you close this page.'));
}

// ---------- signing in ----------
const keyLink = `https://github.com/settings/personal-access-tokens/new?${new URLSearchParams({ name: 'Works studio', description: 'Lets the Works studio publish to the site', target_name: gh.OWNER, expires_in: '366', contents: 'write' })}`;
function gate(note = '') {
    const first = !gh.hasKey();
    $('app').hidden = true; $('gate').hidden = false;
    $('gate').innerHTML = `<form class="card${first ? ' wide' : ''}" novalidate>
        <img src="../assets/images/logo.png" alt="" width="44" height="44">
        <h1>Works studio</h1>
        ${note ? `<p class="note">${esc(note)}</p>` : ''}
        ${first ? `<p class="soft">Set up this device once. After that you only need your password.</p>
            <ol class="steps">
                <li><a href="${esc(keyLink)}" target="_blank" rel="noopener">Open GitHub’s key page</a> and sign in. The name and permission are already filled in.</li>
                <li>Under <b>Repository access</b>, choose <b>Only select repositories</b>, then <b>${gh.REPO}</b>.</li>
                <li>Press <b>Generate token</b>, copy the key and paste it here.</li>
            </ol>
            <label>Key from GitHub<input id="k" type="password" autocomplete="off" spellcheck="false" placeholder="github_pat_…" required></label>
            <label>Choose a password for this device<input id="p" type="password" autocomplete="new-password" minlength="8" required><small>At least 8 characters.</small></label>`
        : `<input type="text" autocomplete="username" value="${gh.OWNER}" hidden>
            <label>Password<input id="p" type="password" autocomplete="current-password" required></label>`}
        <p class="err" id="err" role="alert"></p>
        <button class="btn main big">${first ? 'Set up and open' : 'Open the studio'}</button>
        ${first ? '' : '<button type="button" class="link" id="again">Forgot it, or need a new key?</button>'}
    </form>`;
    const form = $('gate').querySelector('form'), err = $('err');
    form.querySelector('input:not([hidden])').focus();
    $('again')?.addEventListener('click', () => { gh.forget(); gate('Make a new key and choose a new password. Your unpublished changes are still here.'); });
    form.addEventListener('submit', async e => {
        e.preventDefault(); err.textContent = '';
        const p = $('p').value, k = $('k')?.value.trim();
        if (first && !k) { err.textContent = 'Paste the key from GitHub first.'; return $('k').focus(); }
        if (first && p.length < 8) { err.textContent = 'Choose a password with at least 8 characters.'; return $('p').focus(); }
        if (!p) { err.textContent = 'Type your password.'; return $('p').focus(); }
        const b = form.querySelector('.main'); b.disabled = true; b.textContent = 'Checking…';
        try { await (first ? gh.setUp(k, p) : gh.unlock(p)); await start(); }
        catch (x) {
            if (x.status === 401 && !first) { gh.forget(); return gate('Your GitHub key has expired or was deleted. Make a new one to carry on. Your unpublished changes are still here.'); }
            err.textContent = x.message; b.disabled = false; b.textContent = first ? 'Set up and open' : 'Open the studio';
        }
    });
}
function setBase(d) { baseRev = d.rev; published = JSON.stringify(forSite(normal(structuredClone(d)))); }
// the site's own changes since we started, and the unpublished ones here, in one version
function join(base, site) { const s = normal(site); doc = normal(merge(normal(base), doc, s)); setBase(s); past.length = 0; }
async function start() {
    let news = false;
    const site = await gh.load();
    setBase(site); doc = normal(site); past.length = 0;
    const draft = await inDb('readonly', s => s.get('now')).catch(() => null);
    if (draft) {
        doc = draft.doc; draft.blobs.forEach(([p, b]) => blobs.set(p, b));
        if (draft.baseRev !== baseRev) {                                // the site moved on since: bring its news in
            const base = draft.base ? JSON.parse(draft.base) : await gh.loadRev(draft.baseRev);
            if (base) { join(base, await gh.load()); news = true; } else baseRev = draft.baseRev;
        }
    }
    $('gate').hidden = true; $('gate').innerHTML = ''; $('app').hidden = false; draw();
    if (draft) { save(); toast(news ? 'Your unpublished changes are back, together with the newer texts from the site.' : 'Your unpublished changes are back.'); }
}

// ---------- the page ----------
const tile = (w, shape, meta) => `<button type="button" class="tile" data-id="${esc(w.id)}" aria-label="Edit ${esc(w.title)}">
        ${shape ? pic(shape) : '<span class="blank">Add a picture</span>'}
        <span class="cap"><b>${esc(w.title)}</b><i>${esc(meta)}</i></span><span class="pen" aria-hidden="true">Edit</span></button>`;
function draw() {
    const orbit = view === 'orbit', g = orbit ? null : gal(view);
    $('tabs').innerHTML = [['orbit', 'Works in orbit', doc.orbit.length], ...doc.galleries.map(x => [x.id, x.title, x.items.filter(Boolean).length])]
        .map(([id, t, n]) => `<button type="button" data-view="${id}"${id === view ? ' aria-current="page"' : ''}>${esc(t)}<small>${n}</small></button>`).join('');
    $('intro').innerHTML = orbit
        ? '<h1>Works in <em>orbit</em></h1><p>These panels circle you in chapter five, in this order. Drag to rearrange, or choose one to edit its cover.</p>'
        : `<h1>${esc(g.title)}</h1><p>These are the works in this gallery, in the order visitors see them. Drag a work to any tile, or onto another tab. Choose one to edit its thumbnail, or an empty tile to add a work.</p>`;
    $('grid').className = 'grid ' + (orbit ? 'is-orbit' : view === 'photography' ? 'is-tall' : '');
    $('grid').innerHTML = orbit
        ? doc.orbit.map((id, i) => { const { w, g } = find(id); return `<li data-k="${esc(id)}">${tile(w, coverOf(w), `${i + 1} · ${g.title}`)}</li>`; }).join('')
        : g.items.map((w, i) => w ? `<li data-k="${esc(w.id)}">${tile(w, thumbOf(w), [w.type, w.year].filter(Boolean).join(' · '))}</li>`
            : `<li data-k="empty-${i}"><button type="button" class="empty" data-slot="${i}" aria-label="Add a work to tile ${i + 1}"><span aria-hidden="true">+</span>Add a work</button></li>`).join('');
    if (orbit) {
        const rest = doc.galleries.flatMap(x => x.items.filter(w => w && coverOf(w) && !doc.orbit.includes(w.id)).map(w => ({ w, x })));
        $('under').innerHTML = `<h2>Not in orbit</h2>${rest.length ? `<ul class="rest">${rest.map(({ w, x }) => `<li>${pic(coverOf(w))}<span><b>${esc(w.title)}</b><i>${esc(x.title)}</i></span><button type="button" class="btn quiet" data-ring="${esc(w.id)}">Add</button></li>`).join('')}</ul>`
            : '<p>Every work with a picture is already in orbit. Add new works from a gallery tab.</p>'}`;
    } else {
        const spare = trailing(g);
        $('under').innerHTML = `<p>Only you see the empty tiles. Visitors see just the works.</p><div><button type="button" class="btn quiet" data-tiles="3">Add 3 empty tiles</button>
            <button type="button" class="btn quiet" data-tiles="-1"${spare ? '' : ' disabled'}>Remove the last empty tile</button></div>`;
    }
    status();
}
const trailing = g => { let n = 0; while (n < g.items.length && !g.items[g.items.length - 1 - n]) n++; return n; };
function status(text) {
    const clean = same();
    $('undo').disabled = !past.length || busy;
    $('publish').disabled = clean || busy;
    $('state').textContent = text ?? (clean ? 'Everything is published' : 'Changes not published yet');
}
$('tabs').addEventListener('click', e => { const b = e.target.closest('[data-view]'); if (b) { view = b.dataset.view; draw(); $('tabs').querySelector('[aria-current]').focus(); } });
$('undo').addEventListener('click', undo);
$('under').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.ring) addToRing(b.dataset.ring);
    if (b.dataset.tiles) change(() => { const n = +b.dataset.tiles, g = gal(view); if (n > 0) g.items.push(...Array(n).fill(null)); else g.items.pop(); });
});
function addToRing(id) {
    if (doc.orbit.length >= RING_MAX) return toast(`The orbit holds up to ${RING_MAX} works. Take one out first.`);
    change(() => doc.orbit.push(id));
}

// ---------- choosing files ----------
let picked = null;
const choose = fn => { picked = fn; $('file').value = ''; $('file').click(); };
$('file').addEventListener('change', () => { const f = $('file').files[0]; if (f) picked?.(f); });
let dragFrom = false;                                                   // the last press was a drag, so its click means nothing
$('grid').addEventListener('click', e => {
    if (dragFrom) { dragFrom = false; return; }
    const t = e.target.closest('.tile'), s = e.target.closest('.empty');
    if (t) edit(t.dataset.id);
    if (s) choose(f => addWork(f, +s.dataset.slot));
});
async function addWork(file, slot) {
    const gid = view;
    try {
        toast('Getting the picture ready…');
        const id = 'work-' + uid(), image = keep(await crop.take(file), id, 'picture');
        const name = file.name.replace(/\.\w+$/, '').replace(/[-_]+/g, ' ').trim();
        hideToast();
        edit(id, { gid, slot, w: { id, title: /^(img|dsc|image|screenshot|pxl|\d)/i.test(name) ? '' : name, type: '', year: '', image } });
    } catch (x) { toast(x.message); }
}
// files dropped from the computer land on the tile under the pointer
for (const type of ['dragover', 'drop']) document.addEventListener(type, e => {
    if (![...e.dataTransfer.types].includes('Files')) return;
    e.preventDefault();
    const s = e.target.closest?.('.empty');
    document.querySelectorAll('.is-over').forEach(x => x.classList.remove('is-over'));
    if (type === 'dragover') return s?.classList.add('is-over');
    const f = e.dataTransfer.files[0];
    if (!f || !doc) return;
    if ($('editor').open) return ed?.replace(f);
    if (view === 'orbit') return toast('Open a gallery tab first, then drop the picture on a tile.');
    let slot = s ? +s.dataset.slot : gal(view).items.indexOf(null);
    if (slot < 0) slot = gal(view).items.length;
    addWork(f, slot);
});

// ---------- dragging: pick a work up, the others make room, let go anywhere ----------
// onto an empty tile: it moves there. Onto another work: that one and its neighbours shift along.
function placed(list, from, to) {
    const a = [...list];
    if (a[to] === null) { a[to] = a[from]; a[from] = null; } else a.splice(to, 0, a.splice(from, 1)[0]);
    return a;
}
let drag = null;
const still = matchMedia('(prefers-reduced-motion: reduce)');
$('grid').addEventListener('pointerdown', e => {
    dragFrom = false;
    const t = e.target.closest('.tile'); if (!t || e.button || busy || drag) return;
    drag = { t, li: t.parentElement, id: e.pointerId, x: e.clientX, y: e.clientY, touch: e.pointerType !== 'mouse', on: false };
    if (drag.touch) drag.wait = setTimeout(lift, 260);                  // on a phone: hold to pick up, swipe to scroll
});
function lift() {
    const d = drag, box = d.t.getBoundingClientRect(), cells = [...$('grid').children];
    d.on = true; dragFrom = true;
    d.cells = cells.map(c => { const r = c.getBoundingClientRect(); return { l: r.left + scrollX, t: r.top + scrollY, r: r.right + scrollX, b: r.bottom + scrollY }; });
    d.keys = cells.map(c => c.dataset.k); d.nodes = new Map(cells.map(c => [c.dataset.k, c]));
    d.from = d.to = cells.indexOf(d.li);
    d.ghost = d.t.cloneNode(true); d.ghost.classList.add('ghost'); d.ghost.removeAttribute('data-id'); d.ghost.setAttribute('aria-hidden', 'true');
    Object.assign(d.ghost.style, { width: box.width + 'px', height: box.height + 'px', left: box.left + 'px', top: box.top + 'px' });
    document.body.append(d.ghost); d.li.classList.add('is-lifted'); document.documentElement.classList.add('dragging');
    d.sx = d.x; d.sy = d.y; navigator.vibrate?.(12);
    d.raf = requestAnimationFrame(edge);
}
function edge() {                                                       // near the top or bottom, the page follows
    if (!drag?.on) return;
    const m = 90, v = drag.y < m ? drag.y - m : drag.y > innerHeight - m ? drag.y - innerHeight + m : 0;
    if (v) { scrollBy(0, v / 6); over(); }
    drag.raf = requestAnimationFrame(edge);
}
function over() {
    const d = drag;
    d.ghost.style.transform = `translate(${d.x - d.sx}px, ${d.y - d.sy}px) scale(1.03)`;
    const tab = document.elementsFromPoint(d.x, d.y).find(n => n.dataset?.view);
    document.querySelectorAll('.tabs .is-over').forEach(b => b !== tab && b.classList.remove('is-over'));
    d.tab = tab && tab.dataset.view !== view ? tab.dataset.view : null;
    if (d.tab) tab.classList.add('is-over');
    const px = d.x + scrollX, py = d.y + scrollY;
    const k = d.tab ? d.from : d.cells.findIndex(c => px >= c.l && px <= c.r && py >= c.t && py <= c.b);
    if (k < 0 || k === d.to) return;
    d.to = k; arrange(order(d));
}
const order = d => placed(d.keys.map(k => k.startsWith('empty-') ? null : k), d.from, d.to);
function arrange(keys) {
    const d = drag, spare = d.keys.filter(k => k.startsWith('empty-')), was = new Map([...d.nodes].map(([k, n]) => [k, n.getBoundingClientRect()]));
    $('grid').append(...keys.map(k => d.nodes.get(k ?? spare.shift())));
    if (still.matches) return;
    for (const [k, n] of d.nodes) {
        n.getAnimations().forEach(a => a.cancel());
        const a = was.get(k), b = n.getBoundingClientRect();
        if (a.left !== b.left || a.top !== b.top) n.animate([{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px)` }, { transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.2,.7,.2,1)' });
    }
}
addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    const far = Math.hypot(e.clientX - drag.x, e.clientY - drag.y);
    if (!drag.on) {
        if (drag.touch) { if (far > 10) { clearTimeout(drag.wait); drag = null; } return; }
        if (far < 6) return;
        lift();
    }
    drag.x = e.clientX; drag.y = e.clientY; over();
});
// once a work is lifted, a finger moves it and not the page
document.addEventListener('touchmove', e => { if (drag?.on) e.preventDefault(); }, { passive: false });
document.addEventListener('contextmenu', e => { if (drag) e.preventDefault(); });
function drop(ok) {
    const d = drag; if (!d) return; drag = null; clearTimeout(d.wait); if (!d.on) return;
    cancelAnimationFrame(d.raf); d.ghost.remove(); document.documentElement.classList.remove('dragging');
    setTimeout(() => { dragFrom = false; }, 60);
    const id = d.keys[d.from];
    if (ok && d.tab) { draw(); return d.tab === 'orbit' ? toRing(id) : moveTo(id, d.tab); }
    if (!ok || d.to === d.from) return draw();
    const keys = order(d);
    change(() => { if (view === 'orbit') doc.orbit = keys; else { const g = gal(view), by = new Map(g.items.filter(Boolean).map(w => [w.id, w])); g.items = keys.map(k => k ? by.get(k) : null); } });
    $('grid').querySelector(`[data-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
}
addEventListener('pointerup', e => { if (drag && e.pointerId === drag.id) drop(true); });
addEventListener('pointercancel', e => { if (drag && e.pointerId === drag.id) drop(false); });
addEventListener('keydown', e => {
    if (e.key === 'Escape' && drag?.on) { e.preventDefault(); drop(false); dragFrom = true; }
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key === 'z' && doc && !$('editor').open && !/INPUT|TEXTAREA/.test(e.target.tagName)) { e.preventDefault(); undo(); }
    // the same from the keyboard: Shift and an arrow moves the chosen work one tile
    const t = e.target.closest?.('.tile'), step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (t && e.shiftKey && step && !busy) {
        e.preventDefault();
        const list = view === 'orbit' ? doc.orbit : gal(view).items, i = list.findIndex(w => (w?.id ?? w) === t.dataset.id), k = i + step, id = t.dataset.id;
        if (k < 0 || k >= list.length) return;
        change(() => { const n = placed(list, i, k); if (view === 'orbit') doc.orbit = n; else gal(view).items = n; });
        $('grid').querySelector(`[data-id="${CSS.escape(id)}"]`).focus();
    }
});
function toRing(id) {
    if (doc.orbit.includes(id)) return toast('This work is already in orbit.');
    if (!coverOf(find(id).w)) return toast('Give this work a picture first.');
    if (doc.orbit.length >= RING_MAX) return toast(`The orbit holds up to ${RING_MAX} works. Take one out first.`);
    change(() => doc.orbit.push(id), 'Added to the orbit.');
}
function settleIn(w, gid) { const a = gal(gid).items, k = a.indexOf(null); if (k < 0) a.push(w); else a[k] = w; }
function moveTo(id, gid) {
    change(() => { const at = find(id); at.g.items[at.i] = null; delete at.w.orbitType; settleIn(at.w, gid); }, `Moved to ${gal(gid).title}.`);
    reshape(id);
}
// galleries have different tile shapes, so a moved work's thumbnail is framed again for its new home
async function reshape(id) {
    const at = find(id); if (!at?.w.thumb?.file) return;
    const ar = thumbShape(at.g.id); if (at.w.thumb.ar === ar) return;
    try {
        const img = await openPic(at.w.thumb.src || at.w.image), e = crop.settle({ ...crop.START, ...at.w.thumb.edit }, img.width, img.height, ar, 1);
        const file = keep(await crop.render(img, e, ar), id, 'thumb'), now = find(id);
        if (now && thumbShape(now.g.id) === ar) { now.w.thumb = { ...now.w.thumb, file, edit: e, ar }; draw(); save(); }
    } catch { toast('Open this work once to frame its thumbnail for the new gallery.'); }
}

// ---------- the editor: frame the picture like a profile picture ----------
let ed = null;
function edit(id, fresh = null) {
    const at = fresh ? { g: gal(fresh.gid), w: fresh.w } : find(id), w = structuredClone(at.w), dlg = $('editor');
    const V = { thumb: { ...w.thumb, dirty: !!fresh }, cover: { ...w.cover, dirty: !!fresh } };
    for (const k in V) V[k].edit = { ...crop.START, ...V[k].edit };
    let side = view === 'orbit' ? 'cover' : 'thumb', gid = at.g.id, img = null, turn = 0, touched = !!fresh;
    const shape = () => side === 'cover' ? COVER : thumbShape(gid);
    const inRing = fresh ? false : doc.orbit.includes(id);
    dlg.innerHTML = `<form class="ed" novalidate>
        <header><h2 id="ed-title">${fresh ? 'Add a work' : 'Edit work'}</h2><button type="button" class="btn quiet" data-a="cancel">Cancel</button><button class="btn main" data-a="done">Done</button></header>
        <section class="stage-side">
            <div class="seg" role="group" aria-label="Which picture to frame"><button type="button" data-side="thumb">Gallery thumbnail</button><button type="button" data-side="cover">Orbit cover</button></div>
            <div class="stage"><canvas id="cv" tabindex="0" role="img" aria-label="Picture in its frame. Arrow keys move it, plus and minus zoom."></canvas>
                <button type="button" class="none" data-a="picture" hidden><span aria-hidden="true">+</span>Add a picture</button></div>
            <div class="tools">
                <label class="slide">Size<input type="range" id="zoom" min="0" max="1" step="0.001"></label>
                <label class="slide">Straighten<input type="range" id="tilt" min="-45" max="45" step="0.5"><output id="deg"></output></label>
                <div class="row"><button type="button" class="btn quiet" data-a="left">Rotate left</button><button type="button" class="btn quiet" data-a="right">Rotate right</button>
                    <button type="button" class="btn quiet" data-a="flip">Mirror</button><button type="button" class="btn quiet" data-a="reset">Reset</button></div>
            </div>
            <div class="row"><button type="button" class="btn quiet" data-a="picture">Change picture</button><button type="button" class="btn quiet" data-a="own" id="own"></button></div>
        </section>
        <section class="facts">
            <label>Title<input name="title" value="${esc(w.title)}" maxlength="80" required></label>
            <div class="two"><label>Kind of work<input name="type" value="${esc(w.type)}" maxlength="60" placeholder="Portrait"></label><label>Year<input name="year" value="${esc(w.year)}" maxlength="9" inputmode="numeric"></label></div>
            <label>Description<textarea name="description" rows="3" maxlength="600">${esc(w.description)}</textarea></label>
            <details class="story"${w.story ? ' open' : ''}><summary>Story below the picture</summary><p>Empty parts don’t show on the site.</p>
                ${STORY.map(([k, h]) => `<label><span data-story="${k}">${h}</span><textarea name="story-${k}" rows="4" maxlength="900">${esc(w.story?.[k])}</textarea></label>`).join('')}</details>
            <label>Video link<input name="video" type="url" value="${esc(w.video)}" placeholder="YouTube, Vimeo or Drive"></label>
            <label>Project link<input name="url" type="url" value="${esc(w.url)}" placeholder="https://"></label>
            <label>Gallery<select name="gallery">${doc.galleries.map(g => `<option value="${g.id}"${g.id === gid ? ' selected' : ''}>${esc(g.title)}</option>`).join('')}</select></label>
            <label class="check"><input type="checkbox" name="ring"${inRing ? ' checked' : ''}>Show in Works in orbit</label>
            <p class="err" role="alert" id="ed-err"></p>
            ${fresh ? '' : '<button type="button" class="btn danger" data-a="remove">Remove this work</button>'}
        </section></form>`;
    const form = dlg.querySelector('form'), cv = $('cv'), cx = cv.getContext('2d'), err = $('ed-err');
    const E = () => V[side].edit, F = {};
    const paint = () => {
        const box = cv.parentElement.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1), ar = shape();
        if (!box.width) return;
        cv.width = box.width * dpr; cv.height = box.height * dpr;
        F.w = Math.min(box.width - 48, (box.height - 48) * ar); F.h = F.w / ar; F.x = (box.width - F.w) / 2; F.y = (box.height - F.h) / 2;
        cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.clearRect(0, 0, box.width, box.height);
        if (!img) return;
        crop.draw(cx, img, E(), F.x, F.y, F.w, F.h);
        const hole = new Path2D(); hole.rect(0, 0, box.width, box.height); hole.roundRect(F.x, F.y, F.w, F.h, 12);
        cx.fillStyle = 'rgba(4, 17, 16, 0.72)'; cx.fill(hole, 'evenodd');
        if (F.grid) { cx.strokeStyle = 'rgba(255, 255, 255, 0.35)'; cx.lineWidth = 1; cx.beginPath();
            for (const k of [1, 2]) { cx.moveTo(F.x + F.w * k / 3, F.y); cx.lineTo(F.x + F.w * k / 3, F.y + F.h); cx.moveTo(F.x, F.y + F.h * k / 3); cx.lineTo(F.x + F.w, F.y + F.h * k / 3); } cx.stroke(); }
        cx.strokeStyle = '#f2d49a'; cx.lineWidth = 1.5; cx.beginPath(); cx.roundRect(F.x, F.y, F.w, F.h, 12); cx.stroke();
    };
    const tools = () => {
        const e = E(), quarter = Math.round(e.r / 90) * 90, own = !!V[side].src;
        $('zoom').value = Math.log(e.z) / Math.log(crop.MAX_ZOOM); $('tilt').value = e.r - quarter; $('deg').textContent = `${Math.round((e.r - quarter) * 2) / 2}°`;
        dlg.querySelectorAll('[data-side]').forEach(b => b.setAttribute('aria-pressed', b.dataset.side === side));
        dlg.querySelectorAll('.tools :is(input, button), #own').forEach(b => { b.disabled = !img; });
        dlg.querySelector('.none').hidden = !!(w.image || own);
        $('own').textContent = own ? 'Use the main picture here' : side === 'cover' ? 'Use another picture for the cover only' : 'Use another picture for the thumbnail only';
    };
    const headings = () => STORY.forEach(([k, h, photo]) => { dlg.querySelector(`[data-story=${k}]`).textContent = gid === 'photography' ? photo : h; });
    const refresh = () => { if (img) crop.settle(E(), img.width, img.height, shape(), 1); tools(); paint(); };
    const act = fn => { if (!img) return; fn(E()); V[side].dirty = touched = true; refresh(); };
    const show = async () => {
        const path = V[side].src || w.image, mine = ++turn; img = null; refresh();
        if (!path) return;
        try { const i = await openPic(path); if (mine === turn) { img = i; refresh(); } } catch (x) { if (mine === turn) err.textContent = x.message; }
    };
    const bring = async (file, only) => {
        err.textContent = '';
        try {
            const s = side, blob = await crop.take(file); touched = true;
            const path = keep(blob, w.id, only ? s : 'picture');
            if (only) Object.assign(V[s], { src: path, edit: { ...crop.START }, dirty: true });
            else { w.image = path; for (const k in V) if (!V[k].src) Object.assign(V[k], { edit: { ...crop.START }, dirty: true }); }
            await show();
        } catch (x) { err.textContent = x.message; }
    };
    const close = () => { ed = null; watch.disconnect(); dlg.close(); dlg.innerHTML = ''; };
    const leave = async () => { if (touched && !await ask('Leave without keeping these edits?', 'Leave', 'Keep editing')) return; close(); };
    ed = { replace: f => bring(f, false), leave };

    // one finger or the mouse moves it, two fingers or the wheel resize it
    const hands = new Map();
    cv.addEventListener('pointerdown', e => { if (!img) return; cv.setPointerCapture(e.pointerId); hands.set(e.pointerId, [e.clientX, e.clientY]); F.grid = true; paint(); });
    cv.addEventListener('pointermove', e => {
        if (!hands.has(e.pointerId) || !img) return;
        const was = [...hands.values()].map(p => [...p]); hands.set(e.pointerId, [e.clientX, e.clientY]); const now = [...hands.values()];
        const mid = p => [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length], [ax, ay] = mid(was), [bx, by] = mid(now);
        act(x => {
            crop.move(x, img, F.w, F.h, bx - ax, by - ay);
            if (now.length > 1) { const gap = p => Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]) || 1, r = cv.getBoundingClientRect(); crop.zoom(x, img, F.w, F.h, x.z * gap(now) / gap(was), bx - r.left - r.width / 2, by - r.top - r.height / 2); }
        });
    });
    const up = e => { hands.delete(e.pointerId); if (!hands.size) { F.grid = false; paint(); } };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', e => { e.preventDefault(); const r = cv.getBoundingClientRect(); act(x => crop.zoom(x, img, F.w, F.h, x.z * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002)), e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2)); }, { passive: false });
    cv.addEventListener('keydown', e => {
        const m = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, -8], ArrowDown: [0, 8] }[e.key], z = { '+': 1.08, '=': 1.08, '-': 1 / 1.08 }[e.key];
        if (m) { e.preventDefault(); act(x => crop.move(x, img, F.w, F.h, ...m)); }
        if (z) { e.preventDefault(); act(x => crop.zoom(x, img, F.w, F.h, x.z * z)); }
    });
    $('zoom').addEventListener('input', e => act(x => crop.zoom(x, img, F.w, F.h, crop.MAX_ZOOM ** +e.target.value)));
    $('tilt').addEventListener('input', e => { F.grid = true; act(x => { x.r = Math.round(x.r / 90) * 90 + +e.target.value; if (Math.abs(+e.target.value) === 45) x.r -= Math.sign(+e.target.value) * 0.01; }); });
    $('tilt').addEventListener('change', () => { F.grid = false; paint(); });
    form.addEventListener('input', e => { if (e.target.name) touched = true; if (e.target.name === 'gallery') { gid = e.target.value; if (V.thumb.file) V.thumb.dirty = true; headings(); refresh(); } });
    form.addEventListener('click', async e => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.side) { side = b.dataset.side; return show(); }
        const a = b.dataset.a;
        if (a === 'cancel') leave();
        if (a === 'left' || a === 'right') act(x => { x.r = (x.r + (a === 'left' ? -90 : 90)) % 360; });
        if (a === 'flip') act(x => { x.f = !x.f; x.r = -x.r; });
        if (a === 'reset') act(x => Object.assign(x, crop.START));
        if (a === 'picture') choose(f => bring(f, false));
        if (a === 'own') { if (V[side].src) { Object.assign(V[side], { src: undefined, edit: { ...crop.START }, dirty: true }); touched = true; show(); } else choose(f => bring(f, true)); }
        if (a === 'remove') {
            if (doc.orbit.includes(id) && doc.orbit.length <= RING_MIN) { err.textContent = `The orbit needs at least ${RING_MIN} works. Add another one to it first.`; return; }
            close(); change(() => { const x = find(id); x.g.items[x.i] = null; doc.orbit = doc.orbit.filter(o => o !== id); }, `“${w.title}” removed.`);
        }
    });
    form.addEventListener('submit', async e => {
        e.preventDefault(); err.textContent = '';
        const v = Object.fromEntries(new FormData(form)), no = (name, text) => { err.textContent = text; form.elements[name]?.focus(); };
        for (const k of ['title', 'type', 'year', 'description', 'video', 'url']) v[k] = v[k].trim();
        if (!v.title) return no('title', 'Give this work a title.');
        for (const k of ['video', 'url']) if (v[k] && v[k] !== (w[k] || '') && !/^https?:\/\/[^\s]+\.[^\s]+$/i.test(v[k])) return no(k, 'Paste the full link, starting with https://');
        const story = Object.fromEntries(STORY.map(([k]) => [k, v['story-' + k].trim()]).filter(([, t]) => t));
        // a new picture and a new title mean another work: its old words shouldn't stay behind unnoticed
        const kept = Object.keys(story).length && JSON.stringify(story) === JSON.stringify(w.story);
        if (!fresh && kept && v.title !== w.title && w.image !== at.w.image && await ask(`This looks like a different work now, but its story still belongs to “${w.title}”.`, 'Clear the old story', 'Keep it')) {
            STORY.forEach(([k]) => { form.elements['story-' + k].value = ''; delete story[k]; });
        }
        const ring = !!v.ring, was = !fresh && doc.orbit.includes(id);
        if (ring && !w.image && !V.cover.src) return no('ring', 'A work needs a picture before it can go in orbit.');
        if (ring && !was && doc.orbit.length >= RING_MAX) return no('ring', `The orbit holds up to ${RING_MAX} works. Take one out first.`);
        if (!ring && was && doc.orbit.length <= RING_MIN) return no('ring', `The orbit needs at least ${RING_MIN} works. Add another one to it first.`);
        const b = form.querySelector('[data-a=done]'); b.disabled = true; b.textContent = 'Saving…';
        try {
            for (const k of ['thumb', 'cover']) {
                const s = V[k], path = s.src || w.image; if (!s.dirty || !path) continue;
                const i = await openPic(path), ar = k === 'cover' ? COVER : thumbShape(gid), x = crop.settle({ ...s.edit }, i.width, i.height, ar, 1);
                w[k] = { file: keep(await crop.render(i, x, ar), w.id, k), edit: x, ar, ...(s.src ? { src: s.src } : {}) };
            }
        } catch (x) { err.textContent = x.message; b.disabled = false; b.textContent = 'Done'; return; }
        for (const k of ['title', 'type', 'year', 'description', 'video', 'url']) if (v[k] || k in w) w[k] = v[k];
        if (Object.keys(story).length) w.story = story; else delete w.story;
        close();
        if (!touched) return;
        change(() => {
            if (fresh) { const a = gal(gid).items; if (gid === fresh.gid && !a[fresh.slot]) a[fresh.slot] = w; else settleIn(w, gid); }
            else { const x = find(id); if (x.g.id === gid) x.g.items[x.i] = w; else { x.g.items[x.i] = null; delete w.orbitType; settleIn(w, gid); } }
            if (ring && !was) doc.orbit.push(w.id);
            if (!ring && was) doc.orbit = doc.orbit.filter(o => o !== w.id);
        });
    });
    headings(); dlg.showModal();
    const watch = new ResizeObserver(paint); watch.observe(cv.parentElement);
    show();
    if (fresh) form.elements.title.focus(); else cv.focus({ focusVisible: false });
}
$('editor').addEventListener('cancel', e => { e.preventDefault(); ed?.leave(); });

// ---------- questions and short messages ----------
function ask(text, yes, no) {
    const d = $('ask');
    d.innerHTML = `<p>${esc(text)}</p><div class="row"><button type="button" class="btn quiet" value="">${esc(no)}</button><button type="button" class="btn main" value="1">${esc(yes)}</button></div>`;
    d.showModal();
    return new Promise(ok => {
        const end = v => { d.onclick = d.oncancel = null; d.close(); ok(v); };
        d.onclick = e => { const b = e.target.closest('button'); if (b) end(!!b.value); };
        d.oncancel = e => { e.preventDefault(); end(false); };
    });
}
let toastT;
function toast(text, canUndo) {
    clearTimeout(toastT);
    $('toast').innerHTML = `<span>${esc(text)}</span>${canUndo ? '<button type="button">Undo</button>' : ''}`; $('toast').hidden = false;
    $('toast').querySelector('button')?.addEventListener('click', undo);
    toastT = setTimeout(hideToast, 7000);
}
function hideToast() { $('toast').hidden = true; }

// ---------- publish ----------
async function publish(force = false, again = 0) {
    if (busy) return;
    busy = true; status('Publishing…');
    const out = forSite(doc); out.rev = uid();
    try {
        await gh.publish({ doc: out, blobs, used: usedPics(out), baseRev, force, onStep: t => status(t + '…') });
        setBase(out); busy = false; draw(); save(); live(out.rev);
    } catch (x) {
        busy = false; draw();
        if (x.conflict) {
            if (again < 2) try {
                join(JSON.parse(published), await gh.load()); draw(); save();
                return publish(false, again + 1);
            } catch (e) { return toast(`Nothing was published. ${e.message}`); }
            if (await ask('The works were changed from another device since you started here. Publishing now replaces those changes with what you see here.', 'Publish mine', 'Not now')) return publish(true);
            if (await ask('Load the version that is on the site instead? Your unpublished changes here will be lost.', 'Load the site’s version', 'Keep mine')) { await saving; await inDb('readwrite', s => s.delete('now')); await start(); }
            return;
        }
        if (x.status === 401) { gh.forget(); return gate('Your GitHub key has expired or was deleted. Make a new one to carry on. Your unpublished changes are still here.'); }
        toast(`Nothing was published. ${x.message}`);
    }
}
$('publish').addEventListener('click', () => publish());
// GitHub takes a minute or so to put a new version online; say when it really is
async function live(rev) {
    for (let i = 0; i < 40; i++) {
        if (baseRev !== rev) return;
        if (!busy && same()) status('Published. Going live…');
        await new Promise(r => setTimeout(r, 6000));
        const t = await fetch(`../${gh.DATA_FILE}?t=${Date.now()}`, { cache: 'no-store' }).then(r => r.text()).catch(() => '');
        if (t.includes(`"rev": "${rev}"`)) { if (!busy && same()) status('Live on your site'); return toast('Your changes are live. Refresh the site to see them.'); }
    }
    toast('Published, but GitHub is taking longer than usual to show it. Look at the site again in a few minutes.');
}
addEventListener('beforeunload', e => { if (busy || ed) e.preventDefault(); });
gate();
