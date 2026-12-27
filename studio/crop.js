// Framing a picture the way a profile picture is set: the frame stays still, the picture moves, grows and turns under it.
// An edit is { cx, cy: the picture point at the middle of the frame (0 to 1), z: zoom (1 = just fills), r: degrees, f: mirrored }.
// It never depends on screen size, so the same edit draws the preview and the final file.
export const START = Object.freeze({ cx: 0.5, cy: 0.5, z: 1, r: 0, f: false });
export const MAX_ZOOM = 6;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

function geometry(e, iw, ih, fw, fh) {
    const a = e.r * Math.PI / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
    const w = fw * c + fh * s, h = fw * s + fh * c;          // the frame's reach, measured along the picture's own sides
    const scale = Math.max(w / iw, h / ih) * e.z;
    return { a, scale, hx: w / 2 / scale / iw, hy: h / 2 / scale / ih };
}
// keep the frame filled: no empty corners, at any angle
export function settle(e, iw, ih, fw, fh) {
    e.z = clamp(e.z, 1, MAX_ZOOM);
    const g = geometry(e, iw, ih, fw, fh);
    e.cx = clamp(e.cx, Math.min(0.5, g.hx), Math.max(0.5, 1 - g.hx));
    e.cy = clamp(e.cy, Math.min(0.5, g.hy), Math.max(0.5, 1 - g.hy));
    return e;
}
export function draw(ctx, img, e, x, y, fw, fh) {
    const iw = img.width, ih = img.height, g = geometry(e, iw, ih, fw, fh);
    ctx.save();
    ctx.translate(x + fw / 2, y + fh / 2); ctx.rotate(g.a); ctx.scale(e.f ? -g.scale : g.scale, g.scale);
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, -e.cx * iw, -e.cy * ih);
    ctx.restore();
}
// a movement on screen, as a movement across the picture
function across(e, g, dx, dy, iw, ih) {
    const x = (dx * Math.cos(g.a) + dy * Math.sin(g.a)) / g.scale, y = (-dx * Math.sin(g.a) + dy * Math.cos(g.a)) / g.scale;
    return [(e.f ? -x : x) / iw, y / ih];
}
export function move(e, img, fw, fh, dx, dy) {
    const [x, y] = across(e, geometry(e, img.width, img.height, fw, fh), dx, dy, img.width, img.height);
    e.cx -= x; e.cy -= y; settle(e, img.width, img.height, fw, fh);
}
// px, py: the point to zoom around, measured from the middle of the frame
export function zoom(e, img, fw, fh, z, px = 0, py = 0) {
    const iw = img.width, ih = img.height, [x0, y0] = across(e, geometry(e, iw, ih, fw, fh), px, py, iw, ih);
    e.z = clamp(z, 1, MAX_ZOOM);
    const [x1, y1] = across(e, geometry(e, iw, ih, fw, fh), px, py, iw, ih);
    e.cx += x0 - x1; e.cy += y0 - y1; settle(e, iw, ih, fw, fh);
}

const toBlob = (c, q) => new Promise((ok, no) => c.toBlob(b => {
    if (b?.type === 'image/webp') return ok(b);
    c.toBlob(j => j ? ok(j) : no(new Error('This picture is too large for the browser to save.')), 'image/jpeg', q);   // Safari can't write webp
}, 'image/webp', q));
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = '#071816'; g.fillRect(0, 0, w, h); return [c, g]; };

export async function render(img, e, ar) {
    const target = ar < 1 ? 960 : ar > 1.4 ? 1200 : 1000;
    const g = geometry(e, img.width, img.height, target, target / ar);
    const w = Math.round(Math.min(target, Math.max(480, target / g.scale))), h = Math.round(w / ar);   // never blown up past the picture's own detail
    const [c, ctx] = canvas(w, h);
    draw(ctx, img, e, 0, 0, w, h);
    return toBlob(c, 0.86);
}
export function open(url) {
    return new Promise((ok, no) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => no(new Error('This picture could not be opened.')); i.src = url; });
}
// a picture from this device: upright, a sensible size for the web, and without the camera's hidden data (place, device)
export async function take(file) {
    const url = URL.createObjectURL(file);
    try {
        const i = await open(url).catch(() => { throw new Error(/hei[cf]/i.test(file.type + file.name) ? 'This browser can’t open iPhone HEIC photos. Use Safari, or save the photo as JPG first.' : 'This file isn’t a picture the browser can open. Use a JPG, PNG or WebP.'); });
        const w0 = i.naturalWidth || 1600, h0 = i.naturalHeight || 1200, k = Math.min(1, 2400 / Math.max(w0, h0));
        const [c, g] = canvas(Math.round(w0 * k), Math.round(h0 * k));
        g.imageSmoothingQuality = 'high'; g.drawImage(i, 0, 0, c.width, c.height);
        return await toBlob(c, 0.88);
    } finally { URL.revokeObjectURL(url); }
}
