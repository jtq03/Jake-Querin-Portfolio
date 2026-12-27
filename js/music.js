// A small record player that lives in the menu bar and keeps going while you look around.
// Sound comes from YouTube's own player, which is the picture on the record sleeve. It loads only when the widget is first opened.
import { tracks as list, INK, INKS, ROOT } from './data.js';
import { $, $$, el, esc, clamp, calm, shuffle } from './util.js';
import { note, draft } from './notes.js';
const tracks = list.map(t => { const f = t.title.match(/^(.*) \(feat\. (.*)\)$/); return f ? { ...t, title: f[1], artist: `${t.artist}, ${f[2]}` } : t; }); // guests sit with the artist, so titles stay short
const btn = $('#music'), deck = $('#deck'), now = $('#now');
let i = -1, want = false, playing = false, vol = .35, engine, booting, open = false, pinned = false, misses = 0, changing = false, hoverT, ang = 0, speed = 0, raf = 0, last = 0, pulled = null, spun = null, tSwap, up = 0, mix = false, bag = [], past = [];
const keep = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { } };
{ const v = parseFloat(keep('jq-vol')); if (v >= 0 && v <= 1) vol = v; mix = keep('jq-mix') === '1'; }
const ink = n => INK[INKS[n % INKS.length]], time = s => `${s / 60 | 0}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const BTN = `<button class="mb" data-m="prev" aria-label="Previous song">⏮&#xFE0E;</button><button class="mb pp" data-m="play" aria-label="Play">▶&#xFE0E;</button><button class="mb" data-m="next" aria-label="Next song">⏭&#xFE0E;</button>`;
const VOL = `<label class="vol"><span>Volume</span><input type="range" min="0" max="100" value="${vol * 100}" aria-label="Volume"></label>`;

const tone = n => { const t = tracks[n]; return t.color ? [t.color, t.on] : ink(n); }; // a colour taken from the cover, or one of the site's inks
const cover = n => { const t = tracks[n]; return t.cover ? `<img src="${ROOT}${t.cover}" alt="" draggable="false">` : `<em>${esc(t.title)}</em>`; };
deck.innerHTML = `<div class="plate"><div class="crate" aria-hidden="true">${tracks.map((t, n) => `<div class="cv" style="--c:${tone(n)[0]};--on:${tone(n)[1]}">${cover(n)}</div>`).join('')}</div>
  <div class="disc" role="button" tabindex="0" aria-label="Play or pause"><div class="spin"><div class="lab"></div></div></div>
  <div class="sleeve"><div class="turner"><div class="front cv"></div><div class="back"><div class="vid"><div id="yt"></div></div></div></div></div>
  <div class="arm" role="slider" tabindex="0" aria-label="Needle. Drag along the record to move through the song" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i></i></div>
  <span class="tip" aria-hidden="true"></span>
  <p class="song"><b></b><span></span></p><button class="turn" aria-pressed="false">Video</button></div>
  <div class="ctl">${BTN}<span class="time"></span>${VOL}</div><p class="msg" role="status"></p>
  <div class="lh"><b>${tracks.length} songs</b><button class="chip" data-m="mix" aria-pressed="${mix}">Shuffle</button><button class="chip" data-m="why" aria-expanded="false">Why these songs?</button></div>
  <div class="why2" inert><p></p></div><ol>${tracks.map((t, n) => `<li><button data-n="${n}" style="--c:${tone(n)[0]};--on:${tone(n)[1]}"><i></i><div class="cv">${cover(n)}</div><span class="tt"><b>${esc(t.title)}</b><small>${esc(t.artist)}</small></span><span class="bars"><u></u><u></u><u></u></span></button></li>`).join('')}</ol>`;
now.innerHTML = `<button class="who" aria-label="Open the record player"><i class="mini"></i><span><b></b><small></small></span></button>${BTN}${VOL}`;
const plate = $('.plate', deck), disc = $('.disc', deck), spin = $('.spin', deck), arm = $('.arm', deck), msg = $('.msg', deck), minis = [$('.mini', now), $('.mini', btn)];

