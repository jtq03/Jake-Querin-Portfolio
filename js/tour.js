// "Take me somewhere": the map picks a place, flies there, and lays the photos down on it one at a time with their notes.
// Every print stays on the map once you have seen it, so by the end the whole trip is spread out in front of you.
import { mapped as places, inkOf } from './data.js';
import { $, el, touch, calm, shuffle, clamp } from './util.js';
import { write, measure, fill } from './hand.js';
import { story, callout, written } from './notes.js';
const root = $('.tour'), table = $('.prints', root), hand = $('.hand', root), ticks = $('.ticks', root), playB = $('[data-a=play]', root), end = $('.done', root);
let p, set = [], words = [], els = [], at = -1, live = false, playing = true, timer, queue = [], api, run = 0;
export const next = () => { if (!queue.length) { queue = shuffle(places); if (queue[0] === p) queue.push(queue.shift()); } return queue.shift(); };
// The first note opens the tour. The rest are told in order, spread across the photos; most photos have nothing under them.
// A place's callout, if it has one, comes last on a card of its own.
function choose(q) {
  const loud = callout(q.id), told = story(q.id).slice(1).filter(t => t !== loud), pinned = q.photos.filter(x => written(x.key)), c = q.photos.find(x => x.id === q.cover) || q.photos[0], n = Math.min(q.photos.length, clamp(told.length + pinned.length + 2, 5, loud ? 8 : 9));
  const rest = shuffle(q.photos.filter(x => x !== c && !pinned.includes(x))), pick = [...new Set([c, ...pinned, ...rest])].slice(0, n), set = [c, ...shuffle(pick.filter(x => x !== c))], words = set.map(x => written(x.key)), free = words.map((w, k) => w ? -1 : k).filter(k => k >= 0);
  const use = told.slice(0, free.length); use.forEach((t, k) => { words[free[Math.floor(k * free.length / use.length)]] = t; });
  if (loud) { set.push({ loud, r: tall() ? 1.05 : loud.length < 80 ? 1.8 : 1.5 }); words.push(''); } return [set, words]; }
