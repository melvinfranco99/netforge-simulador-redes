/* NetForge – motor de simulación de red (capa 1, 2 y 3) */
'use strict';
(function () {
  const { DEVICE_TYPES, CABLES, shortIf } = NF;

  /* ---------- utilidades IP ---------- */
  function ip2n(s) {
    if (typeof s !== 'string') return null;
    const p = s.trim().split('.');
    if (p.length !== 4) return null;
    let n = 0;
    for (const x of p) {
      if (!/^\d{1,3}$/.test(x)) return null;
      const v = +x;
      if (v > 255) return null;
      n = n * 256 + v;
    }
    return n;
  }
  const n2ip = n => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.');
  function maskLen(m) {
    const n = ip2n(m); if (n === null) return null;
    let c = 0, seenZero = false;
    for (let i = 31; i >= 0; i--) {
      const bit = Math.floor(n / 2 ** i) % 2;
      if (bit) { if (seenZero) return null; c++; } else seenZero = true;
    }
    return c;
  }
  const len2mask = l => n2ip(l === 0 ? 0 : (0xFFFFFFFF - (2 ** (32 - l) - 1)));
  const isMask = m => maskLen(m) !== null;
  function netOf(ip, mask) {
    const a = ip2n(ip), m = ip2n(mask); if (a === null || m === null) return null;
    return bitAnd(a, m);
  }
  function bitAnd(a, b) { // AND sin signo de 32 bits
    return ((a & b) >>> 0);
  }
  function inSubnet(ip, net, mask) {
    const a = ip2n(ip), n = ip2n(net), m = ip2n(mask);
    if (a === null || n === null || m === null) return false;
    return bitAnd(a, m) === bitAnd(n, m);
  }
  const sameSubnet = (a, b, mask) => inSubnet(a, b, mask);
  function wildMatch(ip, net, wild) {
    const a = ip2n(ip), n = ip2n(net), w = ip2n(wild);
    if (a === null || n === null || w === null) return false;
    const m = (~w) >>> 0;
    return bitAnd(a, m) === bitAnd(n, m);
  }
  function broadcastOf(ip, mask) {
    const n = netOf(ip, mask); const m = ip2n(mask);
    return (n | ((~m) >>> 0)) >>> 0;
  }
  function isPrivate(ip) {
    return inSubnet(ip, '10.0.0.0', '255.0.0.0') || inSubnet(ip, '172.16.0.0', '255.240.0.0') || inSubnet(ip, '192.168.0.0', '255.255.0.0');
  }
  const IP = { ip2n, n2ip, maskLen, len2mask, isMask, netOf, inSubnet, sameSubnet, wildMatch, broadcastOf, isPrivate };

  /* ---------- estado ---------- */
  const Net = {
    devices: new Map(), links: new Map(), wlinks: [], version: 1, seq: 1,
    settings: { autoMdix: false, stpDelay: 1500 },
    listeners: [], logLines: [],
  };
  const now = () => performance.now();
  const role = d => DEVICE_TYPES[d.type].role;
  const isIos = d => !!DEVICE_TYPES[d.type].ios;
  const typeOf = d => DEVICE_TYPES[d.type];
  const portDef = (d, pid) => typeOf(d).ports.find(p => p.id === pid);

  function emit(ev, data) { Net.version++; for (const l of Net.listeners) l(ev, data); }
  function log(msg, kind) { Net.logLines.push({ t: Date.now(), msg, kind: kind || 'info' }); if (Net.logLines.length > 200) Net.logLines.shift(); emit('log', msg); }

  function macFor(id, idx) {
    let h = 0; const s = id + ':' + idx;
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    const b = [0x00, 0x1a, 0x2b, (h >>> 16) & 255, (h >>> 8) & 255, h & 255];
    return b.map(x => x.toString(16).padStart(2, '0')).join('').replace(/(....)(....)(....)/, '$1.$2.$3');
  }

  function defaultHostname(type) {
    return { switch: 'Switch', coreswitch: 'Switch', router: 'Router', firewall: 'ciscoasa' }[type] || type;
  }

  function factoryIface(r, kind) {
    return {
      desc: '', ip: null, mask: null,
      shutdown: (r === 'router' || r === 'firewall'),
      switchport: (r === 'switch' || r === 'l3switch'),
      mode: 'dynamic auto', access: 1, voice: null, native: 1, allowed: null,
      encap: null, clock: null, helper: null, nat: null, aclIn: null, aclOut: null,
      nameif: null, sec: null, ospfCost: null, dhcp: false,
    };
  }

  function factoryCfg(d) {
    const t = typeOf(d), r = t.role;
    const cfg = {
      hostname: defaultHostname(d.type), enableSecret: null, enablePassword: null, banner: '', domain: '', rsa: false,
      users: {}, con: { password: null, login: false }, vty: { password: null, login: false, transport: 'all' },
      ifaces: {}, vlans: { 1: 'default' }, ipRouting: false, defaultGw: null, routes: [], ospf: null,
      pools: {}, excluded: [], acls: {}, nat: [], pwEncrypt: false, cdp: true,
    };
    for (const p of t.ports) if (p.kind !== 'console') cfg.ifaces[p.id] = factoryIface(r, p.kind);
    if (r === 'switch' || r === 'l3switch') cfg.ifaces.Vlan1 = Object.assign(factoryIface('router'), { switchport: false });
    if (r === 'switch') { cfg.vlans = { 1: 'default', 1002: 'fddi-default', 1003: 'token-ring-default', 1004: 'fddinet-default', 1005: 'trnet-default' }; }
    if (r === 'l3switch') { cfg.vlans = { 1: 'default' }; }
    return cfg;
  }

  function cloudCfg() {
    const cfg = factoryCfg({ type: 'router' });
    cfg.hostname = 'ISP';
    const set = (i, ip) => Object.assign(cfg.ifaces[i], { ip, mask: '255.255.255.252', shutdown: false, clock: 2000000 });
    cfg.ifaces = {};
    for (const p of DEVICE_TYPES.cloud.ports) cfg.ifaces[p.id] = factoryIface('router');
    set('GigabitEthernet0/0', '203.0.113.1'); set('GigabitEthernet0/1', '203.0.113.5');
    set('Fiber0', '203.0.113.9'); set('Serial0/0', '203.0.113.13'); set('Coax0', '203.0.113.17');
    return cfg;
  }
  const INTERNET = {
    hosts: [
      { ip: '8.8.8.8', name: 'dns.internet', role: 'dns' },
      { ip: '198.51.100.10', name: 'www.netforge.net', role: 'web', title: 'NetForge – ¡Has llegado a Internet!' },
      { ip: '198.51.100.20', name: 'www.ejemplo.com', role: 'web', title: 'Ejemplo.com' },
      { ip: '1.1.1.1', name: 'one.internet', role: 'dns' },
    ],
  };

  /* ---------- dispositivos ---------- */
  function addDevice(type, x, y, opts) {
    opts = opts || {};
    const t = DEVICE_TYPES[type];
    if (!t) throw new Error('tipo desconocido ' + type);
    const id = opts.id || ('d' + (Net.seq++));
    let n = 1; const used = new Set([...Net.devices.values()].map(d => d.label));
    while (used.has(t.prefix + n)) n++;
    const d = {
      id, type, x, y, label: opts.label || (t.prefix + n), on: type === 'cloud', poweredAt: 0, readyAt: 0, wasPowered: type === 'cloud',
      cfg: null, startup: null, macs: {}, arp: {}, macTable: {}, leases: {}, sessions: {}, natTable: {}, unsaved: false,
      host: { dhcp: type === 'phone', ip: '', mask: '', gw: '', dns: '', ssid: '', key: '', lease: null },
      ap: { ssid: '', security: 'wpa2', key: '', channel: 6, range: 320 },
      services: null, nextDhcp: 0,
    };
    t.ports.forEach((p, i) => { d.macs[p.id] = macFor(id, i); });
    d.macs._base = macFor(id, 99);
    if (t.ios) d.cfg = factoryCfg(d);
    if (type === 'cloud') d.cfg = cloudCfg();
    if (t.server) d.services = defaultServices(t.services);
    if (opts.on) { d.on = true; d.wasPowered = true; d.readyAt = 0; }
    Net.devices.set(id, d);
    emit('device', d);
    return d;
  }

  function defaultServices(on) {
    return {
      http: { on: !!on.http, page: '<h1>Bienvenido</h1><p>Servidor web de la empresa funcionando.</p>' },
      https: { on: !!on.https },
      dns: { on: !!on.dns, records: [] },
      dhcp: { on: !!on.dhcp, pools: [] },
      smtp: { on: !!on.smtp }, imap: { on: !!on.imap }, ftp: { on: !!on.ftp }, smb: { on: !!on.smb }, db: { on: !!on.db },
    };
  }

  function removeDevice(d) {
    for (const l of [...Net.links.values()]) if (l.a.dev === d || l.b.dev === d) removeLink(l);
    Net.devices.delete(d.id);
    emit('device-removed', d);
  }

  function powered(d) {
    if (d.type === 'cloud') return true;
    if (d.on) return true;
    if (typeOf(d).poe) return !!poeSource(d);
    return false;
  }
  function poeSource(d) {
    const pid = d.type === 'phone' ? 'Switch' : 'GigabitEthernet0';
    const l = linkOn(d, pid); if (!l || l.cable === 'console') return null;
    const o = otherEnd(l, d);
    const pd = portDef(o.dev, o.port);
    if (!pd || pd.kind !== 'rj45-poe') return null;
    if (!(o.dev.on && now() >= o.dev.readyAt)) return null;
    const ic = o.dev.cfg && o.dev.cfg.ifaces[o.port];
    if (ic && ic.shutdown) return null;
    return o.dev;
  }
  const ready = d => powered(d) && now() >= d.readyAt;
  const booting = d => powered(d) && now() < d.readyAt;

  function bootMs(d) {
    return { switch: 4500, coreswitch: 6000, router: 6500, firewall: 7000, ap: 3500, phone: 3000, modem: 2500 }[d.type] || 1500;
  }

  function setPower(d, on) {
    if (d.type === 'cloud') return;
    d.on = on;
    emit('power', d);
  }

  function onPowerUp(d) {
    d.poweredAt = now(); d.readyAt = now() + bootMs(d);
    d.arp = {}; d.macTable = {}; d.sessions = {}; d.natTable = {};
    if (isIos(d)) { d.cfg = d.startup ? structuredClone(d.startup) : factoryCfg(d); d.unsaved = false; }
    if (d.host.dhcp) { d.host.ip = ''; d.host.mask = ''; d.host.gw = ''; d.host.lease = null; d.nextDhcp = d.readyAt + 300; }
    log(`${d.label}: encendido, arrancando…`, 'power');
  }
  function onPowerDown(d) {
    d.arp = {}; d.macTable = {}; d.sessions = {}; d.natTable = {};
    if (isIos(d)) { const lost = d.unsaved; d.cfg = d.startup ? structuredClone(d.startup) : factoryCfg(d); d.unsaved = false; if (lost) log(`${d.label}: se apagó sin guardar. ¡La configuración no guardada se ha perdido!`, 'warn'); }
    log(`${d.label}: apagado`, 'power');
  }

  /* ---------- enlaces ---------- */
  function linkOn(d, pid) {
    for (const l of Net.links.values()) {
      if ((l.a.dev === d && l.a.port === pid) || (l.b.dev === d && l.b.port === pid)) return l;
    }
    for (const w of Net.wlinks) {
      if ((w.a.dev === d && w.a.port === pid) || (w.b.dev === d && w.b.port === pid && false)) return w;
    }
    return null;
  }
  const otherEnd = (l, d) => (l.a.dev === d ? l.b : l.a);
  const endOf = (l, d) => (l.a.dev === d ? l.a : l.b);

  function canPlug(cable, d, pid) {
    const pd = portDef(d, pid); if (!pd) return { ok: false, why: 'Puerto inexistente' };
    if (pd.kind === 'wifi') return { ok: false, why: 'Es una interfaz inalámbrica, no lleva cable.' };
    if (linkOn(d, pid) && !linkOn(d, pid).wireless) return { ok: false, why: 'El puerto ya está ocupado.' };
    const c = CABLES[cable];
    if (!c.fits.includes(pd.kind)) return { ok: false, why: `El conector ${c.short} no encaja físicamente en un puerto ${NF.PORT_KIND_LABEL[pd.kind]}.` };
    if (cable === 'console' && !(pd.kind === 'console' || pd.kind === 'db9')) return { ok: true, warn: 'Un cable de consola en un puerto Ethernet entra, pero no funcionará.' };
    return { ok: true };
  }

  function addLink(cable, aDev, aPort, bDev, bPort) {
    const id = 'l' + (Net.seq++);
    const l = { id, cable, a: { dev: aDev, port: aPort }, b: { dev: bDev, port: bPort }, state: 'down', reason: '', stableAt: 0, phys: false, traffic: { a: 0, b: 0 }, fail: { a: 0, b: 0 } };
    Net.links.set(id, l);
    evalLink(l);
    emit('link', l);
    return l;
  }
  function removeLink(l) { Net.links.delete(l.id); emit('link-removed', l); }

  function mdiOf(d, pid) {
    const pd = portDef(d, pid); return pd && pd.mdi;
  }
  function icfg(d, pid) { return d.cfg && d.cfg.ifaces[pid]; }

  function physCheck(l) {
    const A = l.a, B = l.b, c = l.cable;
    const ka = portDef(A.dev, A.port).kind, kb = portDef(B.dev, B.port).kind;
    if (!powered(A.dev) || !powered(B.dev)) return [false, `${!powered(A.dev) ? A.dev.label : B.dev.label} está apagado`];
    if (c === 'console') {
      const ok = (ka === 'console' && kb === 'db9') || (kb === 'console' && ka === 'db9');
      return [ok, ok ? 'Consola conectada (9600 8N1)' : 'El cable de consola debe ir del puerto CONSOLE del equipo de red al puerto serie (RS-232/USB) del PC'];
    }
    if (ka === 'console' || kb === 'console' || ka === 'db9' || kb === 'db9') return [false, 'Un cable de datos no funciona en un puerto de consola/serie'];
    if (!ready(A.dev) || !ready(B.dev)) return [false, `${!ready(A.dev) ? A.dev.label : B.dev.label} todavía está arrancando`];
    for (const E of [A, B]) {
      const ic = icfg(E.dev, E.port);
      if (ic && ic.shutdown) return [false, `${shortIf(E.port)} de ${E.dev.label} está administrativamente apagada (shutdown). Usa "no shutdown".`];
    }
    if (c === 'straight' || c === 'crossover') {
      if (!(/rj45/.test(ka) && /rj45/.test(kb))) return [false, 'Tipos de puerto incompatibles'];
      if (!Net.settings.autoMdix) {
        const same = mdiOf(A.dev, A.port) === mdiOf(B.dev, B.port);
        if (c === 'straight' && same) return [false, `Cable incorrecto: ${A.dev.label} y ${B.dev.label} son equipos del mismo tipo (ambos ${mdiOf(A.dev, A.port).toUpperCase()}). Necesitas un cable CRUZADO.`];
        if (c === 'crossover' && !same) return [false, `Cable incorrecto: entre ${A.dev.label} y ${B.dev.label} (equipos distintos) va un cable DIRECTO.`];
      }
      return [true, 'Enlace Ethernet activo'];
    }
    if (c.startsWith('fiber')) {
      for (const [k, E] of [[ka, A], [kb, B]]) {
        if (k === 'sfp-mm' && c !== 'fiber-mm') return [false, `El módulo SFP de ${E.dev.label} ${shortIf(E.port)} es MULTIMODO y el cable es monomodo: no hay luz.`];
        if (k === 'sfp-sm' && c === 'fiber-mm') return [false, `El módulo SFP de ${E.dev.label} ${shortIf(E.port)} es MONOMODO y el cable es multimodo: no hay luz.`];
      }
      return [true, 'Enlace de fibra activo'];
    }
    if (c === 'dac') return [true, 'Enlace DAC 10G activo'];
    if (c === 'coax') return [true, 'Señal coaxial OK'];
    if (c === 'serial') {
      const dce = l.dce === 'b' ? B : A;
      const ic = icfg(dce.dev, dce.port);
      if (!ic || !ic.clock) return [false, `Falta el reloj: ${dce.dev.label} ${shortIf(dce.port)} es el extremo DCE y necesita "clock rate 64000".`];
      return [true, 'Enlace serie activo'];
    }
    return [false, '¿?'];
  }

  function evalLink(l) {
    const [ok, reason] = physCheck(l);
    l.reason = reason;
    if (l.cable === 'console') { l.state = ok ? 'console' : 'down'; l.phys = ok; return; }
    const t = now();
    if (ok && !l.phys) {
      const sw = ['switch', 'l3switch'].includes(role(l.a.dev)) || ['switch', 'l3switch'].includes(role(l.b.dev));
      l.stableAt = t + (sw ? Net.settings.stpDelay : 300);
    }
    l.phys = ok;
    const st = ok ? (t >= l.stableAt ? 'up' : 'pending') : 'down';
    if (st === 'pending') l.reason = 'Puerto pasando por STP (escucha/aprendizaje)…';
    if (st !== l.state) { l.state = st; Net.version++; }
  }
  const linkUp = l => l && (l.state === 'up');

  /* ---------- Wi-Fi ---------- */
  function evalWireless() {
    const out = [];
    const aps = [...Net.devices.values()].filter(d => d.type === 'ap' && ready(d) && d.ap.ssid);
    for (const d of Net.devices.values()) {
      const p = typeOf(d).ports.find(x => x.kind === 'wifi');
      if (!p || d.type === 'ap' || !ready(d) || !d.host.ssid) continue;
      const cands = aps.filter(a => a.ap.ssid === d.host.ssid && Math.hypot(a.x - d.x, a.y - d.y) <= a.ap.range);
      if (!cands.length) continue;
      cands.sort((a, b) => Math.hypot(a.x - d.x, a.y - d.y) - Math.hypot(b.x - d.x, b.y - d.y));
      const ap = cands[0];
      const okKey = ap.ap.security === 'open' || ap.ap.key === d.host.key;
      const old = Net.wlinks.find(w => w.a.dev === d);
      out.push({
        id: 'w' + d.id, wireless: true, cable: 'wifi', a: { dev: d, port: p.id }, b: { dev: ap, port: 'Radio0' },
        state: okKey ? 'up' : 'down', reason: okKey ? `Asociado a ${ap.ap.ssid}` : 'Contraseña Wi-Fi incorrecta',
        traffic: old ? old.traffic : { a: 0, b: 0 }, fail: old ? old.fail : { a: 0, b: 0 },
      });
    }
    const sig = out.map(w => w.id + w.state + w.b.dev.id).join();
    if (sig !== Net._wsig) { Net._wsig = sig; Net.version++; }
    Net.wlinks = out;
  }

  /* ---------- tick ---------- */
  function tick() {
    for (const d of Net.devices.values()) {
      const p = powered(d);
      if (p && !d.wasPowered) { d.wasPowered = true; onPowerUp(d); Net.version++; }
      else if (!p && d.wasPowered) { d.wasPowered = false; onPowerDown(d); Net.version++; }
    }
    for (const l of Net.links.values()) evalLink(l);
    evalWireless();
    // DHCP automático
    const t = now();
    for (const d of Net.devices.values()) {
      if (!d.host.dhcp || !ready(d) || t < d.nextDhcp) continue;
      if (d.host.ip && !d.host.ip.startsWith('169.254')) continue;
      const pi = primaryIf(d);
      if (!pi || !pi.up) { d.nextDhcp = t + 1500; continue; }
      const r = dhcpRequest(d);
      d.nextDhcp = t + (r.ok ? 999999999 : 4000);
      if (r.ok) emit('dhcp', { dev: d, res: r });
    }
  }

  /* ---------- modo switchport / VLAN ---------- */
  function isSwitchport(d, pid) {
    const r = role(d);
    if (r !== 'switch' && r !== 'l3switch') return false;
    const ic = icfg(d, pid); return !!(ic && ic.switchport !== false);
  }
  function effMode(d, pid) {
    const ic = icfg(d, pid);
    if (ic.mode === 'trunk' || ic.mode === 'access') return ic.mode;
    const l = linkOn(d, pid);
    if (!l) return 'access';
    const o = otherEnd(l, d);
    if (!isSwitchport(o.dev, o.port)) return 'access';
    const om = icfg(o.dev, o.port).mode;
    if (om === 'trunk' || om === 'dynamic desirable') return 'trunk';
    if (ic.mode === 'dynamic desirable' && om !== 'access') return 'trunk';
    return 'access';
  }
  function vlanAllowed(ic, v) {
    if (!ic.allowed) return true;
    return parseVlanList(ic.allowed).has(v);
  }
  function parseVlanList(s) {
    const set = new Set();
    String(s).split(',').forEach(part => {
      const m = part.trim().match(/^(\d+)(?:-(\d+))?$/);
      if (!m) return;
      const a = +m[1], b = m[2] ? +m[2] : a;
      for (let i = a; i <= b && i - a < 5000; i++) set.add(i);
    });
    return set;
  }
  const vlanExists = (d, v) => !!(d.cfg.vlans[v] !== undefined);
  function egressTag(d, pid, v) {
    const ic = icfg(d, pid);
    if (effMode(d, pid) === 'access') {
      if (v === ic.access) return null;
      if (ic.voice && v === ic.voice) return v;
      return undefined;
    }
    if (!vlanAllowed(ic, v)) return undefined;
    return v === ic.native ? null : v;
  }
  function ingressVlan(d, pid, tag) {
    const ic = icfg(d, pid);
    let v;
    if (effMode(d, pid) === 'access') {
      if (tag === null) v = ic.access; else if (ic.voice && tag === ic.voice) v = tag; else return null;
    } else {
      v = tag === null ? ic.native : tag;
      if (!vlanAllowed(ic, v)) return null;
    }
    return vlanExists(d, v) ? v : null;
  }
  function phoneVoiceVlan(ph) {
    const l = linkOn(ph, 'Switch'); if (!linkUp(l)) return null;
    const o = otherEnd(l, ph);
    if (!isSwitchport(o.dev, o.port)) return null;
    const ic = icfg(o.dev, o.port);
    return effMode(o.dev, o.port) === 'access' && ic.voice ? ic.voice : null;
  }

  /* ---------- interfaces L3 ---------- */
  function primaryIf(d) {
    const t = typeOf(d);
    if (!['host', 'phone'].includes(t.role)) return null;
    const ports = t.ports.filter(p => p.kind !== 'db9' && !(d.type === 'phone' && p.id === 'PC'));
    let chosen = null;
    for (const p of ports) { const l = linkOn(d, p.id); if (linkUp(l)) { chosen = p.id; break; } }
    if (!chosen) chosen = ports[0] && ports[0].id;
    if (!chosen) return null;
    const l = linkOn(d, chosen);
    return { dev: d, name: chosen, port: chosen, ip: d.host.ip, mask: d.host.mask, up: linkUp(l) && ready(d), mac: d.macs[chosen], host: true };
  }

  function l3ifs(d) {
    const r = role(d);
    if (r === 'host' || r === 'phone') { const p = primaryIf(d); return p ? [p] : []; }
    if (!d.cfg) return [];
    const out = [];
    for (const [name, ic] of Object.entries(d.cfg.ifaces)) {
      if (!ic.ip) continue;
      if ((r === 'switch' || r === 'l3switch') && !name.startsWith('Vlan') && !name.startsWith('Loopback') && ic.switchport !== false) continue;
      out.push({ dev: d, name, ip: ic.ip, mask: ic.mask, up: ifUp(d, name), mac: macOfIf(d, name), cfg: ic });
    }
    return out;
  }
  function macOfIf(d, name) {
    const phys = name.split('.')[0];
    return d.macs[phys] || d.macs._base;
  }
  function ifUp(d, name) {
    if (!ready(d)) return false;
    const ic = d.cfg.ifaces[name]; if (!ic || ic.shutdown) return false;
    if (name.startsWith('Loopback')) return true;
    if (name.startsWith('Vlan')) return sviUp(d, +name.slice(4));
    if (name.includes('.')) {
      const parent = name.split('.')[0];
      const pc = d.cfg.ifaces[parent];
      return !!(pc && !pc.shutdown && ic.encap && linkUp(linkOn(d, parent)));
    }
    return linkUp(linkOn(d, name));
  }
  function sviUp(d, v) {
    if (!vlanExists(d, v)) return false;
    for (const p of typeOf(d).ports) {
      if (!isSwitchport(d, p.id)) continue;
      const l = linkOn(d, p.id); if (!linkUp(l)) continue;
      if (egressTag(d, p.id, v) !== undefined) return true;
    }
    return false;
  }
  function ifByName(d, name) { return l3ifs(d).find(i => i.name === name); }

  function ownsIp(d, ip) {
    if (d.type === 'cloud' && INTERNET.hosts.some(h => h.ip === ip)) return true;
    return l3ifs(d).some(i => i.up && i.ip === ip);
  }

  /* ---------- inundación L2 (dominio de difusión) ---------- */
  function flood(d, port, tag, insideVlan) {
    const results = [], seen = new Set(), q = [];
    const pushWire = (dev, p, t, path) => {
      const l = linkOn(dev, p); if (!linkUp(l)) return;
      const o = otherEnd(l, dev);
      const key = l.id + '>' + o.dev.id + ':' + t;
      if (seen.has(key)) return; seen.add(key);
      q.push({ dev: o.dev, port: o.port, tag: t, path: path.concat([{ link: l, from: dev }]) });
    };
    const inside = (dev, v, inPort, path) => {
      const svi = 'Vlan' + v;
      if (dev.cfg.ifaces[svi] && dev.cfg.ifaces[svi].ip && ifUp(dev, svi) && !(dev === d && insideVlan === v && port == null)) results.push({ dev, iface: svi, path });
      for (const p of typeOf(dev).ports) {
        if (p.id === inPort || !isSwitchport(dev, p.id)) continue;
        const et = egressTag(dev, p.id, v);
        if (et === undefined) continue;
        pushWire(dev, p.id, et, path);
      }
    };
    const radio = (ap, fromDev, path) => {
      for (const w of Net.wlinks) if (w.b.dev === ap && w.a.dev !== fromDev && w.state === 'up') {
        const k = w.id; if (seen.has(k)) continue; seen.add(k);
        q.push({ dev: w.a.dev, port: w.a.port, tag: null, path: path.concat([{ link: w, from: ap }]) });
      }
    };
    if (port != null) {
      const l = linkOn(d, port);
      if (l && l.wireless) {
        if (l.state === 'up') { const ap = l.b.dev; seen.add(l.id); q.push({ dev: ap, port: 'Radio0', tag: null, path: [{ link: l, from: d }], fromDev: d }); }
      } else pushWire(d, port, tag, []);
    } else inside(d, insideVlan, null, []);

    let guard = 0;
    while (q.length && guard++ < 5000) {
      const it = q.shift();
      const { dev, port: p, tag: t, path } = it;
      const r = role(dev);
      if (!ready(dev)) continue;
      if ((r === 'switch' || r === 'l3switch') && isSwitchport(dev, p)) {
        const v = ingressVlan(dev, p, t); if (v === null) continue;
        inside(dev, v, p, path);
      } else if (r === 'phone') {
        const vv = phoneVoiceVlan(dev);
        if (p === 'Switch') {
          if ((vv && t === vv) || (!vv && t === null)) results.push({ dev, iface: 'Switch', path });
          if (t === null) pushWire(dev, 'PC', null, path);
        } else if (p === 'PC' && t === null) {
          pushWire(dev, 'Switch', null, path);
        }
      } else if (r === 'ap') {
        if (p === 'GigabitEthernet0' && t === null) radio(dev, null, path);
        else if (p === 'Radio0') { pushWire(dev, 'GigabitEthernet0', null, path); radio(dev, it.fromDev || (path.length && path[path.length - 1].from), path); }
      } else if (r === 'modem') {
        pushWire(dev, p === 'Coax0' ? 'Ethernet0' : 'Coax0', t, path);
      } else {
        // dispositivo L3
        let name = null;
        if (r === 'host' || r === 'phone') { if (t === null) { const pi = primaryIf(dev); if (pi && pi.port === p) name = p; } }
        else if (t === null) { name = p; }
        else { name = Object.keys(dev.cfg.ifaces).find(n => n.startsWith(p + '.') && dev.cfg.ifaces[n].encap === t); }
        if (name) results.push({ dev, iface: name, path });
      }
    }
    return results;
  }

  function startOf(d, ifc) {
    // devuelve argumentos de flood para un interfaz L3 origen
    if (ifc.host) {
      if (d.type === 'phone') return [d, 'Switch', phoneVoiceVlan(d) || null];
      return [d, ifc.port, null];
    }
    const n = ifc.name;
    if (n.startsWith('Vlan')) return [d, null, null, +n.slice(4)];
    if (n.includes('.')) { const ic = d.cfg.ifaces[n]; return [d, n.split('.')[0], ic.encap]; }
    return [d, n, null];
  }

  function ipOfEnd(e) {
    if (e.dev.type === 'cloud' || !['host', 'phone'].includes(role(e.dev))) { const ic = e.dev.cfg.ifaces[e.iface]; return ic && ic.ip; }
    return e.dev.host.ip;
  }
  function macOfEnd(e) { return ['host', 'phone'].includes(role(e.dev)) ? e.dev.macs[e.iface] : macOfIf(e.dev, e.iface); }

  function learnMacs(path, srcMac) {
    for (const st of path) {
      const l = st.link; if (l.wireless) continue;
      const to = otherEnd(l, st.from);
      if (['switch', 'l3switch'].includes(role(to.dev)) && isSwitchport(to.dev, to.port)) {
        const ic = icfg(to.dev, to.port);
        to.dev.macTable[srcMac] = { port: to.port, vlan: effMode(to.dev, to.port) === 'access' ? ic.access : ic.native, t: Date.now() };
      }
    }
  }

  /* ---------- tabla de rutas ---------- */
  const routeCache = new Map();
  function routes(d) {
    const key = d.id + ':' + Net.version;
    if (routeCache.has(key)) return routeCache.get(key);
    if (routeCache.size > 500) routeCache.clear();
    const out = [];
    const ifs = l3ifs(d).filter(i => i.up && i.mask);
    for (const i of ifs) {
      out.push({ type: 'C', net: n2ip(netOf(i.ip, i.mask)), mask: i.mask, iface: i.name, ad: 0, metric: 0 });
      out.push({ type: 'L', net: i.ip, mask: '255.255.255.255', iface: i.name, ad: 0, metric: 0 });
    }
    if (d.cfg) {
      for (const r of d.cfg.routes) {
        let iface = null, nh = r.nh;
        if (r.nh && ip2n(r.nh) !== null) {
          const ci = ifs.find(i => inSubnet(r.nh, i.ip, i.mask));
          if (!ci) continue;
          iface = ci.name;
        } else if (r.iface) {
          const ci = ifs.find(i => i.name === r.iface); if (!ci) continue; iface = ci.name; nh = null;
          if (r.ifaceNh) nh = r.ifaceNh;
        } else continue;
        out.push({ type: r.net === '0.0.0.0' && r.mask === '0.0.0.0' ? 'S*' : 'S', net: r.net, mask: r.mask, nh, iface, ad: r.ad || 1, metric: 0 });
      }
      if (d.cfg.ospf) for (const r of ospfRoutes(d)) out.push(r);
    }
    routeCache.set(key, out);
    return out;
  }
  function lookup(d, dst) {
    let best = null;
    for (const r of routes(d)) {
      if (!inSubnet(dst, r.net, r.mask)) continue;
      const len = maskLen(r.mask);
      if (!best || len > best.len || (len === best.len && r.ad < best.r.ad)) best = { r, len };
    }
    return best && best.r;
  }
  const isRouter = d => {
    const r = role(d);
    return r === 'router' || r === 'firewall' || r === 'cloud' || (r === 'l3switch' && d.cfg.ipRouting);
  };

  /* ---------- OSPF ---------- */
  function ospfIfs(d) {
    const o = d.cfg && d.cfg.ospf; if (!o || !ready(d)) return [];
    return l3ifs(d).filter(i => i.up && i.mask).map(i => {
      const st = o.networks.find(n => wildMatch(i.ip, n.net, n.wild));
      return st ? Object.assign({}, i, { area: st.area, passive: o.passive.includes(i.name) || o.passiveDefault }) : null;
    }).filter(Boolean);
  }
  function ifCost(d, name) {
    const ic = d.cfg.ifaces[name];
    if (ic && ic.ospfCost) return ic.ospfCost;
    if (name.startsWith('Serial')) return 64;
    if (name.startsWith('FastEthernet') || name.startsWith('Ethernet')) return 1;
    return 1;
  }
  function ospfNeighbors(d) {
    const out = [];
    for (const i of ospfIfs(d)) {
      if (i.passive) continue;
      const ends = flood(...startOf(d, i));
      for (const e of ends) {
        if (e.dev === d || !e.dev.cfg || !e.dev.cfg.ospf) continue;
        const oi = ospfIfs(e.dev).find(x => x.name === e.iface);
        if (!oi || oi.passive || oi.area !== i.area || !inSubnet(oi.ip, i.ip, i.mask) || oi.mask !== i.mask) continue;
        out.push({ dev: e.dev, ip: oi.ip, myIf: i.name, cost: ifCost(d, i.name), area: i.area, rid: routerId(e.dev) });
      }
    }
    return out;
  }
  function routerId(d) {
    if (d.cfg.ospf && d.cfg.ospf.rid) return d.cfg.ospf.rid;
    const ips = l3ifs(d).filter(i => i.up).map(i => i.ip);
    const lo = l3ifs(d).filter(i => i.up && i.name.startsWith('Loopback')).map(i => i.ip);
    const pick = (lo.length ? lo : ips).sort((a, b) => ip2n(b) - ip2n(a))[0];
    return pick || '0.0.0.0';
  }
  function ospfRoutes(d) {
    const dist = new Map([[d, 0]]), first = new Map(), done = new Set();
    const pq = [d];
    while (pq.length) {
      pq.sort((a, b) => dist.get(a) - dist.get(b));
      const u = pq.shift(); if (done.has(u)) continue; done.add(u);
      for (const n of ospfNeighbors(u)) {
        // adyacencia bidireccional
        if (!ospfNeighbors(n.dev).some(x => x.dev === u)) continue;
        const nd = dist.get(u) + n.cost;
        if (!dist.has(n.dev) || nd < dist.get(n.dev)) {
          dist.set(n.dev, nd);
          first.set(n.dev, u === d ? { nh: n.ip, iface: n.myIf } : first.get(u));
          pq.push(n.dev);
        }
      }
    }
    const mine = new Set(l3ifs(d).filter(i => i.up && i.mask).map(i => n2ip(netOf(i.ip, i.mask)) + '/' + i.mask));
    const best = new Map();
    for (const [r, cost] of dist) {
      if (r === d) continue;
      const f = first.get(r);
      const adv = ospfIfs(r).map(i => ({ net: n2ip(netOf(i.ip, i.mask)), mask: i.mask, cost: cost + ifCost(r, i.name) }));
      if (r.cfg.ospf.defaultOriginate && r.cfg.routes.some(x => x.net === '0.0.0.0' && x.mask === '0.0.0.0')) adv.push({ net: '0.0.0.0', mask: '0.0.0.0', cost: cost + 1, ext: true });
      for (const a of adv) {
        const k = a.net + '/' + a.mask;
        if (mine.has(k)) continue;
        if (!best.has(k) || best.get(k).metric > a.cost) best.set(k, { type: a.ext ? 'O*E2' : 'O', net: a.net, mask: a.mask, nh: f.nh, iface: f.iface, ad: 110, metric: a.cost });
      }
    }
    return [...best.values()];
  }

  /* ---------- ACL ---------- */
  function matchAddr(spec, ip) {
    if (!spec || spec.any) return true;
    if (spec.host) return spec.host === ip;
    return wildMatch(ip, spec.net, spec.wild);
  }
  function aclPermits(d, name, pkt) {
    if (!name) return { ok: true };
    const acl = d.cfg.acls[name];
    if (!acl || !acl.rules.length) return { ok: true };
    for (const r of acl.rules) {
      if (!matchAddr(r.src, pkt.src)) continue;
      if (acl.type === 'extended') {
        if (!matchAddr(r.dst, pkt.dst)) continue;
        if (r.proto !== 'ip' && r.proto !== pkt.proto) continue;
        if (r.port && r.port !== pkt.port) continue;
      }
      r.hits = (r.hits || 0) + 1;
      return { ok: r.action === 'permit', rule: r };
    }
    return { ok: false, implicit: true };
  }

  /* ---------- reenvío de paquetes ---------- */
  function fail(res, reason, dev, link) { res.ok = false; res.reason = reason; res.failDev = dev; res.failLink = link; return res; }

  function trace(src, dstIp, opt) {
    opt = opt || {};
    const pkt = { src: opt.srcIp || null, dst: dstIp, proto: opt.proto || 'icmp', port: opt.port || null, reply: !!opt.reply, natKey: opt.natKey || null };
    const res = { ok: false, segs: [], hops: [], pkt, reason: '' };
    if (ip2n(dstIp) === null) return fail(res, 'Dirección IP de destino no válida', src);
    if (!ready(src)) return fail(res, `${src.label} está apagado`, src);
    let cur = src, inIf = null;
    for (let ttl = 0; ttl < 24; ttl++) {
      const r = role(cur);
      // NAT de vuelta
      if (inIf && cur.cfg && cur.natTable && pkt.natKey && cur.natTable[pkt.natKey] && pkt.dst === cur.natTable[pkt.natKey].outside) {
        pkt.dst = cur.natTable[pkt.natKey].inside;
      }
      if (ownsIp(cur, pkt.dst) && (cur !== src || ttl === 0)) {
        if (inIf || cur === src) { res.ok = true; res.dev = cur; res.inIf = inIf; return res; }
      }
      if (inIf && !isRouter(cur)) return fail(res, `${cur.label} no es un router y el paquete no es para él`, cur);
      if (inIf && cur.cfg) {
        const ii = cur.cfg.ifaces[inIf];
        if (ii && ii.aclIn && r !== 'firewall') {
          const a = aclPermits(cur, ii.aclIn, pkt);
          if (!a.ok) return fail(res, `La ACL ${ii.aclIn} (entrada en ${shortIf(inIf)} de ${cur.label}) descarta el paquete${a.implicit ? ' (deny implícito al final)' : ''}`, cur);
        }
      }
      let egress, nh;
      if (!isRouter(cur)) {
        let ifc;
        if (['host', 'phone'].includes(r)) ifc = primaryIf(cur);
        else ifc = l3ifs(cur).find(i => i.up) || l3ifs(cur)[0];
        if (!ifc || !ifc.ip) return fail(res, `${cur.label} no tiene dirección IP configurada`, cur);
        if (!ifc.up) {
          const l = linkOn(cur, ifc.port || ifc.name);
          return fail(res, `${cur.label}: la interfaz ${shortIf(ifc.name)} no tiene enlace${l ? ' (' + l.reason + ')' : ' (no hay cable conectado)'}`, cur);
        }
        if (!ifc.mask) return fail(res, `${cur.label} no tiene máscara configurada`, cur);
        const gw = ['host', 'phone'].includes(r) ? cur.host.gw : cur.cfg.defaultGw;
        if (inSubnet(pkt.dst, ifc.ip, ifc.mask)) nh = pkt.dst;
        else if (gw) {
          if (!inSubnet(gw, ifc.ip, ifc.mask)) return fail(res, `La puerta de enlace ${gw} de ${cur.label} no está en su misma red`, cur);
          nh = gw;
        } else return fail(res, `${cur.label} no tiene puerta de enlace predeterminada y ${pkt.dst} está en otra red`, cur);
        egress = ifc;
      } else {
        const rt = lookup(cur, pkt.dst);
        if (!rt) {
          let extra = '';
          if (r === 'cloud' && isPrivate(pkt.dst)) extra = ' (las IP privadas no se enrutan en Internet: necesitas NAT)';
          return fail(res, `${cur.label} no tiene ruta hacia ${pkt.dst}${extra}`, cur);
        }
        egress = ifByName(cur, rt.iface);
        nh = rt.type === 'C' || !rt.nh ? pkt.dst : rt.nh;
        if (rt.type === 'L') { res.ok = true; res.dev = cur; return res; }
      }
      if (!pkt.src) pkt.src = egress.ip;
      // cortafuegos
      if (r === 'firewall' && inIf) {
        const ii = cur.cfg.ifaces[inIf], oi = cur.cfg.ifaces[egress.name];
        if (!ii.nameif || !oi.nameif) return fail(res, `${cur.label}: la interfaz ${shortIf(!ii.nameif ? inIf : egress.name)} no tiene "nameif"; el firewall no la usa`, cur);
        const sessKey = pkt.dst + '>' + pkt.src + ':' + pkt.proto;
        let allowed = false, why = '';
        if (pkt.reply && cur.sessions[sessKey]) allowed = true;
        else if (ii.aclIn) {
          const a = aclPermits(cur, ii.aclIn, pkt); allowed = a.ok;
          if (!a.ok) why = `la ACL ${ii.aclIn} en "${ii.nameif}" no lo permite`;
        } else if ((ii.sec || 0) > (oi.sec || 0)) allowed = true;
        else why = `va de "${ii.nameif}" (nivel ${ii.sec || 0}) a "${oi.nameif}" (nivel ${oi.sec || 0}): de menos a más seguro está prohibido sin una ACL`;
        if (!allowed) return fail(res, `${cur.label} bloquea el tráfico: ${why}`, cur);
        if (!pkt.reply) cur.sessions[pkt.src + '>' + pkt.dst + ':' + pkt.proto] = Date.now();
      }
      // ACL de salida
      if (cur.cfg && isRouter(cur) && r !== 'firewall') {
        const oc = cur.cfg.ifaces[egress.name];
        if (oc && oc.aclOut) {
          const a = aclPermits(cur, oc.aclOut, pkt);
          if (!a.ok) return fail(res, `La ACL ${oc.aclOut} (salida en ${shortIf(egress.name)} de ${cur.label}) descarta el paquete${a.implicit ? ' (deny implícito)' : ''}`, cur);
        }
        // NAT
        const ii = inIf && cur.cfg.ifaces[inIf];
        if (ii && ii.nat === 'inside' && oc && oc.nat === 'outside') {
          for (const n of cur.cfg.nat) {
            if (n.iface !== egress.name && n.iface) continue;
            const acl = cur.cfg.acls[n.acl];
            if (!acl) continue;
            if (!aclPermits(cur, n.acl, { src: pkt.src, dst: pkt.dst, proto: pkt.proto, port: pkt.port }).ok) continue;
            const key = 'n' + (Net.seq++);
            cur.natTable[key] = { inside: pkt.src, outside: egress.ip, proto: pkt.proto, dst: pkt.dst, t: Date.now() };
            pkt.natKey = key; res.nat = { dev: cur, inside: pkt.src, outside: egress.ip };
            pkt.src = egress.ip;
            break;
          }
        }
      }
      // capa 2: ARP hacia el siguiente salto
      const ends = flood(...startOf(cur, egress));
      const tgt = ends.find(e => ipOfEnd(e) === nh && (e.dev !== cur));
      if (!tgt) {
        const l = egress.port ? linkOn(cur, egress.port) : null;
        res.failLink = l;
        return fail(res, `${cur.label} pregunta por ARP "¿quién tiene ${nh}?" por ${shortIf(egress.name)} y nadie responde (revisa IP, VLAN, enlaces troncales o cables)`, cur, l);
      }
      cur.arp[nh] = { mac: macOfEnd(tgt), iface: egress.name, t: Date.now() };
      tgt.dev.arp[ipOfEnd({ dev: cur, iface: egress.name }) || egress.ip] = { mac: egress.mac, iface: tgt.iface, t: Date.now() };
      learnMacs(tgt.path, egress.mac);
      const back = tgt.path.slice().reverse().map(s => ({ link: s.link, from: otherEnd(s.link, s.from).dev }));
      learnMacs(back, macOfEnd(tgt));
      res.segs.push(tgt.path);
      res.hops.push({ dev: tgt.dev, iface: tgt.iface, ip: ipOfEnd(tgt) });
      cur = tgt.dev; inIf = tgt.iface;
    }
    return fail(res, 'TTL agotado: hay un bucle de enrutamiento', cur);
  }

  function ping(src, dst, opt) {
    opt = opt || {};
    const fwd = trace(src, dst, opt);
    if (!fwd.ok) return { ok: false, fwd, reason: fwd.reason };
    const replier = fwd.dev;
    const rev = trace(replier, fwd.pkt.src, { proto: opt.proto || 'icmp', port: null, reply: true, natKey: fwd.pkt.natKey, srcIp: dst });
    if (!rev.ok) return { ok: false, fwd, rev, reason: 'La ida llega, pero la respuesta no vuelve: ' + rev.reason };
    return { ok: true, fwd, rev };
  }

  /* ---------- DHCP ---------- */
  function poolAlloc(owner, used, netIp, mask, excludedFn, gw) {
    const base = netOf(netIp, mask), bc = broadcastOf(netIp, mask);
    for (let n = base + 1; n < bc; n++) {
      const ip = n2ip(n);
      if (excludedFn(ip) || used.has(ip) || ip === gw) continue;
      if (ownsIpAnywhere(ip)) continue;
      return ip;
    }
    return null;
  }
  function ownsIpAnywhere(ip) {
    for (const d of Net.devices.values()) {
      if (['host', 'phone'].includes(role(d))) { if (d.host.ip === ip) return true; }
      else if (d.cfg) for (const ic of Object.values(d.cfg.ifaces)) if (ic.ip === ip) return true;
    }
    return false;
  }
  function leaseFrom(owner, mac, giaddr) {
    const old = Object.entries(owner.leases).find(([ip, m]) => m.mac === mac);
    if (role(owner) === 'host') {
      const pools = owner.services.dhcp.pools;
      const pool = pools.find(p => giaddr ? inSubnet(p.gw || p.start, giaddr, p.mask) : inSubnet(p.start, owner.host.ip, p.mask));
      if (!pool) return null;
      if (old && inSubnet(old[0], pool.start, pool.mask)) return { ip: old[0], mask: pool.mask, gw: pool.gw, dns: pool.dns };
      const used = new Set(Object.keys(owner.leases));
      const startN = ip2n(pool.start), max = pool.max || 50;
      for (let n = startN; n < startN + max; n++) {
        const ip = n2ip(n);
        if (used.has(ip) || ip === pool.gw || ownsIpAnywhere(ip)) continue;
        owner.leases[ip] = { mac, t: Date.now() };
        return { ip, mask: pool.mask, gw: pool.gw, dns: pool.dns };
      }
      return null;
    }
    const pool = Object.entries(owner.cfg.pools).map(([name, p]) => Object.assign({ name }, p)).find(p => p.network && inSubnet(giaddr, p.network, p.mask));
    if (!pool) return null;
    if (old && inSubnet(old[0], pool.network, pool.mask)) return { ip: old[0], mask: pool.mask, gw: pool.router, dns: pool.dns, pool: pool.name };
    const excl = ip => owner.cfg.excluded.some(([a, b]) => ip2n(ip) >= ip2n(a) && ip2n(ip) <= ip2n(b || a));
    const ip = poolAlloc(owner, new Set(Object.keys(owner.leases)), pool.network, pool.mask, excl, pool.router);
    if (!ip) return null;
    owner.leases[ip] = { mac, t: Date.now() };
    return { ip, mask: pool.mask, gw: pool.router, dns: pool.dns, pool: pool.name };
  }

  function dhcpRequest(d) {
    const pi = primaryIf(d);
    const res = { ok: false, segs: [], reason: '' };
    if (!pi || !pi.up) { res.reason = 'No hay enlace en la tarjeta de red'; return apipa(d, res); }
    const ends = flood(...startOf(d, pi));
    const mac = pi.mac;
    for (const e of ends) {
      const r = role(e.dev);
      if (r === 'host' && e.dev.services && e.dev.services.dhcp.on && e.dev.host.ip) {
        const l = leaseFrom(e.dev, mac, null);
        if (l) { res.segs.push(e.path); return applyLease(d, l, e.dev, res); }
      }
      if (e.dev.cfg && e.dev.type !== 'cloud' && isIos(e.dev)) {
        const ic = e.dev.cfg.ifaces[e.iface];
        if (!ic || !ic.ip) continue;
        const l = leaseFrom(e.dev, mac, ic.ip);
        if (l) { res.segs.push(e.path); return applyLease(d, l, e.dev, res); }
        if (ic.helper) {
          const tr = trace(e.dev, ic.helper, { proto: 'udp', port: 67, srcIp: ic.ip });
          if (tr.ok && tr.dev.services && tr.dev.services.dhcp.on) {
            const back = trace(tr.dev, ic.ip, { proto: 'udp', port: 68, reply: true });
            if (back.ok) {
              const l2 = leaseFrom(tr.dev, mac, ic.ip);
              if (l2) { res.segs.push(e.path, ...tr.segs); res.relay = e.dev; return applyLease(d, l2, tr.dev, res); }
              res.reason = `El servidor DHCP ${tr.dev.label} no tiene un pool para la red de ${ic.ip}`;
            }
          } else res.reason = `${e.dev.label} reenvía (ip helper-address) a ${ic.helper}, pero no llega o no es un servidor DHCP: ${tr.reason || ''}`;
        }
      }
    }
    if (!res.reason) res.reason = 'Nadie respondió al DHCPDISCOVER (no hay servidor DHCP ni ip helper-address en esta red)';
    return apipa(d, res);
  }
  function applyLease(d, l, server, res) {
    Object.assign(d.host, { ip: l.ip, mask: l.mask, gw: l.gw || '', dns: l.dns || '', lease: server.label });
    res.ok = true; res.lease = l; res.server = server;
    log(`${d.label}: DHCP concedido ${l.ip}/${maskLen(l.mask)} por ${server.label}`, 'ok');
    Net.version++;
    return res;
  }
  function apipa(d, res) {
    const h = parseInt(d.macs._base.replace(/\./g, '').slice(-4), 16);
    Object.assign(d.host, { ip: `169.254.${(h >> 8) % 254 + 1}.${(h & 255) % 254 + 1}`, mask: '255.255.0.0', gw: '', lease: null });
    Net.version++;
    return res;
  }
  function dhcpRelease(d) {
    for (const o of Net.devices.values()) for (const [ip, l] of Object.entries(o.leases)) if (ip === d.host.ip) delete o.leases[ip];
    Object.assign(d.host, { ip: '', mask: '', gw: '', dns: '', lease: null });
    Net.version++;
  }

  /* ---------- DNS / HTTP / acceso remoto ---------- */
  function resolve(d, name) {
    if (ip2n(name) !== null) return { ok: true, ip: name };
    const dns = d.host ? d.host.dns : null;
    if (!dns) return { ok: false, reason: 'No hay servidor DNS configurado' };
    const p = ping(d, dns, { proto: 'udp', port: 53 });
    if (!p.ok) return { ok: false, reason: `No se llega al servidor DNS ${dns}: ${p.reason}`, p };
    const srv = p.fwd.dev;
    const nm = name.toLowerCase();
    if (srv.type === 'cloud') {
      const h = INTERNET.hosts.find(x => x.name === nm);
      return h ? { ok: true, ip: h.ip, p } : { ok: false, reason: `El DNS público no conoce "${name}"`, p };
    }
    if (!srv.services || !srv.services.dns.on) return { ok: false, reason: `${srv.label} no tiene el servicio DNS activo`, p };
    const rec = srv.services.dns.records.find(r => r.name.toLowerCase() === nm);
    if (rec) return { ok: true, ip: rec.value, p };
    // reenvío a Internet si el servidor tiene salida
    const h = INTERNET.hosts.find(x => x.name === nm);
    if (h && srv.services.dns.forwarder) {
      const p2 = ping(srv, srv.services.dns.forwarder, { proto: 'udp', port: 53 });
      if (p2.ok) return { ok: true, ip: h.ip, p };
    }
    return { ok: false, reason: `El servidor DNS ${srv.label} no tiene registro para "${name}" (NXDOMAIN)`, p };
  }

  function http(d, url) {
    const m = String(url).trim().match(/^(?:(https?):\/\/)?([^/:\s]+)(?::(\d+))?(\/.*)?$/i);
    if (!m) return { ok: false, reason: 'URL no válida' };
    const proto = (m[1] || 'http').toLowerCase();
    const port = +(m[3] || (proto === 'https' ? 443 : 80));
    const r = resolve(d, m[2]);
    if (!r.ok) return { ok: false, reason: 'No se pudo resolver el nombre: ' + r.reason, dns: r };
    const p = ping(d, r.ip, { proto: 'tcp', port });
    if (!p.ok) return { ok: false, reason: `No se puede conectar con ${r.ip}:${port}: ${p.reason}`, p, dns: r };
    const srv = p.fwd.dev;
    if (srv.type === 'cloud') {
      const h = INTERNET.hosts.find(x => x.ip === r.ip);
      if (h && h.role === 'web') return { ok: true, ip: r.ip, p, dns: r, html: `<h1>${h.title}</h1><p>Tu petición ha salido de la red local, ha atravesado el router con NAT y ha llegado a un servidor en Internet (${h.ip}).</p><p>🎉 ¡Enhorabuena, ingeniero/a de redes!</p>` };
      return { ok: false, reason: `Conexión rechazada por ${r.ip}:${port}`, p };
    }
    const svc = port === 443 ? 'https' : 'http';
    if (!srv.services || !srv.services[svc] || !srv.services[svc].on) return { ok: false, reason: `Conexión rechazada: ${srv.label} no tiene el servicio ${svc.toUpperCase()} activo`, p };
    return { ok: true, ip: r.ip, p, dns: r, html: srv.services.http.page, server: srv };
  }

  /* ---------- serialización ---------- */
  function serialize() {
    return {
      v: 1, settings: Net.settings,
      devices: [...Net.devices.values()].map(d => ({ id: d.id, type: d.type, x: d.x, y: d.y, label: d.label, on: d.on, cfg: d.cfg, startup: d.startup, host: d.host, ap: d.ap, services: d.services, leases: d.leases })),
      links: [...Net.links.values()].map(l => ({ id: l.id, cable: l.cable, a: [l.a.dev.id, l.a.port], b: [l.b.dev.id, l.b.port], dce: l.dce })),
    };
  }
  function clear() { Net.devices.clear(); Net.links.clear(); Net.wlinks = []; Net._wsig = ''; emit('clear'); }
  function load(data) {
    clear();
    if (data.settings) Object.assign(Net.settings, data.settings);
    let maxSeq = 1;
    for (const s of data.devices) {
      const d = addDevice(s.type, s.x, s.y, { id: s.id, label: s.label });
      Object.assign(d, { cfg: s.cfg || d.cfg, startup: s.startup || null, host: Object.assign(d.host, s.host), ap: Object.assign(d.ap, s.ap), services: s.services || d.services, leases: s.leases || {} });
      if (s.on) { d.on = true; d.wasPowered = true; d.readyAt = 0; }
      maxSeq = Math.max(maxSeq, +String(s.id).replace(/\D/g, '') || 0);
    }
    for (const s of data.links) {
      const a = Net.devices.get(s.a[0]), b = Net.devices.get(s.b[0]);
      if (!a || !b) continue;
      const l = addLink(s.cable, a, s.a[1], b, s.b[1]); l.dce = s.dce;
      l.stableAt = 0;
      maxSeq = Math.max(maxSeq, +String(s.id).replace(/\D/g, '') || 0);
    }
    Net.seq = Math.max(Net.seq, maxSeq + 1);
    for (const l of Net.links.values()) { l.phys = false; evalLink(l); l.stableAt = 0; evalLink(l); }
    tick();
    emit('loaded');
  }

  Object.assign(Net, {
    IP, INTERNET, addDevice, removeDevice, setPower, powered, ready, booting, addLink, removeLink, canPlug, linkOn, otherEnd, endOf,
    linkUp, tick, evalLink, l3ifs, primaryIf, ifUp, sviUp, routes, lookup, flood, startOf, trace, ping, dhcpRequest, dhcpRelease,
    resolve, http, ospfNeighbors, routerId, effMode, isSwitchport, aclPermits, factoryCfg, factoryIface, parseVlanList, role, isIos,
    typeOf, portDef, log, emit, serialize, load, clear, ownsIp, isRouter, poeSource, now, phoneVoiceVlan,
  });
  NF.Net = Net;
})();
