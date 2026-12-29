// The photography-only page (photography.html), made to be sent to a client on its own.
// It only reads the site's files: the photographs come from works.js (written by the studio), the contact details from data.js.
(function () {
    const D = typeof PORTFOLIO_DATA !== 'undefined' ? PORTFOLIO_DATA : {};
    const $ = id => document.getElementById(id);
    const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const pad = n => String(n).padStart(2, '0');
    const meta = w => [w.type, w.year].filter(Boolean).join(' · ');
    const find = list => (list || []).find(g => g.id === 'photography');

    const gallery = find(window.PUBLISHED_WORKS?.galleries) || find(D.galleries) || { items: [] };
    const works = gallery.items.filter(w => w && w.title && (w.image || w.thumb || w.cover));   // the studio's empty tiles never show
    const small = w => w.thumb?.file || w.image || w.cover?.file, large = w => w.image || w.thumb?.file || w.cover?.file;
    window.PHOTOGRAPHS = works.map(w => ({ id: w.id, image: small(w), label: w.title, type: w.type || 'Photography', year: w.year || '', gallery: 'photography' }));

    $('photos-text').textContent = find(D.portfolioCategories)?.description || '';
    $('grid').innerHTML = works.map((w, i) => `<li><button type="button" class="tile" data-i="${i}">
        <img src="${esc(small(w))}" alt="" loading="lazy"><span class="tile-cap"><span class="tile-t">${esc(w.title)}</span><span class="tile-m">${esc(meta(w))}</span></span></button></li>`).join('')
        || '<li class="text">New photographs are on their way.</li>';

    // contact: the same address as the site, and only the places where photographs are shown
    const p = D.personal || {};
    if (p.email) $('mail').innerHTML = `<a href="mailto:${esc(p.email)}">${esc(p.email)}</a>`;
    $('socials').innerHTML = (p.socials || []).filter(s => /^(instagram|facebook|whatsapp)$/i.test(s.name))
        .map(s => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.name)}</a>`).join('');

    // ---------- one photograph, large, with its story ----------
    const dlg = $('viewer'), STORY = [['problem', 'The moment'], ['requirements', 'The light'], ['approach', 'The frame'], ['outcome', 'The result']];
    let at = 0, opener = null;
    function render(i) {
        const w = works[i]; if (!w) return;
        at = i;
        const story = STORY.filter(([k]) => w.story?.[k]).map(([k, h]) => `<section><h3>${h}</h3><p>${esc(w.story[k])}</p></section>`).join('');
        const drive = /^https:\/\/drive\.google\.com\//.test(w.url || '');
        dlg.innerHTML = `<div class="shell">
            <header><p class="kicker">${pad(i + 1)} / ${pad(works.length)}</p><button type="button" class="pill" data-go="close">Close</button></header>
            <article>
                <figure><img src="${esc(large(w))}" alt="${esc(w.description || w.title)}"></figure>
                <div class="info">
                    <p class="cap-type">${esc(meta(w))}</p>
                    <h2 id="v-title">${esc(w.title)}</h2>
                    ${w.description ? `<p class="text">${esc(w.description)}</p>` : ''}
                    ${/^https?:/.test(w.url || '') ? `<p><a class="link" href="${esc(w.url)}" target="_blank" rel="noopener">${drive ? (/\/folders\//.test(w.url) ? 'See the full set' : 'See it on Drive') : 'See more'}</a></p>` : ''}
                    <div class="steps"><button type="button" class="pill" data-go="-1"${i === 0 ? ' disabled' : ''}>Previous</button><button type="button" class="pill" data-go="1"${i === works.length - 1 ? ' disabled' : ''}>Next</button></div>
                </div>
                ${story ? `<div class="story">${story}</div>` : ''}
            </article></div>`;
        dlg.scrollTop = 0;
    }
    function step(d) {
        if (!works[at + d]) return;
        render(at + d);
        (dlg.querySelector(`[data-go="${d}"]:not(:disabled)`) || dlg.querySelector('[data-go="close"]')).focus();
    }
    function open(i) {
        if (!works[i]) return;
        opener = document.activeElement; render(i); dlg.showModal();
        document.documentElement.classList.add('viewing');
        history.pushState({ photograph: true }, '');          // so a phone's back button closes the photograph, not the page
    }
    window.openPhotograph = open;
    dlg.addEventListener('click', e => {
        const go = e.target.closest('[data-go]')?.dataset.go;
        if (go === 'close') dlg.close(); else if (go) step(+go);
    });
    dlg.addEventListener('keydown', e => { if (e.key === 'ArrowLeft') step(-1); if (e.key === 'ArrowRight') step(1); });
    dlg.addEventListener('close', () => {
        document.documentElement.classList.remove('viewing'); dlg.innerHTML = '';
        if (history.state?.photograph) history.back();
        opener?.focus?.({ preventScroll: true });
    });
    addEventListener('popstate', () => { if (dlg.open) dlg.close(); });
    $('grid').addEventListener('click', e => { const t = e.target.closest('.tile'); if (t) open(+t.dataset.i); });

    // ---------- the words under the photograph in front of the lake ----------
    let focus = 0;
    const show = i => {
        const w = works[i]; if (!w) return;
        focus = i;
        $('cap-i').textContent = pad(i + 1); $('cap-of').textContent = pad(works.length);
        $('cap-type').textContent = meta(w); $('cap-title').textContent = w.title;
    };
    show(0);
    addEventListener('workfocus', e => show(e.detail.i));
    addEventListener('workopen', e => open(e.detail.i));
    $('cap-open').addEventListener('click', () => open(focus));
})();