const room = t => { const p = tall(); return t ? 124 + Math.ceil(t.length / (p ? 36 : 68)) * (p ? 26 : 28) : 96; }; // space kept under a photo for its words
const tall = () => innerHeight > innerWidth;
const size = (q, t) => { const W = innerWidth, p = tall(), rm = room(t), H = innerHeight - 76 - rm, h = Math.min(H, (q.loud ? Math.min(W * .86, 640) : W * (p ? .9 : .66)) / q.r); return { w: h * q.r, h, y: 76 + (q.loud ? (H - h) / 2 : p ? Math.max(0, (H - h) * .4) : 0) }; };
const SPOT = [[.13, .27, -5], [.87, .30, 4], [.14, .68, 3], [.86, .70, -4], [.37, .17, 2], [.64, .16, -3], [.36, .84, -2], [.65, .85, 3], [.5, .16, 2]], SPOTm = [[.24, .19, -5], [.77, .21, 4], [.22, .72, 4], [.78, .71, -4], [.5, .14, 2], [.5, .78, -2], [.14, .45, 3], [.88, .46, -3], [.3, .87, -3]];
function lay(ms = 700) {
  const W = innerWidth, H = innerHeight, t = tall(), N = set.length; let floor = H; // landed prints stay clear of the note while one is showing
  if (set[at] && words[at]) { const f = size(set[at], words[at]); floor = f.y + f.h; }
  els.forEach((e, k) => {
    const q = set[k], here = k === at, f = size(q, here && words[k]), { w, h } = f; let x, y, s, r = 0, o = 1;
    e.style.width = w + 'px'; e.style.height = h + 'px'; e.style.margin = `${-h / 2}px 0 0 ${-w / 2}px`;
    if (q.loud && e.w !== w) { e.w = w; fill(e.firstChild, q.loud, w - 64, h - 64, 60); }
    if (here) { x = W / 2; y = f.y + h / 2; s = 1; r = q.loud ? -2 : 0; }
    else if (k < at) { const [sx, sy, sr] = (t ? SPOTm : SPOT)[k]; const m = (t ? W * .36 : Math.min(W * .19, H * .32)); x = sx * W; y = Math.min(sy * H, floor - m * .5); r = sr; s = m / Math.max(w, h); o = 1; }
    else { x = W / 2; y = H * .46; s = .12; o = 0; }
    e.style.transitionDuration = calm.matches ? '0s' : ms + 'ms'; e.style.transform = `translate(${x}px,${y}px) rotate(${r}deg) scale(${s})`; e.style.opacity = o; e.style.zIndex = here ? 20 : k; e.classList.toggle('here', here);
  });
  if (at >= 0 && at < N) { const f = size(set[at], words[at]), w = Math.max(f.w, 640); hand.style.cssText = `left:${t ? 14 : clamp((W - w) / 2, 24, W)}px;top:${f.y + f.h + 12}px;width:${t ? W - 28 : w}px`; }
}
const typed = (text, delay) => { const e = el('p', 'long'); e.textContent = text; e.style.animationDelay = delay + 'ms'; hand.append(e); };
const read = t => 1800 + t.length * 48; // long enough to read it without rushing
function say(text) { hand.stopWriting?.(); hand.replaceChildren(); if (text) typed(text, 260); return read(text); }
function step(n) {
  if (!live) return; clearTimeout(timer); run++; at = clamp(n, -1, set.length); const N = set.length; root.dataset.at = at < 0 ? 'intro' : at === N ? 'end' : 'photo';
  [...ticks.children].forEach((t, i) => { t.className = i < at ? 'past' : i === at ? 'now' : ''; }); lay(); $('[data-a=prev]', root).disabled = at < 0; end.inert = at !== N; $('.run', root).inert = at === N;
  let ms = 0;
  if (at === -1) ms = title(true, 300);
  else if (at === N) title(false, 500);
  else { ms = say(words[at]); if (set[at].loud) ms = read(set[at].loud) + 600; if (!calm.matches) api.nudge(at); if (set[at + 1]?.lg) new Image().src = set[at + 1].lg; }
  if (playing && at < N) timer = setTimeout(() => step(at + 1), Math.max(5000, ms));
}
function title(withNote, delay) {
  const W = innerWidth, H = innerHeight, t = tall(), big = Math.min(t ? 92 : 170, W * (t ? .82 : .5) / measure(p.short)), w = Math.max(big * measure(p.short), t ? W * .84 : 560), text = withNote ? story(p.id)[0] || '' : '';
  hand.style.cssText = `left:${(W - w) / 2}px;top:${H * (withNote ? .26 : .33)}px;width:${w}px`;
  const ms = write(hand, [{ text: p.short, size: big, indent: text ? 0 : Math.max(0, (w - big * measure(p.short)) / 2) }], { delay, halo: '#f4f4f1', label: p.label }); // the name is written, the words under it simply arrive
  if (text) typed(text, delay + 350); return Math.max(ms, delay + 350) + (text ? read(text) : 0);
}
const play = v => { playing = v; playB.textContent = v ? 'Pause' : 'Play'; clearTimeout(timer); if (v && live) timer = setTimeout(() => step(at + 1), 2500); };
root.addEventListener('click', e => { const a = e.target.closest('[data-a]')?.dataset.a; if (a === 'next') step(at + 1); else if (a === 'prev') step(at - 1); else if (a === 'play') play(!playing); else if (a === 'again') { e.stopPropagation(); api.again(); } else if (e.target.closest('.print')) { const k = els.indexOf(e.target.closest('.print')); step(k === at ? at + 1 : k); } });
let g; root.addEventListener('pointerdown', e => { g = [e.clientX, e.clientY]; }); root.addEventListener('pointerup', e => { if (!g) return; const dx = e.clientX - g[0], dy = e.clientY - g[1]; g = null; if (e.pointerType !== 'mouse' && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.4) step(at + (dx < 0 ? 1 : -1)); });
addEventListener('keydown', e => { if (!live || root.dataset.at === 'fly') return; if (e.key === 'ArrowRight') step(at + 1); if (e.key === 'ArrowLeft') step(at - 1); if (e.key === ' ' && !e.target.closest('button,a')) { e.preventDefault(); play(!playing); } });
document.addEventListener('visibilitychange', () => { if (!live || root.dataset.at === 'fly') return; if (document.hidden) clearTimeout(timer); else if (playing) play(true); });
let rz; addEventListener('resize', () => { if (!live || root.dataset.at === 'fly') return; clearTimeout(rz); rz = setTimeout(() => step(at), 150); });
export const tour = {
  get live() { return live; },
  async start(q, a) { // `a.travel` resolves on arrival
    this.stop(); api = a; p = q; live = true; root.hidden = false; root.dataset.at = 'fly'; at = -1; const me = ++run; [set, words] = choose(q); playing = true; playB.textContent = 'Pause'; end.inert = true; $('.run', root).inert = false;
    table.replaceChildren(...els = set.map((x, i) => { if (x.loud) { const e = el('button', 'print loud', '<span></span>'); e.style.cssText = inkOf(q.id); return e; } const e = el('button', 'print', `<img src="${x.sm}" alt="${x.label}, photo ${i + 1}" draggable="false">`); const im = new Image(); im.src = x.lg; im.decode().then(() => e.firstChild.src = x.lg, () => { }); return e; }));
    ticks.innerHTML = set.map(() => '<i></i>').join(''); $('.seeall', root).href = '#' + q.id; $('.seeall', root).textContent = `See all ${q.photos.length} photos`; lay(0);
    await a.travel(q); if (live && me === run) step(-1);
  },
  stop() { live = false; run++; clearTimeout(timer); hand.stopWriting?.(); hand.replaceChildren(); table.replaceChildren(); els = []; root.hidden = true; } };
