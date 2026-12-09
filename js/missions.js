/* NetForge – campaña de misiones */
'use strict';
(function () {
  const { Net, CLI } = NF;
  Net.flags = Net.flags || new Set();

  /* ---------- ejecución de pasos (setup y soluciones) ---------- */
  const byLabel = l => [...Net.devices.values()].find(d => d.label === l);
  function runCli(dev, lines) {
    const ses = new CLI.IosSession(dev, { out: () => {}, via: 'console' });
    ses.started = true; ses.mode = 'user';
    for (const l of lines) ses.input(l);
    return ses;
  }
  function runStep(s, opts) {
    opts = opts || {};
    if (s.power) for (const l of [].concat(s.power)) { const d = byLabel(l); d.on = true; if (opts.instant) { Net.tick(); d.readyAt = 0; } }
    if (s.link) { const [c, a, pa, b, pb] = s.link; const L = Net.addLink(c, byLabel(a), pa, byLabel(b), pb); if (c === 'serial') L.dce = 'a'; if (opts.instant) L.stableAt = 0; }
    if (s.host) Object.assign(byLabel(s.host).host, s.set);
    if (s.ap) Object.assign(byLabel(s.ap).ap, s.set);
    if (s.cli) { const d = byLabel(s.cli); Net.tick(); runCli(d, s.lines); if (opts.save) { d.startup = structuredClone(d.cfg); d.unsaved = false; } }
    if (s.server) {
      const d = byLabel(s.server); const sv = d.services;
      if (s.dns) for (const [n, ip] of s.dns) sv.dns.records.push({ name: n, type: 'A', value: ip });
      if (s.on) for (const k of s.on) sv[k].on = true;
      if (s.off) for (const k of s.off) sv[k].on = false;
      if (s.pool) sv.dhcp.pools.push(s.pool);
      if (s.page) sv.http.page = s.page;
      if (s.forwarder) sv.dns.forwarder = s.forwarder;
    }
    if (s.renew) { Net.tick(); Net.dhcpRequest(byLabel(s.renew)); }
    if (s.web) { if (opts.instant) for (const l of Net.links.values()) l.stableAt = 0; Net.tick(); const r = Net.http(byLabel(s.web), s.url); if (r.ok) Net.flags.add('web:' + s.web); }
    if (s.flag) Net.flags.add(s.flag);
    if (s.move) { const d = byLabel(s.move); d.x = s.x; d.y = s.y; }
  }
  function setup(m) {
    Net.clear(); Net.flags.clear();
    const S = m.setup || {};
    Net.settings.autoMdix = !!S.autoMdix;
    for (const [type, label, x, y, o] of S.devices || []) Net.addDevice(type, x, y, Object.assign({ label }, o || {}));
    for (const s of S.steps || []) runStep(s, { instant: true, save: true });
    Net.tick();
    for (const l of Net.links.values()) l.stableAt = 0;
    Net.tick();
  }

  /* ---------- consultas para objetivos ---------- */
  function silently(fn) {
    const snap = [...Net.devices.values()].map(d => [d, d.arp, d.macTable, d.natTable, d.sessions, JSON.stringify(Object.values(d.cfg ? d.cfg.acls : {}).map(a => a.rules.map(r => r.hits || 0)))]);
    const r = fn();
    for (const [d, a, m, n, s, h] of snap) {
      Object.assign(d, { arp: a, macTable: m, natTable: n, sessions: s });
      if (d.cfg) { const hh = JSON.parse(h); Object.values(d.cfg.acls).forEach((acl, i) => acl.rules.forEach((rr, j) => { rr.hits = hh[i] ? hh[i][j] : 0; })); }
    }
    return r;
  }
  function ipOf(target) {
    if (Net.IP.ip2n(target) !== null) return target;
    const d = byLabel(target); if (!d) return null;
    if (d.host && ['host', 'phone'].includes(Net.role(d))) return d.host.ip;
    const i = Net.l3ifs(d).find(x => x.up); return i && i.ip;
  }
  const q = {
    d: byLabel,
    on: l => { const d = byLabel(l); return !!d && Net.ready(d); },
    link: (a, b, cable) => [...Net.links.values()].some(L => ((L.a.dev.label === a && L.b.dev.label === b) || (L.a.dev.label === b && L.b.dev.label === a)) && (!cable || L.cable === cable) && (L.state === 'up' || L.state === 'console')),
    port: (a, pa, b, pb) => [...Net.links.values()].some(L => ((L.a.dev.label === a && L.a.port === pa && L.b.dev.label === b && (!pb || L.b.port === pb)) || (L.b.dev.label === a && L.b.port === pa && L.a.dev.label === b && (!pb || L.a.port === pb))) && L.state === 'up'),
    ping: (a, b) => { const src = byLabel(a), ip = ipOf(b); if (!src || !ip || !Net.ready(src)) return false; return silently(() => Net.ping(src, ip).ok); },
    cfg: l => { const d = byLabel(l); return d && d.cfg; },
    ifc: (l, n) => { const d = byLabel(l); return d && d.cfg && d.cfg.ifaces[n]; },
    host: l => byLabel(l).host,
    flag: f => Net.flags.has(f),
    saved: l => { const d = byLabel(l); return !!(d && d.startup && !d.unsaved); },
    wifi: l => Net.wlinks.some(w => w.a.dev.label === l && w.state === 'up'),
    inNet: (l, net, mask) => { const h = byLabel(l).host; return !!h.ip && Net.IP.inSubnet(h.ip, net, mask) && !h.ip.startsWith('169.254'); },
    http: (l, url) => silently(() => Net.http(byLabel(l), url).ok),
  };

  /* ---------- texto de soluciones ---------- */
  function stepHtml(s) {
    const e = x => String(x).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    if (s.power) return `🔌 Enciende <b>${[].concat(s.power).join(', ')}</b> (botón de encendido en la vista física).`;
    if (s.link) { const c = NF.CABLES[s.link[0]]; return `🔗 Cable <b style="color:${c.color}">${c.label}</b>: <b>${s.link[1]}</b> puerto <code>${NF.shortIf(s.link[2])}</code> ↔ <b>${s.link[3]}</b> puerto <code>${NF.shortIf(s.link[4])}</code>${s.link[0] === 'serial' ? ' (conecta primero el extremo DCE: ' + s.link[1] + ')' : ''}.`; }
    if (s.host) { const o = s.set; return `🖥️ En <b>${s.host}</b> → Escritorio → Configuración IP: ${o.dhcp ? '<b>DHCP</b>' : `IP <code>${o.ip}</code>, máscara <code>${o.mask}</code>${o.gw ? `, puerta de enlace <code>${o.gw}</code>` : ''}${o.dns ? `, DNS <code>${o.dns}</code>` : ''}`}${o.ssid ? `, Wi-Fi SSID <code>${o.ssid}</code> clave <code>${o.key}</code>` : ''}.`; }
    if (s.ap) return `📶 En <b>${s.ap}</b> → Configuración: SSID <code>${s.set.ssid}</code>, seguridad ${s.set.security === 'open' ? 'abierta' : 'WPA2-PSK'}${s.set.key ? `, clave <code>${s.set.key}</code>` : ''}.`;
    if (s.cli) return `⌨️ Consola de <b>${s.cli}</b>:<pre>${s.lines.map(e).join('\n')}</pre>`;
    if (s.server) {
      const p = [];
      if (s.on) p.push('activa ' + s.on.map(x => x.toUpperCase()).join(', '));
      if (s.dns) p.push('registros DNS ' + s.dns.map(([n, ip]) => `<code>${n} → ${ip}</code>`).join(', '));
      if (s.pool) p.push(`pool DHCP: gateway <code>${s.pool.gw}</code>, DNS <code>${s.pool.dns || '-'}</code>, inicio <code>${s.pool.start}</code>, máscara <code>${s.pool.mask}</code>`);
      if (s.forwarder) p.push(`reenviador DNS <code>${s.forwarder}</code>`);
      return `🗄️ En <b>${s.server}</b> → Servicios: ${p.join('; ')}.`;
    }
    if (s.renew) return `🔄 En <b>${s.renew}</b> pon la IP en DHCP (o ejecuta <code>ipconfig /renew</code>).`;
    if (s.web) return `🌐 En <b>${s.web}</b> → Escritorio → Navegador: abre <code>${s.url}</code>.`;
    if (s.note) return 'ℹ️ ' + s.note;
    if (s.flag) return '';
    return '';
  }

  /* ---------- misiones ---------- */
  const M = [];
  const C = (title, icon) => ({ title, icon });
  const CH = [C('Lo físico: encender y cablear', '🔌'), C('La consola: hablar con los equipos', '⌨️'), C('Enrutamiento', '🧭'), C('VLANs y switching', '🧱'), C('Servicios de red', '🛎️'), C('Seguridad e Internet', '🛡️')];

  const lan24 = (n, h) => ({ ip: `192.168.${n}.${h}`, mask: '255.255.255.0', gw: `192.168.${n}.1` });

  M.push({
    id: 'luz', ch: 0, title: '¡Hágase la luz!', diff: 1, xp: 50,
    intro: `<p>Bienvenido/a a <b>NetForge</b>. Antes de configurar nada, en la vida real lo primero es <b>encender</b> los equipos.</p>
    <p>Fíjate en los LED de cada equipo:</p>
    <ul><li><span class="led y"></span> <b>Amarillo</b>: el equipo tiene corriente (encendido). Parpadea mientras arranca.</li>
    <li><span class="led g"></span> <b>Verde</b>: el puerto tiene enlace y puede enviar/recibir datos (parpadea cuando pasa tráfico).</li>
    <li><span class="led r"></span> <b>Rojo</b>: hay cable pero la comunicación NO funciona (equipo apagado, cable incorrecto, interfaz en shutdown...).</li></ul>
    <p>Haz clic en <b>PC1</b> para abrir su vista física y pulsa el botón de encendido ⏻.</p>`,
    setup: { devices: [['pc', 'PC1', 520, 300]] },
    goals: [{ t: 'Enciende PC1 (LED amarillo)', c: q => q.on('PC1') }],
    hints: ['Haz clic sobre el PC en el mapa. En el panel de la derecha verás el botón ⏻.'],
    solution: [{ power: 'PC1' }],
  });

  M.push({
    id: 'cruzado', ch: 0, title: 'Dos PCs, un cable', diff: 1, xp: 100,
    intro: `<p>Vamos a montar la red más pequeña posible: dos ordenadores unidos con un cable.</p>
    <p>Los equipos Ethernet clásicos transmiten por unos hilos y reciben por otros. Un <b>PC</b> transmite por los pines 1-2 (MDI) y un <b>switch</b> por los 3-6 (MDI-X). Por eso:</p>
    <ul><li><b>Cable directo</b> (azul): entre equipos <i>distintos</i> → PC↔switch, router↔switch.</li>
    <li><b>Cable cruzado</b> (naranja): entre equipos <i>iguales</i> → PC↔PC, switch↔switch, router↔router, PC↔router.</li></ul>
    <p>Elige el cable en la barra inferior, haz clic en PC1, elige el puerto <code>Fa0</code> (la tarjeta de red), y luego en PC2 → <code>Fa0</code>. Después dale una IP a cada uno y haz <code>ping</code> desde el Símbolo del sistema.</p>`,
    setup: { devices: [['pc', 'PC1', 380, 300], ['pc', 'PC2', 720, 300]] },
    goals: [
      { t: 'Enciende los dos PCs', c: q => q.on('PC1') && q.on('PC2') },
      { t: 'Une PC1 Fa0 y PC2 Fa0 con el cable correcto (LED verdes)', c: q => q.link('PC1', 'PC2') },
      { t: 'PC1 = 192.168.1.1 /24 y PC2 = 192.168.1.2 /24', c: q => q.host('PC1').ip === '192.168.1.1' && q.host('PC2').ip === '192.168.1.2' && q.host('PC1').mask === '255.255.255.0' && q.host('PC2').mask === '255.255.255.0' },
      { t: 'ping 192.168.1.2 desde PC1 funciona', c: q => q.ping('PC1', '192.168.1.2') },
    ],
    hints: ['Si los LED del cable se ponen rojos has usado un cable directo: bórralo (clic derecho) y usa el cruzado.', 'La máscara /24 es 255.255.255.0.', 'Abre PC1 → Escritorio → Símbolo del sistema y escribe: ping 192.168.1.2'],
    solution: [{ power: ['PC1', 'PC2'] }, { link: ['crossover', 'PC1', 'FastEthernet0', 'PC2', 'FastEthernet0'] }, { host: 'PC1', set: { ip: '192.168.1.1', mask: '255.255.255.0' } }, { host: 'PC2', set: { ip: '192.168.1.2', mask: '255.255.255.0' } }],
  });

  M.push({
    id: 'switch', ch: 0, title: 'Tu primer switch', diff: 1, xp: 120,
    intro: `<p>Un <b>switch</b> conecta muchos equipos en la misma red local (LAN). Aprende qué dirección MAC hay detrás de cada puerto y envía las tramas sólo por donde toca.</p>
    <p>Este switch es un <b>Catalyst 2960 de 24 puertos</b>. Sus puertos se llaman <code>FastEthernet0/1</code> … <code>FastEthernet0/24</code> (abreviado <code>Fa0/1</code>). El número tras la barra es el puerto, y está impreso encima de cada conector en la vista física.</p>
    <p>Conecta: <b>PC1 → Fa0/1</b>, <b>PC2 → Fa0/2</b>, <b>PC3 → Fa0/3</b>. Al conectar un switch verás los LED <b>rojos unos segundos</b>: es el protocolo Spanning Tree comprobando que no hay bucles. Luego se ponen verdes.</p>`,
    setup: { devices: [['switch', 'SW1', 560, 180], ['pc', 'PC1', 300, 420], ['pc', 'PC2', 560, 440], ['pc', 'PC3', 820, 420]] },
    goals: [
      { t: 'Enciende el switch y los 3 PCs', c: q => ['SW1', 'PC1', 'PC2', 'PC3'].every(q.on) },
      { t: 'PC1 en Fa0/1, PC2 en Fa0/2 y PC3 en Fa0/3 (cable directo)', c: q => q.port('SW1', 'FastEthernet0/1', 'PC1') && q.port('SW1', 'FastEthernet0/2', 'PC2') && q.port('SW1', 'FastEthernet0/3', 'PC3') },
      { t: 'IPs 192.168.10.11, .12 y .13 (/24)', c: q => ['PC1', 'PC2', 'PC3'].every((p, i) => q.host(p).ip === '192.168.10.1' + (i + 1) && q.host(p).mask === '255.255.255.0') },
      { t: 'PC1 llega a PC2 y a PC3', c: q => q.ping('PC1', 'PC2') && q.ping('PC1', 'PC3') },
    ],
    hints: ['Los puertos están numerados en la vista física del switch: los impares arriba y los pares abajo, como en los equipos reales.', 'Entre PC y switch va el cable directo.'],
    solution: [{ power: ['SW1', 'PC1', 'PC2', 'PC3'] }, { link: ['straight', 'PC1', 'FastEthernet0', 'SW1', 'FastEthernet0/1'] }, { link: ['straight', 'PC2', 'FastEthernet0', 'SW1', 'FastEthernet0/2'] }, { link: ['straight', 'PC3', 'FastEthernet0', 'SW1', 'FastEthernet0/3'] },
      { host: 'PC1', set: { ip: '192.168.10.11', mask: '255.255.255.0' } }, { host: 'PC2', set: { ip: '192.168.10.12', mask: '255.255.255.0' } }, { host: 'PC3', set: { ip: '192.168.10.13', mask: '255.255.255.0' } }],
  });

  M.push({
    id: 'poe', ch: 0, title: 'Teléfono IP y PoE', diff: 2, xp: 150,
    intro: `<p>Los teléfonos IP y los puntos de acceso Wi-Fi no suelen llevar enchufe: reciben la corriente <b>por el propio cable de red</b> gracias a <b>PoE</b> (Power over Ethernet). Los puertos del switch que dan PoE tienen una marca amarilla.</p>
    <p>Además, el teléfono tiene <b>dos puertos</b>: <code>SW</code> (hacia el switch) y <code>PC</code> (para conectar el ordenador de la mesa). Así sólo hace falta una toma de red por puesto.</p>
    <p>Conecta <b>Tel1 (puerto SW) → SW1 Fa0/5</b> y verás cómo se enciende solo (LED amarillo). Después conecta <b>PC1 → puerto PC del teléfono</b>.</p>`,
    setup: { devices: [['switch', 'SW1', 560, 160, { on: true }], ['phone', 'Tel1', 400, 380], ['pc', 'PC1', 260, 520, { on: true }], ['pc', 'PC2', 780, 420, { on: true }]],
      steps: [{ link: ['straight', 'PC2', 'FastEthernet0', 'SW1', 'FastEthernet0/6'] }, { host: 'PC1', set: lan24(10, 21) }, { host: 'PC2', set: lan24(10, 22) }] },
    goals: [
      { t: 'Tel1 conectado al puerto Fa0/5 y alimentado por PoE', c: q => q.port('Tel1', 'Switch', 'SW1', 'FastEthernet0/5') && q.on('Tel1') },
      { t: 'PC1 conectado al puerto PC del teléfono', c: q => q.port('PC1', 'FastEthernet0', 'Tel1', 'PC') },
      { t: 'PC1 llega a PC2 (192.168.10.22) a través del teléfono', c: q => q.ping('PC1', '192.168.10.22') },
    ],
    hints: ['El teléfono no tiene botón de encendido propio: la luz amarilla aparece cuando le llega PoE.', 'Teléfono→switch: cable directo. PC→teléfono: también directo (el puerto PC del teléfono actúa como un switch).'],
    solution: [{ link: ['straight', 'Tel1', 'Switch', 'SW1', 'FastEthernet0/5'] }, { link: ['straight', 'PC1', 'FastEthernet0', 'Tel1', 'PC'] }],
  });

  M.push({
    id: 'fibra', ch: 0, title: 'Fibra entre plantas', diff: 2, xp: 160,
    intro: `<p>Para unir switches de distintas plantas se usa <b>fibra óptica</b>: no le afectan las interferencias y llega mucho más lejos que el cobre (100 m máx.).</p>
    <ul><li><b>Multimodo (OM3/OM4)</b>, cable <span style="color:#00b8b8">aguamarina</span>: distancias cortas dentro del edificio. Necesita módulos SFP <b>SR/SX</b>.</li>
    <li><b>Monomodo (OS2)</b>, cable <span style="color:#e8b923">amarillo</span>: kilómetros. Módulos <b>LR/LX</b>.</li></ul>
    <p>El tipo de fibra debe coincidir con el del módulo o <b>no habrá luz</b> (LED rojo). El puerto <code>Gi0/1</code> de estos switches lleva un SFP <b>multimodo</b>.</p>
    <p>Une <b>SW1 Gi0/1 ↔ SW2 Gi0/1</b> y comprueba que PC1 (planta 1) llega a PC2 (planta 2).</p>`,
    setup: { devices: [['switch', 'SW1', 360, 200, { on: true }], ['switch', 'SW2', 820, 200, { on: true }], ['pc', 'PC1', 300, 460, { on: true }], ['pc', 'PC2', 880, 460, { on: true }]],
      steps: [{ link: ['straight', 'PC1', 'FastEthernet0', 'SW1', 'FastEthernet0/1'] }, { link: ['straight', 'PC2', 'FastEthernet0', 'SW2', 'FastEthernet0/1'] }, { host: 'PC1', set: lan24(50, 10) }, { host: 'PC2', set: lan24(50, 20) }] },
    goals: [
      { t: 'SW1 Gi0/1 ↔ SW2 Gi0/1 con fibra (enlace verde)', c: q => q.port('SW1', 'GigabitEthernet0/1', 'SW2', 'GigabitEthernet0/1') },
      { t: 'PC1 llega a PC2', c: q => q.ping('PC1', 'PC2') },
    ],
    hints: ['Pasa el ratón por los cables de la barra inferior para ver su descripción.', 'Si pones fibra monomodo (amarilla) en un SFP multimodo el enlace se queda en rojo.'],
    solution: [{ link: ['fiber-mm', 'SW1', 'GigabitEthernet0/1', 'SW2', 'GigabitEthernet0/1'] }],
  });

  /* ---- capítulo 2: consola ---- */
  M.push({
    id: 'consola', ch: 1, title: 'El cable de consola', diff: 2, xp: 150,
    intro: `<p>Un switch o router recién sacado de la caja <b>no tiene IP</b>: no puedes entrar por la red. Se configura con el <b>cable de consola</b> (azul claro, "rollover"): RJ45 al puerto <code>CONSOLE</code> del equipo y DB9/USB al puerto serie del portátil.</p>
    <p>Luego abres un programa de terminal (PuTTY, en la vida real) a <b>9600 baudios, 8 bits, sin paridad, 1 bit de parada</b>.</p>
    <p>Conéctalo, abre <b>Laptop1 → Escritorio → Terminal</b>, pulsa Intro y escribe:</p>
    <pre>enable
configure terminal
hostname SW-PLANTA1
end</pre>
    <p>Fíjate en cómo cambia el <i>prompt</i>: <code>&gt;</code> modo usuario, <code>#</code> modo privilegiado, <code>(config)#</code> configuración global.</p>
    <p class="tip">Truco: en la consola puedes abreviar (<code>conf t</code>), pulsar <b>Tab</b> para completar y <b>?</b> para ver la ayuda.</p>`,
    setup: { devices: [['switch', 'SW1', 600, 200, { on: true }], ['laptop', 'Laptop1', 360, 420]] },
    goals: [
      { t: 'Cable de consola de Laptop1 (RS-232) a SW1 (Console)', c: q => q.link('Laptop1', 'SW1', 'console') },
      { t: 'Abre el Terminal y entra en la consola', c: q => q.flag('console:SW1') },
      { t: 'Cambia el nombre a SW-PLANTA1', c: q => q.cfg('SW1').hostname === 'SW-PLANTA1' },
    ],
    hints: ['El portátil también hay que encenderlo.', 'El puerto de consola del switch es el azul claro con la palabra CON.'],
    solution: [{ power: 'Laptop1' }, { link: ['console', 'Laptop1', 'RS232', 'SW1', 'Console'] }, { flag: 'console:SW1' }, { cli: 'SW1', lines: ['enable', 'configure terminal', 'hostname SW-PLANTA1', 'end'] }],
  });

  M.push({
    id: 'seguridad-sw', ch: 1, title: 'Asegura y gestiona el switch', diff: 3, xp: 220,
    intro: `<p>Ahora haremos lo que se hace con todo switch nuevo:</p>
    <ol><li>Contraseña para el modo privilegiado: <code>enable secret</code>.</li>
    <li>Contraseña en la consola: <code>line console 0</code> → <code>password</code> + <code>login</code>.</li>
    <li>Un <b>banner</b> de aviso legal.</li>
    <li>Una <b>IP de gestión</b>. Un switch de capa 2 no pone IPs en los puertos, sino en una interfaz virtual de VLAN (<b>SVI</b>): <code>interface vlan 1</code>. ¡Y recuerda <code>no shutdown</code>!</li>
    <li>La puerta de enlace del switch: <code>ip default-gateway</code>.</li>
    <li><b>Guardar</b>: lo que configuras está en RAM (<i>running-config</i>). Si se va la luz, se pierde. <code>copy running-config startup-config</code> (o <code>write</code>) lo guarda en NVRAM.</li></ol>
    <p>Datos: IP de gestión <b>192.168.1.2/24</b>, gateway <b>192.168.1.1</b>, enable secret <b>cisco123</b>, consola <b>consola1</b>.</p>`,
    setup: { devices: [['switch', 'SW1', 600, 200, { on: true }], ['laptop', 'Laptop1', 360, 420, { on: true }], ['pc', 'PC1', 840, 420, { on: true }]],
      steps: [{ link: ['console', 'Laptop1', 'RS232', 'SW1', 'Console'] }, { link: ['straight', 'PC1', 'FastEthernet0', 'SW1', 'FastEthernet0/1'] }, { host: 'PC1', set: lan24(1, 50) }] },
    goals: [
      { t: 'enable secret configurado', c: q => !!q.cfg('SW1').enableSecret },
      { t: 'Consola protegida con password + login', c: q => !!q.cfg('SW1').con.password && !!q.cfg('SW1').con.login },
      { t: 'Banner motd configurado', c: q => !!q.cfg('SW1').banner },
      { t: 'interface vlan 1 con 192.168.1.2/24 y activa', c: q => { const i = q.ifc('SW1', 'Vlan1'); return i && i.ip === '192.168.1.2' && i.mask === '255.255.255.0' && !i.shutdown; } },
      { t: 'ip default-gateway 192.168.1.1', c: q => q.cfg('SW1').defaultGw === '192.168.1.1' },
      { t: 'PC1 hace ping al switch (192.168.1.2)', c: q => q.ping('PC1', '192.168.1.2') },
      { t: 'Configuración guardada en NVRAM', c: q => q.saved('SW1') },
    ],
    hints: ['banner motd #Acceso solo personal autorizado#  (el primer carácter es el delimitador).', 'Prueba a apagar y encender el switch sin guardar… y luego guardando.', '"show running-config" te enseña la configuración actual.'],
    solution: [{ cli: 'SW1', lines: ['enable', 'configure terminal', 'enable secret cisco123', 'line console 0', 'password consola1', 'login', 'exit', 'banner motd #Acceso solo personal autorizado#', 'interface vlan 1', 'ip address 192.168.1.2 255.255.255.0', 'no shutdown', 'exit', 'ip default-gateway 192.168.1.1', 'end', 'copy running-config startup-config'] }],
  });

  M.push({
    id: 'ssh', ch: 1, title: 'Gestión remota por SSH', diff: 3, xp: 250,
    intro: `<p>Ir con el portátil y el cable de consola a cada armario no escala. Se habilita <b>SSH</b> para administrar los equipos por la red de forma <b>cifrada</b> (Telnet va en texto claro: ¡nunca en producción!).</p>
    <p>Requisitos de SSH en IOS:</p>
    <ol><li>Un <code>hostname</code> distinto del de fábrica y un <code>ip domain-name</code>.</li>
    <li>Generar claves: <code>crypto key generate rsa</code> con al menos <b>1024</b> bits.</li>
    <li>Un usuario local: <code>username admin secret Admin123</code>.</li>
    <li>En las líneas remotas: <code>line vty 0 4</code> → <code>login local</code> y <code>transport input ssh</code>.</li></ol>
    <p>El switch ya tiene IP de gestión 192.168.1.2. Configúralo desde la consola del portátil y después, desde <b>PC1</b>, entra con <code>ssh -l admin 192.168.1.2</code>.</p>`,
    setup: { devices: [['switch', 'SW1', 600, 200, { on: true }], ['laptop', 'Laptop1', 360, 420, { on: true }], ['pc', 'PC1', 840, 420, { on: true }]],
      steps: [{ link: ['console', 'Laptop1', 'RS232', 'SW1', 'Console'] }, { link: ['straight', 'PC1', 'FastEthernet0', 'SW1', 'FastEthernet0/1'] }, { host: 'PC1', set: lan24(1, 50) },
        { cli: 'SW1', lines: ['en', 'conf t', 'int vlan 1', 'ip add 192.168.1.2 255.255.255.0', 'no sh', 'end'] }] },
    goals: [
      { t: 'Hostname y dominio configurados', c: q => q.cfg('SW1').hostname !== 'Switch' && !!q.cfg('SW1').domain },
      { t: 'Claves RSA de 1024 bits o más', c: q => q.cfg('SW1').rsa >= 1024 },
      { t: 'Usuario local creado', c: q => Object.keys(q.cfg('SW1').users).length > 0 },
      { t: 'vty: login local + transport input ssh', c: q => q.cfg('SW1').vty.login === 'local' && q.cfg('SW1').vty.transport === 'ssh' },
      { t: 'Entra por SSH desde PC1', c: q => q.flag('ssh:SW1') },
    ],
    hints: ['Si olvidas el dominio, "crypto key" te lo dirá.', 'El enable no tiene contraseña: añade "enable secret" o, por SSH, no podrás pasar a modo #.'],
    solution: [{ cli: 'SW1', lines: ['enable', 'configure terminal', 'hostname SW1', 'ip domain-name empresa.local', 'crypto key generate rsa modulus 1024', 'username admin secret Admin123', 'enable secret cisco123', 'line vty 0 4', 'login local', 'transport input ssh', 'end', 'write'] }, { flag: 'ssh:SW1' }],
  });

  /* ---- capítulo 3: enrutamiento ---- */
  M.push({
    id: 'router', ch: 2, title: 'Tu primer router', diff: 3, xp: 250,
    intro: `<p>Un switch une equipos de <b>la misma red</b>. Para pasar de una red a otra hace falta un <b>router</b>, la <b>puerta de enlace</b> de cada red.</p>
    <p>Este router ISR 4331 tiene los puertos <code>GigabitEthernet0/0/0</code>, <code>0/0/1</code> y <code>0/0/2</code> (RJ45). A diferencia del switch, <b>las interfaces del router vienen apagadas</b> (<i>administratively down</i>): hay que hacer <code>no shutdown</code>.</p>
    <p>Tareas:</p><ul><li>R1 <b>Gi0/0/0 → SW1 Fa0/24</b> y <b>Gi0/0/1 → SW2 Fa0/24</b>.</li>
    <li>Gi0/0/0 = <b>192.168.1.1/24</b>, Gi0/0/1 = <b>192.168.2.1/24</b>.</li>
    <li>En cada PC pon la <b>puerta de enlace</b> (la IP del router en su red).</li></ul>`,
    setup: { devices: [['router', 'R1', 600, 120, { on: true }], ['switch', 'SW1', 360, 300, { on: true }], ['switch', 'SW2', 840, 300, { on: true }], ['pc', 'PC1', 360, 520, { on: true }], ['pc', 'PC2', 840, 520, { on: true }], ['laptop', 'Admin', 600, 360, { on: true }]],
      steps: [{ link: ['straight', 'PC1', 'FastEthernet0', 'SW1', 'FastEthernet0/1'] }, { link: ['straight', 'PC2', 'FastEthernet0', 'SW2', 'FastEthernet0/1'] }, { link: ['console', 'Admin', 'RS232', 'R1', 'Console'] },
        { host: 'PC1', set: { ip: '192.168.1.10', mask: '255.255.255.0' } }, { host: 'PC2', set: { ip: '192.168.2.10', mask: '255.255.255.0' } }] },
    goals: [
      { t: 'R1 Gi0/0/0 ↔ SW1 Fa0/24 y R1 Gi0/0/1 ↔ SW2 Fa0/24 (verdes)', c: q => q.port('R1', 'GigabitEthernet0/0/0', 'SW1', 'FastEthernet0/24') && q.port('R1', 'GigabitEthernet0/0/1', 'SW2', 'FastEthernet0/24') },
      { t: 'IPs del router configuradas', c: q => q.ifc('R1', 'GigabitEthernet0/0/0').ip === '192.168.1.1' && q.ifc('R1', 'GigabitEthernet0/0/1').ip === '192.168.2.1' },
      { t: 'Puertas de enlace de PC1 y PC2', c: q => q.host('PC1').gw === '192.168.1.1' && q.host('PC2').gw === '192.168.2.1' },
      { t: 'PC1 llega a PC2 a través del router', c: q => q.ping('PC1', 'PC2') },
    ],
    hints: ['Si el puerto del router sale rojo, ¿has hecho "no shutdown"?', 'Usa "show ip interface brief" para revisar.', 'Router↔switch: cable directo.'],
    solution: [{ link: ['straight', 'R1', 'GigabitEthernet0/0/0', 'SW1', 'FastEthernet0/24'] }, { link: ['straight', 'R1', 'GigabitEthernet0/0/1', 'SW2', 'FastEthernet0/24'] },
      { cli: 'R1', lines: ['enable', 'configure terminal', 'interface g0/0/0', 'ip address 192.168.1.1 255.255.255.0', 'no shutdown', 'interface g0/0/1', 'ip address 192.168.2.1 255.255.255.0', 'no shutdown', 'end', 'write'] },
      { host: 'PC1', set: { gw: '192.168.1.1' } }, { host: 'PC2', set: { gw: '192.168.2.1' } }],
  });

  const twoSites = [['router', 'R1', 380, 160, { on: true }], ['router', 'R2', 820, 160, { on: true }], ['switch', 'SW1', 380, 340, { on: true }], ['switch', 'SW2', 820, 340, { on: true }], ['pc', 'PC1', 380, 540, { on: true }], ['pc', 'PC2', 820, 540, { on: true }]];
  const twoSitesSteps = [
    { link: ['straight', 'PC1', 'FastEthernet0', 'SW1', 'FastEthernet0/1'] }, { link: ['straight', 'PC2', 'FastEthernet0', 'SW2', 'FastEthernet0/1'] },
    { link: ['straight', 'R1', 'GigabitEthernet0/0/0', 'SW1', 'FastEthernet0/24'] }, { link: ['straight', 'R2', 'GigabitEthernet0/0/0', 'SW2', 'FastEthernet0/24'] },
    { host: 'PC1', set: lan24(1, 10) }, { host: 'PC2', set: lan24(2, 10) },
    { cli: 'R1', lines: ['en', 'conf t', 'int g0/0/0', 'ip add 192.168.1.1 255.255.255.0', 'no sh', 'end'] },
    { cli: 'R2', lines: ['en', 'conf t', 'int g0/0/0', 'ip add 192.168.2.1 255.255.255.0', 'no sh', 'end'] },
  ];
  M.push({
    id: 'serie', ch: 2, title: 'WAN serie y rutas estáticas', diff: 3, xp: 300,
    intro: `<p>Dos sedes unidas por una línea WAN <b>serie</b>. El cable serie tiene dos extremos distintos: <b>DCE</b> (el que marca el ritmo) y <b>DTE</b>. En el DCE hay que poner <code>clock rate 64000</code>; si no, el enlace no sube.</p>
    <p class="tip">En NetForge, el primer extremo que conectas del cable serie es el DCE.</p>
    <p>Después, cada router sólo conoce sus redes <b>directamente conectadas</b>. Para llegar a la red remota hay que decírselo con una <b>ruta estática</b>:</p>
    <pre>ip route RED_DESTINO MÁSCARA SIGUIENTE_SALTO</pre>
    <p>Enlace WAN: <b>10.0.0.0/30</b> → R1 Se0/2/0 = 10.0.0.1, R2 Se0/2/0 = 10.0.0.2. LANs: 192.168.1.0/24 (R1) y 192.168.2.0/24 (R2), ya configuradas.</p>`,
    setup: { devices: twoSites, steps: twoSitesSteps },
    goals: [
      { t: 'Cable serie R1 Se0/2/0 (DCE) ↔ R2 Se0/2/0', c: q => [...Net.links.values()].some(l => l.cable === 'serial') },
      { t: 'IPs WAN 10.0.0.1 y 10.0.0.2 y enlace serie arriba (clock rate)', c: q => q.port('R1', 'Serial0/2/0', 'R2', 'Serial0/2/0') && q.ifc('R1', 'Serial0/2/0').ip === '10.0.0.1' && q.ifc('R2', 'Serial0/2/0').ip === '10.0.0.2' },
      { t: 'R1 hace ping a R2 por la WAN', c: q => q.ping('R1', '10.0.0.2') },
      { t: 'Rutas estáticas: PC1 llega a PC2', c: q => q.ping('PC1', 'PC2') },
    ],
    hints: ['"show interfaces s0/2/0" te dice si ese extremo es DCE o DTE.', 'En R1: ip route 192.168.2.0 255.255.255.0 10.0.0.2 — y en R2 la ruta de vuelta, ¡que si no el ping no vuelve!'],
    solution: [{ link: ['serial', 'R1', 'Serial0/2/0', 'R2', 'Serial0/2/0'] },
      { cli: 'R1', lines: ['enable', 'conf t', 'interface s0/2/0', 'ip address 10.0.0.1 255.255.255.252', 'clock rate 64000', 'no shutdown', 'exit', 'ip route 192.168.2.0 255.255.255.0 10.0.0.2', 'end'] },
      { cli: 'R2', lines: ['enable', 'conf t', 'interface s0/2/0', 'ip address 10.0.0.2 255.255.255.252', 'no shutdown', 'exit', 'ip route 192.168.1.0 255.255.255.0 10.0.0.1', 'end'] }],
  });

  M.push({
    id: 'ospf', ch: 2, title: 'Enrutamiento dinámico OSPF', diff: 4, xp: 400,
    intro: `<p>Con 3 routers, las rutas estáticas ya son un lío y además no reaccionan si cae un enlace. <b>OSPF</b> hace que los routers se descubran, intercambien sus redes y calculen el mejor camino (algoritmo de Dijkstra).</p>
    <pre>router ospf 1
 network 192.168.1.0 0.0.0.255 area 0
 network 10.0.12.0 0.0.0.3 area 0</pre>
    <p>OSPF usa <b>wildcards</b> (máscara invertida): /24 → <code>0.0.0.255</code>, /30 → <code>0.0.0.3</code>.</p>
    <p>Topología en triángulo con cables cruzados (router↔router), ya cableada y direccionada:</p>
    <ul><li>R1–R2: 10.0.12.0/30 · R1–R3: 10.0.13.0/30 · R2–R3: 10.0.23.0/30 (el router con número menor tiene la .1)</li><li>LANs: R1 192.168.1.0/24, R2 192.168.2.0/24, R3 192.168.3.0/24</li></ul>
    <p>Activa OSPF en los tres. Comprueba con <code>show ip ospf neighbor</code> y <code>show ip route</code> (rutas "O"). Luego prueba a <b>quitar el cable R1–R2</b>: ¡el tráfico se irá por R3!</p>`,
    setup: {
      devices: [['router', 'R1', 600, 120, { on: true }], ['router', 'R2', 340, 380, { on: true }], ['router', 'R3', 860, 380, { on: true }], ['pc', 'PC1', 600, -60, { on: true }], ['pc', 'PC2', 140, 540, { on: true }], ['pc', 'PC3', 1060, 540, { on: true }]],
      steps: [
        { link: ['crossover', 'R1', 'GigabitEthernet0/0/1', 'R2', 'GigabitEthernet0/0/1'] }, { link: ['crossover', 'R1', 'GigabitEthernet0/0/2', 'R3', 'GigabitEthernet0/0/1'] }, { link: ['crossover', 'R2', 'GigabitEthernet0/0/2', 'R3', 'GigabitEthernet0/0/2'] },
        { link: ['crossover', 'PC1', 'FastEthernet0', 'R1', 'GigabitEthernet0/0/0'] }, { link: ['crossover', 'PC2', 'FastEthernet0', 'R2', 'GigabitEthernet0/0/0'] }, { link: ['crossover', 'PC3', 'FastEthernet0', 'R3', 'GigabitEthernet0/0/0'] },
        { host: 'PC1', set: lan24(1, 10) }, { host: 'PC2', set: lan24(2, 10) }, { host: 'PC3', set: lan24(3, 10) },
        { cli: 'R1', lines: ['en', 'conf t', 'int g0/0/0', 'ip add 192.168.1.1 255.255.255.0', 'no sh', 'int g0/0/1', 'ip add 10.0.12.1 255.255.255.252', 'no sh', 'int g0/0/2', 'ip add 10.0.13.1 255.255.255.252', 'no sh', 'end'] },
        { cli: 'R2', lines: ['en', 'conf t', 'int g0/0/0', 'ip add 192.168.2.1 255.255.255.0', 'no sh', 'int g0/0/1', 'ip add 10.0.12.2 255.255.255.252', 'no sh', 'int g0/0/2', 'ip add 10.0.23.1 255.255.255.252', 'no sh', 'end'] },
        { cli: 'R3', lines: ['en', 'conf t', 'int g0/0/0', 'ip add 192.168.3.1 255.255.255.0', 'no sh', 'int g0/0/1', 'ip add 10.0.13.2 255.255.255.252', 'no sh', 'int g0/0/2', 'ip add 10.0.23.2 255.255.255.252', 'no sh', 'end'] },
      ],
    },
    goals: [
      { t: 'OSPF configurado en R1, R2 y R3', c: q => ['R1', 'R2', 'R3'].every(r => q.cfg(r).ospf && q.cfg(r).ospf.networks.length >= 1) },
      { t: 'Los tres son vecinos (adyacencias)', c: q => ['R1', 'R2', 'R3'].every(r => Net.ospfNeighbors(q.d(r)).length >= 2) },
      { t: 'PC1 llega a PC2 y a PC3', c: q => q.ping('PC1', 'PC2') && q.ping('PC1', 'PC3') },
      { t: 'PC2 llega a PC3', c: q => q.ping('PC2', 'PC3') },
    ],
    hints: ['Un mismo comando "network 10.0.0.0 0.255.255.255 area 0" cubre todas las redes 10.x.', 'El área debe coincidir en ambos extremos.'],
    solution: ['R1', 'R2', 'R3'].map((r, i) => ({ cli: r, lines: ['enable', 'conf t', 'router ospf 1', `network 192.168.${i + 1}.0 0.0.0.255 area 0`, 'network 10.0.0.0 0.255.255.255 area 0', 'end'] })),
  });

  /* ---- capítulo 4: VLANs ---- */
  const vlanPcs = [['switch', 'SW1', 600, 160, { on: true }], ['pc', 'PC1', 240, 420, { on: true }], ['pc', 'PC2', 480, 460, { on: true }], ['pc', 'PC3', 720, 460, { on: true }], ['pc', 'PC4', 960, 420, { on: true }]];
  const vlanPcsSteps = [
    { link: ['straight', 'PC1', 'FastEthernet0', 'SW1', 'FastEthernet0/1'] }, { link: ['straight', 'PC2', 'FastEthernet0', 'SW1', 'FastEthernet0/2'] },
    { link: ['straight', 'PC3', 'FastEthernet0', 'SW1', 'FastEthernet0/11'] }, { link: ['straight', 'PC4', 'FastEthernet0', 'SW1', 'FastEthernet0/12'] },
  ];
  M.push({
    id: 'vlans', ch: 3, title: 'Separar departamentos con VLANs', diff: 3, xp: 300,
    intro: `<p>Una <b>VLAN</b> divide un switch físico en varios switches lógicos: Ventas no ve el tráfico de RRHH aunque estén en el mismo armario. Cada VLAN es una red (subred) distinta.</p>
    <pre>vlan 10
 name VENTAS
interface range fa0/1 - 2
 switchport mode access
 switchport access vlan 10</pre>
    <p>Tareas:</p><ul><li>VLAN <b>10 VENTAS</b> en Fa0/1-2 (PC1, PC2 → 192.168.10.0/24)</li><li>VLAN <b>20 RRHH</b> en Fa0/11-12 (PC3, PC4 → 192.168.20.0/24)</li></ul>
    <p>Comprueba con <code>show vlan brief</code>. PC1 debe llegar a PC2 pero <b>no</b> a PC3, aunque cambies las IPs a la misma red: la VLAN los aísla.</p>`,
    setup: { devices: vlanPcs, steps: vlanPcsSteps.concat([{ host: 'PC1', set: lan24(10, 11) }, { host: 'PC2', set: lan24(10, 12) }, { host: 'PC3', set: lan24(20, 13) }, { host: 'PC4', set: lan24(20, 14) }]) },
    goals: [
      { t: 'VLAN 10 "VENTAS" y VLAN 20 "RRHH" creadas', c: q => /ventas/i.test(q.cfg('SW1').vlans[10] || '') && /rrhh/i.test(q.cfg('SW1').vlans[20] || '') },
      { t: 'Fa0/1-2 en VLAN 10, Fa0/11-12 en VLAN 20', c: q => ['1', '2'].every(p => q.ifc('SW1', 'FastEthernet0/' + p).access === 10) && ['11', '12'].every(p => q.ifc('SW1', 'FastEthernet0/' + p).access === 20) },
      { t: 'PC1↔PC2 y PC3↔PC4 se comunican', c: q => q.ping('PC1', 'PC2') && q.ping('PC3', 'PC4') },
      { t: 'Prueba de aislamiento: PC1 NO llega a PC3 ni con IP de su misma red', c: q => { const h = q.host('PC3'); const old = h.ip; h.ip = '192.168.10.13'; const r = !q.ping('PC1', '192.168.10.13'); h.ip = old; return r && q.ifc('SW1', 'FastEthernet0/11').access === 20; } },
    ],
    hints: ['"interface range fa0/11 - 12" configura los dos de golpe.', 'Si un puerto apunta a una VLAN que no existe, el switch la crea por ti y te avisa.'],
    solution: [{ cli: 'SW1', lines: ['enable', 'conf t', 'vlan 10', 'name VENTAS', 'vlan 20', 'name RRHH', 'exit', 'interface range fa0/1 - 2', 'switchport mode access', 'switchport access vlan 10', 'interface range fa0/11 - 12', 'switchport mode access', 'switchport access vlan 20', 'end'] }],
  });

  M.push({
    id: 'trunk', ch: 3, title: 'Enlaces troncales 802.1Q', diff: 3, xp: 320,
    intro: `<p>Si VENTAS está repartida entre dos switches, el enlace entre ellos debe transportar <b>varias VLANs</b>: es un <b>trunk</b>. Cada trama lleva una etiqueta <b>802.1Q</b> con su número de VLAN (salvo la VLAN <b>nativa</b>, que va sin etiquetar).</p>
    <p>Une <b>SW1 Fa0/24 ↔ SW2 Fa0/24</b> (switch↔switch: ¡cable cruzado!) y configura ambos extremos con <code>switchport mode trunk</code>. Las VLANs 10 y 20 ya existen en SW1; créalas también en SW2 (Fa0/1 VLAN 10, Fa0/2 VLAN 20).</p>`,
    setup: {
      devices: [['switch', 'SW1', 360, 180, { on: true }], ['switch', 'SW2', 840, 180, { on: true }], ['pc', 'PC1', 220, 440, { on: true }], ['pc', 'PC2', 480, 440, { on: true }], ['pc', 'PC3', 720, 440, { on: true }], ['pc', 'PC4', 980, 440, { on: true }]],
      steps: [{ link: ['straight', 'PC1', 'FastEthernet0', 'SW1', 'FastEthernet0/1'] }, { link: ['straight', 'PC2', 'FastEthernet0', 'SW1', 'FastEthernet0/2'] }, { link: ['straight', 'PC3', 'FastEthernet0', 'SW2', 'FastEthernet0/1'] }, { link: ['straight', 'PC4', 'FastEthernet0', 'SW2', 'FastEthernet0/2'] },
        { host: 'PC1', set: lan24(10, 11) }, { host: 'PC2', set: lan24(20, 12) }, { host: 'PC3', set: lan24(10, 13) }, { host: 'PC4', set: lan24(20, 14) },
        { cli: 'SW1', lines: ['en', 'conf t', 'vlan 10', 'name VENTAS', 'vlan 20', 'name RRHH', 'int fa0/1', 'sw mo acc', 'sw acc vl 10', 'int fa0/2', 'sw mo acc', 'sw acc vl 20', 'end'] }],
    },
    goals: [
      { t: 'SW1 Fa0/24 ↔ SW2 Fa0/24 (cable cruzado)', c: q => q.port('SW1', 'FastEthernet0/24', 'SW2', 'FastEthernet0/24') },
      { t: 'Ambos extremos en modo trunk', c: q => Net.effMode(q.d('SW1'), 'FastEthernet0/24') === 'trunk' && Net.effMode(q.d('SW2'), 'FastEthernet0/24') === 'trunk' && (q.ifc('SW1', 'FastEthernet0/24').mode === 'trunk' || q.ifc('SW2', 'FastEthernet0/24').mode === 'trunk') },
      { t: 'VLANs 10 y 20 en SW2 con sus puertos', c: q => q.ifc('SW2', 'FastEthernet0/1').access === 10 && q.ifc('SW2', 'FastEthernet0/2').access === 20 },
      { t: 'PC1↔PC3 (VLAN 10) y PC2↔PC4 (VLAN 20)', c: q => q.ping('PC1', 'PC3') && q.ping('PC2', 'PC4') },
    ],
    hints: ['"show interfaces trunk" muestra los troncales activos.', 'Si sólo un lado está en "trunk", el otro (dynamic auto) negocia DTP y también se hace trunk; aun así, configúralo explícitamente en los dos.'],
    solution: [{ link: ['crossover', 'SW1', 'FastEthernet0/24', 'SW2', 'FastEthernet0/24'] },
      { cli: 'SW1', lines: ['enable', 'conf t', 'interface fa0/24', 'switchport mode trunk', 'end'] },
      { cli: 'SW2', lines: ['enable', 'conf t', 'vlan 10', 'name VENTAS', 'vlan 20', 'name RRHH', 'exit', 'interface fa0/1', 'switchport mode access', 'switchport access vlan 10', 'interface fa0/2', 'switchport mode access', 'switchport access vlan 20', 'interface fa0/24', 'switchport mode trunk', 'end'] }],
  });

  M.push({
    id: 'roas', ch: 3, title: 'Router-on-a-stick', diff: 4, xp: 400,
    intro: `<p>Las VLANs aíslan… pero Ventas necesita hablar con RRHH. Para pasar de una VLAN a otra hace falta <b>enrutar</b>. Con un solo cable al router se usan <b>subinterfaces</b>, una por VLAN, cada una con su etiqueta 802.1Q:</p>
    <pre>interface g0/0/0.10
 encapsulation dot1Q 10
 ip address 192.168.10.1 255.255.255.0</pre>
    <p>El puerto del switch hacia el router (<b>Fa0/24</b>) debe ser <b>trunk</b>, y la interfaz física del router debe estar en <code>no shutdown</code>.</p>
    <p>Las VLANs y los PCs ya están configurados (gateway .1 en cada red). Conecta <b>R1 Gi0/0/0 ↔ SW1 Fa0/24</b> y configura.</p>`,
    setup: { devices: vlanPcs.concat([['router', 'R1', 600, -60, { on: true }]]), steps: vlanPcsSteps.concat([{ host: 'PC1', set: lan24(10, 11) }, { host: 'PC2', set: lan24(10, 12) }, { host: 'PC3', set: lan24(20, 13) }, { host: 'PC4', set: lan24(20, 14) },
      { cli: 'SW1', lines: ['en', 'conf t', 'vlan 10', 'name VENTAS', 'vlan 20', 'name RRHH', 'int range fa0/1 - 2', 'sw mo acc', 'sw acc vl 10', 'int range fa0/11 - 12', 'sw mo acc', 'sw acc vl 20', 'end'] }]) },
    goals: [
      { t: 'R1 Gi0/0/0 ↔ SW1 Fa0/24 y Fa0/24 en trunk', c: q => q.port('R1', 'GigabitEthernet0/0/0', 'SW1', 'FastEthernet0/24') && q.ifc('SW1', 'FastEthernet0/24').mode === 'trunk' },
      { t: 'Subinterfaces .10 y .20 con dot1Q', c: q => { const a = q.ifc('R1', 'GigabitEthernet0/0/0.10'), b = q.ifc('R1', 'GigabitEthernet0/0/0.20'); return a && b && a.encap === 10 && b.encap === 20 && a.ip === '192.168.10.1' && b.ip === '192.168.20.1'; } },
      { t: 'PC1 (VLAN 10) llega a PC3 (VLAN 20)', c: q => q.ping('PC1', 'PC3') },
      { t: 'PC4 llega a PC2', c: q => q.ping('PC4', 'PC2') },
    ],
    hints: ['No pongas IP en la interfaz física Gi0/0/0, sólo en las subinterfaces.', '¡no shutdown en la física! Las subinterfaces heredan su estado.'],
    solution: [{ link: ['straight', 'R1', 'GigabitEthernet0/0/0', 'SW1', 'FastEthernet0/24'] },
      { cli: 'SW1', lines: ['enable', 'conf t', 'interface fa0/24', 'switchport mode trunk', 'end'] },
      { cli: 'R1', lines: ['enable', 'conf t', 'interface g0/0/0', 'no shutdown', 'interface g0/0/0.10', 'encapsulation dot1Q 10', 'ip address 192.168.10.1 255.255.255.0', 'interface g0/0/0.20', 'encapsulation dot1Q 20', 'ip address 192.168.20.1 255.255.255.0', 'end'] }],
  });

  M.push({
    id: 'core', ch: 3, title: 'Switch core de capa 3', diff: 4, xp: 450,
    intro: `<p>En una empresa grande, el enrutamiento entre VLANs lo hace el <b>switch core de capa 3</b>, mucho más rápido que un router. Se crean <b>SVIs</b> (<code>interface vlan X</code>) como puertas de enlace y se activa <code>ip routing</code>.</p>
    <p>Topología típica de campus: dos switches de acceso (SW1, SW2) suben al <b>CORE1</b> por <b>fibra multimodo</b> (SW Gi0/1 → CORE Te1/1/1 y Te1/1/2).</p>
    <ul><li>En CORE1: VLAN 10 y 20, SVIs 192.168.10.1 y 192.168.20.1, <code>ip routing</code>, puertos Te1/1/1-2 en trunk.</li>
    <li>En SW1/SW2: Gi0/1 en trunk (las VLANs y puertos de acceso ya están).</li></ul>`,
    setup: {
      devices: [['coreswitch', 'CORE1', 600, 100, { on: true }], ['switch', 'SW1', 360, 300, { on: true }], ['switch', 'SW2', 840, 300, { on: true }], ['pc', 'PC1', 240, 520, { on: true }], ['pc', 'PC2', 480, 520, { on: true }], ['pc', 'PC3', 720, 520, { on: true }], ['pc', 'PC4', 960, 520, { on: true }]],
      steps: [{ link: ['straight', 'PC1', 'FastEthernet0', 'SW1', 'FastEthernet0/1'] }, { link: ['straight', 'PC2', 'FastEthernet0', 'SW1', 'FastEthernet0/2'] }, { link: ['straight', 'PC3', 'FastEthernet0', 'SW2', 'FastEthernet0/1'] }, { link: ['straight', 'PC4', 'FastEthernet0', 'SW2', 'FastEthernet0/2'] },
        { host: 'PC1', set: lan24(10, 11) }, { host: 'PC2', set: lan24(20, 12) }, { host: 'PC3', set: lan24(10, 13) }, { host: 'PC4', set: lan24(20, 14) },
        ...['SW1', 'SW2'].map(s => ({ cli: s, lines: ['en', 'conf t', 'vlan 10', 'name VENTAS', 'vlan 20', 'name RRHH', 'int fa0/1', 'sw mo acc', 'sw acc vl 10', 'int fa0/2', 'sw mo acc', 'sw acc vl 20', 'end'] }))],
    },
    goals: [
      { t: 'Uplinks de fibra SW1→Te1/1/1 y SW2→Te1/1/2', c: q => q.port('SW1', 'GigabitEthernet0/1', 'CORE1', 'TenGigabitEthernet1/1/1') && q.port('SW2', 'GigabitEthernet0/1', 'CORE1', 'TenGigabitEthernet1/1/2') },
      { t: 'SVIs Vlan10 y Vlan20 en CORE1 con ip routing', c: q => { const c = q.cfg('CORE1'); return c.ipRouting && c.ifaces.Vlan10 && c.ifaces.Vlan10.ip === '192.168.10.1' && c.ifaces.Vlan20 && c.ifaces.Vlan20.ip === '192.168.20.1'; } },
      { t: 'PC1↔PC3 (misma VLAN, distinto switch)', c: q => q.ping('PC1', 'PC3') },
      { t: 'PC1↔PC4 (enrutado por el core)', c: q => q.ping('PC1', 'PC4') && q.ping('PC2', 'PC3') },
    ],
    hints: ['Un SVI sólo está "up" si la VLAN existe en el core y algún puerto (troncal) la transporta.', 'Sin "ip routing" el core no enruta, aunque tenga SVIs.'],
    solution: [{ link: ['fiber-mm', 'SW1', 'GigabitEthernet0/1', 'CORE1', 'TenGigabitEthernet1/1/1'] }, { link: ['fiber-mm', 'SW2', 'GigabitEthernet0/1', 'CORE1', 'TenGigabitEthernet1/1/2'] },
      { cli: 'SW1', lines: ['enable', 'conf t', 'interface g0/1', 'switchport mode trunk', 'end'] }, { cli: 'SW2', lines: ['enable', 'conf t', 'interface g0/1', 'switchport mode trunk', 'end'] },
      { cli: 'CORE1', lines: ['enable', 'conf t', 'ip routing', 'vlan 10', 'name VENTAS', 'vlan 20', 'name RRHH', 'exit', 'interface range te1/1/1 - 2', 'switchport mode trunk', 'interface vlan 10', 'ip address 192.168.10.1 255.255.255.0', 'no shutdown', 'interface vlan 20', 'ip address 192.168.20.1 255.255.255.0', 'no shutdown', 'end'] }],
  });

  /* ---- capítulo 5: servicios ---- */
  M.push({
    id: 'dhcp', ch: 4, title: 'DHCP: IPs automáticas', diff: 3, xp: 300,
    intro: `<p>Configurar la IP a mano en 500 PCs no es viable. <b>DHCP</b> lo hace solo: el PC grita "¿hay algún servidor DHCP?" (DISCOVER, difusión), el servidor ofrece una IP (OFFER), el PC la pide (REQUEST) y el servidor confirma (ACK). Proceso <b>DORA</b>.</p>
    <p>El router puede ser servidor DHCP:</p>
    <pre>ip dhcp excluded-address 192.168.1.1 192.168.1.9
ip dhcp pool LAN
 network 192.168.1.0 255.255.255.0
 default-router 192.168.1.1
 dns-server 8.8.8.8</pre>
    <p>Excluye las primeras direcciones (reservadas para router, impresoras, servidores…). Después pon los PCs en <b>DHCP</b>. Si no reciben respuesta verás una IP <b>169.254.x.x</b> (APIPA): señal de que DHCP falla.</p>`,
    setup: {
      devices: [['router', 'R1', 600, 100, { on: true }], ['switch', 'SW1', 600, 280, { on: true }], ['pc', 'PC1', 300, 480, { on: true }], ['laptop', 'Laptop1', 600, 500, { on: true }], ['pc', 'PC2', 900, 480, { on: true }]],
      steps: [{ link: ['straight', 'R1', 'GigabitEthernet0/0/0', 'SW1', 'FastEthernet0/24'] }, { link: ['straight', 'PC1', 'FastEthernet0', 'SW1', 'FastEthernet0/1'] }, { link: ['straight', 'Laptop1', 'FastEthernet0', 'SW1', 'FastEthernet0/2'] }, { link: ['straight', 'PC2', 'FastEthernet0', 'SW1', 'FastEthernet0/3'] },
        { cli: 'R1', lines: ['en', 'conf t', 'int g0/0/0', 'ip add 192.168.1.1 255.255.255.0', 'no sh', 'end'] }],
    },
    goals: [
      { t: 'Pool DHCP en R1 para 192.168.1.0/24 con default-router', c: q => Object.values(q.cfg('R1').pools).some(p => p.network === '192.168.1.0' && p.router === '192.168.1.1') },
      { t: 'Excluidas al menos 192.168.1.1-192.168.1.9', c: q => q.cfg('R1').excluded.some(([a, b]) => a === '192.168.1.1' && b && Net.IP.ip2n(b) >= Net.IP.ip2n('192.168.1.9')) },
      { t: 'Los 3 equipos reciben IP por DHCP (≥ .10)', c: q => ['PC1', 'Laptop1', 'PC2'].every(p => q.host(p).dhcp && q.inNet(p, '192.168.1.0', '255.255.255.0') && +q.host(p).ip.split('.')[3] >= 10) },
      { t: 'PC1 hace ping a su puerta de enlace', c: q => q.ping('PC1', '192.168.1.1') },
    ],
    hints: ['Tras configurar el pool, en el PC elige DHCP o ejecuta "ipconfig /renew".', '"show ip dhcp binding" en el router muestra quién tiene cada IP.'],
    solution: [{ cli: 'R1', lines: ['enable', 'conf t', 'ip dhcp excluded-address 192.168.1.1 192.168.1.9', 'ip dhcp pool LAN', 'network 192.168.1.0 255.255.255.0', 'default-router 192.168.1.1', 'dns-server 8.8.8.8', 'end'] },
      { host: 'PC1', set: { dhcp: true, ip: '' } }, { renew: 'PC1' }, { host: 'Laptop1', set: { dhcp: true, ip: '' } }, { renew: 'Laptop1' }, { host: 'PC2', set: { dhcp: true, ip: '' } }, { renew: 'PC2' }],
  });

  M.push({
    id: 'dnsweb', ch: 4, title: 'Servidores DNS y web', diff: 3, xp: 320,
    intro: `<p>Nadie recuerda IPs: escribimos <code>www.empresa.local</code> y el <b>DNS</b> lo traduce a una IP. Luego el navegador conecta al <b>servidor web</b> (HTTP, puerto 80).</p>
    <p>En la sala de servidores tienes <b>SRV-DNS</b> (192.168.1.53) y <b>SRV-WEB</b> (192.168.1.80), ya cableados a SW1. Tareas:</p>
    <ul><li>En SRV-DNS → Servicios: crea el registro <b>A</b> <code>www.empresa.local → 192.168.1.80</code>.</li>
    <li>En SRV-WEB comprueba que HTTP está activo y personaliza la página si quieres.</li>
    <li>En PC1 configura <b>DNS = 192.168.1.53</b> y abre el <b>Navegador</b> en <code>http://www.empresa.local</code>.</li></ul>`,
    setup: {
      devices: [['switch', 'SW1', 600, 220, { on: true }], ['server-dns', 'SRV-DNS', 360, 60, { on: true }], ['server-web', 'SRV-WEB', 840, 60, { on: true }], ['pc', 'PC1', 600, 470, { on: true }]],
      steps: [{ link: ['straight', 'SRV-DNS', 'GigabitEthernet0', 'SW1', 'FastEthernet0/20'] }, { link: ['straight', 'SRV-WEB', 'GigabitEthernet0', 'SW1', 'FastEthernet0/21'] }, { link: ['straight', 'PC1', 'FastEthernet0', 'SW1', 'FastEthernet0/1'] },
        { host: 'SRV-DNS', set: lan24(1, 53) }, { host: 'SRV-WEB', set: lan24(1, 80) }, { host: 'PC1', set: lan24(1, 10) }],
    },
    goals: [
      { t: 'Registro DNS www.empresa.local → 192.168.1.80', c: q => q.d('SRV-DNS').services.dns.records.some(r => r.name.toLowerCase() === 'www.empresa.local' && r.value === '192.168.1.80') },
      { t: 'PC1 usa 192.168.1.53 como DNS', c: q => q.host('PC1').dns === '192.168.1.53' },
      { t: 'PC1 abre http://www.empresa.local en el navegador', c: q => q.flag('web:PC1') && q.http('PC1', 'http://www.empresa.local') },
    ],
    hints: ['Prueba "nslookup www.empresa.local" en el Símbolo del sistema de PC1.', 'Si apagas el servicio HTTP del servidor, el navegador dará "conexión rechazada".'],
    solution: [{ server: 'SRV-DNS', dns: [['www.empresa.local', '192.168.1.80']] }, { host: 'PC1', set: { dns: '192.168.1.53' } }, { web: 'PC1', url: 'http://www.empresa.local' }],
  });

  M.push({
    id: 'wifi', ch: 4, title: 'Red Wi-Fi corporativa', diff: 3, xp: 320,
    intro: `<p>El <b>punto de acceso</b> (AP) es el puente entre la red inalámbrica y la cableada. Va al techo, por eso se alimenta por <b>PoE</b> desde el switch.</p>
    <p>Tareas:</p><ul><li>Conecta <b>AP1 Gi0 → SW1 Fa0/10</b> (cable directo, puerto PoE).</li>
    <li>En AP1 → Configuración: SSID <b>EMPRESA</b>, WPA2, clave <b>NetForge2026</b>.</li>
    <li>En el portátil y el móvil: conecta al SSID con la clave y pon IP por <b>DHCP</b> (el router ya tiene el pool).</li></ul>
    <p>El círculo alrededor del AP es su <b>cobertura</b>: si alejas un dispositivo, se desconecta.</p>`,
    setup: {
      devices: [['router', 'R1', 600, 60, { on: true }], ['switch', 'SW1', 600, 220, { on: true }], ['ap', 'AP1', 600, 400], ['laptop', 'Laptop1', 420, 560, { on: true }], ['smartphone', 'Movil1', 780, 560, { on: true }], ['server-file', 'SRV-FILES', 900, 220, { on: true }]],
      steps: [{ link: ['straight', 'R1', 'GigabitEthernet0/0/0', 'SW1', 'FastEthernet0/24'] }, { link: ['straight', 'SRV-FILES', 'GigabitEthernet0', 'SW1', 'FastEthernet0/23'] }, { host: 'SRV-FILES', set: lan24(1, 100) },
        { cli: 'R1', lines: ['en', 'conf t', 'int g0/0/0', 'ip add 192.168.1.1 255.255.255.0', 'no sh', 'exit', 'ip dhcp excluded-address 192.168.1.1 192.168.1.199', 'ip dhcp pool WIFI', 'network 192.168.1.0 255.255.255.0', 'default-router 192.168.1.1', 'end'] }],
    },
    goals: [
      { t: 'AP1 conectado a Fa0/10 y encendido por PoE', c: q => q.port('AP1', 'GigabitEthernet0', 'SW1', 'FastEthernet0/10') && q.on('AP1') },
      { t: 'SSID EMPRESA con WPA2', c: q => q.d('AP1').ap.ssid === 'EMPRESA' && q.d('AP1').ap.security === 'wpa2' && q.d('AP1').ap.key.length >= 8 },
      { t: 'Laptop1 y Movil1 asociados a la Wi-Fi', c: q => q.wifi('Laptop1') && q.wifi('Movil1') },
      { t: 'Ambos con IP por DHCP y llegan a SRV-FILES', c: q => q.inNet('Laptop1', '192.168.1.0', '255.255.255.0') && q.inNet('Movil1', '192.168.1.0', '255.255.255.0') && q.ping('Movil1', '192.168.1.100') && q.ping('Laptop1', '192.168.1.100') },
    ],
    hints: ['Una clave WPA2 tiene como mínimo 8 caracteres.', 'Si la clave del dispositivo no coincide, el enlace inalámbrico aparece en rojo.'],
    solution: [{ link: ['straight', 'AP1', 'GigabitEthernet0', 'SW1', 'FastEthernet0/10'] }, { ap: 'AP1', set: { ssid: 'EMPRESA', security: 'wpa2', key: 'NetForge2026' } },
      { host: 'Laptop1', set: { ssid: 'EMPRESA', key: 'NetForge2026', dhcp: true, ip: '' } }, { host: 'Movil1', set: { ssid: 'EMPRESA', key: 'NetForge2026', dhcp: true, ip: '' } }, { renew: 'Laptop1' }, { renew: 'Movil1' }],
  });

  M.push({
    id: 'helper', ch: 4, title: 'DHCP centralizado e ip helper', diff: 4, xp: 420,
    intro: `<p>En empresas el DHCP suele estar en <b>un servidor central</b>, no en el router. Problema: el DHCPDISCOVER es una <b>difusión</b> y los routers no reenvían difusiones. Solución: <code>ip helper-address</code> en la interfaz del router que da a los clientes; el router convierte la difusión en unicast hacia el servidor (<b>DHCP relay</b>).</p>
    <p>Escenario: router-on-a-stick con VLAN 10 (192.168.10.0/24), VLAN 20 (192.168.20.0/24) y VLAN 99 de servidores (192.168.99.0/24) donde vive <b>SRV-DHCP</b> (192.168.99.10).</p>
    <ul><li>En SRV-DHCP crea dos pools: gateway 192.168.10.1 desde .100 y gateway 192.168.20.1 desde .100 (máscara /24).</li>
    <li>En R1, subinterfaces .10 y .20: <code>ip helper-address 192.168.99.10</code>.</li><li>PCs en DHCP.</li></ul>`,
    setup: {
      devices: [['router', 'R1', 600, 60, { on: true }], ['switch', 'SW1', 600, 240, { on: true }], ['server-dhcp', 'SRV-DHCP', 920, 240, { on: true }], ['pc', 'PC1', 360, 460, { on: true }], ['pc', 'PC2', 840, 460, { on: true }]],
      steps: [{ link: ['straight', 'R1', 'GigabitEthernet0/0/0', 'SW1', 'FastEthernet0/24'] }, { link: ['straight', 'SRV-DHCP', 'GigabitEthernet0', 'SW1', 'FastEthernet0/20'] }, { link: ['straight', 'PC1', 'FastEthernet0', 'SW1', 'FastEthernet0/1'] }, { link: ['straight', 'PC2', 'FastEthernet0', 'SW1', 'FastEthernet0/11'] },
        { host: 'SRV-DHCP', set: { ip: '192.168.99.10', mask: '255.255.255.0', gw: '192.168.99.1' } }, { host: 'PC1', set: { dhcp: true } }, { host: 'PC2', set: { dhcp: true } },
        { cli: 'SW1', lines: ['en', 'conf t', 'vlan 10', 'vlan 20', 'vlan 99', 'name SERVIDORES', 'int fa0/1', 'sw mo acc', 'sw acc vl 10', 'int fa0/11', 'sw mo acc', 'sw acc vl 20', 'int fa0/20', 'sw mo acc', 'sw acc vl 99', 'int fa0/24', 'sw mo trunk', 'end'] },
        { cli: 'R1', lines: ['en', 'conf t', 'int g0/0/0', 'no sh', 'int g0/0/0.10', 'enc dot1q 10', 'ip add 192.168.10.1 255.255.255.0', 'int g0/0/0.20', 'enc dot1q 20', 'ip add 192.168.20.1 255.255.255.0', 'int g0/0/0.99', 'enc dot1q 99', 'ip add 192.168.99.1 255.255.255.0', 'end'] }],
    },
    goals: [
      { t: 'SRV-DHCP con pools para las VLAN 10 y 20', c: q => { const p = q.d('SRV-DHCP').services.dhcp; return p.on && p.pools.some(x => x.gw === '192.168.10.1') && p.pools.some(x => x.gw === '192.168.20.1'); } },
      { t: 'ip helper-address en .10 y .20', c: q => q.ifc('R1', 'GigabitEthernet0/0/0.10').helper === '192.168.99.10' && q.ifc('R1', 'GigabitEthernet0/0/0.20').helper === '192.168.99.10' },
      { t: 'PC1 recibe IP de la red 192.168.10.0/24', c: q => q.inNet('PC1', '192.168.10.0', '255.255.255.0') },
      { t: 'PC2 recibe IP de la red 192.168.20.0/24 y llega a PC1', c: q => q.inNet('PC2', '192.168.20.0', '255.255.255.0') && q.ping('PC2', 'PC1') },
    ],
    hints: ['El servidor elige el pool según la IP del router que reenvía la petición (giaddr).', 'Tras configurar, haz ipconfig /renew en los PCs.'],
    solution: [{ server: 'SRV-DHCP', on: ['dhcp'], pool: { gw: '192.168.10.1', dns: '192.168.99.10', start: '192.168.10.100', mask: '255.255.255.0', max: 50 } }, { server: 'SRV-DHCP', pool: { gw: '192.168.20.1', dns: '192.168.99.10', start: '192.168.20.100', mask: '255.255.255.0', max: 50 } },
      { cli: 'R1', lines: ['enable', 'conf t', 'interface g0/0/0.10', 'ip helper-address 192.168.99.10', 'interface g0/0/0.20', 'ip helper-address 192.168.99.10', 'end'] }, { renew: 'PC1' }, { renew: 'PC2' }],
  });

  /* ---- capítulo 6: seguridad e Internet ---- */
  M.push({
    id: 'acl', ch: 5, title: 'Listas de control de acceso', diff: 4, xp: 400,
    intro: `<p>Una <b>ACL</b> es una lista de reglas permit/deny que el router aplica a los paquetes de una interfaz. Se leen <b>de arriba abajo</b>, la primera que coincide gana, y al final hay un <b>deny any implícito</b>.</p>
    <ul><li><b>Estándar</b> (1-99): sólo mira el origen. Colócala <b>cerca del destino</b>.</li><li><b>Extendida</b> (100-199): origen, destino, protocolo y puerto. Colócala <b>cerca del origen</b>.</li></ul>
    <p>Política: la red de <b>invitados 192.168.30.0/24</b> NO puede acceder al servidor de nóminas <b>192.168.1.50</b>, pero sí al resto. La red 192.168.20.0/24 (empleados) sí puede.</p>
    <pre>access-list 110 deny ip 192.168.30.0 0.0.0.255 host 192.168.1.50
access-list 110 permit ip any any
interface g0/0/2
 ip access-group 110 in</pre>`,
    setup: {
      devices: [['router', 'R1', 600, 200, { on: true }], ['server-db', 'SRV-NOMINAS', 600, 20, { on: true }], ['server-web', 'SRV-WEB', 860, 20, { on: true }], ['switch', 'SW1', 600, 80, { on: true }], ['pc', 'Empleado', 360, 420, { on: true }], ['laptop', 'Invitado', 840, 420, { on: true }]],
      steps: [{ link: ['straight', 'R1', 'GigabitEthernet0/0/0', 'SW1', 'FastEthernet0/24'] }, { link: ['straight', 'SRV-NOMINAS', 'GigabitEthernet0', 'SW1', 'FastEthernet0/1'] }, { link: ['straight', 'SRV-WEB', 'GigabitEthernet0', 'SW1', 'FastEthernet0/2'] },
        { link: ['crossover', 'Empleado', 'FastEthernet0', 'R1', 'GigabitEthernet0/0/1'] }, { link: ['crossover', 'Invitado', 'FastEthernet0', 'R1', 'GigabitEthernet0/0/2'] },
        { host: 'SRV-NOMINAS', set: lan24(1, 50) }, { host: 'SRV-WEB', set: lan24(1, 80) }, { host: 'Empleado', set: lan24(20, 10) }, { host: 'Invitado', set: lan24(30, 10) },
        { cli: 'R1', lines: ['en', 'conf t', 'int g0/0/0', 'ip add 192.168.1.1 255.255.255.0', 'no sh', 'int g0/0/1', 'ip add 192.168.20.1 255.255.255.0', 'no sh', 'int g0/0/2', 'ip add 192.168.30.1 255.255.255.0', 'no sh', 'end'] }],
    },
    goals: [
      { t: 'Existe una ACL aplicada en R1', c: q => Object.values(q.cfg('R1').ifaces).some(i => i.aclIn || i.aclOut) },
      { t: 'Invitado NO llega a SRV-NOMINAS', c: q => !q.ping('Invitado', '192.168.1.50') && Object.values(q.cfg('R1').ifaces).some(i => i.aclIn || i.aclOut) },
      { t: 'Invitado SÍ llega a SRV-WEB', c: q => q.ping('Invitado', '192.168.1.80') },
      { t: 'Empleado llega a SRV-NOMINAS', c: q => q.ping('Empleado', '192.168.1.50') },
    ],
    hints: ['Sin "permit ip any any" al final, el deny implícito lo bloquea TODO.', '"show access-lists" muestra cuántas veces ha coincidido cada regla.'],
    solution: [{ cli: 'R1', lines: ['enable', 'conf t', 'access-list 110 deny ip 192.168.30.0 0.0.0.255 host 192.168.1.50', 'access-list 110 permit ip any any', 'interface g0/0/2', 'ip access-group 110 in', 'end'] }],
  });

  M.push({
    id: 'nat', ch: 5, title: 'Salida a Internet con NAT', diff: 4, xp: 450,
    intro: `<p>Las IPs <b>privadas</b> (10.x, 172.16-31.x, 192.168.x) no se enrutan en Internet. El router frontera traduce todas las IPs internas a <b>su única IP pública</b>: es <b>NAT con sobrecarga (PAT)</b>.</p>
    <p>El operador (ISP) te ha dado: enlace <b>203.0.113.0/30</b> → tu router <b>203.0.113.2</b>, el ISP <b>203.0.113.1</b> (puerto Gi0/0 de la nube).</p>
    <ol><li>Conecta <b>R1 Gi0/0/1 ↔ ISP Gi0/0</b> (router↔router: cruzado).</li><li>IP pública en Gi0/0/1 y <b>ruta por defecto</b>: <code>ip route 0.0.0.0 0.0.0.0 203.0.113.1</code>.</li>
    <li><code>ip nat inside</code> en la LAN, <code>ip nat outside</code> hacia el ISP.</li><li>ACL con las redes internas y <code>ip nat inside source list 1 interface g0/0/1 overload</code>.</li></ol>
    <p>Prueba: <code>ping 8.8.8.8</code> y el navegador en <code>www.netforge.net</code> (PC1 usa el DNS 8.8.8.8).</p>`,
    setup: {
      devices: [['cloud', 'ISP', 600, 40], ['router', 'R1', 600, 220, { on: true }], ['switch', 'SW1', 600, 380, { on: true }], ['pc', 'PC1', 400, 560, { on: true }], ['laptop', 'Laptop1', 800, 560, { on: true }]],
      steps: [{ link: ['straight', 'R1', 'GigabitEthernet0/0/0', 'SW1', 'FastEthernet0/24'] }, { link: ['straight', 'PC1', 'FastEthernet0', 'SW1', 'FastEthernet0/1'] }, { link: ['straight', 'Laptop1', 'FastEthernet0', 'SW1', 'FastEthernet0/2'] },
        { host: 'PC1', set: Object.assign(lan24(1, 10), { dns: '8.8.8.8' }) }, { host: 'Laptop1', set: Object.assign(lan24(1, 11), { dns: '8.8.8.8' }) },
        { cli: 'R1', lines: ['en', 'conf t', 'int g0/0/0', 'ip add 192.168.1.1 255.255.255.0', 'no sh', 'end'] }],
    },
    goals: [
      { t: 'R1 Gi0/0/1 ↔ ISP Gi0/0 con 203.0.113.2/30', c: q => q.port('R1', 'GigabitEthernet0/0/1', 'ISP', 'GigabitEthernet0/0') && q.ifc('R1', 'GigabitEthernet0/0/1').ip === '203.0.113.2' },
      { t: 'Ruta por defecto hacia el ISP', c: q => q.cfg('R1').routes.some(r => r.net === '0.0.0.0' && r.mask === '0.0.0.0') },
      { t: 'NAT configurado (inside, outside y overload)', c: q => q.cfg('R1').nat.length > 0 && q.ifc('R1', 'GigabitEthernet0/0/0').nat === 'inside' && q.ifc('R1', 'GigabitEthernet0/0/1').nat === 'outside' },
      { t: 'PC1 hace ping a 8.8.8.8', c: q => q.ping('PC1', '8.8.8.8') },
      { t: 'PC1 navega a www.netforge.net', c: q => q.flag('web:PC1') && q.http('PC1', 'www.netforge.net') },
    ],
    hints: ['Sin NAT el ping sale, pero la respuesta no vuelve: el ISP no sabe llegar a 192.168.1.10.', '"show ip nat translations" muestra las traducciones activas.'],
    solution: [{ link: ['crossover', 'R1', 'GigabitEthernet0/0/1', 'ISP', 'GigabitEthernet0/0'] },
      { cli: 'R1', lines: ['enable', 'conf t', 'interface g0/0/1', 'ip address 203.0.113.2 255.255.255.252', 'ip nat outside', 'no shutdown', 'interface g0/0/0', 'ip nat inside', 'exit', 'ip route 0.0.0.0 0.0.0.0 203.0.113.1', 'access-list 1 permit 192.168.1.0 0.0.0.255', 'ip nat inside source list 1 interface g0/0/1 overload', 'end', 'write'] },
      { web: 'PC1', url: 'www.netforge.net' }],
  });

  M.push({
    id: 'firewall', ch: 5, title: 'Firewall perimetral con DMZ', diff: 5, xp: 550,
    intro: `<p>El <b>firewall</b> separa zonas de confianza. En un ASA cada interfaz tiene un <b>nameif</b> y un <b>security-level</b> (0-100):</p>
    <ul><li><b>inside</b> (100): la LAN. <b>dmz</b> (50): servidores públicos. <b>outside</b> (0): Internet.</li>
    <li>De más a menos seguridad: <b>permitido</b> (y la respuesta vuelve: es <i>stateful</i>). De menos a más: <b>bloqueado</b> salvo que una ACL lo permita.</li></ul>
    <p>Configura FW1: Gi1/1 inside 192.168.1.1/24, Gi1/2 dmz 172.16.0.1/24 (sec 50), Gi1/3 outside 203.0.113.2/30 (hacia el ISP, ya cableado y con ruta por defecto pendiente: <code>route outside 0.0.0.0 0.0.0.0 203.0.113.1</code>).</p>
    <p>Luego permite que desde Internet (el PC "Cliente-Ext", conectado al ISP) se acceda <b>sólo</b> al servidor web de la DMZ por HTTP:</p>
    <pre>access-list OUT_IN extended permit tcp any host 172.16.0.80 eq www
access-group OUT_IN in interface outside</pre>
    <p class="tip">Aquí no usamos NAT en el firewall: el ISP de este laboratorio enruta 172.16.0.0/24 y 192.168.1.0/24 hacia ti.</p>`,
    setup: {
      devices: [['firewall', 'FW1', 600, 220, { on: true }], ['switch', 'SW-LAN', 360, 400, { on: true }], ['server-web', 'SRV-DMZ', 880, 400, { on: true }], ['pc', 'PC1', 360, 580, { on: true }], ['laptop', 'Cliente-Ext', 980, 60, { on: true }], ['router', 'R-ISP', 860, 140, { on: true }]],
      steps: [{ link: ['straight', 'FW1', 'GigabitEthernet1/1', 'SW-LAN', 'FastEthernet0/24'] }, { link: ['straight', 'PC1', 'FastEthernet0', 'SW-LAN', 'FastEthernet0/1'] }, { link: ['crossover', 'FW1', 'GigabitEthernet1/2', 'SRV-DMZ', 'GigabitEthernet0'] },
        { link: ['crossover', 'FW1', 'GigabitEthernet1/3', 'R-ISP', 'GigabitEthernet0/0/0'] }, { link: ['crossover', 'Cliente-Ext', 'FastEthernet0', 'R-ISP', 'GigabitEthernet0/0/1'] },
        { host: 'PC1', set: lan24(1, 10) }, { host: 'SRV-DMZ', set: { ip: '172.16.0.80', mask: '255.255.255.0', gw: '172.16.0.1' } }, { host: 'Cliente-Ext', set: { ip: '198.51.100.50', mask: '255.255.255.0', gw: '198.51.100.1' } },
        { cli: 'R-ISP', lines: ['en', 'conf t', 'hostname ISP-EDGE', 'int g0/0/0', 'ip add 203.0.113.1 255.255.255.252', 'no sh', 'int g0/0/1', 'ip add 198.51.100.1 255.255.255.0', 'no sh', 'exit', 'ip route 172.16.0.0 255.255.255.0 203.0.113.2', 'ip route 192.168.1.0 255.255.255.0 203.0.113.2', 'end'] }],
    },
    goals: [
      { t: 'Interfaces inside/dmz/outside con su nivel y IP', c: q => { const f = q.cfg('FW1').ifaces; return f['GigabitEthernet1/1'].nameif === 'inside' && f['GigabitEthernet1/2'].nameif === 'dmz' && f['GigabitEthernet1/2'].sec === 50 && f['GigabitEthernet1/3'].nameif === 'outside' && f['GigabitEthernet1/3'].ip === '203.0.113.2'; } },
      { t: 'PC1 (inside) llega al servidor de la DMZ', c: q => q.ping('PC1', '172.16.0.80') },
      { t: 'PC1 llega a Internet (Cliente-Ext)', c: q => q.ping('PC1', '198.51.100.50') },
      { t: 'Cliente-Ext abre http://172.16.0.80', c: q => q.http('Cliente-Ext', 'http://172.16.0.80') },
      { t: 'Cliente-Ext NO llega a PC1 (LAN protegida)', c: q => !q.ping('Cliente-Ext', '192.168.1.10') && q.http('Cliente-Ext', 'http://172.16.0.80') },
    ],
    hints: ['En el ASA las interfaces también vienen en shutdown.', 'Las máscaras en las ACL del ASA son máscaras normales (255.255.255.0), no wildcards.'],
    solution: [{ cli: 'FW1', lines: ['enable', 'conf t', 'interface g1/1', 'nameif inside', 'security-level 100', 'ip address 192.168.1.1 255.255.255.0', 'no shutdown', 'interface g1/2', 'nameif dmz', 'security-level 50', 'ip address 172.16.0.1 255.255.255.0', 'no shutdown', 'interface g1/3', 'nameif outside', 'security-level 0', 'ip address 203.0.113.2 255.255.255.252', 'no shutdown', 'exit', 'route outside 0.0.0.0 0.0.0.0 203.0.113.1', 'access-list OUT_IN extended permit tcp any host 172.16.0.80 eq www', 'access-group OUT_IN in interface outside', 'end', 'write'] }],
  });

  M.push({
    id: 'final', ch: 5, title: 'Proyecto final: la oficina completa', diff: 5, xp: 1000,
    intro: `<p>Tu primera oficina, desde cero y en un mapa vacío. Coloca tú los equipos desde la paleta de la izquierda. Requisitos:</p>
    <ul><li>Un <b>router</b> (R1) conectado al <b>ISP</b> con NAT (enlace 203.0.113.0/30, R1 = .2).</li>
    <li>Un <b>switch core</b> o switch con VLAN <b>10 (OFICINA)</b> y <b>20 (VOZ)</b>… o lo que tú diseñes: lo que cuenta es el resultado.</li>
    <li>Al menos <b>3 PCs</b> que obtengan IP por <b>DHCP</b>.</li><li>Un <b>teléfono IP</b> alimentado por PoE.</li>
    <li>Un <b>AP</b> con Wi-Fi WPA2 y un portátil o móvil conectado.</li><li>Un <b>servidor DNS</b> propio con un registro para tu servidor web interno.</li>
    <li>Todos los equipos de red con la configuración <b>guardada</b>.</li></ul>
    <p>No hay una única solución. ¡Demuestra lo que has aprendido!</p>`,
    setup: { devices: [['cloud', 'ISP', 600, 40]] },
    goals: [
      { t: 'Un router conectado al ISP con NAT', c: () => [...Net.devices.values()].some(d => d.type === 'router' && d.cfg.nat.length && [...Net.links.values()].some(l => Net.linkUp(l) && (l.a.dev === d || l.b.dev === d) && (l.a.dev.type === 'cloud' || l.b.dev.type === 'cloud'))) },
      { t: '3 PCs con IP por DHCP que llegan a 8.8.8.8', c: () => [...Net.devices.values()].filter(d => d.type === 'pc' && d.host.dhcp && d.host.ip && !d.host.ip.startsWith('169') && silently(() => Net.ping(d, '8.8.8.8').ok)).length >= 3 },
      { t: 'Teléfono IP alimentado por PoE', c: () => [...Net.devices.values()].some(d => d.type === 'phone' && Net.poeSource(d)) },
      { t: 'Dispositivo inalámbrico asociado con WPA2', c: () => Net.wlinks.some(w => w.state === 'up' && w.b.dev.ap.security === 'wpa2') },
      { t: 'Servidor DNS con al menos un registro y un PC lo usa', c: () => { const s = [...Net.devices.values()].find(d => d.services && d.services.dns.on && d.services.dns.records.length); return !!s && [...Net.devices.values()].some(d => d.type === 'pc' && d.host.dns === s.host.ip); } },
      { t: 'Todos los equipos de red guardados', c: () => { const n = [...Net.devices.values()].filter(d => Net.isIos(d)); return n.length > 0 && n.every(d => d.startup && !d.unsaved); } },
    ],
    hints: ['Planifica antes de cablear: apunta en un papel las subredes y qué puerto va a cada sitio.', 'Si los PCs no reciben IP: ¿pool DHCP? ¿ip helper-address? ¿VLAN correcta?', 'El DNS del pool DHCP puede ser tu servidor DNS interno; dale un reenviador (8.8.8.8) para salir a Internet.'],
    solution: [{ note: 'Proyecto abierto. Inspírate en las misiones de NAT, DHCP, Wi-Fi y DNS. Una opción: R1 (Gi0/0/1→ISP, Gi0/0/0→SW1 Fa0/24), pool DHCP en R1 con dns-server = IP del servidor DNS, PCs en Fa0/1-3, teléfono en Fa0/5, AP en Fa0/10, servidor DNS en Fa0/20 con IP fija fuera del rango DHCP.' }],
  });

  NF.Missions = { list: M, chapters: CH, setup, runStep, stepHtml, q, silently, byLabel, runCli };
})();
