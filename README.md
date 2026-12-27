# Malseography: creator universe

The new 3D design of the malseography portfolio, published separately on GitHub Pages while it is being finished.
The current live site stays in the `malseography` repository and its own domain.

Run it locally:

```
python3 -m http.server 8001
# then open http://localhost:8001/
```

Where to edit: `data.js` (texts, experience, gallery works), `hero-lab.css` (colours, sizes),
`index.html` (top bar, preloader), `hero3d.js` (opening forest, scenes, transitions), `assets/` (pictures).

## The Works studio

`studio/` is the owner's private editor for the works: open `/studio/` on the site. It rearranges works, frames their covers
and thumbnails, adds and removes them, and publishes. Publishing makes one commit that touches only `works-data.js` and `assets/works/`.

- Access is GitHub's own: publishing needs a fine-grained key with Contents write on this repository, made by the owner.
  The key is never in this repository. It is stored on the owner's device, encrypted with their password.
- `works-data.js` is written by the studio. Avoid editing it by hand; `journey-content.js` reads it.
- Each work has a `thumb` (gallery tile, and the photography scene) and a `cover` (panels in orbit). Without one, the full picture is used, centred.
- When you change a file in `studio/`, raise its `?v=` number in `studio/index.html` and `studio/studio.js`.