// ---- the two things that can keep time: YouTube, or a silent stand-in while drafting where YouTube is blocked
const api = () => window.YT?.Player ? Promise.resolve() : new Promise((ok, no) => { window.onYouTubeIframeAPIReady = ok; const s = el('script'); s.src = 'https://www.youtube.com/iframe_api'; s.onerror = no; document.head.append(s); setTimeout(no, 6000); });
const youtube = () => new Promise((ok, no) => {
  const p = new YT.Player('yt', { width: '100%', height: '100%', playerVars: { playsinline: 1, controls: 0, rel: 0, ...(location.protocol.startsWith('http') ? { origin: location.origin } : {}) }, events: {
    onReady: () => { p.setVolume(vol * 100); ok({ load: v => p.loadVideoById(v), play: () => p.playVideo(), pause: () => p.pauseVideo(), seek: s => p.seekTo(s, true), vol: v => p.setVolume(v * 100), get t() { return p.getCurrentTime?.() || 0; }, get d() { return p.getDuration?.() || 0; } }); },
    onStateChange: e => { if (e.data === 1) { misses = 0; want = true; say(''); set(true); } else if (e.data === 2) { if (!changing) want = false; set(false); } else if (e.data === 0) skip(1); }, onError: failed } });
  setTimeout(no, 9000); });
const silent = () => { let t = 0, a = 0, run = false; const D = 200, me = { quiet: true, load() { t = 0; me.play(); }, play() { a = performance.now(); run = true; set(true); }, pause() { t = me.t; run = false; set(false); }, seek(s) { t = s; a = performance.now(); }, vol() { }, get t() { return Math.min(D, run ? t + (performance.now() - a) / 1000 : t); }, d: D }; setInterval(() => run && me.t >= D && skip(1), 1000); return me; };
const boot = () => booting ??= api().then(youtube).catch(() => draft ? silent() : null).then(e => { engine = e; if (e?.quiet) { deck.classList.add('quiet'); say('No sound in this preview, because YouTube is blocked here. It will play on the real site.'); } return e; });
const say = (t, link) => { msg.textContent = t; if (link) { const a = el('a'); a.href = 'https://www.youtube.com/watch?v=' + link; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'Open it on YouTube'; msg.append(' ', a); } };
function failed() { const t = tracks[i]; if (t.fallback && !t.tried) { t.tried = true; return engine.load(t.fallback); } want = false; set(false); say('YouTube will not play this one here.', t.video); if (++misses < 3) tSwap = setTimeout(() => skip(1), 2600); }

