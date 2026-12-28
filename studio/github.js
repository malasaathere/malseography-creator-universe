// Who may publish: GitHub decides. The studio can only write with a key made by the owner of the repository.
// The key is kept on this device, locked with the owner's password; it is only ever sent to api.github.com.
export const OWNER = 'malasaathere', REPO = 'malseography-creator-universe', BRANCH = 'main';
export const DATA_FILE = 'works.js', PIC_DIR = 'assets/works/';
const FIRST_FILE = 'works-data.js';   // its name until Dec 28, 2026; earlier versions are still found under it
const STUDIO = 2;                     // raise it here and in works.js when older open studio pages must not publish any more
const API = 'https://api.github.com', R = `/repos/${OWNER}/${REPO}`, STORE = 'works-studio-key', ROUNDS = 600000;
let key = null;

export class GitHubError extends Error { constructor(status, message) { super(message); this.status = status; } }

async function call(path, { method = 'GET', body } = {}) {
    let res;
    try {
        res = await fetch(API + path, { method, cache: 'no-store', body: body ? JSON.stringify(body) : undefined,
            headers: { Authorization: 'Bearer ' + key, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' } });
    } catch { throw new GitHubError(0, 'GitHub could not be reached. Check your internet connection and try again.'); }
    if (!res.ok) {
        const info = await res.json().catch(() => ({}));
        throw new GitHubError(res.status, info.message || `GitHub answered ${res.status}`);
    }
    return res.status === 204 ? null : res.json();
}

// ---------- the key, locked with a password ----------
const b64 = buf => { let s = ''; new Uint8Array(buf).forEach(b => { s += String.fromCharCode(b); }); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function lockFor(password, salt) {
    const raw = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ROUNDS }, raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
export const hasKey = () => !!localStorage.getItem(STORE);
export const forget = () => { key = null; localStorage.removeItem(STORE); };

export async function unlock(password) {
    const s = JSON.parse(localStorage.getItem(STORE));
    let plain;
    try { plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(s.iv) }, await lockFor(password, unb64(s.salt)), unb64(s.data)); }
    catch { throw new Error('That password isn’t right. Try again.'); }
    key = new TextDecoder().decode(plain);
    try { await checkOwner(); } catch (e) { key = null; throw e; }
}

export async function setUp(newKey, password) {
    key = newKey;
    try {
        await checkOwner();
        // being able to read is not enough: check that this key may really write here (this leaves no trace on the site)
        try { await call(R + '/git/blobs', { method: 'POST', body: { content: 'studio', encoding: 'utf-8' } }); }
        catch (e) {
            if (e.status === 403 || e.status === 404) throw new Error(`This key can’t change the site yet. Make it again, choose only “${REPO}” under Repository access, and keep Contents on “Read and write”.`);
            throw e;
        }
        const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
        const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await lockFor(password, salt), new TextEncoder().encode(newKey));
        localStorage.setItem(STORE, JSON.stringify({ salt: b64(salt), iv: b64(iv), data: b64(data) }));
    } catch (e) { key = null; throw e; }
}

async function checkOwner() {
    let me;
    try { me = await call('/user'); }
    catch (e) { throw e.status === 401 ? new GitHubError(401, 'GitHub doesn’t accept this key. It may have expired or been deleted.') : e; }
    if (me.login.toLowerCase() !== OWNER.toLowerCase()) throw new Error(`This key belongs to “${me.login}”. Only ${OWNER} can use this studio.`);
}

// ---------- reading and publishing ----------
export const parseData = text => JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
export const writeData = doc => '/* The works shown on the site. Written by the Works studio (/studio/) each time you publish. */\n' +
    'window.PUBLISHED_WORKS = ' + JSON.stringify({ ...doc, studio: STUDIO }, null, 2).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029') + ';\n';

async function head() {
    const sha = (await call(`${R}/git/ref/heads/${BRANCH}`)).object.sha;
    return { sha, tree: (await call(`${R}/git/commits/${sha}`)).tree.sha };
}
async function dataAt(sha, file = DATA_FILE) {
    const f = await call(`${R}/contents/${file}?ref=${sha}`);
    return parseData(new TextDecoder().decode(unb64(f.content.replace(/\s/g, ''))));
}
export const load = async () => dataAt((await head()).sha);
// an earlier published version, for telling apart what changed here and what changed on the site
export async function loadRev(rev) {
    for (const file of [DATA_FILE, FIRST_FILE])
        for (const c of await call(`${R}/commits?path=${file}&sha=${BRANCH}&per_page=50`)) { const d = await dataAt(c.sha, file).catch(() => null); if (d?.rev === rev) return d; }
    return null;
}

const toBase64 = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.onerror = () => no(r.error); r.readAsDataURL(blob); });

// may this page publish on top of what is there now?
async function check(sha, baseRev, force) {
    const now = await dataAt(sha);
    if ((now.studio || 0) > STUDIO) throw new Error('The studio has been updated since you opened this page. Refresh it, then publish; your changes are kept.');
    if (!force && now.rev !== baseRev) throw Object.assign(new Error('conflict'), { conflict: true });
}

// everything goes up as one commit: the site gets all of it or none of it, and only the works file and assets/works/ change
export async function publish({ doc, blobs, used, baseRev, force, onStep }) {
    let at = await head();
    await check(at.sha, baseRev, force);
    const tree = [], pics = [...used].filter(p => p.startsWith(PIC_DIR));
    const there = new Set((await call(`${R}/git/trees/${at.tree}?recursive=1`)).tree.filter(t => t.type === 'blob' && t.path.startsWith(PIC_DIR)).map(t => t.path));
    const fresh = pics.filter(p => !there.has(p));
    for (const [i, p] of fresh.entries()) {
        onStep?.(`Sending picture ${i + 1} of ${fresh.length}`);
        if (!blobs.has(p)) throw new Error('A picture is missing from this device. Open that work and choose the picture again.');
        const b = await call(R + '/git/blobs', { method: 'POST', body: { content: await toBase64(blobs.get(p)), encoding: 'base64' } });
        tree.push({ path: p, mode: '100644', type: 'blob', sha: b.sha });
    }
    for (const p of there) if (!used.has(p)) tree.push({ path: p, mode: '100644', type: 'blob', sha: null });
    tree.push({ path: DATA_FILE, mode: '100644', type: 'blob', content: writeData(doc) });
    onStep?.('Updating the site');
    // if something else on the site changed in the same moment, build on top of it instead of overwriting it
    for (let go = 0; ; go++) {
        const t = await call(R + '/git/trees', { method: 'POST', body: { base_tree: at.tree, tree } });
        const c = await call(R + '/git/commits', { method: 'POST', body: { message: 'Update works from the studio', tree: t.sha, parents: [at.sha] } });
        try { await call(`${R}/git/refs/heads/${BRANCH}`, { method: 'PATCH', body: { sha: c.sha, force: false } }); return; }
        catch (e) { if (e.status !== 422 || go > 2) throw e; at = await head(); await check(at.sha, baseRev, force); }
    }
}
