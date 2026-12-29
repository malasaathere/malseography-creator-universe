// The site's own Photography scene (lake-place.js: his lake at night, the photographs in orbit), shown on its own page.
// The same picture, framing and light as on the main site; nothing in the main site's files is changed for it.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { buildLake } from './lake-place.js?v=2612291116';
import { bindOrbitInput } from './works-orbit.js?v=2612291116';

const host = document.getElementById('lake'), hero = document.getElementById('top'), words = hero.querySelector('.words'), caption = document.getElementById('caption');
const root = document.documentElement;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches, mobile = matchMedia('(max-width: 700px), (pointer: coarse)').matches;

async function start() {
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, mobile ? 2 : 1.75));
    renderer.toneMapping = THREE.NoToneMapping;
    host.appendChild(renderer.domElement);
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 800);
    const P = await buildLake({ mobile, works: window.PHOTOGRAPHS || [] }), O = P.orbit;
    // the far shore sinks a touch into the water, so no hairline shows where the two meet
    const shore = P.scene.children.find(o => o.isMesh && o.renderOrder === -2);
    if (shore) shore.position.y -= 2;

    const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { samples: 4, type: THREE.HalfFloatType }));
    composer.addPass(new RenderPass(P.scene, camera));
    // as on the main site: hold every highlight to a finite level, so the bloom stays a soft round glow
    composer.addPass(new ShaderPass({
        uniforms: { tDiffuse: { value: null } },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv;
            void main() { vec4 c = texture2D(tDiffuse, vUv);
                if (!(c.r == c.r) || !(c.g == c.g) || !(c.b == c.b)) c.rgb = vec3(0.0);
                vec3 v = max(c.rgb, vec3(0.0)); float m = max(max(v.r, v.g), v.b);
                gl_FragColor = vec4(m > 2.5 ? v * (2.5 + log(1.0 + m - 2.5)) / m : v, c.a); }`
    }));
    composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), mobile ? 0.45 : 0.6, 0.55, 0.82));
    composer.addPass(new OutputPass());

    let W = 1, H = 1, t = 0, last = 0, running = false, seen = true;
    const mouse = new THREE.Vector2(), mouseT = new THREE.Vector2(), look = new THREE.Vector3();
    function resize() {
        W = host.clientWidth; H = host.clientHeight;
        renderer.setSize(W, H, false); composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(W, H);
        camera.aspect = W / H; camera.fov = P.fovFor(camera.aspect);
        const phone = camera.aspect < 0.8;
        P.gU.uScale.value = H * renderer.getPixelRatio() * 0.5 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
        P.gU.uText.value.set(phone ? 0 : -1, phone ? 1 : 0);          // stars and works keep clear of the words
        if (!O) return;
        O.uText.value.copy(P.gU.uText.value);
        O.uEdge.value = Math.max(...[...words.children].map(c => c.getBoundingClientRect().right)) / W * 2 - 1;
    }
    function draw(dt) {
        t += dt;
        mouse.lerp(mouseT, Math.min(1, dt * 2.5));
        const a = camera.aspect, fx = a < 1 ? 0 : P.shiftX * P.Ww * Math.min(1, (a - 1) * 2), sway = 0.494;
        camera.position.set(fx + sway * 0.7 + mouse.x * 0.35 + Math.sin(t * 0.15) * 0.08, 0.416 + mouse.y * 0.18 + Math.sin(t * 0.21) * 0.05, 12.4);
        camera.lookAt(look.set(fx + sway * 0.25, 0.35, 0));
        camera.updateProjectionMatrix(); camera.updateMatrixWorld();
        if (O) {
            O.reduce = reduce; O.setActive(active());
            O.update(t, dt, camera, mouse);
            // a faded work never cuts a gap into the one in front
            O.panels.forEach(p => { p.cap.material.depthWrite = p.side.material.depthWrite = p.f > 0.5; });
            const L = O.layout, h = L.w * a / O.ar;
            root.style.setProperty('--cap-x', Math.round((L.x - L.w / 2 + 1) / 2 * W) + 'px');
            root.style.setProperty('--cap-y', Math.round((1 - (L.y - h / 2)) / 2 * H) + 'px');
        }
        P.update(t, camera, dt, mouse);
        composer.render();
    }
    const active = () => seen && !document.hidden && !root.classList.contains('viewing');
    let slowN = 0, slowT = 0;
    function frame(now) {
        if (!active()) { running = false; return; }                    // nothing is drawn while the lake is out of sight
        const raw = (now - last) / 1000; last = now;
        draw(Math.min(0.05, raw));
        // a slow device draws a little less sharply instead of stuttering
        if (t > 3 && raw < 0.5) { slowN++; slowT += raw; if (slowN >= 90) { const pr = renderer.getPixelRatio(), lo = mobile ? 1.25 : 1;
            if (slowT / slowN > 0.026 && pr > lo) { renderer.setPixelRatio(Math.max(lo, pr - 0.25)); resize(); } slowN = slowT = 0; } }
        requestAnimationFrame(frame);
    }
    const wake = () => { if (reduce) { if (active()) draw(0.016); } else if (!running && active()) { running = true; last = performance.now(); requestAnimationFrame(frame); } };

    if (O) bindOrbitInput(hero, () => O, () => camera, { reduce, redraw: () => { if (reduce) draw(0.016); }, isActive: active });
    addEventListener('pointermove', e => { if (e.pointerType === 'mouse') mouseT.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); }, { passive: true });
    new IntersectionObserver(([e]) => { seen = e.isIntersecting; wake(); }).observe(hero);
    new MutationObserver(wake).observe(root, { attributes: true, attributeFilter: ['class'] });
    document.addEventListener('visibilitychange', wake);
    new ResizeObserver(() => { resize(); if (reduce) draw(0.016); }).observe(host);
    document.fonts?.ready.then(() => { resize(); if (reduce) draw(0.016); });
    renderer.domElement.addEventListener('webglcontextlost', e => { e.preventDefault(); still(); });

    // show it once its pictures are there
    THREE.DefaultLoadingManager.onLoad = () => { if (reduce) draw(0.016); ready(); };
    setTimeout(ready, 6000);
    resize(); wake();
    function ready() { root.classList.add('lake-ready'); caption.hidden = !O; }
}
// no 3D on this device: a still of the same lake, and every photograph is in the gallery below
function still() { root.classList.add('lake-still'); caption.hidden = true; }
start().catch(e => { console.warn('The live lake could not start', e); still(); });
