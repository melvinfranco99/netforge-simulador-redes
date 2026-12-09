/* NetForge – interfaz: mapa, vista física, cableado, LEDs, inspector */
'use strict';
(function () {
  const { Net, DEVICE_TYPES, CABLES, PORT_KIND_LABEL, shortIf } = NF;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };

  const UI = {
    cam: { x: -80, y: -120, z: 1 }, sel: null, selLink: null, tool: 'select', cable: null, pending: null, mouse: { x: 0, y: 0 },
    lastVer: -1, anims: [], showLabels: true, sound: true, iconCache: {},
  };
  NF.UI = UI;

  /* ---------- sonido ---------- */
  let actx = null;
  function sfx(kind) {
    if (!UI.sound) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      const t = actx.currentTime;
      const tone = (f, d, type, vol, delay) => {
        const o = actx.createOscillator(), g = actx.createGain();
        o.type = type || 'sine'; o.frequency.setValueAtTime(f, t + (delay || 0));
        g.gain.setValueAtTime(0.0001, t + (delay || 0)); g.gain.exponentialRampToValueAtTime(vol || 0.08, t + (delay || 0) + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t + (delay || 0) + d);
        o.connect(g).connect(actx.destination); o.start(t + (delay || 0)); o.stop(t + (delay || 0) + d + 0.05);
        return o;
      };
      if (kind === 'click') { // clic del conector RJ45
        const b = actx.createBuffer(1, 2400, 44100), ch = b.getChannelData(0);
        for (let i = 0; i < ch.length; i++) ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / 180);
        const s = actx.createBufferSource(); s.buffer = b; const g = actx.createGain(); g.gain.value = 0.5; s.connect(g).connect(actx.destination); s.start();
      } else if (kind === 'power') { const o = tone(180, 0.6, 'sawtooth', 0.03); o.frequency.exponentialRampToValueAtTime(420, t + 0.5); tone(880, 0.12, 'sine', 0.05, 0.55); }
      else if (kind === 'off') { const o = tone(400, 0.4, 'sawtooth', 0.03); o.frequency.exponentialRampToValueAtTime(90, t + 0.4); }
      else if (kind === 'ok') { tone(660, 0.12, 'sine', 0.07); tone(880, 0.12, 'sine', 0.07, 0.1); tone(1320, 0.25, 'sine', 0.06, 0.2); }
      else if (kind === 'win') { [523, 659, 784, 1046, 784, 1046].forEach((f, i) => tone(f, 0.18, 'triangle', 0.08, i * 0.11)); }
      else if (kind === 'err') { tone(150, 0.25, 'square', 0.04); }
      else if (kind === 'beep') { tone(1000, 0.05, 'square', 0.03); }
    } catch (e) { /* sin audio */ }
  }
  UI.sfx = sfx;

  /* ---------- toasts ---------- */
  function toast(msg, kind, ms) {
    const el = h(`<div class="toast ${kind || ''}">${msg}</div>`);
    $('#toasts').appendChild(el);
    setTimeout(() => el.classList.add('out'), ms || 3800);
    setTimeout(() => el.remove(), (ms || 3800) + 500);
  }
  UI.toast = toast;

  /* ---------- iconos ---------- */
  function icon(type) {
    if (!UI.iconCache[type]) {
      let ic;
      try { ic = window.ART ? ART.deviceIcon(type) : null; } catch (e) { ic = null; }
      if (!ic) ic = { w: 90, h: 70, svg: `<rect width="90" height="70" rx="10" fill="#456"/><text x="45" y="42" text-anchor="middle" fill="#fff" font-size="12">${type}</text>`, powerLed: { x: 80, y: 10 } };
      const s = Math.min(96 / ic.w, 80 / ic.h);
      UI.iconCache[type] = Object.assign({}, ic, { s, W: ic.w * s, H: ic.h * s });
    }
    return UI.iconCache[type];
  }
  UI.icon = icon;
  function iconSvg(type, size) {
    const ic = icon(type);
    return `<svg viewBox="0 0 ${ic.w} ${ic.h}" width="${size}" height="${size * ic.h / ic.w}">${ic.svg}</svg>`;
  }
  UI.iconSvg = iconSvg;

  /* ---------- estado de puerto ---------- */
  function portState(d, pid) {
    const l = Net.linkOn(d, pid);
    if (!Net.powered(d)) return { led: 'off', l };
    if (!l) return { led: 'off', l };
    const end = l.a.dev === d ? 'a' : 'b';
    const t = Net.now();
    if (l.fail && l.fail[end] > t) return { led: 'red blink', l };
    if (l.state === 'console') return { led: 'off', l, console: true };
    if (l.state === 'up') return { led: l.traffic && l.traffic[end] > t ? 'green blink' : 'green', l };
    return { led: 'red', l };
  }
  UI.portState = portState;

  /* ---------- cámara ---------- */
  const svg = () => $('#map');
  function applyCam() {
    const el = svg(); const r = el.getBoundingClientRect();
    el.setAttribute('viewBox', `${UI.cam.x} ${UI.cam.y} ${r.width / UI.cam.z} ${r.height / UI.cam.z}`);
    $('#zoomlbl').textContent = Math.round(UI.cam.z * 100) + '%';
  }
  function toWorld(cx, cy) {
    const r = svg().getBoundingClientRect();
    return { x: UI.cam.x + (cx - r.left) / UI.cam.z, y: UI.cam.y + (cy - r.top) / UI.cam.z };
  }
  UI.toWorld = toWorld;
  function fitView() {
    const ds = [...Net.devices.values()];
    if (!ds.length) { UI.cam = { x: -80, y: -120, z: 1 }; return applyCam(); }
    const xs = ds.map(d => d.x), ys = ds.map(d => d.y);
    const minX = Math.min(...xs) - 140, maxX = Math.max(...xs) + 140, minY = Math.min(...ys) - 130, maxY = Math.max(...ys) + 150;
    const r = svg().getBoundingClientRect();
    const z = Math.max(0.35, Math.min(1.3, Math.min(r.width / (maxX - minX), r.height / (maxY - minY))));
    UI.cam = { z, x: (minX + maxX) / 2 - r.width / z / 2, y: (minY + maxY) / 2 - r.height / z / 2 };
    applyCam();
  }
  UI.fitView = fitView;

  /* ---------- render del mapa ---------- */
  function linkGeom(l) {
    const A = l.a.dev, B = l.b.dev;
    // desplazamiento si hay varios enlaces entre el mismo par
    const same = [...Net.links.values()].filter(k => (k.a.dev === A && k.b.dev === B) || (k.a.dev === B && k.b.dev === A));
    const idx = same.indexOf(l), n = same.length;
    let off = n > 1 ? (idx - (n - 1) / 2) * 16 : 0;
    if (same[idx] && same[idx].a.dev !== same[0].a.dev) off = -off;
    const dx = B.x - A.x, dy = B.y - A.y, len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    return { x1: A.x + nx * off, y1: A.y + ny * off, x2: B.x + nx * off, y2: B.y + ny * off, len, ux: dx / len, uy: dy / len };
  }
  function devRadius(d) { const ic = icon(d.type); return Math.max(ic.W, ic.H) / 2 + 4; }
  function endPoint(g, d, atA, extra) {
    const r = devRadius(d) + (extra || 0);
    return atA ? { x: g.x1 + g.ux * r, y: g.y1 + g.uy * r } : { x: g.x2 - g.ux * r, y: g.y2 - g.uy * r };
  }

  function render() {
    const lk = [], dv = [], cov = [];
    // cobertura Wi-Fi
    for (const d of Net.devices.values()) if (d.type === 'ap' && Net.ready(d) && d.ap.ssid) cov.push(`<circle class="coverage" cx="${d.x}" cy="${d.y}" r="${d.ap.range}"/><text class="cov-lbl" x="${d.x}" y="${d.y - d.ap.range + 16}" text-anchor="middle">📶 ${esc(d.ap.ssid)}</text>`);
    for (const l of Net.links.values()) {
      const c = CABLES[l.cable]; const g = linkGeom(l);
      const sel = UI.selLink === l ? ' sel' : '';
      const cls = l.state === 'up' ? 'up' : l.state === 'console' ? 'console' : 'down';
      lk.push(`<g class="link ${cls}${sel}" data-link="${l.id}">`);
      lk.push(`<line class="hit" x1="${g.x1}" y1="${g.y1}" x2="${g.x2}" y2="${g.y2}"/>`);
      lk.push(`<line class="jacket" x1="${g.x1}" y1="${g.y1}" x2="${g.x2}" y2="${g.y2}"/>`);
      lk.push(`<line class="core${c.dashed ? ' dashed' : ''}" stroke="${c.color}" x1="${g.x1}" y1="${g.y1}" x2="${g.x2}" y2="${g.y2}"/>`);
      if (l.cable === 'serial') { const m = { x: (g.x1 + g.x2) / 2, y: (g.y1 + g.y2) / 2 }; lk.push(`<path class="zz" d="M${m.x - 8 * g.ux - 6 * g.uy},${m.y - 8 * g.uy + 6 * g.ux} L${m.x + 6 * g.uy},${m.y - 6 * g.ux} L${m.x - 6 * g.uy},${m.y + 6 * g.ux} L${m.x + 8 * g.ux + 6 * g.uy},${m.y + 8 * g.uy - 6 * g.ux}" stroke="${c.color}"/>`); }
      for (const [end, atA] of [['a', true], ['b', false]]) {
        const E = l[end]; const p = endPoint(g, E.dev, atA, 6);
        const ang = Math.atan2(atA ? -g.uy : g.uy, atA ? -g.ux : g.ux) * 180 / Math.PI;
        const mini = window.ART ? ART.connectorMini(l.cable === 'console' && DEVICE_TYPES[E.dev.type].ports.find(x => x.id === E.port).kind === 'db9' ? 'console' : l.cable) : null;
        if (mini) lk.push(`<g transform="translate(${p.x},${p.y}) rotate(${ang}) translate(-34,-7.5) scale(.75)">${mini.svg}</g>`);
        const lp = endPoint(g, E.dev, atA, 30);
        const st = portState(E.dev, E.port);
        lk.push(`<circle class="pled ${st.led}${st.console ? ' con' : ''}" data-led="${l.id}:${end}" cx="${lp.x}" cy="${lp.y}" r="5.5"/>`);
        if (UI.showLabels) {
          const tp = endPoint(g, E.dev, atA, 44);
          const lab = shortIf(E.port) + (l.cable === 'serial' ? ((l.dce === 'b') === (end === 'b') ? ' DCE' : '') : '');
          lk.push(`<text class="plbl" x="${tp.x + 12 * -g.uy}" y="${tp.y + 12 * g.ux + 4}" text-anchor="middle">${esc(lab)}</text>`);
        }
      }
      lk.push('</g>');
    }
    for (const w of Net.wlinks) {
      const A = w.a.dev, B = w.b.dev;
      lk.push(`<g class="link wifi ${w.state}"><line class="wline" x1="${A.x}" y1="${A.y}" x2="${B.x}" y2="${B.y}"/>`);
      const dx = B.x - A.x, dy = B.y - A.y, len = Math.hypot(dx, dy) || 1;
      const st = portState(A, w.a.port);
      lk.push(`<circle class="pled ${w.state === 'up' ? st.led : 'red'}" data-led="${w.id}:a" cx="${A.x + dx / len * (devRadius(A) + 20)}" cy="${A.y + dy / len * (devRadius(A) + 20)}" r="5"/></g>`);
    }
    for (const d of Net.devices.values()) {
      const ic = icon(d.type);
      const p = Net.powered(d), boot = Net.booting(d);
      const sel = UI.sel === d ? ' sel' : '';
      const pend = UI.pending && UI.pending.dev === d ? ' pend' : '';
      const name = d.cfg && d.type !== 'cloud' && d.cfg.hostname !== d.label && !['Switch', 'Router', 'ciscoasa'].includes(d.cfg.hostname) ? `${d.label} · ${d.cfg.hostname}` : d.label;
      dv.push(`<g class="dev${sel}${pend}${p ? ' on' : ' off'}" data-dev="${d.id}" transform="translate(${d.x - ic.W / 2},${d.y - ic.H / 2})">`);
      dv.push(`<rect class="halo" x="-8" y="-8" width="${ic.W + 16}" height="${ic.H + 16}" rx="14"/>`);
      dv.push(`<g transform="scale(${ic.s})">${ic.svg}`);
      if (d.type !== 'cloud') dv.push(`<circle class="pwr ${p ? (boot ? 'boot' : 'on') : 'off'}" cx="${ic.powerLed.x}" cy="${ic.powerLed.y}" r="${4.5 / ic.s * 0.9}"/>`);
      dv.push('</g>');
      if (d.unsaved && Net.ready(d)) dv.push(`<text class="unsaved" x="${ic.W + 2}" y="6" title="Configuración sin guardar">💾</text>`);
      dv.push(`<text class="dlbl" x="${ic.W / 2}" y="${ic.H + 18}" text-anchor="middle">${esc(name)}</text>`);
      if (d.host && d.host.ip && ['host', 'phone'].includes(Net.role(d)) && UI.showLabels) dv.push(`<text class="iplbl" x="${ic.W / 2}" y="${ic.H + 32}" text-anchor="middle">${esc(d.host.ip)}</text>`);
      dv.push('</g>');
    }
    $('#layer-cov').innerHTML = cov.join('');
    $('#layer-links').innerHTML = lk.join('');
    $('#layer-devs').innerHTML = dv.join('');
    $('#empty-hint').style.display = Net.devices.size ? 'none' : '';
  }
  UI.render = render;

  function updateLeds() {
    for (const el of $$('#layer-links [data-led]')) {
      const [id, end] = el.dataset.led.split(':');
      const l = Net.links.get(id) || Net.wlinks.find(w => w.id === id);
      if (!l) continue;
      const st = portState(l[end].dev, l[end].port);
      const cls = 'pled ' + (l.wireless && l.state !== 'up' ? 'red' : st.led) + (st.console ? ' con' : '');
      if (el.getAttribute('class') !== cls) el.setAttribute('class', cls);
    }
    for (const el of $$('#layer-devs .pwr')) {
      const d = Net.devices.get(el.closest('[data-dev]').dataset.dev); if (!d) continue;
      const cls = 'pwr ' + (Net.powered(d) ? (Net.booting(d) ? 'boot' : 'on') : 'off');
      if (el.getAttribute('class') !== cls) el.setAttribute('class', cls);
    }
    if (UI.sel) updatePanelLeds();
  }

  /* ---------- animación de paquetes ---------- */
  function animate(res) {
    if (!res) return;
    const segs = [];
    const add = (r, color) => { if (r && r.segs) for (const p of r.segs) for (const st of p) segs.push({ link: st.link, from: st.from, color }); };
    add(res.fwd, '#ffd166');
    if (res.rev) add(res.rev, '#4ade80');
    let t = 0; const step = 260;
    segs.forEach((s, i) => { UI.anims.push({ link: s.link, from: s.from, start: performance.now() + t, dur: step, color: s.color }); t += step; });
    const failR = res.rev && !res.rev.ok ? res.rev : res.fwd;
    if (failR && failR.ok === false) {
      setTimeout(() => {
        const fd = failR.failDev;
        if (fd) {
          for (const l of [...Net.links.values(), ...Net.wlinks]) if (l.a.dev === fd || l.b.dev === fd) { if (!failR.failLink || failR.failLink === l) { const e = l.a.dev === fd ? 'a' : 'b'; l.fail[e] = Net.now() + 1600; } }
          UI.anims.push({ x: fd.x, y: fd.y - 40, start: performance.now(), dur: 1400, boom: true });
        }
      }, t);
    }
  }
  UI.animate = animate;
  function drawAnims() {
    const now = performance.now(); const out = [];
    UI.anims = UI.anims.filter(a => now < a.start + a.dur + 50);
    for (const a of UI.anims) {
      if (now < a.start) continue;
      const k = Math.min(1, (now - a.start) / a.dur);
      if (a.boom) { out.push(`<g transform="translate(${a.x},${a.y}) scale(${1 + k * 0.4})" opacity="${1 - k}"><circle r="14" fill="#ef4444"/><path d="M-6,-6L6,6M6,-6L-6,6" stroke="#fff" stroke-width="3"/></g>`); continue; }
      const l = a.link; let x1, y1, x2, y2;
      if (l.wireless) { x1 = l.a.dev.x; y1 = l.a.dev.y; x2 = l.b.dev.x; y2 = l.b.dev.y; if (a.from !== l.a.dev) [x1, y1, x2, y2] = [x2, y2, x1, y1]; }
      else { const g = linkGeom(l); [x1, y1, x2, y2] = [g.x1, g.y1, g.x2, g.y2]; if (a.from !== l.a.dev) [x1, y1, x2, y2] = [x2, y2, x1, y1]; }
      const x = x1 + (x2 - x1) * k, y = y1 + (y2 - y1) * k;
      out.push(`<g transform="translate(${x},${y})"><rect x="-9" y="-6" width="18" height="12" rx="2" fill="${a.color}" stroke="#222" stroke-width="1"/><path d="M-9,-6L0,1L9,-6" fill="none" stroke="#222" stroke-width="1"/></g>`);
      const e1 = a.from === l.a.dev ? 'a' : 'b'; const e2 = e1 === 'a' ? 'b' : 'a';
      if (l.traffic) { l.traffic[e1] = Net.now() + 300; if (k > 0.8) l.traffic[e2] = Net.now() + 300; }
    }
    $('#layer-anim').innerHTML = out.join('');
  }

  /* ---------- tráfico de fondo (CDP/STP/keepalives) ---------- */
  setInterval(() => {
    for (const l of Net.links.values()) if (l.state === 'up' && Math.random() < 0.18) { const e = Math.random() < 0.5 ? 'a' : 'b'; l.traffic[e] = Net.now() + 120 + Math.random() * 150; }
  }, 700);

  /* ---------- bucle ---------- */
  let lastTick = 0;
  function loop(t) {
    if (t - lastTick > 200) { Net.tick(); lastTick = t; }
    if (Net.version !== UI.lastVer) { UI.lastVer = Net.version; render(); if (UI.sel) refreshInspector(false); NF.App && NF.App.onChange && NF.App.onChange(); }
    updateLeds();
    drawAnims();
    if (UI.pending) {
      const p = UI.pending; const m = UI.mouse;
      $('#rubber').setAttribute('x1', p.dev.x); $('#rubber').setAttribute('y1', p.dev.y); $('#rubber').setAttribute('x2', m.x); $('#rubber').setAttribute('y2', m.y);
      $('#rubber').style.display = ''; $('#rubber').setAttribute('stroke', CABLES[UI.cable].color);
    } else $('#rubber').style.display = 'none';
    requestAnimationFrame(loop);
  }

  /* ---------- interacción en el mapa ---------- */
  function setupMap() {
    const el = svg();
    let drag = null;
    el.addEventListener('pointerdown', e => {
      const w = toWorld(e.clientX, e.clientY);
      const dg = e.target.closest('[data-dev]'); const lg = e.target.closest('[data-link]');
      hideCtx();
      if (e.button === 2) return;
      if (dg) {
        const d = Net.devices.get(dg.dataset.dev);
        drag = { kind: 'dev', d, ox: w.x - d.x, oy: w.y - d.y, sx: e.clientX, sy: e.clientY, moved: false };
      } else if (lg) {
        UI.selLink = Net.links.get(lg.dataset.link); UI.sel = null; showLinkInfo(UI.selLink); Net.version++;
      } else {
        drag = { kind: 'pan', sx: e.clientX, sy: e.clientY, cx: UI.cam.x, cy: UI.cam.y, moved: false };
      }
      el.setPointerCapture(e.pointerId);
    });
    el.addEventListener('pointermove', e => {
      UI.mouse = toWorld(e.clientX, e.clientY);
      if (!drag) return;
      if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 4) drag.moved = true;
      if (drag.kind === 'dev' && drag.moved) { drag.d.x = Math.round(UI.mouse.x - drag.ox); drag.d.y = Math.round(UI.mouse.y - drag.oy); Net.version++; }
      if (drag.kind === 'pan' && drag.moved) { UI.cam.x = drag.cx - (e.clientX - drag.sx) / UI.cam.z; UI.cam.y = drag.cy - (e.clientY - drag.sy) / UI.cam.z; applyCam(); }
    });
    el.addEventListener('pointerup', e => {
      if (drag && !drag.moved) {
        if (drag.kind === 'dev') clickDevice(drag.d, e);
        else if (drag.kind === 'pan') { if (UI.pending) cancelCable(); else { UI.sel = null; UI.selLink = null; closeInspector(); Net.version++; } }
      }
      if (drag && drag.kind === 'dev' && drag.moved) NF.App && NF.App.autosave && NF.App.autosave();
      drag = null;
    });
    el.addEventListener('wheel', e => {
      e.preventDefault();
      const before = toWorld(e.clientX, e.clientY);
      UI.cam.z = Math.max(0.25, Math.min(2.5, UI.cam.z * (e.deltaY < 0 ? 1.12 : 1 / 1.12)));
      applyCam();
      const after = toWorld(e.clientX, e.clientY);
      UI.cam.x += before.x - after.x; UI.cam.y += before.y - after.y; applyCam();
    }, { passive: false });
    el.addEventListener('contextmenu', e => {
      e.preventDefault();
      const dg = e.target.closest('[data-dev]'); const lg = e.target.closest('[data-link]');
      if (dg) showCtx(e.clientX, e.clientY, Net.devices.get(dg.dataset.dev));
      else if (lg) showCtx(e.clientX, e.clientY, null, Net.links.get(lg.dataset.link));
    });
    el.addEventListener('dblclick', e => {
      const dg = e.target.closest('[data-dev]'); if (!dg) return;
      const d = Net.devices.get(dg.dataset.dev);
      renameDevice(d);
    });
    // soltar desde la paleta
    el.addEventListener('dragover', e => e.preventDefault());
    el.addEventListener('drop', e => {
      e.preventDefault();
      const type = e.dataTransfer.getData('text/nf-type'); if (!type) return;
      const w = toWorld(e.clientX, e.clientY);
      placeDevice(type, w.x, w.y);
    });
    window.addEventListener('resize', applyCam);
    window.addEventListener('keydown', e => {
      if (e.target.closest('input,textarea,select,.term')) return;
      if (e.key === 'Escape') { cancelCable(); setCable(null); closeModalTop(); }
      if ((e.key === 'Delete' || e.key === 'Backspace') && (UI.sel || UI.selLink)) {
        if (UI.selLink) { Net.removeLink(UI.selLink); UI.selLink = null; sfx('click'); }
        else if (UI.sel && UI.sel.type !== 'cloud') { Net.removeDevice(UI.sel); UI.sel = null; closeInspector(); }
        NF.App.autosave && NF.App.autosave();
      }
    });
  }

  function placeDevice(type, x, y) {
    const d = Net.addDevice(type, Math.round(x), Math.round(y));
    UI.sel = d; openInspector(d, 'fisico'); sfx('beep');
    NF.App.autosave && NF.App.autosave();
    return d;
  }
  UI.placeDevice = placeDevice;

  function renameDevice(d) {
    const n = prompt('Nombre del equipo en el mapa:', d.label);
    if (n && n.trim()) { d.label = n.trim().slice(0, 24); Net.version++; NF.App.autosave && NF.App.autosave(); }
  }

  function clickDevice(d) {
    if (UI.cable) return pickPortDialog(d);
    UI.sel = d; UI.selLink = null; openInspector(d); Net.version++;
  }

  /* ---------- menú contextual ---------- */
  function showCtx(x, y, d, l) {
    const m = $('#ctx'); const items = [];
    if (d) {
      items.push(['👁️ Abrir', () => { UI.sel = d; openInspector(d); }]);
      if (d.type !== 'cloud') items.push([Net.powered(d) ? '⏻ Apagar' : '⏻ Encender', () => togglePower(d)]);
      if (Net.isIos(d)) items.push(['⌨️ Consola', () => NF.App.openConsole(d)]);
      if (['host'].includes(Net.role(d))) items.push(['🖥️ Símbolo del sistema', () => NF.App.openShell(d)]);
      items.push(['✏️ Renombrar', () => renameDevice(d)]);
      for (const l2 of Net.links.values()) if (l2.a.dev === d || l2.b.dev === d) { const me = Net.endOf(l2, d), o = Net.otherEnd(l2, d); items.push([`✂️ Desconectar ${shortIf(me.port)} → ${o.dev.label}`, () => { Net.removeLink(l2); sfx('click'); }]); }
      if (d.type !== 'cloud') items.push(['🗑️ Eliminar', () => { Net.removeDevice(d); if (UI.sel === d) { UI.sel = null; closeInspector(); } }]);
    } else if (l) {
      items.push(['ℹ️ Información del cable', () => showLinkInfo(l)]);
      items.push(['✂️ Quitar cable', () => { Net.removeLink(l); sfx('click'); }]);
    }
    m.innerHTML = items.map((it, i) => `<button data-i="${i}">${it[0]}</button>`).join('');
    m.style.left = x + 'px'; m.style.top = y + 'px'; m.style.display = 'block';
    m.onclick = e => { const b = e.target.closest('button'); if (!b) return; items[+b.dataset.i][1](); hideCtx(); NF.App.autosave && NF.App.autosave(); };
  }
  function hideCtx() { $('#ctx').style.display = 'none'; }
  document.addEventListener('click', e => { if (!e.target.closest('#ctx')) hideCtx(); });

  function showLinkInfo(l) {
    const c = CABLES[l.cable];
    UI.sel = null;
    const body = $('#inspector-body');
    $('#inspector').classList.add('open');
    $('#insp-title').innerHTML = `<span style="color:${c.color}">■</span> ${esc(c.label)}`;
    $('#insp-tabs').innerHTML = '';
    const st = l.state === 'up' ? '<span class="badge ok">Enlace activo</span>' : l.state === 'console' ? '<span class="badge info">Consola</span>' : '<span class="badge err">Sin comunicación</span>';
    body.innerHTML = `<div class="cable-big">${window.ART ? `<svg viewBox="0 0 ${ART.connector(l.cable).w} ${ART.connector(l.cable).h}">${ART.connector(l.cable).svg}</svg>` : ''}</div>
      <p>${esc(c.desc)}</p>
      <table class="kv"><tr><th>Extremo A</th><td><b>${esc(l.a.dev.label)}</b> ${esc(l.a.port)}${l.cable === 'serial' ? (l.dce === 'b' ? ' (DTE)' : ' (DCE)') : ''}</td></tr>
      <tr><th>Extremo B</th><td><b>${esc(l.b.dev.label)}</b> ${esc(l.b.port)}${l.cable === 'serial' ? (l.dce === 'b' ? ' (DCE)' : ' (DTE)') : ''}</td></tr>
      <tr><th>Estado</th><td>${st}</td></tr><tr><th>Detalle</th><td>${esc(l.reason)}</td></tr></table>
      <button class="btn danger" id="rm-link">✂️ Quitar este cable</button>`;
    $('#rm-link').onclick = () => { Net.removeLink(l); closeInspector(); sfx('click'); NF.App.autosave && NF.App.autosave(); };
  }

  /* ---------- cableado ---------- */
  function setCable(c) {
    UI.cable = c; UI.pending = null;
    $$('.cable-btn').forEach(b => b.classList.toggle('active', b.dataset.cable === c));
    document.body.classList.toggle('cabling', !!c);
    $('#cable-status').innerHTML = c ? `Cable <b style="color:${CABLES[c].color}">${CABLES[c].label}</b>: haz clic en el primer equipo. <kbd>Esc</kbd> para cancelar.` : 'Elige un cable y haz clic en dos equipos';
  }
  UI.setCable = setCable;
  function cancelCable() { UI.pending = null; if (UI.cable) setCable(UI.cable); }

  function pickPortDialog(d) {
    const cable = UI.cable;
    const first = !UI.pending;
    if (!first && UI.pending.dev === d) return toast('Elige otro equipo para el otro extremo del cable.', 'warn');
    const which = first ? (cable === 'serial' ? 'extremo DCE' : 'primer extremo') : (cable === 'serial' ? 'extremo DTE' : 'segundo extremo');
    const dlg = NF.App.modal(`🔌 ${esc(d.label)} — elige el puerto (${which})`, `<p class="muted">Conector: <b style="color:${CABLES[cable].color}">${CABLES[cable].label}</b>. Los puertos donde no encaja aparecen atenuados. Pasa el ratón para ver el nombre.</p><div class="panel-wrap big"></div><div class="port-info muted">Pasa el ratón sobre un puerto…</div>`, { wide: true });
    const wrap = $('.panel-wrap', dlg);
    wrap.appendChild(panelSvg(d, {
      pick: cable,
      onHover: (p, why) => { $('.port-info', dlg).innerHTML = portInfoHtml(d, p, why); },
      onPick: (p) => {
        const chk = Net.canPlug(cable, d, p.id);
        if (!chk.ok) { sfx('err'); return toast(chk.why, 'err'); }
        if (chk.warn) toast(chk.warn, 'warn');
        NF.App.closeModal(dlg);
        if (first) {
          UI.pending = { dev: d, port: p.id };
          $('#cable-status').innerHTML = `Extremo en <b>${esc(d.label)} ${shortIf(p.id)}</b>. Ahora haz clic en el otro equipo.`;
          sfx('click');
        } else {
          const l = Net.addLink(cable, UI.pending.dev, UI.pending.port, d, p.id);
          if (cable === 'serial') l.dce = 'a';
          sfx('click');
          setTimeout(() => {
            Net.tick();
            if (l.state === 'down') toast(`⚠️ ${esc(l.reason)}`, 'warn', 5500);
          }, 400);
          UI.pending = null; setCable(cable);
          NF.App.autosave && NF.App.autosave();
        }
      },
    }));
  }

  /* ---------- vista física (panel frontal) ---------- */
  const SOCK = { rj45: [30, 25], 'rj45-poe': [30, 25], sfp: [36, 22], 'sfp-mm': [36, 22], 'sfp-sm': [36, 22], console: [30, 25], serial: [44, 22], db9: [44, 24], coax: [28, 28], sc: [28, 28], wifi: [30, 30] };
  function layoutPorts(d) {
    const t = DEVICE_TYPES[d.type];
    const P = []; let x = 160; const top = 34, bot = 80;
    const put = (p, px, py) => { const [w, hh] = SOCK[p.kind] || [30, 25]; P.push({ p, x: px, y: py, w, h: hh }); };
    if (d.type === 'switch' || d.type === 'coreswitch') {
      const rj = t.ports.filter(p => /rj45/.test(p.kind));
      rj.forEach((p, i) => { const col = Math.floor(i / 2), blk = Math.floor(col / 6); put(p, x + col * 36 + blk * 16, i % 2 ? bot : top); });
      x += Math.ceil(rj.length / 2) * 36 + Math.floor((rj.length / 2 - 1) / 6) * 16 + 30;
      const sf = t.ports.filter(p => /sfp/.test(p.kind));
      sf.forEach((p, i) => { put(p, x + Math.floor(i / 2) * 44, i % 2 ? bot : top); });
      x += Math.ceil(sf.length / 2) * 44 + 30;
      t.ports.filter(p => p.kind === 'console').forEach(p => { put(p, x, top + 22); x += 50; });
    } else {
      t.ports.forEach(p => { const [w] = SOCK[p.kind] || [30]; put(p, x, top + 22); x += w + 26; });
    }
    return { P, W: Math.max(x + 20, 380), H: 130 };
  }
  function portLabel(d, p) {
    const s = shortIf(p.id);
    if (d.type === 'switch' || d.type === 'coreswitch') { const m = p.id.match(/(\d+)$/); return p.kind === 'console' ? 'CON' : (/sfp/.test(p.kind) ? s : m[1]); }
    if (p.kind === 'console') return 'CON';
    return p.label || s;
  }
  function panelSvg(d, opt) {
    opt = opt || {};
    const t = DEVICE_TYPES[d.type];
    const { P, W, H } = layoutPorts(d);
    const dark = !['pc', 'laptop', 'phone', 'ap', 'printer', 'smartphone', 'tablet', 'modem'].includes(d.type);
    const body = d.type === 'firewall' ? '#3a1d1f' : d.type === 'coreswitch' ? '#1d2630' : dark ? '#2b3440' : '#d9dee5';
    const ink = dark ? '#cfd8e3' : '#2a3441';
    const parts = [`<rect x="2" y="2" width="${W - 4}" height="${H - 4}" rx="8" fill="${body}" stroke="#0007" stroke-width="2"/>`,
      `<rect x="2" y="2" width="${W - 4}" height="14" rx="6" fill="#fff1"/>`,
      `<text x="14" y="${H - 12}" fill="${ink}" font-size="11" font-weight="700" opacity=".8">${esc(t.model || t.label)}</text>`];
    if (dark) for (let i = 0; i < 6; i++) parts.push(`<rect x="${14 + i * 12}" y="22" width="7" height="44" rx="2" fill="#0004"/>`);
    // botón de encendido y LEDs de sistema
    const p = Net.powered(d);
    if (d.type !== 'cloud') {
      const poe = t.poe;
      parts.push(`<g class="pwr-btn${poe && !d.on ? ' poe' : ''}" data-power="1" transform="translate(${dark ? 118 : 40},${dark ? 86 : 26})"><circle r="13" fill="${p ? '#2b2b1a' : '#222'}" stroke="#888" stroke-width="2"/><path d="M0,-7 V0 M-5,-4 A7,7 0 1 0 5,-4" fill="none" stroke="${p ? '#ffd23f' : '#aaa'}" stroke-width="2.2" stroke-linecap="round"/><title>${poe ? 'Adaptador de corriente (o PoE por el cable)' : 'Botón de encendido'}</title></g>`);
      parts.push(`<circle class="pwr ${p ? (Net.booting(d) ? 'boot' : 'on') : 'off'}" id="panel-pwr" cx="${dark ? 118 : 40}" cy="${dark ? 40 : 52}" r="5"/><text x="${dark ? 118 : 40}" y="${dark ? 58 : 68}" text-anchor="middle" fill="${ink}" font-size="8">PWR</text>`);
    }
    for (const it of P) {
      const pd = it.p;
      const can = opt.pick ? Net.canPlug(opt.pick, d, pd.id) : null;
      const st = portState(d, pd.id);
      let sock;
      try { sock = window.ART ? ART.portSocket(pd.kind, it.w, it.h) : null; } catch (e) { sock = null; }
      if (!sock) sock = `<rect width="${it.w}" height="${it.h}" rx="3" fill="#111" stroke="#999"/>`;
      const cls = 'port' + (can ? (can.ok ? ' can' : ' cant') : '') + (st.l ? ' used' : '');
      const ledY = it.y - 9;
      const isTop = it.y < 60;
      parts.push(`<g class="${cls}" data-port="${esc(pd.id)}" transform="translate(${it.x},${it.y})"><rect class="phit" x="-4" y="-14" width="${it.w + 8}" height="${it.h + 28}" rx="4"/>${sock}</g>`);
      if (pd.kind !== 'console' && pd.kind !== 'db9' && pd.kind !== 'wifi') parts.push(`<rect class="pled-r ${st.led}" data-pled="${esc(pd.id)}" x="${it.x + it.w / 2 - 5}" y="${isTop ? ledY : it.y + it.h + 4}" width="10" height="4" rx="1.5"/>`);
      parts.push(`<text x="${it.x + it.w / 2}" y="${isTop ? it.y - 13 : it.y + it.h + 18}" text-anchor="middle" fill="${ink}" font-size="9" font-weight="600">${esc(portLabel(d, pd))}</text>`);
      if (st.l && !st.l.wireless) {
        const c = CABLES[st.l.cable];
        parts.push(`<rect x="${it.x + 4}" y="${it.y + 4}" width="${it.w - 8}" height="${it.h - 8}" rx="2" fill="${c.color}" opacity=".85" pointer-events="none"/><rect x="${it.x + it.w / 2 - 3}" y="${it.y + it.h - 6}" width="6" height="${isTop ? 4 : 4}" fill="#0006" pointer-events="none"/>`);
      }
    }
    if (d.type === 'switch' || d.type === 'coreswitch') parts.push(`<text x="${W - 16}" y="${H - 12}" text-anchor="end" fill="${ink}" font-size="9" opacity=".7">${t.ports.some(p => p.kind === 'rj45-poe') ? '⚡ PoE+  ' : ''}SYST ● STAT ● SPEED</text>`);
    const el = h(`<svg class="panel" viewBox="0 0 ${W} ${H}" data-dev="${d.id}">${parts.join('')}</svg>`);
    el.addEventListener('mouseover', e => {
      const g = e.target.closest('[data-port]'); if (!g || !opt.onHover) return;
      const pd = t.ports.find(x => x.id === g.dataset.port);
      opt.onHover(pd, opt.pick ? Net.canPlug(opt.pick, d, pd.id) : null);
    });
    el.addEventListener('click', e => {
      if (e.target.closest('[data-power]')) { togglePower(d); return; }
      const g = e.target.closest('[data-port]'); if (!g) return;
      const pd = t.ports.find(x => x.id === g.dataset.port);
      if (opt.onPick) opt.onPick(pd);
      else if (opt.onHover) opt.onHover(pd);
    });
    return el;
  }
  UI.panelSvg = panelSvg;
  UI.pickPortDialog = pickPortDialog;

  function portInfoHtml(d, p, chk) {
    const st = portState(d, p.id); const l = st.l;
    let s = `<b>${esc(p.id)}</b> <span class="muted">(${esc(shortIf(p.id))})</span> · ${esc(PORT_KIND_LABEL[p.kind] || p.kind)}${p.mdi ? ` · ${p.mdi.toUpperCase()}` : ''}`;
    if (l && !l.wireless) { const o = Net.otherEnd(l, d); s += `<br>🔗 ${esc(CABLES[l.cable].label)} → <b>${esc(o.dev.label)}</b> ${esc(shortIf(o.port))}<br>${l.state === 'up' ? '<span class="badge ok">enlace activo</span>' : l.state === 'console' ? '<span class="badge info">consola</span>' : `<span class="badge err">sin enlace</span> ${esc(l.reason)}`}`; }
    else if (l && l.wireless) s += `<br>📶 ${esc(l.reason)}`;
    else s += '<br><span class="muted">Libre</span>';
    if (chk && !chk.ok) s += `<br><span class="badge err">✋ ${esc(chk.why)}</span>`;
    return s;
  }

  function togglePower(d) {
    const t = DEVICE_TYPES[d.type];
    if (t.poe && !d.on && Net.poeSource(d)) { toast(`${esc(d.label)} ya está alimentado por PoE desde ${esc(Net.poeSource(d).label)}.`, 'info'); return; }
    Net.setPower(d, !d.on); Net.tick();
    sfx(d.on ? 'power' : 'off');
    if (!d.on && d.unsaved === false && Net.isIos(d) && !d.startup) { /* nada */ }
    Net.version++;
    NF.App.autosave && NF.App.autosave();
  }
  UI.togglePower = togglePower;

  function updatePanelLeds() {
    const d = UI.sel; if (!d) return;
    for (const el of $$('#inspector [data-pled]')) {
      const st = portState(d, el.dataset.pled); const cls = 'pled-r ' + st.led;
      if (el.getAttribute('class') !== cls) el.setAttribute('class', cls);
    }
    const pw = $('#inspector #panel-pwr');
    if (pw) { const cls = 'pwr ' + (Net.powered(d) ? (Net.booting(d) ? 'boot' : 'on') : 'off'); if (pw.getAttribute('class') !== cls) pw.setAttribute('class', cls); }
  }

  /* ---------- inspector ---------- */
  let inspTab = 'fisico', inspDev = null, inspSig = '';
  function openInspector(d, tab) {
    inspDev = d; if (tab) inspTab = tab;
    $('#inspector').classList.add('open');
    refreshInspector(true);
  }
  UI.openInspector = openInspector;
  function closeInspector() { $('#inspector').classList.remove('open'); inspDev = null; }
  UI.closeInspector = closeInspector;

  function tabsFor(d) {
    const r = Net.role(d);
    const tabs = [['fisico', '🔌 Físico']];
    if (r === 'host') tabs.push(['escritorio', '🖥️ Escritorio']);
    if (DEVICE_TYPES[d.type].server) tabs.push(['servicios', '🛎️ Servicios']);
    if (d.type === 'ap') tabs.push(['config', '📶 Wi-Fi']);
    if (Net.isIos(d)) tabs.push(['cli', '⌨️ CLI']);
    if (d.type === 'cloud') tabs.push(['config', 'ℹ️ Datos ISP']);
    if (d.type === 'phone') tabs.push(['config', '☎️ Estado']);
    return tabs;
  }

  function refreshInspector(force) {
    const d = inspDev; if (!d || !Net.devices.has(d.id)) { if (inspDev) closeInspector(); return; }
    const focused = document.activeElement && document.activeElement.closest('#inspector') && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
    const sig = inspTab + ':' + d.id + ':' + Net.version;
    if (!force && (focused || sig === inspSig)) return;
    if (!force && inspTab !== 'fisico') { // evitar redibujar formularios constantemente
      if (inspSig.split(':').slice(0, 2).join(':') === sig.split(':').slice(0, 2).join(':')) { inspSig = sig; return; }
    }
    inspSig = sig;
    const t = DEVICE_TYPES[d.type];
    const tabs = tabsFor(d);
    if (!tabs.some(x => x[0] === inspTab)) inspTab = 'fisico';
    $('#insp-title').innerHTML = `${iconSvg(d.type, 34)} <span><b>${esc(d.label)}</b><small>${esc(t.label)}${t.model ? ' · ' + esc(t.model) : ''}</small></span>`;
    $('#insp-tabs').innerHTML = tabs.map(([k, n]) => `<button class="${k === inspTab ? 'active' : ''}" data-tab="${k}">${n}</button>`).join('');
    $('#insp-tabs').onclick = e => { const b = e.target.closest('[data-tab]'); if (b) { inspTab = b.dataset.tab; refreshInspector(true); } };
    const body = $('#inspector-body'); body.innerHTML = '';
    TABS[inspTab](d, body);
  }

  const field = (lbl, html) => `<label class="fld"><span>${lbl}</span>${html}</label>`;
  const TABS = {
    fisico(d, body) {
      const t = DEVICE_TYPES[d.type];
      const p = Net.powered(d);
      const stat = d.type === 'cloud' ? '<span class="badge info">Siempre activo</span>' : p ? (Net.booting(d) ? '<span class="badge warn">Arrancando…</span>' : '<span class="badge yel">Encendido</span>') : '<span class="badge">Apagado</span>';
      body.appendChild(h(`<div class="row-between"><div>${stat} ${t.poe ? (Net.poeSource(d) ? `<span class="badge ok">⚡ PoE desde ${esc(Net.poeSource(d).label)}</span>` : '<span class="badge">Sin PoE</span>') : ''} ${d.unsaved && Net.ready(d) ? '<span class="badge warn">💾 Sin guardar</span>' : ''}</div>${d.type !== 'cloud' ? `<button class="btn ${p ? '' : 'primary'}" id="pw">⏻ ${p ? 'Apagar' : 'Encender'}</button>` : ''}</div>`));
      const wrap = h('<div class="panel-wrap"></div>'); body.appendChild(wrap);
      const info = h('<div class="port-info">Haz clic o pasa el ratón sobre un puerto para ver su nombre y estado.</div>');
      wrap.appendChild(panelSvg(d, { onHover: (pd) => { info.innerHTML = portInfoHtml(d, pd); } }));
      body.appendChild(info);
      body.appendChild(h(`<p class="muted small">${esc(t.desc)}</p>`));
      // tabla de puertos
      const rows = t.ports.map(pd => {
        const st = portState(d, pd.id); const l = st.l;
        const o = l ? Net.otherEnd(l, d) : null;
        return `<tr><td><span class="dot ${st.led.split(' ')[0]}"></span></td><td><code>${esc(shortIf(pd.id))}</code></td><td class="small">${esc(PORT_KIND_LABEL[pd.kind])}</td><td class="small">${o ? `${esc(o.dev.label)} <code>${esc(shortIf(o.port))}</code>` : '<span class="muted">—</span>'}</td></tr>`;
      }).join('');
      body.appendChild(h(`<details class="ports-table" ${t.ports.length < 10 ? 'open' : ''}><summary>Puertos (${t.ports.length})</summary><table class="tbl">${rows}</table></details>`));
      const pw = $('#pw', body); if (pw) pw.onclick = () => togglePower(d);
    },
    escritorio(d, body) {
      const hst = d.host; const t = DEVICE_TYPES[d.type];
      const wifi = t.ports.some(p => p.kind === 'wifi');
      const hasRs = t.ports.some(p => p.kind === 'db9');
      if (!Net.ready(d)) body.appendChild(h(`<div class="callout warn">El equipo está ${Net.powered(d) ? 'arrancando' : 'apagado'}. Enciéndelo para usar sus aplicaciones.</div>`));
      body.appendChild(h(`<div class="apps">
        <button class="app" data-app="shell"><span>⌨️</span>Símbolo del sistema</button>
        ${hasRs ? '<button class="app" data-app="term"><span>🖧</span>Terminal (consola)</button>' : ''}
        <button class="app" data-app="web"><span>🌐</span>Navegador</button>
      </div>`));
      const pi = Net.primaryIf(d);
      body.appendChild(h(`<h4>Configuración IP <small class="muted">${pi ? esc(pi.name) : ''}</small></h4>`));
      const form = h(`<form class="ipform">
        <div class="seg"><label><input type="radio" name="mode" value="static" ${!hst.dhcp ? 'checked' : ''}> Estática</label><label><input type="radio" name="mode" value="dhcp" ${hst.dhcp ? 'checked' : ''}> DHCP</label></div>
        ${field('Dirección IPv4', `<input name="ip" value="${esc(hst.ip)}" placeholder="192.168.1.10" ${hst.dhcp ? 'readonly' : ''}>`)}
        ${field('Máscara de subred', `<input name="mask" value="${esc(hst.mask)}" placeholder="255.255.255.0" ${hst.dhcp ? 'readonly' : ''}>`)}
        ${field('Puerta de enlace', `<input name="gw" value="${esc(hst.gw)}" placeholder="192.168.1.1" ${hst.dhcp ? 'readonly' : ''}>`)}
        ${field('Servidor DNS', `<input name="dns" value="${esc(hst.dns)}" placeholder="8.8.8.8" ${hst.dhcp ? 'readonly' : ''}>`)}
        ${wifi ? `<h4>Wi-Fi</h4>${field('SSID', `<input name="ssid" value="${esc(hst.ssid)}" placeholder="Nombre de la red">`)}${field('Clave WPA2', `<input name="key" type="password" value="${esc(hst.key)}">`)}` : ''}
        <div class="row-between"><span class="msg muted small"></span><button class="btn primary" type="submit">Aplicar</button></div></form>`);
      body.appendChild(form);
      form.mode.forEach(r => r.onchange = () => {
        const dh = form.mode.value === 'dhcp';
        ['ip', 'mask', 'gw', 'dns'].forEach(n => form[n].readOnly = dh);
      });
      form.onsubmit = e => {
        e.preventDefault();
        const dh = form.mode.value === 'dhcp';
        const msg = $('.msg', form);
        if (wifi) { hst.ssid = form.ssid.value.trim(); hst.key = form.key.value; }
        if (dh) {
          hst.dhcp = true; hst.ip = ''; d.nextDhcp = 0; Net.tick();
          const r = Net.ready(d) ? Net.dhcpRequest(d) : { ok: false, reason: 'apagado' };
          if (r.segs && r.segs.length) animate({ fwd: { segs: r.segs, ok: r.ok } });
          msg.innerHTML = r.ok ? `✅ DHCP: ${esc(hst.ip)}` : `⚠️ ${esc(r.reason)}`;
          if (r.ok) sfx('ok'); else sfx('err');
        } else {
          const v = n => form[n].value.trim();
          const bad = [];
          if (v('ip') && Net.IP.ip2n(v('ip')) === null) bad.push('IP');
          if (v('mask') && !Net.IP.isMask(v('mask'))) bad.push('máscara');
          if (v('gw') && Net.IP.ip2n(v('gw')) === null) bad.push('puerta de enlace');
          if (v('dns') && Net.IP.ip2n(v('dns')) === null) bad.push('DNS');
          if (bad.length) { msg.innerHTML = `❌ Formato no válido: ${bad.join(', ')}`; sfx('err'); return; }
          let mask = v('mask');
          if (v('ip') && !mask) { const o = +v('ip').split('.')[0]; mask = o < 128 ? '255.0.0.0' : o < 192 ? '255.255.0.0' : '255.255.255.0'; form.mask.value = mask; }
          Object.assign(hst, { dhcp: false, ip: v('ip'), mask, gw: v('gw'), dns: v('dns'), lease: null });
          msg.innerHTML = '✅ Configuración aplicada';
          sfx('beep');
        }
        Net.version++; NF.App.autosave && NF.App.autosave();
      };
      body.onclick = e => {
        const b = e.target.closest('[data-app]'); if (!b) return;
        if (!Net.ready(d)) return toast('El equipo está apagado.', 'warn');
        if (b.dataset.app === 'shell') NF.App.openShell(d);
        if (b.dataset.app === 'term') NF.App.openTerminalApp(d);
        if (b.dataset.app === 'web') NF.App.openBrowser(d);
      };
    },
    servicios(d, body) {
      const s = d.services;
      const svcs = [['http', 'HTTP (80)'], ['https', 'HTTPS (443)'], ['dns', 'DNS (53)'], ['dhcp', 'DHCP (67)'], ['smtp', 'SMTP (25)'], ['imap', 'IMAP (143)'], ['ftp', 'FTP (21)'], ['smb', 'SMB (445)'], ['db', 'MySQL (3306)']];
      body.appendChild(h(`<div class="svc-grid">${svcs.map(([k, n]) => `<label class="toggle"><input type="checkbox" data-svc="${k}" ${s[k].on ? 'checked' : ''}><span></span>${n}</label>`).join('')}</div>`));
      body.appendChild(h(`<p class="small muted">La IP del servidor se configura en la pestaña Escritorio → Configuración IP.</p>`));
      // DNS
      const dns = h(`<details ${s.dns.on ? 'open' : ''}><summary>🌍 Registros DNS</summary>
        <table class="tbl">${s.dns.records.map((r, i) => `<tr><td>${esc(r.name)}</td><td>A</td><td>${esc(r.value)}</td><td><button class="x" data-rmrec="${i}">✕</button></td></tr>`).join('') || '<tr><td class="muted">Sin registros</td></tr>'}</table>
        <form class="inline" id="addrec"><input name="n" placeholder="www.empresa.local"><input name="v" placeholder="192.168.1.80"><button class="btn">Añadir A</button></form>
        ${field('Reenviador (DNS externo)', `<input id="fwd" value="${esc(s.dns.forwarder || '')}" placeholder="8.8.8.8">`)}</details>`);
      body.appendChild(dns);
      // DHCP
      const dh = h(`<details ${s.dhcp.on ? 'open' : ''}><summary>📦 Pools DHCP</summary>
        <table class="tbl"><tr><th>Gateway</th><th>Inicio</th><th>Máscara</th><th>DNS</th><th>Máx</th><th></th></tr>${s.dhcp.pools.map((p, i) => `<tr><td>${esc(p.gw)}</td><td>${esc(p.start)}</td><td>${esc(p.mask)}</td><td>${esc(p.dns || '')}</td><td>${p.max}</td><td><button class="x" data-rmpool="${i}">✕</button></td></tr>`).join('')}</table>
        <form class="grid2" id="addpool">${field('Gateway', '<input name="gw" placeholder="192.168.10.1">')}${field('IP inicial', '<input name="start" placeholder="192.168.10.100">')}${field('Máscara', '<input name="mask" value="255.255.255.0">')}${field('DNS', '<input name="dns" placeholder="192.168.1.53">')}${field('Máx. usuarios', '<input name="max" value="50">')}<button class="btn">Añadir pool</button></form>
        <p class="small muted">Concesiones: ${Object.entries(d.leases).map(([ip, l]) => esc(ip)).join(', ') || 'ninguna'}</p></details>`);
      body.appendChild(dh);
      const web = h(`<details><summary>📄 Página web (HTML)</summary><textarea id="page" rows="6">${esc(s.http.page)}</textarea><button class="btn" id="savepage">Guardar página</button></details>`);
      body.appendChild(web);
      body.onchange = e => {
        const c = e.target.closest('[data-svc]'); if (c) { s[c.dataset.svc].on = c.checked; Net.version++; NF.App.autosave(); }
        if (e.target.id === 'fwd') { s.dns.forwarder = e.target.value.trim() || null; NF.App.autosave(); }
      };
      body.onclick = e => {
        const r = e.target.closest('[data-rmrec]'); if (r) { s.dns.records.splice(+r.dataset.rmrec, 1); refreshInspector(true); NF.App.autosave(); }
        const p = e.target.closest('[data-rmpool]'); if (p) { s.dhcp.pools.splice(+p.dataset.rmpool, 1); refreshInspector(true); NF.App.autosave(); }
        if (e.target.id === 'savepage') { s.http.page = $('#page', body).value; toast('Página guardada', 'ok'); NF.App.autosave(); }
      };
      $('#addrec', body).onsubmit = e => {
        e.preventDefault(); const f = e.target;
        if (!f.n.value.trim() || Net.IP.ip2n(f.v.value.trim()) === null) return toast('Nombre o IP no válidos', 'err');
        s.dns.records.push({ name: f.n.value.trim().toLowerCase(), type: 'A', value: f.v.value.trim() }); refreshInspector(true); NF.App.autosave(); sfx('beep');
      };
      $('#addpool', body).onsubmit = e => {
        e.preventDefault(); const f = e.target; const ok = ['gw', 'start', 'mask'].every(n => Net.IP.ip2n(f[n].value.trim()) !== null);
        if (!ok || !Net.IP.isMask(f.mask.value.trim())) return toast('Revisa gateway, IP inicial y máscara', 'err');
        s.dhcp.pools.push({ gw: f.gw.value.trim(), start: f.start.value.trim(), mask: f.mask.value.trim(), dns: f.dns.value.trim(), max: +f.max.value || 50 });
        refreshInspector(true); NF.App.autosave(); sfx('beep');
      };
    },
    config(d, body) {
      if (d.type === 'ap') {
        const a = d.ap;
        const f = h(`<form class="ipform">${field('SSID (nombre de la red)', `<input name="ssid" value="${esc(a.ssid)}" placeholder="EMPRESA">`)}
          ${field('Seguridad', `<select name="sec"><option value="wpa2" ${a.security === 'wpa2' ? 'selected' : ''}>WPA2-PSK (AES)</option><option value="open" ${a.security === 'open' ? 'selected' : ''}>Abierta (¡insegura!)</option></select>`)}
          ${field('Clave (mín. 8 caracteres)', `<input name="key" value="${esc(a.key)}">`)}
          ${field('Canal', `<select name="ch">${[1, 6, 11, 36, 40, 44, 48].map(c => `<option ${a.channel === c ? 'selected' : ''}>${c}</option>`).join('')}</select>`)}
          ${field('Potencia / cobertura', `<input type="range" name="range" min="150" max="500" value="${a.range}">`)}
          <div class="row-between"><span class="msg small"></span><button class="btn primary">Aplicar</button></div></form>`);
        body.appendChild(f);
        f.onsubmit = e => {
          e.preventDefault();
          if (f.sec.value === 'wpa2' && f.key.value.length < 8) { $('.msg', f).textContent = '❌ La clave WPA2 necesita 8 caracteres o más'; return sfx('err'); }
          Object.assign(a, { ssid: f.ssid.value.trim(), security: f.sec.value, key: f.key.value, channel: +f.ch.value, range: +f.range.value });
          $('.msg', f).textContent = '✅ Aplicado'; Net.version++; NF.App.autosave(); sfx('beep');
        };
        body.appendChild(h('<p class="small muted">Canales 1, 6 y 11 son los únicos que no se solapan en 2,4 GHz. Los clientes se asocian si están dentro del círculo de cobertura, con el mismo SSID y la misma clave.</p>'));
      } else if (d.type === 'cloud') {
        const rows = Object.entries(d.cfg.ifaces).map(([n, i]) => `<tr><td><code>${esc(n)}</code></td><td>${esc(i.ip)}/30</td><td>Tu router: <code>${esc(Net.IP.n2ip(Net.IP.ip2n(i.ip) + 1))}</code></td></tr>`).join('');
        body.appendChild(h(`<div><p>El operador te entrega un enlace <b>/30</b> en cada puerto. La primera IP útil es la del ISP y la segunda la tuya.</p><table class="tbl">${rows}</table>
          <h4>Servicios en Internet</h4><table class="tbl">${Net.INTERNET.hosts.map(x => `<tr><td>${esc(x.name)}</td><td><code>${esc(x.ip)}</code></td><td>${esc(x.role.toUpperCase())}</td></tr>`).join('')}</table>
          <p class="small muted">El ISP sólo sabe volver a sus redes 203.0.113.x: si sales con IP privada necesitas NAT.</p></div>`));
      } else if (d.type === 'phone') {
        body.appendChild(h(`<div><table class="kv"><tr><th>IP</th><td>${esc(d.host.ip || '—')}</td></tr><tr><th>Máscara</th><td>${esc(d.host.mask || '—')}</td></tr><tr><th>VLAN de voz</th><td>${Net.phoneVoiceVlan(d) || '—'}</td></tr><tr><th>Línea</th><td>${d.host.ip && !d.host.ip.startsWith('169') ? '☎️ Registrado' : '⚠️ Sin registrar (sin IP por DHCP)'}</td></tr></table>
          <p class="small muted">El teléfono pide IP por DHCP. Si el puerto del switch tiene <code>switchport voice vlan X</code>, el teléfono usa esa VLAN y deja el PC en la VLAN de datos.</p></div>`));
      }
    },
    cli(d, body) {
      const via = [...Net.links.values()].find(l => l.cable === 'console' && l.state === 'console' && (l.a.dev === d || l.b.dev === d));
      const pc = via ? Net.otherEnd(via, d).dev : null;
      const ifs = Net.isIos(d) ? Object.keys(d.cfg.ifaces).length : 0;
      body.appendChild(h(`<div>
        ${pc ? `<div class="callout ok">🖧 Conectado por cable de consola a <b>${esc(pc.label)}</b>. Abre su Terminal.</div><button class="btn primary" id="viapc">Abrir Terminal en ${esc(pc.label)}</button>`
          : `<div class="callout">En la vida real necesitas un <b>cable de consola</b> (azul claro) desde un PC/portátil hasta el puerto <code>CONSOLE</code>, o conectarte por SSH/Telnet si ya tiene IP.</div>`}
        <button class="btn" id="direct">⌨️ Acceso rápido a la consola (modo práctica)</button>
        <h4>Resumen</h4><table class="kv"><tr><th>Hostname</th><td>${esc(d.cfg.hostname)}</td></tr><tr><th>Interfaces</th><td>${ifs}</td></tr><tr><th>Configuración</th><td>${d.unsaved ? '<span class="badge warn">Cambios sin guardar</span>' : d.startup ? '<span class="badge ok">Guardada</span>' : '<span class="badge">De fábrica</span>'}</td></tr></table>
        <p class="small muted">Atajos: <kbd>Tab</kbd> completa, <kbd>?</kbd> ayuda, <kbd>↑</kbd>/<kbd>↓</kbd> historial, <kbd>Ctrl+Z</kbd> = end.</p></div>`));
      if (pc) $('#viapc', body).onclick = () => NF.App.openTerminalApp(pc);
      $('#direct', body).onclick = () => NF.App.openConsole(d, true);
    },
  };

  /* ---------- paleta ---------- */
  function buildPalette() {
    const cats = {};
    for (const [k, t] of Object.entries(DEVICE_TYPES)) (cats[t.cat] = cats[t.cat] || []).push([k, t]);
    const el = $('#palette');
    el.innerHTML = Object.entries(cats).map(([c, list]) => `<div class="pcat"><h5>${esc(c)}</h5><div class="pitems">${list.map(([k, t]) => `<div class="pitem" draggable="true" data-type="${k}" title="${esc(t.label)}\n${esc(t.desc)}">${iconSvg(k, 52)}<span>${esc(t.label)}</span></div>`).join('')}</div></div>`).join('');
    el.addEventListener('dragstart', e => { const it = e.target.closest('[data-type]'); if (it) e.dataTransfer.setData('text/nf-type', it.dataset.type); });
    el.addEventListener('click', e => {
      const it = e.target.closest('[data-type]'); if (!it) return;
      const r = svg().getBoundingClientRect();
      const c = toWorld(r.left + r.width / 2 + (Math.random() - 0.5) * 160, r.top + r.height / 2 + (Math.random() - 0.5) * 120);
      placeDevice(it.dataset.type, c.x, c.y);
    });
  }
  function buildCables() {
    const el = $('#cables');
    el.innerHTML = Object.entries(CABLES).map(([k, c]) => {
      const a = window.ART ? ART.connector(k) : { w: 140, h: 60, svg: '' };
      return `<button class="cable-btn" data-cable="${k}" title="${esc(c.label)}\n\n${esc(c.desc)}"><svg viewBox="0 0 ${a.w} ${a.h}">${a.svg}</svg><span style="border-color:${c.color}">${esc(c.short)}</span></button>`;
    }).join('');
    el.onclick = e => { const b = e.target.closest('[data-cable]'); if (!b) return; setCable(UI.cable === b.dataset.cable ? null : b.dataset.cable); };
  }

  UI.init = function () {
    if (window.ART) document.getElementById('art-defs').innerHTML = ART.defs();
    buildPalette(); buildCables(); setupMap(); applyCam();
    $('#insp-close').onclick = () => { UI.sel = null; closeInspector(); Net.version++; };
    requestAnimationFrame(loop);
  };
  UI.refreshInspector = refreshInspector;
  UI.esc = esc; UI.h = h; UI.$ = $; UI.$$ = $$;
})();