function set(p) { playing = p; tint(); if (p) teach(); document.body.classList.toggle('playing', p); $$('[data-m=play]').forEach(b => { b.innerHTML = (p ? '⏸' : '▶') + '&#xFE0E;'; b.setAttribute('aria-label', p ? 'Pause' : 'Play'); }); btn.setAttribute('aria-label', p ? `Music, playing ${tracks[i].title}` : 'Music'); wake(); }
const others = () => shuffle(tracks.map((_, k) => k).filter(k => k !== i));
function next() { if (!mix) return i + 1; if (!bag.length) bag = others(); return bag.shift(); } // shuffled songs do not repeat until all of them have played
async function put(n, back) { // take the old record off, carry the new sleeve up from the crate, slide the record out, drop the needle
  clearTimeout(tSwap); n = (n + tracks.length) % tracks.length; const same = n === i, t = tracks[n], first = i < 0; if (!first && !same && !back) past.push(i); bag = bag.filter(k => k !== n); i = n; want = true; if (same && engine) { engine.play(); return; }
  deck.classList.remove('out'); flip(false); say(engine?.quiet ? msg.textContent : ''); changing = true; engine?.pause();
  const quick = calm.matches || !open; if (first || quick) dress(n, quick); else setTimeout(() => i === n && dress(n), 420);
  if (!engine) { say('Getting the record out…'); await boot(); } else if (!quick) await new Promise(r => setTimeout(r, 950)); if (i !== n) return; changing = false; if (!want) return;
  if (!engine) return say('YouTube could not load here.', t.video); if (!engine.quiet) say(''); engine.load(t.tried ? t.fallback : t.video);
  tSwap = setTimeout(() => { if (want && !playing && i === n && !engine.quiet) say('Press play once more to start it.'); }, 5000);
}
function dress(n, quick) {
  const t = tracks[n], from = (deck.classList.contains('has') ? $(`[data-n="${n}"] .cv`, deck) : crate[n]).getBoundingClientRect(), [c, on] = tone(n);
  for (const e of [deck, now, btn]) { e.style.setProperty('--c', c); e.style.setProperty('--on', on); }
  $('.front', deck).innerHTML = cover(n); $('.lab', deck).innerHTML = t.cover ? cover(n) : ''; $('.song b', deck).textContent = $('.who b', now).textContent = t.title; $('.song span', deck).textContent = $('.who small', now).textContent = t.artist;
  $$('ol button', deck).forEach((b, k) => { b.toggleAttribute("aria-current", k === n); b.classList.remove("up"); }); deck.classList.add('has'); document.body.classList.add('music');
  roll(n); tint(); if (quick) { deck.classList.add('out'); if (!open) peek(n); return; }
  deck.scrollTop = 0; deck.classList.add('flying'); const s = $('.sleeve', deck), r = s.getBoundingClientRect(), k = from.width / r.width;
  s.animate([{ transform: `translate(${from.left - r.left}px,${from.top - r.top}px) scale(${k}) rotate(0deg)` }, { transform: 'translate(0,-10px) scale(1.04) rotate(-3deg)', offset: .75 }, { transform: 'none' }], { duration: 480, easing: 'cubic-bezier(.3,.7,.2,1)' });
  setTimeout(() => { deck.classList.remove('flying'); if (i === n) requestAnimationFrame(() => deck.classList.add('out')); }, 400);
}
const flip = v => { deck.classList.toggle('flipped', v); const b = $('.turn', deck); b.textContent = v ? 'Cover' : 'Video'; b.setAttribute('aria-pressed', v); $('.back', deck).inert = !v; };

// ---- the crate: run a finger or the mouse across to flick through the sleeves, tap one to play it
const crate = $$('.crate .cv', deck), box = $('.crate', deck);
function riffle(a) { up = a; const W = box.clientWidth || 390, S = 128, n = crate.length; crate.forEach((e, k) => { const d = k - a, x = 14 + (W - 28 - S) * k / (n - 1), s = Math.sign(d); e.style.transform = `translate3d(${x + s * 30}px,${d ? 14 : 0}px,${d ? -60 - Math.abs(d) * 4 : 40}px) rotateY(${-s * 58}deg)`; e.style.zIndex = 50 - Math.abs(d); }); $$('ol button', deck).forEach((b, k) => b.classList.toggle('up', k === a && i < 0)); if (i < 0) { $('.song b', deck).textContent = tracks[a].title; $('.song span', deck).textContent = tracks[a].artist; } }
let px = null, slid = 0; const under = e => { const r = box.getBoundingClientRect(); return Math.round(clamp((e.clientX - r.left - 60) / (r.width - 120)) * (crate.length - 1)); };
box.addEventListener('pointerdown', e => { px = e.clientX; slid = 0; if (e.pointerType !== 'mouse') riffle(under(e)); });
box.addEventListener('pointermove', e => { if (px != null) slid = Math.max(slid, Math.abs(e.clientX - px)); const a = under(e); if (a !== up) { riffle(a); if (e.pointerType !== 'mouse') navigator.vibrate?.(3); } });
box.addEventListener('click', () => { px = null; if (slid < 8) put(up); });
$('ol', deck).addEventListener('pointerover', e => { const b = e.target.closest('[data-n]'); if (b && e.pointerType === 'mouse' && i < 0) riffle(+b.dataset.n); });
$('.turn', deck).addEventListener('click', () => flip(!deck.classList.contains('flipped')));
const toggle = () => { if (i < 0) return put(mix ? next() : 0); if (playing) { want = false; engine.pause(); } else if (engine) { want = true; engine.play(); } };
const skip = d => d > 0 ? put(next()) : past.length ? put(past.pop(), true) : put(i < 1 ? tracks.length - 1 : i - 1, true);
function volume(v) { vol = v; engine?.vol(v); $$('.vol input').forEach(r => { r.value = v * 100; r.style.setProperty('--v', v * 100 + '%'); }); keep('jq-vol', v); }

