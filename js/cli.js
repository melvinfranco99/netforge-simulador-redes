/* NetForge – consola estilo Cisco IOS / ASA y símbolo del sistema de los PCs */
'use strict';
(function () {
  const { Net, shortIf, expandIf, DEVICE_TYPES } = NF;
  const IP = Net.IP;

  /* ---------- gramática ---------- */
  function expand(p) {
    let m = p.match(/\[([^\[\]]*)\]/);
    if (m) return [...expand(p.replace(m[0], m[1])), ...expand(p.replace(m[0], '').replace(/\s+/g, ' ').trim())];
    m = p.match(/\(([^()]*)\)/);
    if (m) return m[1].split('|').flatMap(alt => expand(p.replace(m[0], alt.trim())));
    return [p.replace(/\s+/g, ' ').trim()];
  }

  const PARAM = {
    n: t => /^\d+$/.test(t), ip: t => IP.ip2n(t) !== null, word: t => t.length > 0, if: t => !!expandIf(t) && /\d/.test(t),
    rest: () => true, vl: t => /^[\d,\-]+$/.test(t), line: t => true,
  };
  const PARAM_HELP = { n: '<0-4294967295>', ip: 'A.B.C.D', word: 'WORD', if: 'Interfaz (p.ej. g0/0/0, fa0/1)', rest: 'LINE', vl: 'VLAN IDs (1,3-5)' };

  const MODES = {};
  function def(modes, pattern, help, fn, opts) {
    for (const mode of modes.split(',')) {
      MODES[mode] = MODES[mode] || [];
      for (const p of expand(pattern)) MODES[mode].push({ toks: p.split(' '), help, fn, roles: opts && opts.roles, hidden: opts && opts.hidden });
    }
  }
  const isParam = t => t.startsWith('<');

  function matchCmd(mode, words, role) {
    let cands = (MODES[mode] || []).filter(c => !c.roles || c.roles.includes(role));
    const args = [];
    for (let i = 0; i < words.length; i++) {
      const w = words[i], wl = w.toLowerCase();
      // <rest> consume el resto
      const restC = cands.filter(c => c.toks[i] === '<rest>');
      const live = cands.filter(c => c.toks.length > i);
      if (!live.length) {
        return { err: 'invalid', pos: i };
      }
      const kws = [...new Set(live.filter(c => !isParam(c.toks[i])).map(c => c.toks[i]))];
      const exact = kws.filter(k => k.toLowerCase() === wl);
      let chosen;
      if (exact.length) chosen = exact;
      else {
        const pre = kws.filter(k => k.toLowerCase().startsWith(wl));
        if (pre.length > 1) {
          // si hay parámetro compatible, también vale
          return { err: 'ambiguous', pos: i, word: w, opts: pre };
        }
        chosen = pre;
      }
      if (chosen.length) {
        cands = live.filter(c => c.toks[i] === chosen[0]);
        continue;
      }
      const params = live.filter(c => isParam(c.toks[i]) && PARAM[c.toks[i].slice(1, -1)](w));
      if (!params.length) return { err: 'invalid', pos: i };
      const rp = params.find(c => c.toks[i] === '<rest>');
      if (rp && !params.some(c => c.toks[i] !== '<rest>' && c.toks.length >= words.length)) {
        args.push(words.slice(i).join(' '));
        cands = [rp];
        return finish(cands, args, words.length, true);
      }
      const nonRest = params.filter(c => c.toks[i] !== '<rest>');
      args.push(w);
      cands = nonRest.length ? nonRest : params;
      if (cands[0].toks[i] === '<rest>') { args.pop(); args.push(words.slice(i).join(' ')); return finish(cands, args, words.length, true); }
      void restC;
    }
    return finish(cands, args, words.length, false);
  }
  function finish(cands, args, n, rest) {
    const full = rest ? cands : cands.filter(c => c.toks.length === n);
    if (!full.length) return { err: 'incomplete' };
    return { cmd: full[0], args };
  }

  function helpFor(mode, line, role) {
    const words = line.trim() ? line.trim().split(/\s+/) : [];
    const endsSpace = /\s$/.test(line) || !line.trim();
    let cands = (MODES[mode] || []).filter(c => !c.roles || c.roles.includes(role));
    const fixed = endsSpace ? words : words.slice(0, -1);
    for (let i = 0; i < fixed.length; i++) {
      const w = fixed[i].toLowerCase();
      cands = cands.filter(c => {
        const t = c.toks[i]; if (!t) return false;
        if (t === '<rest>') return true;
        if (isParam(t)) return PARAM[t.slice(1, -1)](fixed[i]);
        return t.toLowerCase().startsWith(w);
      });
    }
    const pos = fixed.length;
    const partial = endsSpace ? '' : words[words.length - 1].toLowerCase();
    const items = new Map();
    let cr = false;
    for (const c of cands) {
      if (c.hidden) continue;
      if (c.toks.length === pos && endsSpace) { cr = true; continue; }
      const t = c.toks[pos]; if (!t) continue;
      if (c.toks.includes('<rest>') && c.toks.indexOf('<rest>') < pos) { cr = true; continue; }
      if (!isParam(t) && !t.toLowerCase().startsWith(partial)) continue;
      if (!items.has(t)) items.set(t, isParam(t) ? PARAM_HELP[t.slice(1, -1)] || t : (pos === 0 ? c.help : subHelp(t)));
    }
    return { items: [...items.entries()].sort((a, b) => a[0].localeCompare(b[0])), cr };
  }
  function subHelp(t) {
    return SUBHELP[t] || '';
  }
  const SUBHELP = {
    'running-config': 'Configuración en uso (RAM)', 'startup-config': 'Configuración guardada (NVRAM)', interface: 'Interfaces', ip: 'Información IP',
    brief: 'Resumen', vlan: 'VLANs', route: 'Tabla de rutas', 'mac': 'Tabla MAC', 'address-table': 'Tabla de direcciones MAC', arp: 'Tabla ARP', cdp: 'Cisco Discovery Protocol',
    neighbors: 'Vecinos', version: 'Versión de software y hardware', access: 'Modo acceso', trunk: 'Modo troncal', mode: 'Modo del puerto', vlan_: '',
    secret: 'Contraseña cifrada', password: 'Contraseña', motd: 'Mensaje del día', address: 'Dirección IP', shutdown: 'Apagar la interfaz', terminal: 'Desde el terminal',
    dhcp: 'DHCP', pool: 'Pool DHCP', 'excluded-address': 'Direcciones que no se reparten', nat: 'NAT', inside: 'Interfaz interior', outside: 'Interfaz exterior',
    ospf: 'OSPF', console: 'Línea de consola', vty: 'Líneas remotas (telnet/SSH)', login: 'Pedir contraseña', transport: 'Protocolos permitidos',
    permit: 'Permitir', deny: 'Denegar', any: 'Cualquier dirección', host: 'Un único equipo', eq: 'Puerto igual a', native: 'VLAN nativa', allowed: 'VLANs permitidas',
    'helper-address': 'Reenviar DHCP a un servidor', 'access-group': 'Aplicar ACL', 'default-gateway': 'Puerta de enlace del switch', routing: 'Enrutamiento IP',
    range: 'Varias interfaces a la vez', encapsulation: 'Encapsulación', dot1Q: 'IEEE 802.1Q', clock: 'Reloj', rate: 'Velocidad del reloj (DCE)', voice: 'VLAN de voz',
    'domain-name': 'Nombre de dominio', 'default-router': 'Puerta de enlace para los clientes', 'dns-server': 'Servidor DNS para los clientes', network: 'Red',
    area: 'Área OSPF', 'passive-interface': 'No enviar hellos', 'router-id': 'ID de router', 'memory': 'NVRAM', startup: 'Arranque',
  };

  function completeWord(mode, line, role) {
    const words = line.split(/\s+/);
    const last = words[words.length - 1];
    if (!last) return line;
    const h = helpFor(mode, line, role);
    const kws = h.items.map(i => i[0]).filter(k => !isParam(k) && k.toLowerCase().startsWith(last.toLowerCase()));
    if (kws.length === 1) { words[words.length - 1] = kws[0]; return words.join(' ') + ' '; }
    if (!kws.length && /^[a-z]+\d/i.test(last)) {
      const full = expandIf(last); if (full) { words[words.length - 1] = full; return words.join(' ') + ' '; }
    }
    return line;
  }

  /* ---------- utilidades ---------- */
  const pad = (s, n) => String(s).padEnd(n).slice(0, Math.max(n, String(s).length));
  const padL = (s, n) => String(s).padStart(n);
  const role = d => DEVICE_TYPES[d.type].role;
  function changed(s) { s.dev.unsaved = true; Net.emit('config', s.dev); }
  function physPorts(d) { return DEVICE_TYPES[d.type].ports.filter(p => p.kind !== 'console').map(p => p.id); }
  function allIfaces(d) {
    const ph = physPorts(d);
    const extra = Object.keys(d.cfg.ifaces).filter(n => !ph.includes(n)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
    const out = [];
    for (const p of ph) { out.push(p); for (const e of extra) if (e.startsWith(p + '.')) out.push(e); }
    for (const e of extra) if (!out.includes(e)) out.push(e);
    return out;
  }
  function findIf(d, name) {
    const full = expandIf(name); if (!full) return null;
    const keys = Object.keys(d.cfg.ifaces);
    const hit = keys.find(k => k.toLowerCase() === full.toLowerCase());
    return hit || null;
  }
  function ifStatus(d, n) {
    const ic = d.cfg.ifaces[n];
    if (ic.shutdown) return ['administratively down', 'down'];
    const up = Net.ifUp(d, n);
    if (n.startsWith('Vlan') || n.includes('.') || n.startsWith('Loopback')) return up ? ['up', 'up'] : ['down', 'down'];
    const l = Net.linkOn(d, n);
    if (!l) return ['down', 'down'];
    if (l.cable === 'serial' && l.phys === false && l.reason.includes('reloj')) return ['up', 'down'];
    return Net.linkUp(l) ? ['up', 'up'] : ['down', 'down'];
  }
  const PORTS = { www: 80, http: 80, https: 443, ftp: 21, 'ftp-data': 20, telnet: 23, ssh: 22, smtp: 25, domain: 53, dns: 53, pop3: 110, imap: 143, bootps: 67, bootpc: 68, snmp: 161, ntp: 123, mysql: 3306 };

  function parseAddr(toks, i) {
    const t = (toks[i] || '').toLowerCase();
    if (t === 'any') return [{ any: true }, i + 1];
    if (t === 'host') { if (IP.ip2n(toks[i + 1]) === null) throw new Error(); return [{ host: toks[i + 1] }, i + 2]; }
    if (t === 'object' || t === 'interface') throw new Error();
    if (IP.ip2n(toks[i]) === null) throw new Error();
    const w = toks[i + 1];
    if (w && IP.ip2n(w) !== null) {
      // ASA usa máscara, IOS wildcard: detectamos máscara
      let wild = w;
      if (IP.isMask(w) && w !== '0.0.0.0' && !w.startsWith('0.')) wild = IP.n2ip((~IP.ip2n(w)) >>> 0);
      return [{ net: toks[i], wild }, i + 2];
    }
    return [{ host: toks[i] }, i + 1];
  }
  function parseAce(type, action, rest) {
    const toks = rest.trim().split(/\s+/);
    const r = { action };
    let i = 0;
    if (type === 'standard') {
      [r.src, i] = parseAddr(toks, 0);
      r.text = `${action} ${rest.trim()}`;
      return r;
    }
    r.proto = (toks[i++] || '').toLowerCase();
    if (!['ip', 'icmp', 'tcp', 'udp'].includes(r.proto)) throw new Error();
    [r.src, i] = parseAddr(toks, i);
    if (toks[i] === 'eq') i += 2;
    [r.dst, i] = parseAddr(toks, i);
    if ((toks[i] || '').toLowerCase() === 'eq') {
      const p = toks[i + 1].toLowerCase();
      r.port = PORTS[p] || +p; if (!r.port) throw new Error(); i += 2;
    }
    r.text = `${action} ${rest.trim()}`;
    return r;
  }

  /* ---------- textos de arranque ---------- */
  function bootText(d) {
    const t = DEVICE_TYPES[d.type];
    const img = { switch: 'c2960-lanbasek9-mz.152-7.E8.bin', coreswitch: 'cat9k_iosxe.17.09.04a.SPA.bin', router: 'isr4300-universalk9.17.09.04a.SPA.bin', firewall: 'asa9-16-4-lfbff-k8.SPA' }[d.type];
    if (d.type === 'firewall') return [
      'Rom image verified correctly', '', 'Cisco Systems ROMMON, Version 1.1.15', '', 'Booting from ROMMON', '',
      `Launching boot image: disk0:/${img}`, 'Loading...', '###############################################', '',
      `Cisco Adaptive Security Appliance Software Version 9.16(4)`, 'Compiled by builders', '', 'Total SSMs found: 0', '',
      'Cryptochecksum (unchanged): 9a3f 22c1 ab01 77ee', `Type help or '?' for a list of available commands.`];
    return [
      t.model ? `${t.model} Boot Loader (Version 15.2)` : 'Boot Loader', 'POST: CPU MIC register Tests : Begin', 'POST: CPU MIC register Tests : End, Status Passed',
      'POST: Ethernet Controller Tests : Passed', '', `Loading "flash:/${img}"...`, '#####################################################################',
      '#####################################################################  [OK]', '',
      '              Restricted Rights Legend', '', 'Cisco IOS Software, ' + (t.model || '') + ' Software, Version 15.2(7)E8, RELEASE SOFTWARE',
      'Technical Support: http://www.cisco.com/techsupport', 'Copyright (c) 1986-2023 by Cisco Systems, Inc.', '',
      `cisco ${t.model || ''} processor with 524288K bytes of memory.`, `${physPorts(d).length} network interface(s)`, '',
      d.startup ? 'Configuración de arranque cargada desde NVRAM.' : '', '', 'Press RETURN to get started!'];
  }

  /* ========================================================= */
  class IosSession {
    constructor(dev, opts) {
      this.dev = dev; this.out = opts.out; this.via = opts.via || 'console'; this.onExit = opts.onExit; this.anim = opts.anim || (() => {});
      this.mode = 'user'; this.ctx = {}; this.pending = null; this.busy = false; this.history = [];
      this.started = false;
    }
    get role() { return role(this.dev); }
    get asa() { return this.dev.type === 'firewall'; }
    start() {
      const d = this.dev;
      if (this.via === 'console') {
        if (!Net.powered(d)) { this.out('(El equipo está apagado: no hay respuesta en la consola. Enciéndelo con su botón de encendido.)', 'dim'); this.waitPower(); return; }
        if (Net.booting(d)) return this.streamBoot();
      }
      this.greet();
    }
    waitPower() {
      this.busy = true;
      const iv = setInterval(() => { if (this.closed) return clearInterval(iv); if (Net.powered(this.dev)) { clearInterval(iv); this.busy = false; this.streamBoot(); } }, 300);
    }
    streamBoot() {
      const lines = bootText(this.dev); this.busy = true;
      const total = Math.max(300, this.dev.readyAt - Net.now());
      let i = 0;
      const step = () => {
        if (this.closed) return;
        if (i < lines.length) { this.out(lines[i++], 'boot'); setTimeout(step, total / lines.length); }
        else {
          const wait = () => { if (Net.ready(this.dev)) { this.busy = false; this.firstBoot(); } else setTimeout(wait, 200); };
          wait();
        }
      };
      step();
    }
    firstBoot() {
      if (!this.dev.startup && this.dev.type !== 'firewall') {
        this.out('');
        this.out('         --- System Configuration Dialog ---', 'sys');
        this.ask('Would you like to enter the initial configuration dialog? [yes/no]: ', a => {
          if (/^y/i.test(a)) this.out('(El diálogo inicial no está disponible en el simulador: configúralo a mano, ¡es como se aprende!)', 'dim');
          this.out(''); this.greet();
        });
        return;
      }
      this.greet();
    }
    greet() {
      const c = this.dev.cfg;
      if (c.banner) this.out(c.banner, 'banner');
      const line = this.via === 'console' ? c.con : c.vty;
      if (this.via !== 'console') {
        if (c.vty.login === 'local' || this.via === 'ssh') {
          return this.askUser();
        }
        if (!c.vty.login || !c.vty.password) { this.out('Password required, but none set', 'err'); this.out('[Conexión cerrada por el host remoto]', 'dim'); return this.exit(); }
        return this.askPass(c.vty.password, () => this.ready());
      }
      if (line.login === 'local') return this.askUser();
      if (line.login && line.password) return this.askPass(line.password, () => this.ready());
      this.ready();
    }
    askUser() {
      const c = this.dev.cfg;
      const go = u => {
        this.ask('Password: ', p => {
          if (c.users[u] && c.users[u].pw === p) { this.user = u; this.ready(); }
          else { this.out('% Login invalid', 'err'); this.out(''); if (this.via === 'console') this.askUser(); else this.exit(); }
        }, true);
      };
      if (this.sshUser) { const u = this.sshUser; this.sshUser = null; return go(u); }
      this.ask('Username: ', go);
    }
    askPass(pw, ok, tries = 0) {
      this.ask('Password: ', p => {
        if (p === pw) ok();
        else if (tries >= 2) { this.out('% Bad passwords', 'err'); if (this.via === 'console') this.askPass(pw, ok, 0); else this.exit(); }
        else this.askPass(pw, ok, tries + 1);
      }, true);
    }
    ready() { this.mode = 'user'; this.started = true; if (Net.flags) Net.flags.add((this.flagVia || this.via) + ':' + this.dev.label); this.out(''); this.showPrompt(); }
    ask(q, cb, secret) { this.pending = { q, cb, secret }; this.out(q, 'prompt-inline'); }
    prompt() {
      if (this.pending) return this.pending.q;
      const h = this.dev.cfg.hostname;
      const suffix = { user: '>', priv: '#', config: '(config)#', if: '(config-if)#', subif: '(config-subif)#', range: '(config-if-range)#', vlan: '(config-vlan)#', router: '(config-router)#', dhcp: '(dhcp-config)#', line: '(config-line)#', acl: this.ctx.aclType === 'extended' ? '(config-ext-nacl)#' : '(config-std-nacl)#' }[this.mode];
      return h + suffix;
    }
    showPrompt() { this.out(this.prompt(), 'prompt-inline'); }
    get secretInput() { return !!(this.pending && this.pending.secret); }

    input(raw) {
      if (this.busy) return;
      if (this.pending) {
        const p = this.pending; this.pending = null;
        this.out(p.secret ? '' : raw, 'echo');
        p.cb(raw.trim());
        return;
      }
      if (!this.started) { this.out(raw, 'echo'); this.greet(); return; }
      this.out(raw, 'echo');
      const line = raw.replace(/\t/g, ' ');
      if (!line.trim() || line.trim().startsWith('!')) { this.showPrompt(); return; }
      this.history.push(line.trim());
      if (/\?$/.test(line)) { this.help(line.slice(0, -1)); this.showPrompt(); return; }
      this.exec(line.trim());
      if (!this.busy && !this.pending && !this.closed) this.showPrompt();
    }
    help(line) {
      const mode = this.cmdMode(line);
      const h = helpFor(mode.mode, mode.line, this.role);
      if (!h.items.length && !h.cr) { this.out('% Unrecognized command', 'err'); return; }
      const w = Math.max(...h.items.map(i => i[0].length), 10) + 2;
      for (const [k, v] of h.items) this.out('  ' + pad(k, w) + (v || ''));
      if (h.cr) this.out('  <cr>');
    }
    complete(line) { const mode = this.cmdMode(line); const r = completeWord(mode.mode, mode.line, this.role); return line.slice(0, line.length - mode.line.length) + r; }
    cmdMode(line) {
      const m = line.match(/^\s*do\s+(.*)$/i);
      if (m && this.mode !== 'user' && this.mode !== 'priv') return { mode: 'priv', line: m[1] };
      return { mode: this.mode, line };
    }

    exec(line) {
      const pm = line.match(/^(.*?)\s+\|\s*(include|inc|i|begin|b|section|s|exclude|e)\w*\s+(.+)$/i);
      if (pm) {
        const re = new RegExp(pm[3].trim().replace(/[.*+?^${}()[\]\\]/g, '\\$&'), 'i');
        const kind = pm[2][0].toLowerCase(); const orig = this.out; let started = false, inSec = false;
        this.out = (t, k) => {
          if (k && k !== 'line' && k !== undefined) return orig(t, k);
          if (kind === 'i' && !re.test(t)) return; if (kind === 'e' && re.test(t)) return;
          if (kind === 'b') { if (!started && !re.test(t)) return; started = true; }
          if (kind === 's') { if (re.test(t) && !/^\s/.test(t)) inSec = true; else if (!/^\s/.test(t)) inSec = false; if (!inSec) return; }
          orig(t, k);
        };
        try { this.exec(pm[1]); } finally { this.out = orig; }
        return;
      }
      line = line.replace(/\b(\S*interfaces?|int|inte|interf|interfa|interfac|passive-interface)\s+(?!range\b)([a-zA-Z]+)\s+(\d[\d/.]*)/gi, '$1 $2$3');
      let mode = this.mode;
      const dm = line.match(/^do\s+(.+)$/i);
      if (dm && !['user', 'priv'].includes(mode)) { mode = 'priv'; line = dm[1]; }
      const words = line.split(/\s+/);
      let r = matchCmd(mode, words, this.role);
      // en modos de submodo, intentar en (config) como IOS
      if (r.err && !['user', 'priv', 'config'].includes(mode)) {
        const r2 = matchCmd('config', words, this.role);
        if (!r2.err) { this.mode = 'config'; this.ctx = {}; mode = 'config'; r = r2; }
      }
      if (r.err === 'ambiguous') { this.out(`% Ambiguous command:  "${line}"`, 'err'); return; }
      if (r.err === 'incomplete') { this.out('% Incomplete command.', 'err'); return; }
      if (r.err) {
        if (mode === 'user' && words.length === 1) { this.out(`Translating "${words[0]}"...domain server (255.255.255.255)`, 'dim'); this.out('% Unknown command or computer name, or unable to find computer address', 'err'); return; }
        const col = this.prompt().length + words.slice(0, r.pos).join(' ').length + (r.pos ? 1 : 0);
        this.out(' '.repeat(col) + '^', 'err');
        this.out("% Invalid input detected at '^' marker.", 'err');
        return;
      }
      try { r.cmd.fn.call(this, r.args, line); } catch (e) { console.error(e); this.out('% Error: ' + e.message, 'err'); }
    }

    exit() {
      this.closed = true;
      if (this.onExit) this.onExit();
    }

    eachIf(fn) {
      for (const n of this.ctx.ifaces) fn(this.dev.cfg.ifaces[n], n);
      changed(this);
    }

    /* ---- ping / traceroute ---- */
    doPing(ip) {
      const d = this.dev;
      const r0 = Net.ping(d, ip);
      this.out('Type escape sequence to abort.');
      this.out(`Sending 5, 100-byte ICMP Echos to ${ip}, timeout is 2 seconds:`);
      this.busy = true;
      let i = 0, ok = 0; let s = '';
      const firstArp = r0.ok && r0.fwd.hops[0] && !this._arpBefore;
      const step = () => {
        if (this.closed) return;
        if (i === 0) this.anim(r0);
        const succ = r0.ok && !(i === 0 && firstArp && r0.fwd.hops.length > 0 && this._needArp);
        s += succ ? '!' : (r0.fwd && r0.fwd.reason && /no tiene ruta/.test(r0.fwd.reason) && Net.isRouter(d) ? 'U' : '.');
        if (succ) ok++;
        this.out(s, 'replace');
        if (++i < 5) setTimeout(step, succ ? 220 : 650);
        else {
          this.out(`Success rate is ${ok * 20} percent (${ok}/5)` + (ok ? `, round-trip min/avg/max = 1/${1 + (r0.fwd.hops.length)}/${3 + 2 * r0.fwd.hops.length} ms` : ''));
          if (!r0.ok) this.out('  ↳ ' + r0.reason, 'hint');
          this.busy = false; this.showPrompt();
        }
      };
      this._needArp = false;
      if (r0.ok && r0.fwd.hops[0]) this._needArp = !this._arpSeen?.has(r0.fwd.hops[0].ip);
      this._arpSeen = this._arpSeen || new Set();
      if (r0.ok && r0.fwd.hops[0]) this._arpSeen.add(r0.fwd.hops[0].ip);
      this.out('', 'line');
      step();
    }
    doTrace(ip) {
      const r = Net.trace(this.dev, ip);
      this.anim({ ok: r.ok, fwd: r });
      this.out('Type escape sequence to abort.');
      this.out(`Tracing the route to ${ip}`);
      this.out('VRF info: (vrf in name/id, vrf out name/id)');
      this.busy = true;
      const hops = r.hops.slice();
      let i = 0;
      const step = () => {
        if (this.closed) return;
        if (i < hops.length) { this.out(`  ${i + 1} ${hops[i].ip || '?'} ${2 + i} msec ${1 + i} msec ${3 + i} msec`); i++; setTimeout(step, 400); }
        else {
          if (!r.ok) { this.out(`  ${i + 1}  *  *  *`); this.out('  ↳ ' + r.reason, 'hint'); }
          this.busy = false; this.showPrompt();
        }
      };
      step();
    }

    remote(kind, user, ip) {
      const r = Net.ping(this.dev, ip, { proto: 'tcp', port: kind === 'ssh' ? 22 : 23 });
      this.anim(r);
      if (!r.ok) { this.out(`% Connection timed out; remote host not responding`, 'err'); this.out('  ↳ ' + r.reason, 'hint'); return; }
      openRemote(this, r.fwd.dev, kind, user);
    }
  }

  /* ---------- show ---------- */
  function showRun(d, startup) {
    const c = startup ? d.startup : d.cfg;
    if (!c) return ['startup-config is not present'];
    const L = ['Building configuration...', '', 'Current configuration : ' + (1200 + JSON.stringify(c).length % 4000) + ' bytes', '!', 'version 15.2', 'no service pad',
      c.pwEncrypt ? 'service password-encryption' : 'no service password-encryption', '!', 'hostname ' + c.hostname, '!'];
    const enc = p => c.pwEncrypt ? '7 ' + [...p].map(ch => ch.charCodeAt(0).toString(16)).join('').toUpperCase().slice(0, 22) : p;
    if (c.enableSecret) L.push('enable secret 5 $1$mERr$' + btoa(c.enableSecret).replace(/=/g, '').slice(0, 22));
    if (c.enablePassword) L.push('enable password ' + enc(c.enablePassword));
    for (const [u, v] of Object.entries(c.users)) L.push(`username ${u} ${v.secret ? 'secret 5 $1$' + btoa(v.pw).slice(0, 18) : 'password ' + enc(v.pw)}`);
    if (c.domain) L.push('ip domain-name ' + c.domain);
    if (c.ipRouting) L.push('ip routing');
    for (const [a, b] of c.excluded) L.push(`ip dhcp excluded-address ${a}${b ? ' ' + b : ''}`);
    for (const [n, p] of Object.entries(c.pools)) { L.push('!', 'ip dhcp pool ' + n); if (p.network) L.push(` network ${p.network} ${p.mask}`); if (p.router) L.push(' default-router ' + p.router); if (p.dns) L.push(' dns-server ' + p.dns); }
    if (c.rsa) L.push('!', 'crypto key generate rsa modulus ' + c.rsa);
    L.push('!');
    if (Object.keys(c.vlans).length > 1 && d.type !== 'router') for (const [v, n] of Object.entries(c.vlans)) if (+v > 1 && +v < 1002) L.push('vlan ' + v, ' name ' + n, '!');
    if (!c.cdp) L.push('no cdp run', '!');
    for (const n of allIfacesC(d, c)) {
      const ic = c.ifaces[n];
      L.push('interface ' + n);
      if (ic.desc) L.push(' description ' + ic.desc);
      if (ic.encap) L.push(' encapsulation dot1Q ' + ic.encap);
      if (ic.nameif) L.push(' nameif ' + ic.nameif);
      if (ic.sec !== null && ic.sec !== undefined) L.push(' security-level ' + ic.sec);
      const sw = ['switch', 'l3switch'].includes(role(d)) && !n.startsWith('Vlan') && !n.startsWith('Loopback');
      if (sw && ic.switchport === false) L.push(' no switchport');
      if (sw && ic.switchport !== false) {
        if (ic.access !== 1) L.push(' switchport access vlan ' + ic.access);
        if (ic.native !== 1) L.push(' switchport trunk native vlan ' + ic.native);
        if (ic.allowed) L.push(' switchport trunk allowed vlan ' + ic.allowed);
        if (ic.mode !== 'dynamic auto') L.push(' switchport mode ' + ic.mode);
        if (ic.voice) L.push(' switchport voice vlan ' + ic.voice);
      }
      if (ic.ip) L.push(` ip address ${ic.ip} ${ic.mask}`);
      else if (!sw || ic.switchport === false) L.push(' no ip address');
      if (ic.helper) L.push(' ip helper-address ' + ic.helper);
      if (ic.aclIn && d.type !== 'firewall') L.push(` ip access-group ${ic.aclIn} in`);
      if (ic.aclOut) L.push(` ip access-group ${ic.aclOut} out`);
      if (ic.nat) L.push(' ip nat ' + ic.nat);
      if (ic.ospfCost) L.push(' ip ospf cost ' + ic.ospfCost);
      if (ic.clock) L.push(' clock rate ' + ic.clock);
      if (ic.shutdown) L.push(' shutdown');
      L.push('!');
    }
    if (c.ospf) {
      L.push('router ospf ' + c.ospf.pid);
      if (c.ospf.rid) L.push(' router-id ' + c.ospf.rid);
      if (c.ospf.passiveDefault) L.push(' passive-interface default');
      for (const p of c.ospf.passive) L.push(' passive-interface ' + p);
      for (const n of c.ospf.networks) L.push(` network ${n.net} ${n.wild} area ${n.area}`);
      if (c.ospf.defaultOriginate) L.push(' default-information originate');
      L.push('!');
    }
    if (c.defaultGw) L.push('ip default-gateway ' + c.defaultGw);
    for (const n of c.nat) L.push(`ip nat inside source list ${n.acl} interface ${n.iface} overload`);
    for (const r of c.routes) L.push(r.nameif ? `route ${r.nameif} ${r.net} ${r.mask} ${r.nh}` : `ip route ${r.net} ${r.mask} ${r.nh || r.iface}`);
    for (const [n, a] of Object.entries(c.acls)) {
      if (d.type === 'firewall' || !/^\d+$/.test(n)) {
        if (d.type === 'firewall') for (const r of a.rules) L.push(`access-list ${n} extended ${r.text}`);
        else { L.push(`ip access-list ${a.type} ${n}`); for (const r of a.rules) L.push(' ' + r.text); }
      } else for (const r of a.rules) L.push(`access-list ${n} ${r.text}`);
    }
    if (d.type === 'firewall') for (const [n, ic] of Object.entries(c.ifaces)) if (ic.aclIn) L.push(`access-group ${ic.aclIn} in interface ${ic.nameif}`);
    if (c.banner) L.push('!', 'banner motd ^C' + c.banner + '^C');
    L.push('!', 'line con 0');
    if (c.con.password) L.push(' password ' + enc(c.con.password));
    if (c.con.login) L.push(c.con.login === 'local' ? ' login local' : ' login');
    L.push('line vty 0 4');
    if (c.vty.password) L.push(' password ' + enc(c.vty.password));
    if (c.vty.login) L.push(c.vty.login === 'local' ? ' login local' : ' login');
    if (c.vty.transport !== 'all') L.push(' transport input ' + c.vty.transport);
    L.push('!', 'end');
    return L;
  }
  function allIfacesC(d, c) {
    const save = d.cfg; d.cfg = c; const r = allIfaces(d); d.cfg = save; return r;
  }

  function showIpIntBrief(d) {
    const L = [pad('Interface', 27) + pad('IP-Address', 16) + 'OK? Method Status                Protocol'];
    for (const n of allIfaces(d)) {
      const ic = d.cfg.ifaces[n];
      const [st, pr] = ifStatus(d, n);
      L.push(pad(n, 27) + pad(ic.ip || 'unassigned', 16) + 'YES ' + pad(ic.ip ? 'manual' : 'unset', 7) + pad(st, 22) + pr);
    }
    return L;
  }
  function showIntStatus(d) {
    const L = [pad('Port', 10) + pad('Name', 19) + pad('Status', 13) + pad('Vlan', 11) + pad('Duplex', 7) + pad('Speed', 7) + 'Type'];
    for (const p of DEVICE_TYPES[d.type].ports) {
      if (p.kind === 'console' || !Net.isSwitchport(d, p.id)) continue;
      const ic = d.cfg.ifaces[p.id]; const l = Net.linkOn(d, p.id);
      const st = ic.shutdown ? 'disabled' : Net.linkUp(l) ? 'connected' : 'notconnect';
      const vl = Net.effMode(d, p.id) === 'trunk' ? 'trunk' : ic.access;
      const type = { rj45: '10/100/1000BaseTX', 'rj45-poe': '10/100BaseTX', 'sfp-mm': '1000BaseSX SFP', 'sfp-sm': '1000BaseLX SFP', sfp: 'SFP-10GBase-CU' }[p.kind];
      L.push(pad(shortIf(p.id), 10) + pad(ic.desc.slice(0, 18), 19) + pad(st, 13) + pad(vl, 11) + pad(st === 'connected' ? 'a-full' : 'auto', 7) + pad(st === 'connected' ? 'a-100' : 'auto', 7) + type);
    }
    return L;
  }
  function showVlan(d) {
    const L = [pad('VLAN', 5) + pad('Name', 33) + pad('Status', 10) + 'Ports', '---- -------------------------------- --------- -------------------------------'];
    for (const [v, name] of Object.entries(d.cfg.vlans).sort((a, b) => a[0] - b[0])) {
      const ports = DEVICE_TYPES[d.type].ports.filter(p => Net.isSwitchport(d, p.id) && Net.effMode(d, p.id) === 'access' && d.cfg.ifaces[p.id].access === +v).map(p => shortIf(p.id));
      const chunks = []; for (let i = 0; i < ports.length; i += 4) chunks.push(ports.slice(i, i + 4).join(', '));
      L.push(pad(v, 5) + pad(name, 33) + pad(+v >= 1002 ? 'act/unsup' : 'active', 10) + (chunks[0] || ''));
      for (const c of chunks.slice(1)) L.push(' '.repeat(48) + c);
    }
    // VLANs asignadas a puertos pero inexistentes
    return L;
  }
  function showTrunk(d) {
    const tr = DEVICE_TYPES[d.type].ports.filter(p => Net.isSwitchport(d, p.id) && Net.effMode(d, p.id) === 'trunk' && Net.linkUp(Net.linkOn(d, p.id)));
    if (!tr.length) return [];
    const L = ['', pad('Port', 12) + pad('Mode', 13) + pad('Encapsulation', 16) + pad('Status', 13) + 'Native vlan'];
    for (const p of tr) { const ic = d.cfg.ifaces[p.id]; L.push(pad(shortIf(p.id), 12) + pad(ic.mode === 'trunk' ? 'on' : ic.mode.replace('dynamic ', ''), 13) + pad('802.1q', 16) + pad('trunking', 13) + ic.native); }
    L.push('', pad('Port', 12) + 'Vlans allowed on trunk');
    for (const p of tr) L.push(pad(shortIf(p.id), 12) + (d.cfg.ifaces[p.id].allowed || '1-4094'));
    L.push('', pad('Port', 12) + 'Vlans allowed and active in management domain');
    for (const p of tr) { const ic = d.cfg.ifaces[p.id]; L.push(pad(shortIf(p.id), 12) + Object.keys(d.cfg.vlans).filter(v => +v < 1002 && (!ic.allowed || Net.parseVlanList(ic.allowed).has(+v))).join(',')); }
    return L;
  }
  function showRoute(d) {
    const rs = Net.routes(d);
    const L = ['Codes: L - local, C - connected, S - static, R - RIP, M - mobile, B - BGP', '       D - EIGRP, EX - EIGRP external, O - OSPF, IA - OSPF inter area', '       E1 - OSPF external type 1, E2 - OSPF external type 2, * - candidate default', ''];
    const def = rs.find(r => r.net === '0.0.0.0' && r.mask === '0.0.0.0');
    L.push(def ? `Gateway of last resort is ${def.nh || '0.0.0.0'} to network 0.0.0.0` : 'Gateway of last resort is not set', '');
    const sorted = rs.slice().sort((a, b) => IP.ip2n(a.net) - IP.ip2n(b.net) || IP.maskLen(a.mask) - IP.maskLen(b.mask));
    for (const r of sorted) {
      const pre = `${r.net}/${IP.maskLen(r.mask)}`;
      if (r.type === 'C' || r.type === 'L') L.push(`${pad(r.type, 7)} ${pre} is directly connected, ${r.iface}`);
      else L.push(`${pad(r.type, 7)} ${pre} [${r.ad}/${r.metric}] ${r.nh ? 'via ' + r.nh : 'is directly connected'}${r.type.startsWith('O') ? ', 00:0' + (1 + (r.metric % 9)) + ':12' : ''}, ${r.iface}`);
    }
    return L;
  }
  function showMac(d) {
    const L = ['          Mac Address Table', '-------------------------------------------', '', 'Vlan    Mac Address       Type        Ports', '----    -----------       --------    -----'];
    for (const [m, e] of Object.entries(d.macTable)) {
      if (!Net.linkUp(Net.linkOn(d, e.port))) continue;
      L.push(pad('  ' + e.vlan, 8) + pad(m, 18) + pad('DYNAMIC', 12) + shortIf(e.port));
    }
    L.push(`Total Mac Addresses for this criterion: ${L.length - 5}`);
    return L;
  }
  function showArp(d) {
    const L = ['Protocol  Address          Age (min)  Hardware Addr   Type   Interface'];
    for (const i of Net.l3ifs(d).filter(i => i.up)) L.push(pad('Internet', 10) + pad(i.ip, 17) + pad('-', 11) + pad(i.mac, 16) + pad('ARPA', 7) + i.name);
    for (const [ip, e] of Object.entries(d.arp)) L.push(pad('Internet', 10) + pad(ip, 17) + pad(Math.floor((Date.now() - e.t) / 60000), 11) + pad(e.mac, 16) + pad('ARPA', 7) + e.iface);
    return L;
  }
  function showCdp(d) {
    const L = ['Capability Codes: R - Router, T - Trans Bridge, B - Source Route Bridge', '                  S - Switch, H - Host, I - IGMP, r - Repeater, P - Phone', '',
      pad('Device ID', 17) + pad('Local Intrfce', 15) + pad('Holdtme', 9) + pad('Capability', 12) + pad('Platform', 12) + 'Port ID'];
    if (!d.cfg.cdp) return ['% CDP is not enabled'];
    for (const l of Net.links.values()) {
      if (l.a.dev !== d && l.b.dev !== d) continue;
      if (!Net.linkUp(l)) continue;
      const me = Net.endOf(l, d), o = Net.otherEnd(l, d);
      const t = DEVICE_TYPES[o.dev.type];
      if (!(t.ios || ['phone', 'ap'].includes(o.dev.type))) continue;
      const cap = { switch: 'S I', l3switch: 'R S I', router: 'R B S I', firewall: 'R', phone: 'H P', ap: 'T I' }[t.role];
      const name = o.dev.cfg ? o.dev.cfg.hostname : 'SEP' + o.dev.macs._base.replace(/\./g, '').toUpperCase();
      L.push(pad(name, 17) + pad(shortIf(me.port), 15) + pad(120 + (l.id.length * 7) % 50, 9) + pad(cap, 12) + pad((t.model || t.label).split(' ')[0].slice(0, 11), 12) + shortIf(o.port));
    }
    return L;
  }
  function showVersion(d) {
    const t = DEVICE_TYPES[d.type];
    const up = Math.max(0, Math.floor((Net.now() - d.poweredAt) / 1000));
    return [`Cisco IOS Software, ${t.model} Software, Version 15.2(7)E8, RELEASE SOFTWARE (fc3)`, 'Copyright (c) 1986-2023 by Cisco Systems, Inc.', '',
      `ROM: Bootstrap program is ${t.model} boot loader`, '', `${d.cfg.hostname} uptime is ${Math.floor(up / 60)} minutes, ${up % 60} seconds`, 'System returned to ROM by power-on', '',
      `cisco ${t.model} processor (revision F0) with 524288K bytes of memory.`, `Processor board ID FOC${d.id.toUpperCase()}X1Z`, `${physPorts(d).length} interfaces`, '64K bytes of flash-simulated non-volatile configuration memory.',
      `Base ethernet MAC Address       : ${d.macs._base}`, '', 'Configuration register is 0x2102'];
  }
  function showAcl(d) {
    const L = [];
    for (const [n, a] of Object.entries(d.cfg.acls)) {
      L.push(`${a.type === 'extended' ? 'Extended' : 'Standard'} IP access list ${n}`);
      a.rules.forEach((r, i) => L.push(`    ${(i + 1) * 10} ${r.text}${r.hits ? ` (${r.hits} match${r.hits > 1 ? 'es' : ''})` : ''}`));
    }
    return L;
  }
  function showInterface(d, n) {
    const ic = d.cfg.ifaces[n]; const [st, pr] = ifStatus(d, n);
    const l = Net.linkOn(d, n);
    const L = [`${n} is ${st}, line protocol is ${pr}`, `  Hardware is ${n.startsWith('Serial') ? 'SmartSerial' : n.startsWith('Vlan') ? 'EtherSVI' : 'Gigabit Ethernet'}, address is ${d.macs[n.split('.')[0]] || d.macs._base}`];
    if (ic.desc) L.push('  Description: ' + ic.desc);
    if (ic.ip) L.push(`  Internet address is ${ic.ip}/${IP.maskLen(ic.mask)}`);
    L.push(`  MTU 1500 bytes, BW ${n.startsWith('Serial') ? '1544' : n.startsWith('Fast') ? '100000' : n.startsWith('Ten') ? '10000000' : '1000000'} Kbit/sec, DLY 10 usec,`);
    if (n.startsWith('Serial')) { L.push('  Encapsulation HDLC, loopback not set'); if (l) L.push(`  ${(l.dce === 'b' ? l.b : l.a).dev === d ? 'DCE' : 'DTE'} V.35 cable${ic.clock ? ', clock rate ' + ic.clock : ''}`); }
    else L.push(`  Encapsulation ARPA, ${ic.encap ? '802.1Q Virtual LAN, Vlan ID ' + ic.encap : 'loopback not set'}`);
    if (l) L.push(`  Cable: ${NF.CABLES[l.cable] ? NF.CABLES[l.cable].label : l.cable}${!Net.linkUp(l) ? '  (' + l.reason + ')' : ''}`);
    L.push('     5 minute input rate 0 bits/sec, 0 packets/sec', '     0 input errors, 0 CRC, 0 frame, 0 overrun, 0 ignored');
    return L;
  }

  /* ---------- registro de comandos ---------- */
  const ALL_EXEC = 'user,priv';
  const NETROLES = null;
  const SW = ['switch', 'l3switch'];
  const RT = ['router', 'l3switch', 'firewall'];

  def('user', 'enable', 'Entrar en modo privilegiado', function () {
    const c = this.dev.cfg;
    const pw = c.enableSecret || c.enablePassword;
    if (pw) this.askPass(pw, () => { this.mode = 'priv'; this.showPrompt(); });
    else if (this.via !== 'console' && !this.asa) { this.out('% No password set', 'err'); }
    else this.mode = 'priv';
  });
  def('priv', 'enable', 'Ya estás en modo privilegiado', function () {});
  def('priv', 'disable', 'Volver al modo usuario', function () { this.mode = 'user'; });
  def(ALL_EXEC, '(exit|logout|quit)', 'Salir de la sesión', function () {
    if (this.via !== 'console') { this.out('[Conexión cerrada]', 'dim'); return this.exit(); }
    this.mode = 'user'; this.started = false;
    this.out(''); this.out(`${this.dev.cfg.hostname} con0 is now available`); this.out(''); this.out('Press RETURN to get started.');
    this.busy = false; this.pendingReturn = true;
  });
  def('priv', 'configure [terminal]', 'Entrar en modo de configuración', function () {
    this.out('Enter configuration commands, one per line.  End with CNTL/Z.'); this.mode = 'config'; this.ctx = {};
  });
  def(ALL_EXEC, 'ping <ip>', 'Enviar eco ICMP', function ([ip]) { this.doPing(ip); });
  def(ALL_EXEC, 'traceroute <ip>', 'Trazar la ruta', function ([ip]) { this.doTrace(ip); });
  def(ALL_EXEC, 'ssh -l <word> <ip>', 'Abrir sesión SSH', function ([u, ip]) { this.remote('ssh', u, ip); });
  def(ALL_EXEC, 'telnet <ip>', 'Abrir sesión Telnet', function ([ip]) { this.remote('telnet', null, ip); });
  def('priv', '(write [memory]|copy running-config startup-config)', 'Guardar la configuración', function (a, line) {
    if (/^copy/i.test(line)) this.out('Destination filename [startup-config]? ');
    this.out('Building configuration...');
    this.dev.startup = structuredClone(this.dev.cfg); this.dev.unsaved = false; Net.emit('saved', this.dev);
    this.out('[OK]', 'ok');
  });
  def('priv', '(erase startup-config|write erase)', 'Borrar la configuración guardada', function () {
    this.ask('Erasing the nvram filesystem will remove all configuration files! Continue? [confirm]', a => {
      if (a === '' || /^y/i.test(a)) { this.dev.startup = null; this.out('[OK]'); this.out('Erase of nvram: complete', 'ok'); Net.emit('saved', this.dev); }
      this.showPrompt();
    });
  });
  def('priv', 'reload', 'Reiniciar el equipo', function () {
    const go = () => {
      this.ask('Proceed with reload? [confirm]', a => {
        if (a && !/^y/i.test(a)) return this.showPrompt();
        this.out('%SYS-5-RELOAD: Reload requested by console.', 'sys');
        const d = this.dev; d.on = false; Net.tick(); d.on = true; Net.tick();
        this.mode = 'user'; this.started = false; this.streamBoot();
      });
    };
    if (this.dev.unsaved) this.ask('System configuration has been modified. Save? [yes/no]: ', a => {
      if (/^y/i.test(a)) { this.dev.startup = structuredClone(this.dev.cfg); this.dev.unsaved = false; this.out('Building configuration...'); this.out('[OK]', 'ok'); }
      go();
    });
    else go();
  });
  def('priv', 'clear mac address-table [dynamic]', 'Vaciar tabla MAC', function () { this.dev.macTable = {}; }, { roles: SW });
  def('priv', 'clear arp-cache', 'Vaciar tabla ARP', function () { this.dev.arp = {}; });
  def('priv', 'clear ip nat translation *', 'Borrar traducciones NAT', function () { this.dev.natTable = {}; }, { roles: ['router'] });
  def('priv', 'clock set <rest>', 'Fijar el reloj', function () {});

  const show = (p, h, fn, o) => def(ALL_EXEC, 'show ' + p, h, function (a) { const r = fn.call(this, this.dev, a); for (const l of r) this.out(l); }, o);
  show('running-config', 'Ver configuración actual', d => showRun(d, false));
  show('startup-config', 'Ver configuración guardada', d => showRun(d, true));
  show('ip interface brief', 'Resumen de interfaces', showIpIntBrief);
  show('interface ip brief', 'Resumen de interfaces', showIpIntBrief, { roles: ['firewall'] });
  show('interfaces status', 'Estado de los puertos', showIntStatus, { roles: SW });
  show('interfaces trunk', 'Puertos troncales', showTrunk, { roles: SW });
  show('interfaces <if>', 'Detalle de una interfaz', function (d, [n]) { const f = findIf(d, n); return f ? showInterface(d, f) : ['% Invalid interface']; });
  show('interfaces', 'Detalle de interfaces', d => allIfaces(d).flatMap(n => showInterface(d, n).concat([''])));
  show('vlan [brief]', 'VLANs', showVlan, { roles: SW });
  show('ip route', 'Tabla de rutas', showRoute);
  show('route', 'Tabla de rutas', showRoute, { roles: ['firewall'] });
  show('mac address-table', 'Tabla de MAC', showMac, { roles: SW });
  show('(arp|ip arp)', 'Tabla ARP', showArp);
  show('cdp neighbors [detail]', 'Equipos vecinos (CDP)', showCdp);
  show('version', 'Versión y hardware', showVersion);
  show('(access-lists|ip access-lists)', 'Listas de acceso', showAcl);
  show('history', 'Historial de comandos', function () { return this.history.map(h => '  ' + h); });
  show('clock', 'Reloj', () => ['*' + new Date().toTimeString().slice(0, 8) + '.123 UTC ' + new Date().toDateString()]);
  show('ip dhcp binding', 'Concesiones DHCP', d => ['IP address       Client-ID/              Lease expiration        Type', '                 Hardware address', ...Object.entries(d.leases).map(([ip, l]) => pad(ip, 17) + pad('01' + l.mac.replace(/\./g, ''), 24) + pad('Dec 31 2026 11:59 PM', 24) + 'Automatic')], { roles: RT });
  show('ip dhcp pool', 'Pools DHCP', d => Object.entries(d.cfg.pools).flatMap(([n, p]) => [`Pool ${n} :`, ` Network ${p.network || '-'} ${p.mask || ''}`, ` Default router ${p.router || '-'}`, ` DNS ${p.dns || '-'}`, ` Leased addresses: ${Object.keys(d.leases).filter(ip => p.network && IP.inSubnet(ip, p.network, p.mask)).length}`]), { roles: RT });
  show('ip nat translations', 'Traducciones NAT', d => ['Pro Inside global      Inside local       Outside local      Outside global', ...Object.values(d.natTable).slice(-20).map((t, i) => pad(t.proto, 4) + pad(t.outside + ':' + (1024 + i), 19) + pad(t.inside + ':' + (1 + i), 19) + pad(t.dst, 19) + t.dst)], { roles: ['router'] });
  show('ip ospf neighbor', 'Vecinos OSPF', d => ['Neighbor ID     Pri   State           Dead Time   Address         Interface', ...(d.cfg.ospf ? Net.ospfNeighbors(d).map(n => pad(n.rid, 16) + pad('1', 6) + pad('FULL/  -', 16) + pad('00:00:3' + (n.cost % 9), 12) + pad(n.ip, 16) + n.myIf) : [])], { roles: RT });
  show('ip protocols', 'Protocolos de enrutamiento', d => d.cfg.ospf ? [`Routing Protocol is "ospf ${d.cfg.ospf.pid}"`, `  Router ID ${Net.routerId(d)}`, '  Routing for Networks:', ...d.cfg.ospf.networks.map(n => `    ${n.net} ${n.wild} area ${n.area}`), '  Distance: (default is 110)'] : [], { roles: RT });
  show('nameif', 'Nombres de interfaz (ASA)', d => ['Interface                Name                     Security', ...Object.entries(d.cfg.ifaces).filter(([, i]) => i.nameif).map(([n, i]) => pad(n, 25) + pad(i.nameif, 25) + i.sec)], { roles: ['firewall'] });
  show('ip ssh', 'Estado SSH', d => [d.cfg.rsa ? 'SSH Enabled - version 2.0' : '%SSH has not been enabled', 'Authentication timeout: 120 secs; Authentication retries: 3']);
  show('users', 'Sesiones activas', () => ['    Line       User       Host(s)              Idle       Location', '*  0 con 0                idle                 00:00:00']);

  /* ---- configuración global ---- */
  const C = 'config';
  def(C, '(exit|end)', 'Salir del modo configuración', function () { this.mode = 'priv'; this.ctx = {}; this.out(`%SYS-5-CONFIG_I: Configured from console by console`, 'sys'); });
  def('if,subif,range,vlan,router,dhcp,line,acl', 'exit', 'Volver al modo anterior', function () { this.mode = 'config'; this.ctx = {}; });
  def('if,subif,range,vlan,router,dhcp,line,acl', 'end', 'Volver al modo privilegiado', function () { this.mode = 'priv'; this.ctx = {}; this.out(`%SYS-5-CONFIG_I: Configured from console by console`, 'sys'); });
  def(C, 'hostname <word>', 'Nombre del equipo', function ([n]) { this.dev.cfg.hostname = n; changed(this); });
  def(C, 'enable secret <word>', 'Contraseña de enable (cifrada)', function ([p]) { this.dev.cfg.enableSecret = p; changed(this); });
  def(C, 'enable password <word>', 'Contraseña de enable (texto plano)', function ([p]) { this.dev.cfg.enablePassword = p; changed(this); });
  def(C, 'no enable (secret|password)', 'Quitar contraseña', function (a, l) { if (/secret/.test(l)) this.dev.cfg.enableSecret = null; else this.dev.cfg.enablePassword = null; changed(this); });
  def(C, 'service password-encryption', 'Cifrar contraseñas en la config', function () { this.dev.cfg.pwEncrypt = true; changed(this); });
  def(C, 'no service password-encryption', 'No cifrar', function () { this.dev.cfg.pwEncrypt = false; changed(this); });
  def(C, 'banner motd <rest>', 'Mensaje del día', function ([t]) {
    const ch = t[0]; const end = t.indexOf(ch, 1);
    this.dev.cfg.banner = end > 0 ? t.slice(1, end) : t.slice(1); changed(this);
  });
  def(C, 'no banner motd', 'Quitar banner', function () { this.dev.cfg.banner = ''; changed(this); });
  def(C, '(ip domain-name|ip domain name|domain-name) <word>', 'Dominio (necesario para SSH)', function ([n]) { this.dev.cfg.domain = n; changed(this); });
  def(C, 'crypto key generate rsa [general-keys] [modulus <n>]', 'Generar claves RSA (SSH)', function (a) {
    const c = this.dev.cfg;
    if (c.hostname === 'Switch' || c.hostname === 'Router') { this.out('% Please define a hostname other than ' + c.hostname + '.', 'err'); return; }
    if (!c.domain && !this.asa) { this.out('% Please define a domain-name first.', 'err'); return; }
    const gen = bits => {
      bits = +bits || 512;
      this.out(`The name for the keys will be: ${c.hostname}.${c.domain}`);
      if (bits < 768) this.out('% SSH v2 requiere al menos 768 bits: usa 1024 o 2048.', 'hint');
      this.out(`% Generating ${bits} bit RSA keys, keys will be non-exportable...[OK]`, 'ok');
      this.out(`%SSH-5-ENABLED: SSH 1.99 has been enabled`, 'sys');
      c.rsa = bits; changed(this);
    };
    if (a[0]) gen(a[0]);
    else this.ask('How many bits in the modulus [512]: ', x => { gen(x); this.showPrompt(); });
  });
  def(C, 'username <word> (secret|password) <word>', 'Crear usuario local', function ([u, p], line) { this.dev.cfg.users[u] = { pw: p, secret: / secret /i.test(line) }; changed(this); });
  def(C, 'username <word> privilege <n> (secret|password) <word>', 'Crear usuario con privilegio', function ([u, , p], line) { this.dev.cfg.users[u] = { pw: p, secret: / secret /i.test(line) }; changed(this); });
  def(C, 'interface <if>', 'Configurar una interfaz', function ([n]) {
    const d = this.dev; let full = expandIf(n);
    let name = findIf(d, n);
    if (!name) {
      // crear subinterfaz, loopback o SVI
      const m = full.match(/^(.+)\.(\d+)$/);
      if (m && findIf(d, m[1]) && ['router', 'firewall', 'l3switch'].includes(this.role)) {
        name = findIf(d, m[1]) + '.' + m[2]; d.cfg.ifaces[name] = Object.assign(Net.factoryIface('router'), { shutdown: false, switchport: false });
      } else if (/^Vlan\d+$/.test(full) && SW.includes(this.role)) {
        name = full; d.cfg.ifaces[name] = Object.assign(Net.factoryIface('router'), { shutdown: false, switchport: false });
        this.out(`%LINK-5-CHANGED: Interface ${name}, changed state to ${Net.sviUp(d, +name.slice(4)) ? 'up' : 'down'}`, 'sys');
      } else if (/^Loopback\d+$/.test(full) && this.role !== 'switch') {
        name = full; d.cfg.ifaces[name] = Object.assign(Net.factoryIface('router'), { shutdown: false, switchport: false });
        this.out(`%LINEPROTO-5-UPDOWN: Line protocol on Interface ${name}, changed state to up`, 'sys');
      } else { this.out('% Invalid interface type and number', 'err'); return; }
      changed(this);
    }
    this.ctx = { ifaces: [name] }; this.mode = name.includes('.') ? 'subif' : 'if';
  });
  def(C, 'no interface <if>', 'Borrar interfaz lógica', function ([n]) { const f = findIf(this.dev, n); if (f && (f.includes('.') || f.startsWith('Loopback') || f.startsWith('Vlan'))) { delete this.dev.cfg.ifaces[f]; changed(this); } else this.out('% Invalid interface', 'err'); });
  def(C, 'interface range <rest>', 'Configurar varias interfaces', function ([r]) {
    const names = [];
    for (const part of r.split(',')) {
      const m = part.trim().match(/^([a-zA-Z]+\s*[\d/]*\/)(\d+)\s*(?:-\s*(\d+))?$/);
      if (!m) { this.out('% Invalid input', 'err'); return; }
      for (let i = +m[2]; i <= +(m[3] || m[2]); i++) { const f = findIf(this.dev, m[1].replace(/\s/g, '') + i); if (!f) { this.out('% Invalid interface ' + m[1] + i, 'err'); return; } names.push(f); }
    }
    this.ctx = { ifaces: names }; this.mode = 'range';
  });
  def(C, 'vlan <n>', 'Crear/editar VLAN', function ([v]) {
    v = +v; if (v < 1 || v > 4094) return this.out('% Invalid VLAN', 'err');
    if (this.dev.cfg.vlans[v] === undefined) this.dev.cfg.vlans[v] = 'VLAN' + String(v).padStart(4, '0');
    this.ctx = { vlan: v }; this.mode = 'vlan'; changed(this);
  }, { roles: SW });
  def(C, 'no vlan <n>', 'Borrar VLAN', function ([v]) { if (+v === 1) return this.out('%Default VLAN 1 may not be deleted.', 'err'); delete this.dev.cfg.vlans[+v]; changed(this); }, { roles: SW });
  def('vlan', 'name <word>', 'Nombre de la VLAN', function ([n]) { this.dev.cfg.vlans[this.ctx.vlan] = n; changed(this); });
  def(C, 'ip route <ip> <ip> (<ip>|<if>) [<n>]', 'Ruta estática', function ([net, mask, nh, ad]) {
    if (!IP.isMask(mask)) return this.out('% Inconsistent address and mask', 'err');
    const n = IP.n2ip(IP.netOf(net, mask));
    if (n !== net) return this.out('%Inconsistent address and mask', 'err');
    const r = { net, mask, ad: ad ? +ad : 1 };
    if (IP.ip2n(nh) !== null) r.nh = nh; else { const f = findIf(this.dev, nh); if (!f) return this.out('% Invalid interface', 'err'); r.iface = f; }
    this.dev.cfg.routes = this.dev.cfg.routes.filter(x => !(x.net === net && x.mask === mask && (x.nh || x.iface) === (r.nh || r.iface)));
    this.dev.cfg.routes.push(r); changed(this);
    if (r.iface && !r.iface.startsWith('Serial')) this.out('%Default route without gateway, if not a point-to-point interface, may impact performance', 'sys');
  }, { roles: ['router', 'l3switch'] });
  def(C, 'no ip route <ip> <ip> [(<ip>|<if>)]', 'Borrar ruta', function ([net, mask]) { this.dev.cfg.routes = this.dev.cfg.routes.filter(x => !(x.net === net && x.mask === mask)); changed(this); }, { roles: ['router', 'l3switch'] });
  def(C, 'route <word> <ip> <ip> <ip> [<n>]', 'Ruta estática (ASA)', function ([nameif, net, mask, nh]) {
    const ifn = Object.entries(this.dev.cfg.ifaces).find(([, i]) => i.nameif === nameif);
    if (!ifn) return this.out(`ERROR: interface ${nameif} not found`, 'err');
    this.dev.cfg.routes.push({ net, mask, nh, nameif, ad: 1 }); changed(this);
  }, { roles: ['firewall'] });
  def(C, 'ip default-gateway <ip>', 'Puerta de enlace del switch', function ([g]) { this.dev.cfg.defaultGw = g; changed(this); }, { roles: SW });
  def(C, 'ip routing', 'Activar enrutamiento', function () { this.dev.cfg.ipRouting = true; changed(this); }, { roles: ['l3switch'] });
  def(C, 'no ip routing', 'Desactivar enrutamiento', function () { this.dev.cfg.ipRouting = false; changed(this); }, { roles: ['l3switch'] });
  def(C, '(cdp run|no cdp run)', 'CDP global', function (a, l) { this.dev.cfg.cdp = !/^no/.test(l); changed(this); });
  def(C, 'router ospf <n>', 'Configurar OSPF', function ([pid]) {
    const c = this.dev.cfg;
    if (!c.ospf) c.ospf = { pid: +pid, networks: [], passive: [], rid: null, passiveDefault: false, defaultOriginate: false };
    this.mode = 'router'; changed(this);
  }, { roles: ['router', 'l3switch'] });
  def(C, 'no router ospf <n>', 'Borrar OSPF', function () { this.dev.cfg.ospf = null; changed(this); }, { roles: ['router', 'l3switch'] });
  def('router', 'network <ip> <ip> area <n>', 'Anunciar redes en OSPF', function ([net, wild, area]) { const o = this.dev.cfg.ospf; o.networks = o.networks.filter(n => !(n.net === net && n.wild === wild)); o.networks.push({ net, wild, area: +area }); changed(this); });
  def('router', 'no network <ip> <ip> area <n>', 'Quitar red', function ([net, wild]) { const o = this.dev.cfg.ospf; o.networks = o.networks.filter(n => !(n.net === net && n.wild === wild)); changed(this); });
  def('router', 'router-id <ip>', 'ID del router', function ([ip]) { this.dev.cfg.ospf.rid = ip; changed(this); this.out('% OSPF: Reload or use "clear ip ospf process" command, for this to take effect', 'sys'); });
  def('router', 'passive-interface <if>', 'Interfaz pasiva', function ([n]) { const f = findIf(this.dev, n); if (!f) return this.out('% Invalid interface', 'err'); this.dev.cfg.ospf.passive.push(f); changed(this); });
  def('router', 'passive-interface default', 'Todas pasivas', function () { this.dev.cfg.ospf.passiveDefault = true; changed(this); });
  def('router', 'no passive-interface <if>', 'Quitar pasiva', function ([n]) { const f = findIf(this.dev, n); const o = this.dev.cfg.ospf; o.passive = o.passive.filter(x => x !== f); changed(this); });
  def('router', 'default-information originate', 'Anunciar la ruta por defecto', function () { this.dev.cfg.ospf.defaultOriginate = true; changed(this); });
  def(C, 'ip dhcp pool <word>', 'Crear pool DHCP', function ([n]) { this.dev.cfg.pools[n] = this.dev.cfg.pools[n] || { network: null, mask: null, router: null, dns: null }; this.ctx = { pool: n }; this.mode = 'dhcp'; changed(this); }, { roles: ['router', 'l3switch'] });
  def(C, 'no ip dhcp pool <word>', 'Borrar pool', function ([n]) { delete this.dev.cfg.pools[n]; changed(this); }, { roles: ['router', 'l3switch'] });
  def(C, 'ip dhcp excluded-address <ip> [<ip>]', 'Excluir direcciones', function ([a, b]) { this.dev.cfg.excluded.push([a, b || null]); changed(this); }, { roles: ['router', 'l3switch'] });
  def('dhcp', 'network <ip> <ip>', 'Red del pool', function ([n, m]) { if (!IP.isMask(m)) return this.out('% Invalid mask', 'err'); Object.assign(this.dev.cfg.pools[this.ctx.pool], { network: IP.n2ip(IP.netOf(n, m)), mask: m }); changed(this); });
  def('dhcp', 'default-router <ip>', 'Puerta de enlace de los clientes', function ([g]) { this.dev.cfg.pools[this.ctx.pool].router = g; changed(this); });
  def('dhcp', 'dns-server <ip>', 'DNS de los clientes', function ([g]) { this.dev.cfg.pools[this.ctx.pool].dns = g; changed(this); });
  def('dhcp', '(domain-name <word>|lease <rest>)', 'Opciones', function () { changed(this); });
  def(C, 'access-list <n> (permit|deny) <rest>', 'ACL numerada', function ([n, rest], line) {
    const action = / permit /i.test(line) ? 'permit' : 'deny';
    const num = +n; const type = num >= 100 && num <= 199 || num >= 2000 ? 'extended' : 'standard';
    try { const r = parseAce(type, action, rest); const c = this.dev.cfg; c.acls[n] = c.acls[n] || { type, rules: [] }; c.acls[n].rules.push(r); changed(this); }
    catch (e) { this.out("% Invalid input detected at '^' marker.", 'err'); }
  }, { roles: ['router', 'l3switch'] });
  def(C, 'access-list <n> remark <rest>', 'Comentario', function () {}, { roles: ['router', 'l3switch'] });
  def(C, 'access-list <word> extended (permit|deny) <rest>', 'ACL extendida (ASA)', function ([n, rest], line) {
    const action = / permit /i.test(line) ? 'permit' : 'deny';
    try { const r = parseAce('extended', action, rest); const c = this.dev.cfg; c.acls[n] = c.acls[n] || { type: 'extended', rules: [] }; c.acls[n].rules.push(r); changed(this); }
    catch (e) { this.out('ERROR: % Invalid input', 'err'); }
  }, { roles: ['firewall'] });
  def(C, 'no access-list <word>', 'Borrar ACL', function ([n]) { delete this.dev.cfg.acls[n]; changed(this); });
  def(C, 'ip access-list (standard|extended) <word>', 'ACL con nombre', function ([n], line) {
    const type = / extended /i.test(line) ? 'extended' : 'standard';
    const c = this.dev.cfg; c.acls[n] = c.acls[n] || { type, rules: [] };
    this.ctx = { acl: n, aclType: type }; this.mode = 'acl'; changed(this);
  }, { roles: ['router', 'l3switch'] });
  def('acl', '(permit|deny) <rest>', 'Regla', function ([rest], line) {
    const action = /^p/i.test(line) ? 'permit' : 'deny';
    try { this.dev.cfg.acls[this.ctx.acl].rules.push(parseAce(this.ctx.aclType, action, rest)); changed(this); } catch (e) { this.out("% Invalid input detected at '^' marker.", 'err'); }
  });
  def('acl', 'remark <rest>', 'Comentario', function () {});
  def(C, 'access-group <word> in interface <word>', 'Aplicar ACL (ASA)', function ([acl, nameif]) {
    const e = Object.entries(this.dev.cfg.ifaces).find(([, i]) => i.nameif === nameif);
    if (!e) return this.out(`ERROR: interface ${nameif} not found`, 'err');
    e[1].aclIn = acl; changed(this);
  }, { roles: ['firewall'] });
  def(C, 'ip nat inside source list <word> interface <if> overload', 'NAT con sobrecarga (PAT)', function ([acl, n]) {
    const f = findIf(this.dev, n); if (!f) return this.out('% Invalid interface', 'err');
    this.dev.cfg.nat = this.dev.cfg.nat.filter(x => x.acl !== acl); this.dev.cfg.nat.push({ acl, iface: f, overload: true }); changed(this);
  }, { roles: ['router'] });
  def(C, 'no ip nat inside source list <word> interface <if> overload', 'Quitar NAT', function ([acl]) { this.dev.cfg.nat = this.dev.cfg.nat.filter(x => x.acl !== acl); changed(this); }, { roles: ['router'] });
  def(C, 'line (console|con) <n>', 'Línea de consola', function () { this.ctx = { line: 'con' }; this.mode = 'line'; });
  def(C, 'line vty <n> [<n>]', 'Líneas remotas', function () { this.ctx = { line: 'vty' }; this.mode = 'line'; });
  def('line', 'password <word>', 'Contraseña de la línea', function ([p]) { this.dev.cfg[this.ctx.line].password = p; changed(this); });
  def('line', 'login', 'Pedir contraseña', function () { const l = this.dev.cfg[this.ctx.line]; l.login = true; if (!l.password) this.out('% Login disabled on line, until \'password\' is set', 'sys'); changed(this); });
  def('line', 'login local', 'Usar usuarios locales', function () { this.dev.cfg[this.ctx.line].login = 'local'; changed(this); });
  def('line', 'no login', 'No pedir contraseña', function () { this.dev.cfg[this.ctx.line].login = false; changed(this); });
  def('line', 'transport input (ssh|telnet|all|none)', 'Protocolos de acceso', function (a, line) { this.dev.cfg.vty.transport = line.trim().split(/\s+/).pop().toLowerCase(); changed(this); });
  def('line', 'transport input telnet ssh', 'Telnet y SSH', function () { this.dev.cfg.vty.transport = 'all'; changed(this); });
  def('line', '(exec-timeout <rest>|logging synchronous|history size <n>)', 'Opciones de línea', function () { changed(this); });
  def(C, 'spanning-tree mode (pvst|rapid-pvst|mst)', 'Modo STP', function () { changed(this); }, { roles: SW });
  def(C, 'no ip domain-lookup', 'No resolver comandos mal escritos', function () { changed(this); });
  def(C, 'ip ssh version <n>', 'Versión de SSH', function () { changed(this); });

  /* ---- interfaz ---- */
  const IFM = 'if,subif,range';
  const linkMsgs = (s, names) => {
    Net.tick();
    for (const n of names) {
      const up = Net.ifUp(s.dev, n);
      s.out(`%LINK-5-CHANGED: Interface ${n}, changed state to ${up ? 'up' : 'down'}`, 'sys');
      if (up) s.out(`%LINEPROTO-5-UPDOWN: Line protocol on Interface ${n}, changed state to up`, 'sys');
      else if (!n.startsWith('Vlan')) {
        const l = Net.linkOn(s.dev, n.split('.')[0]);
        s.out(l ? `  ↳ El enlace sigue caído: ${l.reason}` : '  ↳ La interfaz está habilitada pero no tiene ningún cable conectado.', 'hint');
      }
    }
  };
  def(IFM, 'description <rest>', 'Descripción', function ([t]) { this.eachIf(ic => { ic.desc = t; }); });
  def(IFM, 'shutdown', 'Apagar la interfaz', function () { this.eachIf((ic, n) => { ic.shutdown = true; this.out(`%LINK-5-CHANGED: Interface ${n}, changed state to administratively down`, 'sys'); }); Net.tick(); });
  def(IFM, 'no shutdown', 'Encender la interfaz', function () { this.eachIf(ic => { ic.shutdown = false; }); linkMsgs(this, this.ctx.ifaces); });
  def('if,subif', 'ip address <ip> <ip>', 'Dirección IP', function ([ip, mask]) {
    const n = this.ctx.ifaces[0]; const ic = this.dev.cfg.ifaces[n];
    if (!IP.isMask(mask)) return this.out('% Bad mask ' + mask + ' for address ' + ip, 'err');
    if (SW.includes(this.role) && ic.switchport !== false && !n.startsWith('Vlan') && !n.startsWith('Loopback')) {
      this.out('% IP addresses may not be configured on L2 links.', 'err');
      if (this.role === 'switch') this.out('  ↳ En un switch de capa 2 la IP de gestión va en una interfaz VLAN (interface vlan 1).', 'hint');
      else this.out('  ↳ Usa "no switchport" para convertirlo en puerto enrutado, o configura la IP en una SVI (interface vlan X).', 'hint');
      return;
    }
    if (IP.n2ip(IP.netOf(ip, mask)) === ip && IP.maskLen(mask) < 31) return this.out('Bad mask /' + IP.maskLen(mask) + ' for address ' + ip, 'err');
    for (const [on, oc] of Object.entries(this.dev.cfg.ifaces)) if (on !== n && oc.ip && oc.mask && IP.inSubnet(ip, oc.ip, oc.mask) && this.role !== 'switch') { this.out(`% ${IP.n2ip(IP.netOf(ip, mask))} overlaps with ${on}`, 'err'); return; }
    ic.ip = ip; ic.mask = mask; changed(this);
  });
  def('if,subif', 'ip address dhcp', 'Obtener IP por DHCP', function () { this.out('% DHCP cliente no soportado en el simulador: configura una IP estática.', 'hint'); });
  def('if,subif', 'no ip address', 'Quitar IP', function () { const ic = this.dev.cfg.ifaces[this.ctx.ifaces[0]]; ic.ip = null; ic.mask = null; changed(this); });
  def('if,range', 'switchport mode (access|trunk|dynamic auto|dynamic desirable)', 'Modo del puerto', function (a, line) {
    const m = line.trim().split(/\s+/).slice(2).join(' ').toLowerCase();
    const mode = 'access'.startsWith(m) ? 'access' : 'trunk'.startsWith(m) ? 'trunk' : /desirable/.test(m) ? 'dynamic desirable' : 'dynamic auto';
    let bad = false;
    this.eachIf(ic => { if (ic.switchport === false) bad = true; else ic.mode = mode; });
    if (bad) this.out('% Command rejected: puerto enrutado (no switchport).', 'err');
    Net.tick();
  }, { roles: SW });
  def('if,range', 'switchport access vlan <n>', 'VLAN de acceso', function ([v]) {
    v = +v; if (this.dev.cfg.vlans[v] === undefined) { this.out(`% Access VLAN does not exist. Creating vlan ${v}`, 'sys'); this.dev.cfg.vlans[v] = 'VLAN' + String(v).padStart(4, '0'); }
    this.eachIf(ic => { ic.access = v; });
  }, { roles: SW });
  def('if,range', 'switchport voice vlan <n>', 'VLAN de voz', function ([v]) { v = +v; if (this.dev.cfg.vlans[v] === undefined) { this.out(`% Voice VLAN does not exist. Creating vlan ${v}`, 'sys'); this.dev.cfg.vlans[v] = 'VLAN' + String(v).padStart(4, '0'); } this.eachIf(ic => { ic.voice = v; }); }, { roles: SW });
  def('if,range', 'switchport trunk native vlan <n>', 'VLAN nativa', function ([v]) { this.eachIf(ic => { ic.native = +v; }); }, { roles: SW });
  def('if,range', 'switchport trunk allowed vlan <rest>', 'VLANs permitidas', function ([t]) {
    const toks = t.trim().split(/\s+/);
    this.eachIf(ic => {
      if (toks[0] === 'all') ic.allowed = null;
      else if (toks[0] === 'add') { const s = ic.allowed ? Net.parseVlanList(ic.allowed) : null; if (s) { for (const v of Net.parseVlanList(toks[1])) s.add(v); ic.allowed = compress(s); } }
      else if (toks[0] === 'remove') { const s = ic.allowed ? Net.parseVlanList(ic.allowed) : Net.parseVlanList('1-4094'); for (const v of Net.parseVlanList(toks[1])) s.delete(v); ic.allowed = compress(s); }
      else if (toks[0] === 'none') ic.allowed = '';
      else ic.allowed = toks[0];
    });
  }, { roles: SW });
  def('if,range', '(switchport trunk encapsulation dot1q|switchport nonegotiate|spanning-tree portfast [trunk]|spanning-tree bpduguard enable|switchport port-security [<rest>])', 'Opciones de puerto', function (a, line) {
    if (/portfast/.test(line)) this.out('%Warning: portfast should only be enabled on ports connected to a single host.', 'sys');
    changed(this);
  }, { roles: SW });
  def('if,range', 'no switchport', 'Convertir en puerto enrutado', function () { this.eachIf(ic => { ic.switchport = false; }); Net.tick(); }, { roles: ['l3switch'] });
  def('if,range', 'switchport', 'Volver a puerto de switch', function () { this.eachIf(ic => { ic.switchport = true; ic.ip = null; }); }, { roles: ['l3switch'] });
  def('if,range', 'no switchport access vlan', 'VLAN 1', function () { this.eachIf(ic => { ic.access = 1; }); }, { roles: SW });
  def('subif,if', 'encapsulation dot1Q <n> [native]', 'Etiqueta 802.1Q de la subinterfaz', function ([v]) {
    const n = this.ctx.ifaces[0];
    if (!n.includes('.')) return this.out('% Configure encapsulation on a subinterface', 'err');
    this.dev.cfg.ifaces[n].encap = +v; changed(this);
  }, { roles: ['router', 'firewall'] });
  def('if', 'clock rate <n>', 'Reloj del extremo DCE', function ([r]) {
    const n = this.ctx.ifaces[0];
    if (!n.startsWith('Serial')) return this.out("% Invalid input detected at '^' marker.", 'err');
    const l = Net.linkOn(this.dev, n);
    if (l && (l.dce === 'b' ? l.b : l.a).dev !== this.dev) this.out('%Warning: This command applies only to DCE interfaces (este extremo es DTE).', 'sys');
    this.dev.cfg.ifaces[n].clock = +r; changed(this); Net.tick();
  }, { roles: ['router'] });
  def('if', 'no clock rate', 'Quitar reloj', function () { this.dev.cfg.ifaces[this.ctx.ifaces[0]].clock = null; changed(this); }, { roles: ['router'] });
  def('if,subif', 'ip helper-address <ip>', 'Reenviar DHCP', function ([ip]) { this.dev.cfg.ifaces[this.ctx.ifaces[0]].helper = ip; changed(this); }, { roles: ['router', 'l3switch'] });
  def('if,subif', 'ip nat (inside|outside)', 'Lado NAT', function (a, line) { this.dev.cfg.ifaces[this.ctx.ifaces[0]].nat = /inside/.test(line) ? 'inside' : 'outside'; changed(this); }, { roles: ['router'] });
  def('if,subif', 'no ip nat (inside|outside)', 'Quitar NAT', function () { this.dev.cfg.ifaces[this.ctx.ifaces[0]].nat = null; changed(this); }, { roles: ['router'] });
  def('if,subif', 'ip access-group <word> (in|out)', 'Aplicar ACL', function ([n], line) { const ic = this.dev.cfg.ifaces[this.ctx.ifaces[0]]; if (/ in$/.test(line.trim())) ic.aclIn = n; else ic.aclOut = n; changed(this); }, { roles: ['router', 'l3switch'] });
  def('if,subif', 'no ip access-group <word> (in|out)', 'Quitar ACL', function (a, line) { const ic = this.dev.cfg.ifaces[this.ctx.ifaces[0]]; if (/ in$/.test(line.trim())) ic.aclIn = null; else ic.aclOut = null; changed(this); }, { roles: ['router', 'l3switch'] });
  def('if,subif', 'ip ospf cost <n>', 'Coste OSPF', function ([c]) { this.dev.cfg.ifaces[this.ctx.ifaces[0]].ospfCost = +c; changed(this); }, { roles: ['router', 'l3switch'] });
  def('if,subif', 'nameif <word>', 'Nombre lógico (inside/outside/dmz)', function ([n]) {
    const ic = this.dev.cfg.ifaces[this.ctx.ifaces[0]]; ic.nameif = n;
    if (ic.sec === null || ic.sec === undefined) { ic.sec = n === 'inside' ? 100 : 0; this.out(`INFO: Security level for "${n}" set to ${ic.sec} by default.`, 'sys'); }
    changed(this);
  }, { roles: ['firewall'] });
  def('if,subif', 'security-level <n>', 'Nivel de seguridad 0-100', function ([n]) { this.dev.cfg.ifaces[this.ctx.ifaces[0]].sec = Math.min(100, +n); changed(this); }, { roles: ['firewall'] });
  def(IFM, '(speed (10|100|1000|auto)|duplex (auto|full|half)|cdp enable|no cdp enable|mdix auto)', 'Opciones físicas', function () { changed(this); });
  def(IFM, 'interface <if>', 'Cambiar de interfaz', function (a) { MODES.config.find(c => c.toks.join(' ') === 'interface <if>').fn.call(this, a); });

  function compress(set) {
    const a = [...set].sort((x, y) => x - y); const out = [];
    for (let i = 0; i < a.length; i++) { let j = i; while (j + 1 < a.length && a[j + 1] === a[j] + 1) j++; out.push(j > i ? `${a[i]}-${a[j]}` : `${a[i]}`); i = j; }
    return out.join(',');
  }

  /* ---------- acceso remoto ---------- */
  function openRemote(parent, target, kind, user) {
    if (!target.cfg || !DEVICE_TYPES[target.type].ios) { parent.out(`% Connection refused by remote host`, 'err'); return; }
    const c = target.cfg;
    if (kind === 'ssh') {
      if (!c.rsa || c.rsa < 768) { parent.out('% Connection refused by remote host', 'err'); parent.out('  ↳ SSH no está habilitado en el destino: hostname, ip domain-name y crypto key generate rsa (≥768 bits).', 'hint'); return; }
      if (!['ssh', 'all'].includes(c.vty.transport)) { parent.out('% Connection refused by remote host', 'err'); parent.out('  ↳ "transport input" de las líneas vty no permite SSH.', 'hint'); return; }
      if (c.vty.login !== 'local') { parent.out('% Connection refused by remote host', 'err'); parent.out('  ↳ Para SSH las vty necesitan "login local" y un usuario creado con "username".', 'hint'); return; }
    } else if (!['telnet', 'all'].includes(c.vty.transport)) { parent.out('% Connection refused by remote host', 'err'); return; }
    if (kind === 'telnet') parent.out(`Trying ${parent._lastRemoteIp || ''} ... Open`, 'dim');
    const sub = new IosSession(target, { out: parent.out, via: kind, anim: parent.anim, onExit: () => { parent.child = null; parent.busy = false; parent.out(''); parent.showPrompt(); } });
    sub.sshUser = user;
    parent.child = sub; parent.busy = false;
    sub.start();
  }

  /* ========================================================= */
  /* Símbolo del sistema de un PC                               */
  class HostShell {
    constructor(dev, opts) { this.dev = dev; this.out = opts.out; this.anim = opts.anim || (() => {}); this.busy = false; this.history = []; this.child = null; }
    start() {
      this.out('Microsoft Windows [Versión 10.0.22631]', 'dim');
      this.out('(c) Simulador NetForge. Escribe "help" para ver los comandos.', 'dim');
      this.out(''); this.showPrompt();
    }
    prompt() { return this.child ? this.child.prompt() : 'C:\\>'; }
    get secretInput() { return this.child ? this.child.secretInput : false; }
    showPrompt() { this.out(this.prompt(), 'prompt-inline'); }
    complete(l) { return this.child ? this.child.complete(l) : l; }
    input(raw) {
      if (this.child) { if (this.child.closed) this.child = null; else return this.child.input(raw); }
      if (this.busy) return;
      this.out(raw, 'echo');
      const line = raw.trim();
      if (!line) return this.showPrompt();
      this.history.push(line);
      const [cmd, ...a] = line.split(/\s+/);
      const c = cmd.toLowerCase();
      const d = this.dev;
      if (!Net.ready(d)) { this.out('El equipo está apagado.'); return this.showPrompt(); }
      const fn = {
        help: () => {
          ['ipconfig            Muestra la configuración IP', 'ipconfig /all       Configuración detallada (MAC, DNS, DHCP)', 'ipconfig /renew     Pide una IP al servidor DHCP', 'ipconfig /release   Libera la IP de DHCP',
            'ping <ip|nombre>    Comprueba la conectividad', 'tracert <ip>        Muestra los routers del camino', 'arp -a              Tabla ARP', 'nslookup <nombre>   Consulta DNS',
            'ssh -l <usuario> <ip>  Conexión SSH a un equipo de red', 'telnet <ip>         Conexión Telnet', 'hostname            Nombre del equipo', 'cls                 Limpiar pantalla'].forEach(x => this.out(x));
        },
        cls: () => this.out('', 'clear'),
        hostname: () => this.out(d.label),
        ipconfig: () => this.ipconfig(a.join(' ').toLowerCase()),
        ping: () => this.ping(a),
        tracert: () => this.tracert(a[0]),
        traceroute: () => this.tracert(a[0]),
        arp: () => {
          const pi = Net.primaryIf(d);
          this.out(''); this.out(`Interfaz: ${d.host.ip || '0.0.0.0'} --- 0x${pi ? '7' : '1'}`);
          this.out('  Dirección de Internet   Dirección física      Tipo');
          for (const [ip, e] of Object.entries(d.arp)) this.out('  ' + pad(ip, 24) + pad(e.mac.replace(/\./g, '').replace(/(..)(?!$)/g, '$1-'), 22) + 'dinámico');
          if (!Object.keys(d.arp).length) this.out('  No se encontraron entradas ARP.');
        },
        nslookup: () => {
          if (!a[0]) return this.out('Uso: nslookup <nombre>');
          const r = Net.resolve(d, a[0]);
          if (r.p) this.anim(r.p);
          this.out(`Servidor:  ${d.host.dns ? 'dns' : 'Desconocido'}`); this.out(`Address:  ${d.host.dns || '-'}`); this.out('');
          if (r.ok) { this.out('Respuesta no autoritativa:'); this.out(`Nombre:  ${a[0]}`); this.out(`Address:  ${r.ip}`); }
          else { this.out(`*** No se encuentra ${a[0]}: ${r.reason}`, 'err'); }
        },
        ssh: () => {
          const i = a.indexOf('-l'); const user = i >= 0 ? a[i + 1] : null; const ip = a.filter((x, k) => k !== i && k !== i + 1)[0];
          if (!user || !ip) return this.out('Uso: ssh -l <usuario> <ip>');
          this.remote('ssh', user, ip);
        },
        telnet: () => { if (!a[0]) return this.out('Uso: telnet <ip>'); this.remote('telnet', null, a[0]); },
      }[c];
      if (!fn) { this.out(`"${cmd}" no se reconoce como un comando interno o externo,`); this.out('programa o archivo por lotes ejecutable. Escribe "help".'); }
      else fn();
      if (!this.busy && !this.child) this.showPrompt();
    }
    ipconfig(arg) {
      const d = this.dev, h = d.host, pi = Net.primaryIf(d);
      if (arg === '/renew') {
        if (!h.dhcp) { this.out('Error: el adaptador no tiene DHCP habilitado. Actívalo en Configuración IP.', 'err'); return; }
        this.busy = true; this.out('Solicitando dirección IP (DHCPDISCOVER → OFFER → REQUEST → ACK)…', 'dim');
        setTimeout(() => {
          const r = Net.dhcpRequest(d);
          if (r.segs.length) this.anim({ ok: r.ok, fwd: { segs: r.segs, ok: r.ok } });
          if (!r.ok) { this.out('Error al renovar: no se pudo contactar con el servidor DHCP.', 'err'); this.out('  ↳ ' + r.reason, 'hint'); this.out(`Se asigna una dirección APIPA: ${h.ip}`, 'dim'); }
          this.ipconfig(''); this.busy = false; this.showPrompt();
        }, 900);
        return;
      }
      if (arg === '/release') { Net.dhcpRelease(d); this.out('Dirección liberada.'); }
      this.out(''); this.out('Configuración IP de Windows'); this.out('');
      this.out(`Adaptador ${pi && pi.name.startsWith('Wireless') ? 'de LAN inalámbrica Wi-Fi' : 'de Ethernet'} ${pi ? pi.name : ''}:`); this.out('');
      if (!pi || !pi.up) { this.out('   Estado de los medios. . . . . . . . . . . : medios desconectados'); return; }
      if (arg === '/all') {
        this.out(`   Dirección física. . . . . . . . . . . . . : ${pi.mac.replace(/\./g, '').toUpperCase().replace(/(..)(?!$)/g, '$1-')}`);
        this.out(`   DHCP habilitado . . . . . . . . . . . . . : ${h.dhcp ? 'sí' : 'no'}`);
        if (h.lease) this.out(`   Servidor DHCP . . . . . . . . . . . . . . : ${h.lease}`);
      }
      this.out(`   Dirección IPv4. . . . . . . . . . . . . . : ${h.ip || '(ninguna)'}${h.ip && h.ip.startsWith('169.254') ? ' (APIPA, ¡no hay DHCP!)' : ''}`);
      this.out(`   Máscara de subred . . . . . . . . . . . . : ${h.mask}`);
      this.out(`   Puerta de enlace predeterminada . . . . . : ${h.gw}`);
      if (arg === '/all') this.out(`   Servidores DNS. . . . . . . . . . . . . . : ${h.dns}`);
    }
    ping(a) {
      let target = a.find(x => !x.startsWith('-') && !/^\d+$/.test(x) || Net.IP.ip2n(x) !== null);
      const ni = a.indexOf('-n'); const count = ni >= 0 ? Math.min(20, +a[ni + 1] || 4) : 4;
      if (!target) return this.out('Uso: ping <ip|nombre> [-n cantidad]');
      const d = this.dev;
      let ip = target;
      if (Net.IP.ip2n(target) === null) {
        const r = Net.resolve(d, target);
        if (!r.ok) { this.out(`La solicitud de ping no pudo encontrar el host ${target}. Compruebe el nombre e inténtelo de nuevo.`, 'err'); this.out('  ↳ ' + r.reason, 'hint'); return; }
        ip = r.ip;
      }
      const r = Net.ping(d, ip);
      this.out(''); this.out(`Haciendo ping a ${target}${ip !== target ? ' [' + ip + ']' : ''} con 32 bytes de datos:`);
      this.busy = true;
      let i = 0, ok = 0;
      const hops = r.ok ? r.fwd.hops.length : 0;
      const unreach = !r.ok && r.fwd && r.fwd.failDev && r.fwd.failDev !== d && /no tiene ruta/.test(r.reason);
      const step = () => {
        this.anim(r);
        if (r.ok) { ok++; this.out(`Respuesta desde ${ip}: bytes=32 tiempo${hops > 1 ? '=' + (hops * 2 + (i % 3)) + 'ms' : '<1m'} TTL=${128 - hops + 1}`); }
        else if (unreach) this.out(`Respuesta desde ${r.fwd.hops.length ? r.fwd.hops[r.fwd.hops.length - 1].ip : '?'}: Host de destino inaccesible.`);
        else this.out('Tiempo de espera agotado para esta solicitud.');
        if (++i < count) setTimeout(step, r.ok ? 700 : 1100);
        else {
          this.out(''); this.out(`Estadísticas de ping para ${ip}:`);
          this.out(`    Paquetes: enviados = ${count}, recibidos = ${ok}, perdidos = ${count - ok} (${Math.round((count - ok) / count * 100)}% perdidos),`);
          if (!r.ok) this.out('  ↳ Diagnóstico: ' + r.reason, 'hint');
          this.busy = false; this.showPrompt();
        }
      };
      setTimeout(step, 300);
    }
    tracert(t) {
      if (!t) return this.out('Uso: tracert <ip>');
      const d = this.dev;
      let ip = t;
      if (Net.IP.ip2n(t) === null) { const r = Net.resolve(d, t); if (!r.ok) return this.out('No se puede resolver el nombre del sistema de destino ' + t); ip = r.ip; }
      const r = Net.trace(d, ip);
      this.anim({ ok: r.ok, fwd: r });
      this.out(''); this.out(`Traza a ${ip} sobre un máximo de 30 saltos`); this.out('');
      this.busy = true; let i = 0;
      const step = () => {
        if (i < r.hops.length) { this.out(`  ${padL(i + 1, 2)}    ${padL(i + 1, 2)} ms    ${padL(i + 1, 2)} ms    ${padL(i + 2, 2)} ms  ${r.hops[i].ip}`); i++; setTimeout(step, 500); }
        else {
          if (!r.ok) { this.out(`  ${padL(i + 1, 2)}     *        *        *     Tiempo de espera agotado para esta solicitud.`); this.out('  ↳ ' + r.reason, 'hint'); }
          else { this.out(''); this.out('Traza completa.'); }
          this.busy = false; this.showPrompt();
        }
      };
      step();
    }
    remote(kind, user, ip) {
      const r = Net.ping(this.dev, ip, { proto: 'tcp', port: kind === 'ssh' ? 22 : 23 });
      this.anim(r);
      if (!r.ok) { this.out(`Conectando a ${ip}... No se pudo abrir la conexión al host.`, 'err'); this.out('  ↳ ' + r.reason, 'hint'); return; }
      const fake = { out: this.out, anim: this.anim, showPrompt: () => this.showPrompt(), _lastRemoteIp: ip, set busy(v) {}, set child(c) { self.child = c; } };
      const self = this;
      openRemote(fake, r.fwd.dev, kind, user);
    }
  }

  NF.CLI = { IosSession, HostShell, MODES, matchCmd, helpFor, showRun };
})();
