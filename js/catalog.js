/* NetForge – catálogo de dispositivos, puertos y cables */
'use strict';

function range(prefix, from, to, extra) {
  const out = [];
  for (let i = from; i <= to; i++) out.push(Object.assign({ id: prefix + i }, extra));
  return out;
}

const DEVICE_TYPES = {
  pc: {
    label: 'PC de sobremesa', cat: 'Equipos finales', role: 'host', prefix: 'PC', power: true,
    desc: 'Ordenador de escritorio con tarjeta de red RJ45 y puerto serie RS-232 (para cable de consola).',
    ports: [
      { id: 'FastEthernet0', kind: 'rj45', mdi: 'mdi', label: 'NIC' },
      { id: 'RS232', kind: 'db9', label: 'RS-232' },
    ],
  },
  laptop: {
    label: 'Portátil', cat: 'Equipos finales', role: 'host', prefix: 'Laptop', power: true,
    desc: 'Portátil con RJ45, Wi-Fi y adaptador USB-serie para la consola de los equipos de red.',
    ports: [
      { id: 'FastEthernet0', kind: 'rj45', mdi: 'mdi', label: 'LAN' },
      { id: 'Wireless0', kind: 'wifi', label: 'Wi-Fi' },
      { id: 'RS232', kind: 'db9', label: 'USB-Serie' },
    ],
  },
  phone: {
    label: 'Teléfono IP', cat: 'Equipos finales', role: 'phone', prefix: 'Tel', power: true, poe: true,
    desc: 'Teléfono VoIP. Se alimenta por PoE desde el switch (puerto SW) y deja pasar un PC por su puerto PC.',
    ports: [
      { id: 'Switch', kind: 'rj45', mdi: 'mdi', label: 'SW (PoE)' },
      { id: 'PC', kind: 'rj45', mdi: 'mdix', label: 'PC' },
    ],
  },
  smartphone: {
    label: 'Smartphone', cat: 'Equipos finales', role: 'host', prefix: 'Movil', power: true,
    desc: 'Teléfono móvil, sólo se conecta por Wi-Fi.',
    ports: [{ id: 'Wireless0', kind: 'wifi', label: 'Wi-Fi' }],
  },
  tablet: {
    label: 'Tablet', cat: 'Equipos finales', role: 'host', prefix: 'Tablet', power: true,
    desc: 'Tablet, sólo Wi-Fi.',
    ports: [{ id: 'Wireless0', kind: 'wifi', label: 'Wi-Fi' }],
  },
  printer: {
    label: 'Impresora de red', cat: 'Equipos finales', role: 'host', prefix: 'Impresora', power: true,
    desc: 'Impresora con tarjeta de red.',
    ports: [{ id: 'FastEthernet0', kind: 'rj45', mdi: 'mdi', label: 'LAN' }],
  },
  ap: {
    label: 'Punto de acceso Wi-Fi', cat: 'Red', role: 'ap', prefix: 'AP', power: true, poe: true,
    desc: 'AP de techo. Se alimenta por PoE y une la red inalámbrica con la cableada.',
    ports: [
      { id: 'GigabitEthernet0', kind: 'rj45', mdi: 'mdi', label: 'Gi0 (PoE)' },
      { id: 'Radio0', kind: 'wifi', label: 'Radio 2.4/5 GHz' },
    ],
  },
  switch: {
    label: 'Switch de acceso 24p PoE', cat: 'Red', role: 'switch', prefix: 'SW', power: true, ios: true,
    model: 'Catalyst 2960-24PS',
    desc: 'Switch capa 2: 24 puertos FastEthernet con PoE, 2 uplinks GigabitEthernet (Gi0/1 SFP fibra multimodo, Gi0/2 SFP vacío para DAC) y puerto de consola.',
    ports: [
      ...range('FastEthernet0/', 1, 24, { kind: 'rj45-poe', mdi: 'mdix' }),
      { id: 'GigabitEthernet0/1', kind: 'sfp-mm' },
      { id: 'GigabitEthernet0/2', kind: 'sfp' },
      { id: 'Console', kind: 'console' },
    ],
  },
  coreswitch: {
    label: 'Switch core capa 3', cat: 'Red', role: 'l3switch', prefix: 'CORE', power: true, ios: true,
    model: 'Catalyst 9300-24T',
    desc: 'Switch multicapa de núcleo: 24 puertos Gigabit, 6 uplinks 10G SFP+ (2 multimodo, 2 monomodo, 2 vacíos para DAC). Puede enrutar entre VLANs.',
    ports: [
      ...range('GigabitEthernet1/0/', 1, 24, { kind: 'rj45', mdi: 'mdix' }),
      ...range('TenGigabitEthernet1/1/', 1, 2, { kind: 'sfp-mm' }),
      ...range('TenGigabitEthernet1/1/', 3, 4, { kind: 'sfp-sm' }),
      ...range('TenGigabitEthernet1/1/', 5, 6, { kind: 'sfp' }),
      { id: 'Console', kind: 'console' },
    ],
  },
  router: {
    label: 'Router de sucursal', cat: 'Red', role: 'router', prefix: 'R', power: true, ios: true,
    model: 'ISR 4331',
    desc: 'Router: 3 puertos Gigabit RJ45, 1 SFP monomodo (fibra WAN), módulo NIM con 2 puertos serie Smart Serial y consola.',
    ports: [
      ...range('GigabitEthernet0/0/', 0, 2, { kind: 'rj45', mdi: 'mdi' }),
      { id: 'GigabitEthernet0/1/0', kind: 'sfp-sm' },
      { id: 'Serial0/2/0', kind: 'serial' },
      { id: 'Serial0/2/1', kind: 'serial' },
      { id: 'Console', kind: 'console' },
    ],
  },
  firewall: {
    label: 'Firewall', cat: 'Seguridad', role: 'firewall', prefix: 'FW', power: true, ios: true,
    model: 'ASA 5506-X',
    desc: 'Cortafuegos con 8 puertos Gigabit. Cada interfaz tiene nombre (nameif) y nivel de seguridad: el tráfico va de más a menos seguro, nunca al revés salvo que una ACL lo permita.',
    ports: [
      ...range('GigabitEthernet1/', 1, 8, { kind: 'rj45', mdi: 'mdi' }),
      { id: 'Console', kind: 'console' },
    ],
  },
  'server-web': serverType('Servidor web', 'Web', 'Sirve páginas HTTP/HTTPS.', { http: true, https: true }),
  'server-dns': serverType('Servidor DNS', 'DNS', 'Traduce nombres (www.empresa.local) a direcciones IP.', { dns: true }),
  'server-dhcp': serverType('Servidor DHCP', 'DHCP', 'Reparte direcciones IP automáticamente.', { dhcp: true }),
  'server-mail': serverType('Servidor de correo', 'Mail', 'SMTP/IMAP para el correo de la empresa.', { smtp: true, imap: true }),
  'server-file': serverType('Servidor de ficheros', 'Files', 'Carpetas compartidas (SMB) y FTP.', { ftp: true, smb: true }),
  'server-db': serverType('Servidor de base de datos', 'DB', 'Base de datos (MySQL 3306).', { db: true }),
  modem: {
    label: 'Módem de cable', cat: 'WAN', role: 'modem', prefix: 'Modem', power: true,
    desc: 'Convierte la señal del cable coaxial del operador en Ethernet (hace de puente).',
    ports: [
      { id: 'Coax0', kind: 'coax' },
      { id: 'Ethernet0', kind: 'rj45', mdi: 'mdix' },
    ],
  },
  cloud: {
    label: 'Internet / ISP', cat: 'WAN', role: 'cloud', prefix: 'ISP', power: false,
    desc: 'La red del operador. Ya viene configurada: mira sus direcciones en la pestaña Configuración.',
    ports: [
      { id: 'GigabitEthernet0/0', kind: 'rj45', mdi: 'mdi' },
      { id: 'GigabitEthernet0/1', kind: 'rj45', mdi: 'mdi' },
      { id: 'Fiber0', kind: 'sc' },
      { id: 'Serial0/0', kind: 'serial' },
      { id: 'Coax0', kind: 'coax' },
    ],
  },
};