// ---- turning, and the needle. 12 degrees is the outer groove, 33 the last one, -7 is its rest.
const A0 = 12, A1 = 33, REST = -7; let theta = REST;
const wake = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(turn); } };
function turn(t) {
  const dt = Math.min(.05, (t - last) / 1000); last = t; speed += ((playing && !spun ? 200 : 0) - speed) * Math.min(1, dt * 2.6); if (!spun && !calm.matches) ang = (ang + speed * dt) % 360;
  const d = engine?.d || 0, f = d ? clamp((engine.t) / d) : 0, goal = pulled ?? (i >= 0 && (playing || f > 0) && want ? A0 + (A1 - A0) * f : REST); theta += (goal - theta) * (pulled != null || calm.matches ? 1 : Math.min(1, dt * 5));
  spin.style.transform = `rotate(${ang}deg)`; minis.forEach(m => m.style.transform = `rotate(${ang}deg)`); arm.style.transform = `rotate(${theta}deg)`;
  if (d) now.style.setProperty('--p', f * 100 + '%');
  if (open && d) { $('.time', deck).textContent = `${time(engine.t)} / ${time(d)}`; arm.setAttribute('aria-valuenow', Math.round(f * 100)); arm.setAttribute('aria-valuetext', time(engine.t)); }
  raf = playing || speed > .5 || spun || pulled != null || Math.abs(goal - theta) > .05 ? requestAnimationFrame(turn) : 0;
}
const seek = f => { if (engine?.d) engine.seek(clamp(f, 0, .995) * engine.d); wake(); };
arm.addEventListener('pointerdown', e => { if (i < 0) return; e.preventDefault(); arm.setPointerCapture(e.pointerId); pulled = theta; wake(); });
arm.addEventListener('pointermove', e => { if (pulled == null) return; const r = plate.getBoundingClientRect(); pulled = clamp(Math.atan2(-(e.clientX - r.right + 20), e.clientY - r.top - 28) * 57.2958, REST, A1); });
const drop = () => { if (pulled == null) return; const a = pulled; pulled = null; if (a < A0 - 6) { want = false; engine?.pause(); } else { seek((a - A0) / (A1 - A0)); if (!playing) { want = true; engine?.play(); } } wake(); };
arm.addEventListener('pointerup', drop); arm.addEventListener('pointercancel', drop);
arm.addEventListener('keydown', e => { const d = { ArrowRight: 5, ArrowUp: 5, ArrowLeft: -5, ArrowDown: -5 }[e.key]; if (d && engine?.d) { e.preventDefault(); seek((engine.t + d) / engine.d); } });
const turnAt = e => { const r = disc.getBoundingClientRect(); return Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2) * 57.2958; };
disc.addEventListener('pointerdown', e => { if (e.button) return; disc.setPointerCapture(e.pointerId); spun = { a: turnAt(e), far: 0, sum: 0, t: engine?.t || 0 }; wake(); });
disc.addEventListener('pointermove', e => { if (!spun) return; if (spun.far > 5 && engine?.d) { const to = clamp(spun.t + spun.sum / 36, 0, engine.d), by = Math.round(to - spun.t); tip.textContent = `${time(to)}  ${by < 0 ? '−' : '+'}${Math.abs(by)}s`; deck.classList.add('spinning'); } let d = turnAt(e) - spun.a; d -= 360 * Math.round(d / 360); spun.a += d; spun.sum += d; spun.far += Math.abs(d); ang += d; });
const rest = () => { deck.classList.remove('spinning'); setTimeout(() => { if (!spun) tip.textContent = HINT; }, 250); };
disc.addEventListener('pointerup', () => { if (!spun) return; const s = spun; spun = null; rest(); if (s.far > 20) keep('jq-spun', 1); if (s.far < 5) toggle(); else if (engine?.d) seek((s.t + s.sum / 360 * 10) / engine.d); }); disc.addEventListener('pointercancel', () => { spun = null; rest(); }); // one turn by hand is ten seconds
disc.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });

