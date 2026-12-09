/* NetForge – aplicación: ventanas, terminales, misiones, manual, ajustes */
'use strict';
(function () {
  const { Net, CLI, Missions, CABLES, DEVICE_TYPES, PORT_KIND_LABEL, shortIf } = NF;
  const UI = NF.UI;
  const { $, $$, esc, h } = UI;
  const App = { mode: 'home', mission: null, goalsDone: [], usedHint: false, usedSolution: false, hintIdx: 0 };
  NF.App = App;

  /* ---------- progreso ---------- */
  const store = {
    get(k, def) { try { const v = localStorage.getItem('netforge.' + k); return v ? JSON.parse(v) : def; } catch (e) { return def; } },
    set(k, v) { try { localStorage.setItem('netforge.' + k, JSON.stringify(v)); } catch (e) { /* lleno */ } },
  };
  let progress = store.get('progress', { done: {}, xp: 0 });
  const RANKS = [[0, 'Becario/a de redes'], [300, 'Técnico/a N1'], [900, 'Técnico/a N2'], [1800, 'Administrador/a de redes'], [3200, 'Ingeniero/a de redes'], [5000, 'Arquitecto/a de red'], [6500, 'Leyenda del CPD']];
  const rank = xp => RANKS.filter(r => xp >= r[0]).pop()[1];
  const nextRank = xp => RANKS.find(r => xp < r[0]);

  /* ---------- modales ---------- */
  App.modal = function (title, html, opts) {
    opts = opts || {};
    const el = h(`<div class="modal-bg"><div class="modal ${opts.wide ? 'wide' : ''} ${opts.cls || ''}"><div class="modal-h"><h3>${title}</h3><button class="x" data-close>✕</button></div><div class="modal-b">${html}</div>${opts.foot ? `<div class="modal-f">${opts.foot}</div>` : ''}</div></div>`);
    document.body.appendChild(el);
    el.addEventListener('click', e => { if (e.target === el && !opts.sticky) App.closeModal(el); if (e.target.closest('[data-close]')) App.closeModal(el); });
    return el;
  };
  App.closeModal = el => { if (el && el.parentNode) { el.classList.add('out'); setTimeout(() => el.remove(), 180); } if (el && el.onclose) el.onclose(); };
  window.closeModalTop = () => { const all = $$('.modal-bg'); if (all.length) App.closeModal(all[all.length - 1]); };

  /* ---------- ventanas flotantes ---------- */
  let zTop = 50, winCount = 0;
  function floatWin(title, cls, w, hgt) {
    const n = winCount++;
    const el = h(`<div class="fwin ${cls || ''}" style="left:${120 + (n % 6) * 34}px;top:${70 + (n % 6) * 30}px;width:${w || 780}px;height:${hgt || 420}px;z-index:${++zTop}"><div class="fwin-h"><span class="fwin-dots"><i></i><i></i><i></i></span><span class="fwin-t">${title}</span><button class="x" data-close>✕</button></div><div class="fwin-b"></div></div>`);
    $('#windows').appendChild(el);
    const hd = $('.fwin-h', el);
    hd.addEventListener('pointerdown', e => {
      if (e.target.closest('button')) return;
      el.style.zIndex = ++zTop;
      const sx = e.clientX, sy = e.clientY, ox = el.offsetLeft, oy = el.offsetTop;
      const mv = ev => { el.style.left = Math.max(0, ox + ev.clientX - sx) + 'px'; el.style.top = Math.max(0, oy + ev.clientY - sy) + 'px'; };
      const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); };
      window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
    });
    el.addEventListener('pointerdown', () => { el.style.zIndex = ++zTop; });
    $('[data-close]', el).onclick = () => { el.remove(); if (el.onclose) el.onclose(); };
    return el;
  }

  /* ---------- terminal ---------- */
  function terminal(win, makeSession) {
    const body = $('.fwin-b', win);
    body.innerHTML = '<div class="term" tabindex="0"><div class="tlines"></div><div class="tin"><span class="tprompt"></span><input class="tinput" spellcheck="false" autocomplete="off"></div></div>';
    const term = $('.term', body), lines = $('.tlines', body), input = $('.tinput', body), pr = $('.tprompt', body);
    let livePrompt = '';
    const addLine = (text, kind) => { const d = document.createElement('div'); d.className = 'tl ' + (kind || ''); d.textContent = text; lines.appendChild(d); return d; };
    const out = (text, kind) => {
      if (kind === 'prompt-inline') { livePrompt = text; pr.textContent = text; }
      else if (kind === 'echo') { addLine(livePrompt + text, 'echo'); livePrompt = ''; pr.textContent = ''; }
      else if (kind === 'replace') { const last = lines.lastElementChild || addLine(''); last.textContent = text; }
      else if (kind === 'clear') { lines.innerHTML = ''; }
      else String(text).split('\n').forEach(t => addLine(t, kind));
      if (lines.childElementCount > 1500) lines.firstElementChild.remove();
      term.scrollTop = term.scrollHeight;
    };
    const ses = makeSession(out);
    let hist = [], hi = 0;
    const active = () => (ses.child && !ses.child.closed) ? ses.child : ses;
    input.addEventListener('keydown', e => {
      const s = active();
      input.type = s.secretInput ? 'password' : 'text';
      if (e.key === 'Enter') {
        const v = input.value; input.value = '';
        if (v.trim() && !(s.secretInput)) { hist.push(v); hi = hist.length; }
        ses.input(v);
        setTimeout(() => { input.type = active().secretInput ? 'password' : 'text'; }, 0);
        e.preventDefault();
      } else if (e.key === 'ArrowUp') { if (hi > 0) input.value = hist[--hi]; e.preventDefault(); }
      else if (e.key === 'ArrowDown') { if (hi < hist.length - 1) input.value = hist[++hi]; else { hi = hist.length; input.value = ''; } e.preventDefault(); }
      else if (e.key === 'Tab') { e.preventDefault(); if (s.complete) input.value = s.complete(input.value); }
      else if (e.key === '?' && s instanceof CLI.IosSession && !s.secretInput && !s.pending) {
        e.preventDefault(); const v = input.value; ses.input(v + '?'); input.value = v;
      } else if (e.key === 'z' && e.ctrlKey) { e.preventDefault(); input.value = ''; ses.input('end'); }
      else if (e.key === 'c' && e.ctrlKey && !window.getSelection().toString()) { e.preventDefault(); out(livePrompt + input.value + '^C'); input.value = ''; }
    });
    term.addEventListener('click', () => { if (!window.getSelection().toString()) input.focus(); });
    setTimeout(() => input.focus(), 50);
    ses.start();
    return ses;
  }

  App.openConsole = function (d, direct) {
    const win = floatWin(`⌨️ ${esc(d.label)} — consola ${direct ? '(acceso rápido)' : ''}`, 'termwin');
    const ses = terminal(win, out => { const s = new CLI.IosSession(d, { out, via: 'console', anim: UI.animate }); if (direct) s.flagVia = 'direct'; return s; });
    win.onclose = () => { ses.closed = true; };
  };
  App.openShell = function (d) {
    const win = floatWin(`⌨️ ${esc(d.label)} — Símbolo del sistema`, 'termwin cmd');
    terminal(win, out => new CLI.HostShell(d, { out, anim: UI.animate }));
  };
  App.openTerminalApp = function (pc) {
    const l = [...Net.links.values()].find(x => x.cable === 'console' && ((x.a.dev === pc && x.a.port === 'RS232') || (x.b.dev === pc && x.b.port === 'RS232')));
    if (!l) {
      const win = floatWin(`🖧 ${esc(pc.label)} — Terminal (COM1)`, 'termwin');
      $('.fwin-b', win).innerHTML = `<div class="term"><div class="tlines"><div class="tl dim">Terminal · COM1 · 9600 baudios · 8 bits · sin paridad · 1 bit de parada</div><div class="tl err">No hay nada conectado al puerto serie de ${esc(pc.label)}.</div><div class="tl hint">  ↳ Conecta un cable de consola (azul claro) desde el puerto RS-232 de este equipo hasta el puerto CONSOLE de un switch, router o firewall.</div></div></div>`;
      return;
    }
    const o = Net.otherEnd(l, pc);
    if (!DEVICE_TYPES[o.dev.type].ios || o.port !== 'Console') {
      const win = floatWin(`🖧 ${esc(pc.label)} — Terminal`, 'termwin');
      $('.fwin-b', win).innerHTML = `<div class="term"><div class="tlines"><div class="tl err">El otro extremo del cable de consola no está en un puerto CONSOLE (está en ${esc(o.dev.label)} ${esc(o.port)}). No hay respuesta.</div></div></div>`;
      return;
    }
    const win = floatWin(`🖧 ${esc(pc.label)} → ${esc(o.dev.label)} · COM1 9600 8N1`, 'termwin');
    const ses = terminal(win, out => { out('Conectado a COM1 a 9600 baudios. Pulsa Intro.', 'dim'); return new CLI.IosSession(o.dev, { out, via: 'console', anim: UI.animate }); });
    win.onclose = () => { ses.closed = true; };
  };

  App.openBrowser = function (d, url0) {
    const win = floatWin(`🌐 ${esc(d.label)} — Navegador`, 'browser', 700, 480);
    const b = $('.fwin-b', win);
    b.innerHTML = `<form class="urlbar"><button type="button" class="nav">⟵</button><button type="button" class="nav">⟳</button><input value="${esc(url0 || 'http://')}" spellcheck="false"><button class="btn primary">Ir</button></form><div class="page"><div class="blank">Escribe una dirección, por ejemplo <code>http://www.empresa.local</code> o <code>http://192.168.1.80</code>.</div></div>`;
    const form = $('form', b), page = $('.page', b);
    const go = () => {
      const url = $('input', form).value.trim();
      page.innerHTML = '<div class="blank">Cargando…</div>';
      setTimeout(() => {
        const r = Net.http(d, url);
        if (r.dns && r.dns.p) UI.animate(r.dns.p);
        if (r.p) setTimeout(() => UI.animate(r.p), 600);
        if (r.ok) {
          Net.flags.add('web:' + d.label);
          const fr = document.createElement('iframe'); fr.setAttribute('sandbox', '');
          fr.srcdoc = `<!doctype html><meta charset="utf-8"><style>body{font-family:system-ui,sans-serif;padding:24px;color:#1b2530;background:linear-gradient(#f7fbff,#e9f1f8)}h1{color:#0b6bcb}</style>${r.html}`;
          page.innerHTML = ''; page.appendChild(fr);
          UI.sfx('ok');
        } else {
          page.innerHTML = `<div class="errpage"><div class="big">😵</div><h3>No se puede acceder a este sitio</h3><p>${esc(r.reason)}</p><p class="small muted">Pistas: ¿IP y puerta de enlace correctas? ¿DNS configurado? ¿el servidor tiene HTTP activo? ¿alguna ACL o firewall en medio?</p></div>`;
          UI.sfx('err');
        }
      }, 350);
    };
    form.onsubmit = e => { e.preventDefault(); go(); };
    if (url0) go();
  };

  /* ---------- autosave (modo libre) ---------- */
  let saveT = null;
  App.autosave = function () {
    if (App.mode !== 'sandbox') return;
    clearTimeout(saveT);
    saveT = setTimeout(() => { store.set('sandbox', Net.serialize()); }, 600);
  };
  Net.listeners.push(ev => { if (['config', 'saved', 'link', 'link-removed', 'device', 'device-removed', 'power'].includes(ev)) App.autosave(); });
  setInterval(() => App.autosave(), 8000);

  /* ---------- misiones ---------- */
  function diffStars(n) { return '●'.repeat(n) + '○'.repeat(5 - n); }
  App.showMissions = function () {
    const ch = Missions.chapters.map((c, i) => {
      const ms = Missions.list.filter(m => m.ch === i);
      return `<section class="chap"><h4>${c.icon} Capítulo ${i + 1} · ${esc(c.title)}</h4><div class="mgrid">${ms.map(m => {
        const p = progress.done[m.id];
        return `<button class="mcard ${p ? 'done' : ''}" data-m="${m.id}"><div class="mt">${esc(m.title)}</div><div class="md" title="Dificultad">${diffStars(m.diff)}</div><div class="mx">${p ? '★'.repeat(p.stars) + '☆'.repeat(3 - p.stars) : '+' + m.xp + ' XP'}</div></button>`;
      }).join('')}</div></section>`;
    }).join('');
    const done = Object.keys(progress.done).length;
    const nr = nextRank(progress.xp);
    const el = App.modal('🎮 Campaña', `<div class="rankbar"><div><b>${esc(rank(progress.xp))}</b> · ${progress.xp} XP · ${done}/${Missions.list.length} misiones</div>${nr ? `<div class="bar"><i style="width:${Math.min(100, progress.xp / nr[0] * 100)}%"></i></div><small class="muted">Siguiente rango: ${esc(nr[1])} (${nr[0]} XP)</small>` : ''}</div>${ch}`, { wide: true, cls: 'missions' });
    el.addEventListener('click', e => { const b = e.target.closest('[data-m]'); if (b) { App.closeModal(el); App.startMission(b.dataset.m); } });
  };

  App.startMission = function (id) {
    const m = Missions.list.find(x => x.id === id);
    closeAllWindows();
    App.mode = 'mission'; App.mission = m; App.goalsDone = m.goals.map(() => false); App.usedHint = false; App.usedSolution = false; App.hintIdx = 0; App.won = false;
    Missions.setup(m);
    UI.sel = null; UI.closeInspector(); UI.setCable(null);
    $('#home').classList.add('hidden');
    document.body.classList.add('in-mission'); document.body.classList.remove('in-sandbox');
    $('#mode-title').innerHTML = `${Missions.chapters[m.ch].icon} <b>${esc(m.title)}</b>`;
    setTimeout(UI.fitView, 30);
    renderHud();
    App.briefing();
  };
  App.briefing = function () {
    const m = App.mission; if (!m) return;
    const el = App.modal(`📋 Misión: ${esc(m.title)}`, `<div class="brief">${m.intro}<h4>Objetivos</h4><ol class="goals-l">${m.goals.map(g => `<li>${esc(g.t)}</li>`).join('')}</ol></div>`, { wide: true, foot: '<button class="btn primary" data-close>¡A trabajar! 🛠️</button>' });
    return el;
  };
  function renderHud() {
    const m = App.mission; const hud = $('#hud');
    if (!m) { hud.classList.add('hidden'); return; }
    hud.classList.remove('hidden');
    const n = App.goalsDone.filter(Boolean).length;
    hud.innerHTML = `<div class="hud-h"><span>${diffStars(m.diff)}</span><b>${esc(m.title)}</b><button class="x" id="hud-min" title="Minimizar">▾</button></div>
      <div class="hud-p"><div class="bar"><i style="width:${n / m.goals.length * 100}%"></i></div><small>${n}/${m.goals.length}</small></div>
      <ul class="goals">${m.goals.map((g, i) => `<li class="${App.goalsDone[i] ? 'ok' : ''}"><span class="chk">${App.goalsDone[i] ? '✔' : ''}</span>${esc(g.t)}</li>`).join('')}</ul>
      <div class="hud-b"><button class="btn sm" id="hb-brief">📖 Briefing</button><button class="btn sm" id="hb-hint">💡 Pista</button><button class="btn sm" id="hb-sol">🧩 Solución</button><button class="btn sm" id="hb-reset" title="Reiniciar misión">↺</button></div>`;
    $('#hb-brief').onclick = App.briefing;
    $('#hb-hint').onclick = () => { App.usedHint = true; const hs = m.hints; UI.toast('💡 ' + esc(hs[App.hintIdx % hs.length]), 'info', 8000); App.hintIdx++; };
    $('#hb-sol').onclick = () => {
      const el = App.modal('🧩 Solución paso a paso', `<p class="muted">Ver la solución reduce las estrellas de la misión, pero lo importante es aprender. Te recomendamos hacerlo tú a mano siguiendo estos pasos.</p><ol class="sol">${m.solution.map(s => Missions.stepHtml(s)).filter(Boolean).map(x => `<li>${x}</li>`).join('')}</ol>`, { wide: true });
      App.usedSolution = true; void el;
    };
    $('#hb-reset').onclick = () => { if (confirm('¿Reiniciar la misión desde el principio?')) App.startMission(m.id); };
    $('#hud-min').onclick = () => hud.classList.toggle('min');
  }
  function checkGoals() {
    const m = App.mission; if (!m || App.mode !== 'mission' || App.won) return;
    let changed = false;
    m.goals.forEach((g, i) => {
      let ok = false; try { ok = !!g.c(Missions.q); } catch (e) { ok = false; }
      if (ok !== App.goalsDone[i]) {
        changed = true;
        if (ok) { UI.sfx('ok'); UI.toast('✅ ' + esc(g.t), 'ok'); }
        App.goalsDone[i] = ok;
      }
    });
    if (changed) renderHud();
    if (App.goalsDone.every(Boolean)) win();
  }
  setInterval(checkGoals, 900);
  function win() {
    const m = App.mission; App.won = true;
    const stars = App.usedSolution ? 1 : App.usedHint ? 2 : 3;
    const prev = progress.done[m.id];
    let gained = 0;
    if (!prev) { gained = m.xp; progress.xp += m.xp; }
    else if (stars > prev.stars) { gained = Math.round(m.xp * 0.2); progress.xp += gained; }
    progress.done[m.id] = { stars: Math.max(stars, prev ? prev.stars : 0), t: Date.now() };
    store.set('progress', progress);
    UI.sfx('win');
    confetti();
    const idx = Missions.list.indexOf(m); const next = Missions.list[idx + 1];
    const el = App.modal('🏆 ¡Misión completada!', `<div class="win"><div class="stars">${'★'.repeat(stars)}<span>${'☆'.repeat(3 - stars)}</span></div><h2>${esc(m.title)}</h2><p>${gained ? `+${gained} XP` : 'Ya habías completado esta misión'} · Rango: <b>${esc(rank(progress.xp))}</b></p>${stars < 3 ? '<p class="muted small">Consigue 3 estrellas sin usar pistas ni la solución.</p>' : ''}</div>`,
      { foot: `<button class="btn" data-act="stay">Seguir explorando</button><button class="btn" data-act="map">Campaña</button>${next ? `<button class="btn primary" data-act="next">Siguiente: ${esc(next.title)} →</button>` : ''}` });
    el.addEventListener('click', e => {
      const a = e.target.closest('[data-act]'); if (!a) return;
      App.closeModal(el);
      if (a.dataset.act === 'next') App.startMission(next.id);
      if (a.dataset.act === 'map') App.showMissions();
    });
  }
  function confetti() {
    const c = h('<div class="confetti"></div>');
    for (let i = 0; i < 90; i++) { const s = document.createElement('i'); s.style.left = Math.random() * 100 + '%'; s.style.background = ['#ffd23f', '#3ddc97', '#2f80ed', '#ef476f', '#00b8b8'][i % 5]; s.style.animationDelay = Math.random() * 0.6 + 's'; s.style.transform = `rotate(${Math.random() * 360}deg)`; c.appendChild(s); }
    document.body.appendChild(c); setTimeout(() => c.remove(), 3500);
  }

  /* ---------- modo libre ---------- */
  App.startSandbox = function (fresh) {
    closeAllWindows();
    App.mode = 'sandbox'; App.mission = null; renderHud();
    document.body.classList.remove('in-mission'); document.body.classList.add('in-sandbox');
    $('#home').classList.add('hidden');
    $('#mode-title').innerHTML = '🧪 <b>Modo libre</b>';
    Net.clear(); Net.flags.clear(); Net.settings.autoMdix = store.get('autoMdix', false);
    const saved = !fresh && store.get('sandbox', null);
    if (saved) { try { Net.load(saved); } catch (e) { console.error(e); UI.toast('No se pudo cargar la red guardada', 'err'); } }
    UI.sel = null; UI.closeInspector();
    setTimeout(UI.fitView, 30);
    if (!saved) UI.toast('Arrastra equipos desde la izquierda y elige un cable abajo para conectarlos. Se guarda automáticamente.', 'info', 7000);
  };
  App.exportNet = function () {
    const blob = new Blob([JSON.stringify(Net.serialize(), null, 1)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'mi-red.netforge.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  App.importNet = function () {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json';
    inp.onchange = () => {
      const f = inp.files[0]; if (!f) return;
      if (f.size > 5e6) return UI.toast('Archivo demasiado grande', 'err');
      f.text().then(t => {
        try { const data = JSON.parse(t); if (!data || !Array.isArray(data.devices) || !Array.isArray(data.links)) throw new Error('formato'); data.devices = data.devices.filter(d => DEVICE_TYPES[d.type]); data.links = data.links.filter(l => CABLES[l.cable]); App.startSandbox(true); Net.load(data); UI.fitView(); App.autosave(); UI.toast('Red importada', 'ok'); }
        catch (e) { UI.toast('El archivo no es una red de NetForge válida', 'err'); }
      });
    };
    inp.click();
  };
  function closeAllWindows() { $$('#windows .fwin').forEach(w => { w.remove(); if (w.onclose) w.onclose(); }); $$('.modal-bg').forEach(m => m.remove()); }

  App.home = function () {
    closeAllWindows();
    App.mode = 'home'; App.mission = null; renderHud();
    document.body.classList.remove('in-mission', 'in-sandbox');
    $('#home').classList.remove('hidden');
    const done = Object.keys(progress.done).length;
    $('#home-stats').innerHTML = `<b>${esc(rank(progress.xp))}</b> · ${progress.xp} XP · ${done}/${Missions.list.length} misiones completadas`;
    const nextM = Missions.list.find(m => !progress.done[m.id]);
    $('#btn-continue').style.display = nextM && done ? '' : 'none';
    $('#btn-continue').onclick = () => App.startMission(nextM.id);
    $('#btn-continue').textContent = nextM ? `▶ Continuar: ${nextM.title}` : '';
    demoScene();
  };
  function demoScene() {
    // fondo animado de la portada
    Net.clear(); Net.settings.stpDelay = 1500;
    const add = (t, x, y, l) => Net.addDevice(t, x, y, { label: l, on: true });
    const isp = add('cloud', 600, -40, 'Internet'), r = add('router', 600, 120, 'R1'), fw = add('firewall', 600, 260, 'FW1'), c = add('coreswitch', 600, 400, 'CORE');
    const s1 = add('switch', 300, 540, 'SW1'), s2 = add('switch', 900, 540, 'SW2');
    const p1 = add('pc', 160, 700, 'PC1'), p2 = add('laptop', 380, 720, 'PC2'), ph = add('phone', 820, 720, 'Tel1'), ap = add('ap', 1040, 700, 'AP1'), sv = add('server-web', 900, 300, 'WEB');
    Net.settings.autoMdix = true;
    for (const [cb, a, pa, b, pb] of [['straight', r, 'GigabitEthernet0/0/0', isp, 'GigabitEthernet0/0'], ['straight', r, 'GigabitEthernet0/0/1', fw, 'GigabitEthernet1/1'], ['straight', fw, 'GigabitEthernet1/2', c, 'GigabitEthernet1/0/1'], ['fiber-mm', s1, 'GigabitEthernet0/1', c, 'TenGigabitEthernet1/1/1'], ['fiber-mm', s2, 'GigabitEthernet0/1', c, 'TenGigabitEthernet1/1/2'], ['straight', p1, 'FastEthernet0', s1, 'FastEthernet0/1'], ['straight', p2, 'FastEthernet0', s1, 'FastEthernet0/2'], ['straight', ph, 'Switch', s2, 'FastEthernet0/5'], ['straight', ap, 'GigabitEthernet0', s2, 'FastEthernet0/10'], ['straight', sv, 'GigabitEthernet0', fw, 'GigabitEthernet1/3']]) {
      const l = Net.addLink(cb, a, pa, b, pb); l.stableAt = 0;
    }
    for (const d of [r, fw]) for (const ic of Object.values(d.cfg.ifaces)) ic.shutdown = false;
    for (const d of Net.devices.values()) d.readyAt = 0;
    Net.tick();
    setTimeout(() => UI.fitView(), 30);
  }
  setInterval(() => { // tráfico decorativo en portada
    if (App.mode !== 'home') return;
    const ls = [...Net.links.values()].filter(l => l.state === 'up'); if (!ls.length) return;
    let cur = ls[Math.floor(Math.random() * ls.length)];
    const path = [{ link: cur, from: cur.a.dev }];
    UI.animate({ fwd: { segs: [path], ok: true } });
  }, 900);

  /* ---------- manual ---------- */
  App.manual = function (tab) {
    const conn = Object.entries(CABLES).map(([k, c]) => { const a = window.ART ? ART.connector(k) : { w: 1, h: 1, svg: '' }; return `<div class="mcable"><svg viewBox="0 0 ${a.w} ${a.h}">${a.svg}</svg><div><h5 style="color:${c.color}">${esc(c.label)}</h5><p>${esc(c.desc)}</p><small class="muted">Encaja en: ${c.fits.map(f => esc(PORT_KIND_LABEL[f])).join(', ')}</small></div></div>`; }).join('');
    const kinds = ['rj45', 'rj45-poe', 'sfp', 'sfp-mm', 'sfp-sm', 'console', 'serial', 'db9', 'coax', 'sc', 'wifi'];
    const ports = kinds.map(k => `<div class="mport"><svg viewBox="0 0 44 34" width="66">${window.ART ? ART.portSocket(k, 44, 34) : ''}</svg><span>${esc(PORT_KIND_LABEL[k])}</span></div>`).join('');
    const cmd = (rows) => `<table class="tbl cmd">${rows.map(r => `<tr><td><code>${esc(r[0])}</code></td><td>${esc(r[1])}</td></tr>`).join('')}</table>`;
    const tabs = {
      leds: `<h4>Qué significan las luces</h4><table class="tbl"><tr><td><span class="led y"></span></td><td><b>Amarillo fijo</b>: el equipo tiene corriente. <b>Parpadeando</b>: está arrancando (POST, cargando el sistema operativo).</td></tr><tr><td><span class="led g"></span></td><td><b>Verde fijo</b>: enlace correcto en ese puerto. <b>Parpadeando</b>: pasan datos (enviando/recibiendo).</td></tr><tr><td><span class="led r"></span></td><td><b>Rojo</b>: hay cable pero no hay comunicación: el otro equipo está apagado, cable equivocado (directo/cruzado, fibra MM/SM), interfaz en <code>shutdown</code>, falta <code>clock rate</code> en serie, o el puerto está pasando por Spanning Tree (unos segundos).</td></tr><tr><td><span class="led o"></span></td><td><b>Apagado</b>: no hay cable, o el equipo está apagado.</td></tr></table>
        <p>Al hacer <code>ping</code> verás un sobre amarillo (ida) y uno verde (vuelta) recorriendo los cables. Si se pierde, aparece una ✖ roja donde ha fallado y la consola te dice <b>por qué</b>.</p>`,
      cables: `<h4>Cables y conectores</h4><div class="mcables">${conn}</div><h4>¿Directo o cruzado?</h4><table class="tbl"><tr><th></th><th>PC</th><th>Router</th><th>Switch</th><th>Servidor</th></tr><tr><th>PC</th><td>Cruzado</td><td>Cruzado</td><td>Directo</td><td>Cruzado</td></tr><tr><th>Router</th><td>Cruzado</td><td>Cruzado</td><td>Directo</td><td>Cruzado</td></tr><tr><th>Switch</th><td>Directo</td><td>Directo</td><td>Cruzado</td><td>Directo</td></tr></table><p class="small muted">Los equipos modernos tienen <b>Auto-MDIX</b> y detectan el cable solos. Puedes activarlo en Ajustes, pero aprende la regla: ¡cae en los exámenes!</p>`,
      puertos: `<h4>Tipos de puerto</h4><div class="mports">${ports}</div><h4>Cómo se nombran las interfaces</h4><table class="tbl"><tr><td><code>FastEthernet0/5</code> (<code>Fa0/5</code>)</td><td>100 Mbps · módulo 0 · puerto 5</td></tr><tr><td><code>GigabitEthernet1/0/24</code> (<code>Gi1/0/24</code>)</td><td>1 Gbps · switch 1 del stack · módulo 0 · puerto 24</td></tr><tr><td><code>TenGigabitEthernet1/1/1</code> (<code>Te1/1/1</code>)</td><td>10 Gbps · módulo de uplinks 1 · puerto 1</td></tr><tr><td><code>GigabitEthernet0/0/0.10</code></td><td>Subinterfaz 10 (VLAN 10) del puerto Gi0/0/0</td></tr><tr><td><code>Serial0/2/0</code> (<code>Se0/2/0</code>)</td><td>Puerto serie WAN, slot 0, tarjeta NIM 2, puerto 0</td></tr><tr><td><code>Vlan10</code></td><td>Interfaz virtual (SVI) de la VLAN 10</td></tr></table>`,
      comandos: `<h4>Modos de la CLI</h4>${cmd([['Switch>', 'Modo usuario: sólo consultas básicas'], ['enable', 'Pasa a modo privilegiado (#)'], ['configure terminal', 'Modo de configuración global (config)#'], ['interface g0/1', 'Configurar una interfaz (config-if)#'], ['exit / end / Ctrl+Z', 'Subir un nivel / volver a #'], ['do show ...', 'Ejecutar un show desde modo config'], ['?  y  Tab', 'Ayuda contextual y autocompletar']])}
        <h4>Básicos</h4>${cmd([['hostname SW1', 'Nombre del equipo'], ['enable secret clave', 'Contraseña de enable (cifrada)'], ['line console 0 / password X / login', 'Proteger la consola'], ['banner motd #texto#', 'Mensaje de aviso'], ['service password-encryption', 'Ocultar contraseñas en la config'], ['copy running-config startup-config', 'Guardar (también: write)'], ['reload', 'Reiniciar']])}
        <h4>Interfaces</h4>${cmd([['ip address 192.168.1.1 255.255.255.0', 'Asignar IP'], ['no shutdown', 'Encender la interfaz'], ['description Enlace a CORE', 'Descripción'], ['interface range fa0/1 - 10', 'Varias a la vez'], ['clock rate 64000', 'Reloj en el extremo DCE serie']])}
        <h4>VLANs</h4>${cmd([['vlan 10 / name VENTAS', 'Crear VLAN'], ['switchport mode access', 'Puerto de acceso'], ['switchport access vlan 10', 'Asignar VLAN'], ['switchport mode trunk', 'Troncal 802.1Q'], ['switchport trunk allowed vlan 10,20', 'Limitar VLANs del troncal'], ['switchport voice vlan 50', 'VLAN para teléfonos IP'], ['interface vlan 1 / ip address …', 'IP de gestión (SVI)'], ['ip default-gateway 192.168.1.1', 'Gateway del switch']])}
        <h4>Enrutamiento</h4>${cmd([['ip route 10.0.0.0 255.0.0.0 192.168.1.2', 'Ruta estática'], ['ip route 0.0.0.0 0.0.0.0 203.0.113.1', 'Ruta por defecto'], ['router ospf 1 / network 10.0.0.0 0.255.255.255 area 0', 'OSPF'], ['interface g0/0/0.10 / encapsulation dot1Q 10', 'Router-on-a-stick'], ['ip routing', 'Enrutamiento en switch capa 3']])}
        <h4>Servicios</h4>${cmd([['ip dhcp excluded-address A B', 'Excluir IPs'], ['ip dhcp pool LAN / network / default-router / dns-server', 'Pool DHCP'], ['ip helper-address 10.0.0.5', 'Relay DHCP'], ['access-list 1 permit 192.168.1.0 0.0.0.255', 'ACL estándar'], ['access-list 110 deny tcp any host 10.0.0.5 eq 80', 'ACL extendida'], ['ip access-group 110 in', 'Aplicar ACL'], ['ip nat inside source list 1 interface g0/0/1 overload', 'NAT/PAT'], ['ip domain-name x / crypto key generate rsa / username / line vty 0 4 / login local / transport input ssh', 'SSH']])}
        <h4>Verificación</h4>${cmd([['show running-config', 'Config actual (añade | include texto)'], ['show ip interface brief', 'Resumen de interfaces'], ['show interfaces status', 'Estado de los puertos del switch'], ['show vlan brief', 'VLANs'], ['show interfaces trunk', 'Troncales'], ['show mac address-table', 'Qué MAC hay en cada puerto'], ['show ip route', 'Tabla de rutas'], ['show cdp neighbors', '¿Qué hay conectado a cada puerto?'], ['show ip ospf neighbor', 'Vecinos OSPF'], ['show ip dhcp binding', 'IPs repartidas'], ['show access-lists', 'ACLs y coincidencias'], ['show ip nat translations', 'Traducciones NAT']])}
        <h4>En el PC (Símbolo del sistema)</h4>${cmd([['ipconfig /all', 'Ver IP, máscara, gateway, DNS, MAC'], ['ipconfig /renew', 'Pedir IP por DHCP'], ['ping 192.168.1.1', 'Probar conectividad'], ['tracert 8.8.8.8', 'Ver los saltos'], ['nslookup www.empresa.local', 'Consultar DNS'], ['arp -a', 'Tabla ARP'], ['ssh -l admin 192.168.1.2', 'Gestionar un equipo por SSH']])}`,
      subredes: `<h4>Chuleta de subredes</h4><table class="tbl"><tr><th>Prefijo</th><th>Máscara</th><th>Wildcard</th><th>Hosts</th></tr>${[8, 16, 24, 25, 26, 27, 28, 29, 30].map(p => `<tr><td>/${p}</td><td><code>${Net.IP.len2mask(p)}</code></td><td><code>${Net.IP.n2ip((~Net.IP.ip2n(Net.IP.len2mask(p))) >>> 0)}</code></td><td>${Math.max(0, 2 ** (32 - p) - 2)}</td></tr>`).join('')}</table><p>Redes privadas (RFC 1918): <code>10.0.0.0/8</code>, <code>172.16.0.0/12</code>, <code>192.168.0.0/16</code>. Si un PC tiene <code>169.254.x.x</code> es que no ha recibido IP por DHCP (APIPA).</p>`,
    };
    const names = { leds: '💡 Luces', cables: '🔌 Cables', puertos: '🔲 Puertos', comandos: '⌨️ Comandos', subredes: '🧮 Subredes' };
    const el = App.modal('📘 Manual de campo', `<div class="mtabs">${Object.keys(tabs).map(k => `<button data-mt="${k}">${names[k]}</button>`).join('')}</div><div class="mbody"></div>`, { wide: true, cls: 'manual' });
    const show = k => { $('.mbody', el).innerHTML = tabs[k]; $$('[data-mt]', el).forEach(b => b.classList.toggle('active', b.dataset.mt === k)); };
    el.addEventListener('click', e => { const b = e.target.closest('[data-mt]'); if (b) show(b.dataset.mt); });
    show(tab || 'leds');
  };

  /* ---------- ajustes ---------- */
  App.settings = function () {
    const el = App.modal('⚙️ Ajustes', `<div class="settings">
      <label class="toggle"><input type="checkbox" id="s-mdix" ${Net.settings.autoMdix ? 'checked' : ''}><span></span>Auto-MDIX (los equipos aceptan directo o cruzado indistintamente)</label>
      <label class="toggle"><input type="checkbox" id="s-stp" ${Net.settings.stpDelay > 0 ? 'checked' : ''}><span></span>Retardo de Spanning Tree al conectar a un switch (realista)</label>
      <label class="toggle"><input type="checkbox" id="s-snd" ${UI.sound ? 'checked' : ''}><span></span>Efectos de sonido</label>
      <label class="toggle"><input type="checkbox" id="s-lbl" ${UI.showLabels ? 'checked' : ''}><span></span>Mostrar nombres de puerto e IPs en el mapa</label>
      <hr><button class="btn danger" id="s-reset">Borrar todo el progreso</button></div>`);
    el.addEventListener('change', e => {
      if (e.target.id === 's-mdix') { Net.settings.autoMdix = e.target.checked; store.set('autoMdix', e.target.checked); Net.version++; }
      if (e.target.id === 's-stp') { Net.settings.stpDelay = e.target.checked ? 1500 : 0; }
      if (e.target.id === 's-snd') { UI.sound = e.target.checked; store.set('sound', UI.sound); }
      if (e.target.id === 's-lbl') { UI.showLabels = e.target.checked; Net.version++; }
    });
    $('#s-reset', el).onclick = () => { if (confirm('¿Seguro? Se borrarán estrellas, XP y la red del modo libre.')) { progress = { done: {}, xp: 0 }; store.set('progress', progress); localStorage.removeItem('netforge.sandbox'); UI.toast('Progreso borrado', 'ok'); App.closeModal(el); } };
  };

  /* ---------- tema ---------- */
  function setTheme(t) {
    document.documentElement.dataset.theme = t; store.set('theme', t);
    $('#btn-theme').textContent = t === 'dark' ? '☀️' : '🌙';
    $('#btn-theme').title = t === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro';
  }

  /* ---------- arranque ---------- */
  App.init = function () {
    UI.sound = store.get('sound', true);
    setTheme(store.get('theme', window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'));
    $('#home-logo').innerHTML = window.ART ? ART.logo() : '<h1>NetForge</h1>';
    $('#top-logo').innerHTML = window.ART ? ART.logo() : 'NetForge';
    UI.init();
    $('#btn-theme').onclick = () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
    $('#btn-campaign').onclick = App.showMissions;
    $('#btn-sandbox').onclick = () => App.startSandbox(false);
    $('#btn-manual').onclick = () => App.manual();
    $('#btn-manual2').onclick = () => App.manual();
    $('#btn-settings').onclick = App.settings;
    $('#btn-home').onclick = App.home;
    $('#top-logo').onclick = App.home;
    $('#btn-missions').onclick = App.showMissions;
    $('#btn-fit').onclick = UI.fitView;
    $('#btn-zin').onclick = () => { UI.cam.z = Math.min(2.5, UI.cam.z * 1.2); UI.fitView && null; document.getElementById('map').dispatchEvent(new Event('resize')); window.dispatchEvent(new Event('resize')); };
    $('#btn-zout').onclick = () => { UI.cam.z = Math.max(0.25, UI.cam.z / 1.2); window.dispatchEvent(new Event('resize')); };
    $('#btn-export').onclick = App.exportNet;
    $('#btn-import').onclick = App.importNet;
    $('#btn-new').onclick = () => { if (confirm('¿Empezar una red nueva vacía? (la actual se perderá si no la has exportado)')) { App.startSandbox(true); App.autosave(); } };
    $('#btn-sandbox2').onclick = () => App.startSandbox(false);
    $('#btn-campaign2').onclick = App.showMissions;
    App.home();
  };
  document.addEventListener('DOMContentLoaded', App.init);
})();