function serverType(label, short, desc, services) {
  return {
    label, cat: 'Servidores', role: 'host', server: true, prefix: 'SRV-' + short.toUpperCase(), power: true,
    desc: desc + ' Dos tarjetas Gigabit (usa Gi0).', services,
    ports: [
      { id: 'GigabitEthernet0', kind: 'rj45', mdi: 'mdi', label: 'Gi0' },
      { id: 'GigabitEthernet1', kind: 'rj45', mdi: 'mdi', label: 'Gi1' },
    ],
  };
}

/* Cables. fits: tipos de puerto en los que encaja físicamente el conector. */
const CABLES = {
  straight: {
    label: 'UTP Cat6 directo', short: 'Directo', color: '#2f80ed', fits: ['rj45', 'rj45-poe', 'console'],
    desc: 'Cable de par trenzado con RJ45 en ambos extremos y el mismo orden de hilos (T568B-T568B). Une equipos de distinto tipo: PC↔switch, router↔switch, AP↔switch.',
  },
  crossover: {
    label: 'UTP Cat6 cruzado', short: 'Cruzado', color: '#f2994a', fits: ['rj45', 'rj45-poe', 'console'],
    desc: 'RJ45 con los pares de transmisión y recepción cruzados (T568A-T568B). Une equipos del mismo tipo: switch↔switch, PC↔PC, router↔router, PC↔router.',
  },
  console: {
    label: 'Cable de consola (rollover)', short: 'Consola', color: '#56ccf2', fits: ['console', 'db9', 'rj45', 'rj45-poe'], dashed: true,
    desc: 'Cable plano azul claro: RJ45 al puerto CONSOLE del equipo de red y DB9/USB al PC. Sirve para configurar el equipo por primera vez (9600 baudios, 8N1).',
  },
  'fiber-mm': {
    label: 'Fibra multimodo OM3 (LC-LC)', short: 'Fibra MM', color: '#00b8b8', fits: ['sfp-mm', 'sfp-sm'],
    desc: 'Fibra multimodo color aguamarina con conectores LC dúplex. Distancias cortas (hasta ~300 m a 10G). Requiere módulos SFP multimodo (SR/SX).',
  },
  'fiber-sm': {
    label: 'Fibra monomodo OS2 (LC-LC)', short: 'Fibra SM', color: '#f2c94c', fits: ['sfp-mm', 'sfp-sm'],
    desc: 'Fibra monomodo amarilla con LC dúplex. Largas distancias (10 km o más). Requiere módulos SFP monomodo (LR/LX).',
  },
  'fiber-sc': {
    label: 'Fibra monomodo SC-LC', short: 'Fibra SC', color: '#e8b923', fits: ['sc', 'sfp-sm', 'sfp-mm'],
    desc: 'Latiguillo monomodo con un extremo SC (cuadrado, típico de la acometida del operador) y otro LC.',
  },
  serial: {
    label: 'Serie Smart Serial DCE/DTE', short: 'Serie', color: '#b03a2e', fits: ['serial'],
    desc: 'Cable WAN serie. El primer extremo que conectes será el DCE (marca el reloj: necesita "clock rate"), el otro el DTE.',
  },
  coax: {
    label: 'Coaxial RG-6 (F)', short: 'Coaxial', color: '#333333', fits: ['coax'],
    desc: 'Cable coaxial con conector F roscado, el de la televisión por cable y los módems de cable.',
  },
  dac: {
    label: 'DAC SFP+ twinax', short: 'DAC', color: '#555b66', fits: ['sfp'],
    desc: 'Direct Attach Cable: cable de cobre twinax con módulos SFP+ ya integrados en los extremos. Para enlaces 10G muy cortos entre switches (mismo rack). Va en jaulas SFP vacías.',
  },
};