// ---- opening and closing. Hover peeks, a click keeps it open.
function show(v, pin = false) { clearTimeout(hoverT); if (v) { pinned ||= pin; boot(); if (!open) { riffle(up || 5); const t = note('music'); $('.why2 p', deck).textContent = t; $('[data-m=why]', deck).hidden = !t; if (i >= 0) roll(i, true); teach(); } wake(); } else pinned = false; open = v; deck.classList.toggle('open', v); deck.inert = !v; btn.setAttribute('aria-expanded', v); }
btn.addEventListener('click', () => { if (open && pinned) show(false); else show(true, true); });
const enter = e => { if (e.pointerType !== 'mouse') return; clearTimeout(hoverT); if (!open) hoverT = setTimeout(() => show(true), 160); }, leave = e => { if (e.pointerType !== 'mouse') return; clearTimeout(hoverT); if (open && !pinned && !e.buttons) hoverT = setTimeout(() => show(false), 380); };
for (const e of [btn, deck]) { e.addEventListener('pointerenter', enter); e.addEventListener('pointerleave', leave); }
deck.addEventListener('pointerdown', () => pinned = true);
document.addEventListener('pointerdown', e => { if (open && !e.target.closest('#deck,#music,#now,[data-music]')) show(false); });
document.addEventListener('click', e => { if (e.target.closest('[data-music]')) { show(true, true); $('ol button', deck).focus({ preventScroll: true }); } });
$('.who', now).addEventListener('click', () => show(!open, true));
for (const r of [deck, now]) {
  r.addEventListener('click', e => { const m = e.target.closest('[data-m]')?.dataset.m, n = e.target.closest('[data-n]'); if (m === 'play') toggle(); if (m === 'prev') engine?.t > 4 ? seek(0) : skip(-1); if (m === 'next') skip(1); if (m === 'mix') blend(); if (m === 'why') why(); if (n) +n.dataset.n === i && playing ? toggle() : put(+n.dataset.n); });
  r.addEventListener('input', e => { if (e.target.type === 'range') volume(e.target.value / 100); });
  r.addEventListener('keydown', e => { if (e.key === 'Escape' && open) { show(false); btn.focus(); } e.stopPropagation(); }); // so arrows here do not also turn the slideshow
}
addEventListener('keydown', e => { if (e.key === 'Escape' && open) show(false); });
volume(vol);

// ---- playlist odds and ends
function roll(n, now) { const ol = $('ol', deck), b = $(`[data-n="${n}"]`, deck).parentNode; ol.scrollTo({ top: b.offsetTop - ol.offsetTop - (ol.clientHeight - b.offsetHeight) / 2, behavior: now || calm.matches ? 'auto' : 'smooth' }); }
function blend() { mix = !mix; bag = []; keep('jq-mix', mix ? 1 : 0); $('[data-m=mix]', deck).setAttribute('aria-pressed', mix); if (mix && i < 0) put(next()); }
function why() { const b = $('[data-m=why]', deck), w = $('.why2', deck), v = b.getAttribute('aria-expanded') !== 'true'; b.setAttribute('aria-expanded', v); w.classList.toggle('on', v); w.inert = !v; }
// the record says what it can do when you point at it, and once by itself the first time something plays
const tip = $('.tip', deck), HINT = 'Spin to rewind or skip ahead'; tip.textContent = HINT; let taught = keep('jq-spun');
function teach() { if (taught || !open || !playing) return; taught = 1; setTimeout(() => { deck.classList.add('teach'); setTimeout(() => deck.classList.remove('teach'), 3800); }, 1200); }

// a new song shows its sleeve for a moment when the player is closed
const card = el('button'); card.id = 'peek'; card.hidden = true; card.setAttribute('aria-label', 'Open the record player'); document.body.append(card); card.addEventListener('click', e => { e.stopPropagation(); card.hidden = true; show(true, true); }); let pT;
function peek(n) {
  if (document.body.classList.contains('idle') || document.hidden || !$('#box').hidden) return; clearTimeout(pT); const [c, on] = tone(n), a = (now.offsetParent ? now : btn).getBoundingClientRect();
  card.innerHTML = `<div class="cv">${cover(n)}</div><b>${esc(tracks[n].title)}</b><small>${esc(tracks[n].artist)}</small>`; card.style.cssText = `--c:${c};--on:${on};left:${clamp(a.left + a.width / 2 - 76, 8, innerWidth - 160)}px;top:${a.bottom + 10}px`; card.hidden = false;
  card.animate([{ transform: 'translateY(-26px) scale(.7)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: calm.matches ? 1 : 340, easing: 'cubic-bezier(.23,1,.32,1)' });
  pT = setTimeout(() => card.animate([{ opacity: 1 }, { transform: 'translateY(-26px) scale(.7)', opacity: 0 }], { duration: calm.matches ? 1 : 220, easing: 'ease-in' }).finished.then(() => card.hidden = true, () => { }), 3600);
}

// the song's colour bleeds out of the player as a patch of halftone, on the plain paper pages
const ink_ = el('canvas'); ink_.id = 'tint'; ink_.setAttribute('aria-hidden', 'true'); $('#bar').prepend(ink_); let bleed = 0, bT = 0;
function tint() { cancelAnimationFrame(bT); const from = bleed, to = playing ? 1 : 0, t0 = performance.now(); const go = t => { const k = calm.matches ? 1 : clamp((t - t0) / 900); bleed = from + (to - from) * (1 - (1 - k) ** 3); dots(); if (k < 1) bT = requestAnimationFrame(go); }; bT = requestAnimationFrame(go); }
function dots() {
  const w = innerWidth, h = $('#bar').offsetHeight, d = Math.min(devicePixelRatio || 1, 2), x = ink_.getContext('2d'); ink_.width = w * d; ink_.height = h * d; if (!bleed || i < 0 || !now.offsetParent) return;
  const r = now.getBoundingClientRect(), mid = r.left + r.width / 2, reach = r.width / 2 + 190 * bleed, S = 7; x.scale(d, d); x.fillStyle = tone(i)[0]; x.beginPath();
  for (let a = 0, y = 0; y < h + S; y += S / 2, a++) for (let q = (a % 2) * S / 2; q < w; q += S) { const e = Math.hypot(Math.max(0, Math.abs(q - mid) - r.width / 2 + 20) / (reach - r.width / 2 + 20), y / h * .92), R = S * .62 * Math.sqrt(Math.max(0, 1 - e)) * bleed; if (R > .5) { x.moveTo(q + R, y); x.arc(q, y, R, 0, 7); } }
  x.fill();
}
addEventListener('resize', dots); addEventListener('hashchange', () => setTimeout(dots, 60));