const PORT_KIND_LABEL = {
  rj45: 'RJ45 Ethernet', 'rj45-poe': 'RJ45 Ethernet PoE', sfp: 'Jaula SFP vacía (DAC)', 'sfp-mm': 'SFP fibra multimodo (LC)',
  'sfp-sm': 'SFP fibra monomodo (LC)', console: 'Consola RJ45', serial: 'Smart Serial', db9: 'Serie RS-232 DB9',
  coax: 'Coaxial F', sc: 'Fibra SC', wifi: 'Inalámbrico',
};

const IFACE_ABBR = [
  ['TenGigabitEthernet', 'Te'], ['GigabitEthernet', 'Gi'], ['FastEthernet', 'Fa'], ['Ethernet', 'Eth'],
  ['Serial', 'Se'], ['Vlan', 'Vlan'], ['Loopback', 'Lo'], ['Wireless', 'Wl'], ['Management', 'Ma'],
];

function shortIf(name) {
  for (const [l, s] of IFACE_ABBR) if (name.startsWith(l)) return s + name.slice(l.length);
  return name;
}

/* Normaliza lo que escribe el usuario ("g0/1", "fa 0/1", "gig0/0/0.10") a un nombre completo */
function expandIf(input) {
  const m = String(input).replace(/\s+/g, '').match(/^([a-zA-Z-]+)(\d.*)?$/);
  if (!m) return null;
  const pre = m[1].toLowerCase();
  const num = m[2] || '';
  const hits = IFACE_ABBR.filter(([l]) => l.toLowerCase().startsWith(pre));
  if (!hits.length) return null;
  // preferir exactos y la mayor coincidencia razonable
  let full = hits[0][0];
  if (pre === 'e' || pre === 'eth') full = 'Ethernet';
  return full + num;
}

window.NF = window.NF || {};
Object.assign(window.NF, { DEVICE_TYPES, CABLES, PORT_KIND_LABEL, shortIf, expandIf });
