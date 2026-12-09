(() => {
  'use strict';

  const gradients = {
    steel: ['#f3f8fc', '#a8b8c5', '#536573', '#c4d2dc', '#62717f'],
    chrome: ['#f8fcff', '#c0cbd3', '#687783', '#e3edf2', '#7b8b97'],
    dark: ['#596774', '#323e4a', '#202a34', '#141b23'],
    black: ['#465261', '#242e39', '#131b23', '#090e14'],
    red: ['#ac4e47', '#743130', '#452020'],
    white: ['#ffffff', '#f3f6fa', '#d2dbe4', '#98a9b9'],
    screen: ['#294659', '#162e40', '#0b1524'],
    lcd: ['#d4eee4', '#9ccec1', '#6fa09a'],
    recess: ['#080e16', '#17232e', '#2c3742'],
    gold: ['#fff0ad', '#e6b958', '#a77327', '#f5ce70'],
    glass: ['#e7f7ff', '#adc9d9', '#7793a9', '#c2d9e5'],
    aqua: ['#6be8df', '#00b8b8', '#078084', '#07585d'],
    blue: ['#83bfff', '#2f80ed', '#2160ad', '#16396c'],
    orange: ['#ffcc91', '#f2994a', '#bd5d2f', '#7b3624'],
    sky: ['#b2efff', '#56ccf2', '#2a9abd', '#216684'],
    yellow: ['#fff2af', '#f2c94c', '#ce9529', '#896018'],
    wine: ['#dc796f', '#b03a2e', '#752820', '#47201b']
  };

  function defs() {
    return Object.entries(gradients).map(([name, colors]) =>
      `<linearGradient id="art-${name}" x2="0%" y2="100%">${colors.map((color, i) =>
        `<stop offset="${100 * i / (colors.length - 1)}%" stop-color="${color}"/>`).join('')}</linearGradient>`
    ).join('') +
      '<radialGradient id="art-shadow"><stop stop-color="#020810" stop-opacity=".44"/><stop offset="1" stop-color="#020810" stop-opacity="0"/></radialGradient>';
  }

  const ink = '#17232f';
  const rim = '#6f8294';
  const glint = '#f1f8fe';
  const paint = name => `url(#art-${name})`;
  const rect = (x, y, w, h, fill, r = 0, stroke = 'none', sw = 1) =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
  const circle = (x, y, r, fill, stroke = 'none', sw = 1) =>
    `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
  const ellipse = (x, y, rx, ry, fill, stroke = 'none') =>
    `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}" stroke="${stroke}"/>`;
  const path = (d, fill = 'none', stroke = 'none', sw = 1, opacity = 1) =>
    `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" opacity="${opacity}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const label = (x, y, value, size, fill = glint, spacing = 0) =>
    `<text x="${x}" y="${y}" fill="${fill}" font-family="Arial,sans-serif" font-weight="700" font-size="${size}" letter-spacing="${spacing}">${value}</text>`;
  const group = (transform, svg) => `<g transform="${transform}">${svg}</g>`;
  const times = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('');
  const shadow = (x, y, rx, ry) => ellipse(x, y, rx, ry, paint('shadow'));
  const led = (x, y) => circle(x, y, 4.6, '#101720', '#83909b', .65);
  const screw = (x, y, r = 1.8) => circle(x, y, r, paint('steel'), ink, .6) +
    path(`M${x - r / 2} ${y + r / 3}l${r} ${-r * 2 / 3}`, 'none', ink, .55);

  function rackPort(x, y, fiber = false) {
    return rect(x, y, 7, 5.9, paint('recess'), .6, '#91a0ad', .46) +
      (fiber ? path(`M${x + 1} ${y + 3}h5`, 'none', '#8594a2', .6) :
        path(`M${x + 1.3} ${y + 1.3}h4.4m-3 3.2h1.7`, 'none', '#b19b69', .55));
  }

  function rack(type) {
    const core = type === 'coreswitch';
    const router = type === 'router';
    const firewall = type === 'firewall';
    const y = core ? 11 : 16;
    const h = core ? 45 : 34;
    let svg = shadow(62, 57, 61, 8) +
      path(`M7 ${y + 5}l9 -7h93l9 7z`, paint('steel'), ink) +
      rect(2, y + 6, 124, h, paint(firewall ? 'red' : 'dark'), 2.5, rim) +
      rect(2, y + 7, 7, h - 2, paint('steel'), 1, ink, .65) +
      rect(119, y + 7, 7, h - 2, paint('steel'), 1, ink, .65) +
      screw(5.5, y + 13, 1.5) + screw(122.5, y + 13, 1.5) +
      screw(5.5, y + h, 1.5) + screw(122.5, y + h, 1.5) +
      path(`M10 ${y + 8}h108`, 'none', glint, .65, .48) +
      label(14, y + 15, { switch: 'ACCESS 24', coreswitch: 'CORE • MODULAR', router: 'ISR • WAN', firewall: 'SECURE EDGE' }[type], 4.4, '#dce8f1', .65);
    if (core) {
      svg += times(3, i => {
        const yy = 29 + 10 * i;
        return rect(12, yy, 86, 9.5, paint('black'), 1, rim, .55) +
          times(8, j => rackPort(17 + 9.5 * j, yy + 1.5, true)) + screw(94, yy + 4.7, 1.1);
      }) + rect(100, 30, 15, 29, paint('recess'), 1.2, rim, .6) +
        times(6, i => path(`M103 ${34 + i * 4}h9`, 'none', '#617180', .7));
    } else if (router || firewall) {
      svg += rect(12, 35, 29, 11, paint('black'), 1, rim, .55) +
        times(3, i => rackPort(15 + i * 8, 37.6, router && i === 2)) +
        rect(44, 35, 36, 16, paint('dark'), 1, rim, .55) + screw(76, 43, 1.3) +
        times(5, i => path(`M86 ${35 + i * 3.5}h16`, 'none', ink, 1)) +
        (firewall ? path('M53 38l7-1 7 1v5q-1 4-7 6-6-2-7-6z M55 41h10m-9 3h8m-5-5v2m3 0v3', 'none', '#ebaaa1', .85) :
          path('M50 39h19m-19 4h14m-14 4h19', 'none', '#66798b', .6));
    } else {
      svg += times(2, row => times(12, i => rackPort(12 + i * 7.65 + Math.floor(i / 4) * 2, 35 + row * 8))) +
        rackPort(107, 35, true) + rackPort(107, 43, true);
    }
    const powerLed = { x: 111, y: core ? 24 : router || firewall ? 47 : 27 };
    return { w: 128, h: 66, svg: svg + led(powerLed.x, powerLed.y), powerLed };
  }

  const serverBadges = {
    web: ['#76cbff', circle(89, 39, 9, 'none', 'currentColor') +
      ellipse(89, 39, 4, 9, 'none', 'currentColor') + path('M80 39h18M82 34h14m-14 10h14', 'none', 'currentColor', .75)],
    dns: ['#c5adff', label(77, 42, 'DNS', 9.5, 'currentColor', .45)],
    dhcp: ['#ffd177', path('M80 34h18m-18 5h18m-18 5h18', 'none', 'currentColor', 1.2) +
      times(3, i => circle(84 + i * 5, 34 + i * 5, 1.75, 'currentColor', ink, .5))],
    mail: ['#ffa9b8', rect(79, 32, 20, 14, 'none', 1.6, 'currentColor') +
      path('M80 33l9 7 9-7m-18 12 6-7m12 7-6-7', 'none', 'currentColor', .9)],
    file: ['#a7e695', path('M79 45V33h8l2 2h10v10z M80 39h18', 'none', 'currentColor', 1.15)],
    db: ['#79e5d7', ellipse(89, 33, 8, 3.3, 'none', 'currentColor') +
      path('M81 33v11c0 4 16 4 16 0V33m-16 5c0 4 16 4 16 0', 'none', 'currentColor', 1)]
  };

  function server(badge) {
    const [color, symbol] = serverBadges[badge];
    return { w: 116, h: 76, powerLed: { x: 88, y: 62 }, svg:
      shadow(57, 70, 56, 6) +
      path('M8 16l12-9h76l12 9v49l-12 5H8z', paint('dark'), ink) +
      path('M8 16l12-9h76l12 9z', paint('steel'), rim) +
      rect(8, 16, 95, 53, paint('dark'), 3, rim) +
      rect(14, 21, 54, 43, paint('black'), 1.6, '#738392', .65) +
      times(4, i => {
        const y = 24 + i * 10;
        return rect(17, y, 47, 7, paint('dark'), 1, '#606f7c', .55) +
          rect(19, y + 1.3, 10, 4.3, paint('steel'), 1) +
          times(6, j => path(`M${34 + j * 4} ${y + 2}v3`, 'none', '#0b121a', 1));
      }) +
      rect(73, 24, 31, 30, paint('black'), 6, color, .8) +
      `<g color="${color}">${symbol}</g>` + led(88, 62) };
  }

  function deviceIcon(type) {
    if (['switch', 'coreswitch', 'router', 'firewall'].includes(type)) return rack(type);
    const badge = typeof type === 'string' && type.startsWith('server-') && type.slice(7);
    if (Object.hasOwnProperty.call(serverBadges, badge)) return server(badge);

    const w = 112;
    const h = 84;
    let x = 89;
    let y = 66;
    let svg = shadow(56, 76, 54, 7);
    switch (type) {
      case 'pc':
        x = 90; y = 27;
        svg += path('M74 14l9-6h17l6 6v60H74z', paint('steel'), ink) +
          rect(74, 14, 27, 60, paint('dark'), 3, rim) +
          rect(79, 37, 17, 4, paint('recess'), 1, '#536677', .6) +
          times(5, i => path(`M80 ${50 + i * 3.3}h15`, 'none', '#101923', 1.1)) +
          path('M34 57v10l-13 3v3h43v-3l-14-3V57z', paint('steel'), ink) +
          rect(5, 12, 69, 46, paint('dark'), 4, rim) +
          rect(9, 16, 61, 36, paint('screen'), 1.8, '#111e29') +
          path('M11 18h42L19 49h-8z', '#b1e6ff', 'none', 1, .10) +
          path('M16 45h48', 'none', '#90b6c8', .6, .45);
        break;
      case 'laptop':
        x = 90; y = 70;
        svg += rect(20, 9, 72, 49, paint('dark'), 4, rim) +
          rect(24, 13, 64, 39, paint('screen'), 2, ink) +
          path('M25 14h49L43 50H25z', '#badfff', 'none', 1, .12) +
          circle(56, 11, .65, '#d2dfeb') +
          path('M20 55h72l17 15-3 6H6l-3-6z', paint('steel'), ink) +
          path('M26 58h60l8 7H18z', paint('black'), rim, .6) +
          times(3, i => path(`M${24 - i * 2} ${59 + i * 2}h${64 + i * 4}`, 'none', '#7b8d9d', .55)) +
          times(11, i => path(`M${29 + i * 5} 58v7`, 'none', '#7b8d9d', .4)) +
          path('M47 66h18l3 5H44z', 'none', '#5a6c7d', .7);
        break;
      case 'phone':
        x = 89; y = 65;
        svg += path('M24 13h63q5 0 7 7l12 47q1 7-6 8H16q-7-1-6-8l9-47q1-7 5-7z', paint('dark'), rim) +
          path('M20 67h80', 'none', glint, .8, .26) +
          rect(44, 20, 43, 24, paint('black'), 2, rim, .6) +
          rect(47, 23, 37, 17, paint('lcd'), 1) +
          label(50, 30, 'EXT 204', 4.8, '#233e43', .4) +
          path('M50 34h20m-20 3h13', 'none', '#477b7d', .65) +
          times(12, i => rect(49 + (i % 3) * 8.5, 48 + Math.floor(i / 3) * 5.5, 6.7, 3.9, paint('steel'), .9, ink, .5)) +
          circle(83, 53, 5.6, paint('steel'), ink, .8) + circle(83, 53, 2.5, paint('dark'), ink, .5) +
          path('M17 11q8-5 18 0l3 7-3 11-7 3v21l7 3 3 10-4 8q-8 4-18 0l-4-7 3-10V29l-3-10z', paint('black'), rim) +
          path('M17 15q8-4 16-1M17 69q7 3 16 0M18 29v24', 'none', glint, 1, .32);
        break;
      case 'smartphone':
      case 'tablet': {
        const phone = type === 'smartphone';
        const left = phone ? 36 : 13;
        const width = w - 2 * left;
        x = 56; y = 72;
        svg += rect(left, 4, width, 74, paint('steel'), 8, ink) +
          rect(left + 1.4, 5.4, width - 2.8, 71, paint('black'), 6.5, rim, .55) +
          rect(left + 4, 11, width - 8, 55, paint('screen'), 2.5, '#567083', .55) +
          path(`M${left + 5} 12h${width - 11}L${left + 6} 53z`, '#a4e7fc', 'none', 1, .15) +
          rect(52, 7.5, 8, 1.15, '#768b9d', .6) +
          rect(left + width - 1, 21, 2, 12, paint('steel'), .8, ink, .5) +
          path(`M${left + 7} 61h${width - 14}`, 'none', '#7dc1d6', .6, .45);
        break;
      }
      case 'ap':
        x = 56; y = 55;
        svg += path('M14 37 9 15m89 22 5-22', 'none', ink, 5) +
          path('M14 37 9 15m89 22 5-22', 'none', '#c7d5e0', 3) +
          ellipse(56, 46, 45, 28, paint('steel'), rim) +
          ellipse(56, 41, 45, 26, paint('white'), '#8a9eaf') +
          ellipse(56, 40, 39, 21, 'none', '#b8c8d6') +
          path('M43 40q13-11 26 0m-21 4q8-7 16 0m-11 4q3-3 6 0', 'none', '#657e93', 1.35) +
          times(8, i => path(`M${34 + 6 * i} 63v3`, 'none', '#64788c', .8));
        break;
      case 'printer':
        x = 89; y = 44;
        svg += path('M31 9h43l8 17-52 2z', paint('black'), rim) +
          path('M35 6h34l7 23H32z', '#f1f6fa', '#8398a9') +
          path('M39 12h23m-23 4h26m-27 4h12', 'none', '#acbbc7', .8) +
          path('M25 23h61l17 15H9z', paint('white'), rim) +
          rect(9, 37, 94, 29, paint('steel'), 3, ink) +
          rect(21, 47, 59, 11, paint('recess'), 2, rim) +
          path('M28 52h45l8 20H21z', '#ecf2f7', '#8498a8') +
          path('M30 58h41m-43 5h32', 'none', '#a4b7c8', .75) +
          rect(84, 48, 12, 2.8, paint('dark'), 1);
        break;
      case 'modem':
        x = 25; y = 52;
        svg += path('M7 43l15-18h65l18 18v21l-5 5H12l-5-5z', paint('dark'), rim) +
          path('M9 42l14-16h63l17 16z', paint('steel'), '#8596a5', .8) +
          times(7, i => path(`M${55 + i * 4} 30l4 7`, 'none', '#3b4c5c', 1.15)) +
          rect(13, 45, 59, 16, paint('recess'), 3, '#516477', .7) +
          times(4, i => rect(35 + i * 8, 50.5, 4.1, 2.7, '#324955', .8, '#758b96', .55)) +
          label(15, 41, 'DOCSIS', 5.2, '#182d42', .55) +
          path('M82 54l4-7h9l4 7-4 7h-9z', paint('chrome'), ink, .75) +
          circle(90.5, 54, 4.5, paint('recess'), '#b6c3cc', .7) +
          circle(90.5, 54, 1.25, paint('gold'));
        break;
      case 'cloud':
        x = 56; y = 62;
        svg += path('M26 68C6 68 4 46 20 40c-1-13 11-21 22-18 8-17 37-15 44 6 13-1 23 10 21 22 0 12-9 18-21 18z', paint('steel'), ink) +
          path('M24 64C6 64 6 43 23 38c-1-13 10-21 20-16 8-17 33-15 41 6 13-2 23 8 21 20-1 10-10 16-20 16z', paint('white'), rim) +
          path('M14 48q4-6 12-7m19-15q9-12 23-8', 'none', '#fff', 1.4, .85) +
          circle(56, 41, 13, 'none', '#54768e') +
          ellipse(56, 41, 6, 13, 'none', '#54768e') +
          path('M43 41h26m-23-6h20m-20 12h20', 'none', '#54768e', .7);
        break;
      default:
        svg += rect(13, 21, 86, 52, paint('dark'), 6, rim) +
          rect(21, 29, 70, 22, paint('screen'), 2, ink) +
          path('M26 63h30m-30 4h20', 'none', rim, .8);
    }
    return { w, h, svg: svg + led(x, y), powerLed: { x, y } };
  }

  function jack(frame, marking) {
    return rect(1, 1, 38, 28, paint(frame), 2.5, ink) +
      path('M4 4h32v19H26v4H14v-4H4z', paint('recess'), '#657785', .9) +
      path('M6 22h9v3h10v-3h9', 'none', '#748494', .85) +
      times(8, i => {
        const x = 7.4 + i * 3.6;
        return path(`M${x} 6v5l-1 3.1`, 'none', paint('gold'), 1.15);
      }) + (marking ? label(8, 20.5, marking, 5.2, marking === 'PoE' ? '#ffd16e' : '#9eeaff', .38) : '');
  }

  function pinBlock(columns, y, x, spacing, radius) {
    return times(columns, i => circle(x + i * spacing, y, radius, paint('gold'), '#3e332a', .35));
  }

  function portSocket(kind, w, h) {
    let svg;
    switch (kind) {
      case 'rj45':
      case 'rj45-poe':
      case 'console':
        svg = jack(kind === 'console' ? 'sky' : 'steel', { 'rj45-poe': 'PoE', console: 'CON' }[kind]);
        break;
      case 'sfp':
      case 'sfp-mm':
      case 'sfp-sm':
      case 'qsfp': {
        const wide = kind === 'qsfp';
        svg = rect(1, 3, 38, 24, paint('steel'), 2, ink) +
          rect(4, 6, 32, 18, paint('recess'), 1, '#6d7f90') +
          times(wide ? 9 : 6, i => rect(5.5 + i * (wide ? 3.4 : 5.3), 4, 2, 1, '#3c4c59', .25)) +
          path('M5 24h30M5 7h30', 'none', glint, .65, .6) +
          screw(2.8, 15, .95) + screw(37.2, 15, .95);
        if (kind === 'sfp-mm' || kind === 'sfp-sm') {
          const mm = kind === 'sfp-mm';
          svg += rect(5.5, 7.5, 29, 15, paint(mm ? 'aqua' : 'blue'), 1.25, ink, .6) +
            times(2, i => rect(8 + i * 15, 10, 9, 8.5, paint('recess'), 1, rim, .6)) +
            circle(12.5, 14, 1.8, '#090e15', '#bdd4dd', .55) +
            circle(27.5, 14, 1.8, '#090e15', '#bdd4dd', .55) +
            label(17.2, 21.3, mm ? 'MM' : 'SM', 3.4);
        } else {
          svg += path('M7 10h26v10H7z M8 21h24', 'none', '#455665', .8) +
            times(wide ? 14 : 9, i => rect(9 + i * (wide ? 1.65 : 2.65), 17, .75, 2.4, paint('gold'), .2));
        }
        break;
      }
      case 'serial':
        svg = rect(1, 3, 38, 24, paint('dark'), 2, rim) + screw(4, 15) + screw(36, 15) +
          path('M6 7h28l-3.1 16H9.1z', paint('steel'), ink) +
          path('M8.5 9h23l-2.2 12h-18.6z', paint('recess'), '#687886', .65) +
          pinBlock(9, 11, 11, 2.25, .6) + pinBlock(9, 15, 11, 2.25, .6) + pinBlock(8, 19, 12.12, 2.25, .6);
        break;
      case 'sc':
        svg = rect(1, 2, 38, 26, paint('steel'), 2, ink) +
          screw(4, 15, 1.25) + screw(36, 15, 1.25) +
          rect(7, 4, 26, 22, paint('blue'), 1.4, '#244c77') +
          rect(11, 6, 18, 18, paint('recess'), 1, '#81b5e3', .65) +
          path('M13 8h5v2h4V8h5v14H13z', paint('blue'), '#143957', .75) +
          path('M15 12h10m-10 2.5h10m-10 2.5h10m-10 2.5h10', 'none', '#a8d5fc', .7, .7);
        break;
      case 'db9':
        svg = rect(1, 5, 38, 20, paint('steel'), 2, ink) +
          path('M7 7h26l-3.5 16h-19z', paint('chrome'), '#536776', .85) +
          path('M9.5 9h21l-2.8 12H12.3z', paint('recess'), '#869aaa', .65) +
          pinBlock(5, 12.5, 12.8, 3.6, 1.05) + pinBlock(4, 17.3, 14.6, 3.6, 1.05) +
          [4.3, 35.7].map(x =>
            path(`M${x - 2.2} 15l1.1-2h2.2l1.1 2-1.1 2h-2.2z`, paint('chrome'), '#425463', .6) +
            circle(x, 15, .85, ink)).join('');
        break;
      case 'usb':
        svg = rect(1, 5, 38, 20, paint('steel'), 2, ink) +
          rect(4, 8, 32, 14, paint('recess'), 1, '#8799a6') +
          rect(6, 10, 28, 5.5, paint('blue'), .8, '#35527a', .6) +
          times(4, i => rect(10 + i * 5.6, 12, 2.6, 2.5, paint('gold'), .35)) +
          path('M6 20h28', 'none', '#657582', .7);
        break;
      case 'coax':
        svg = path('M7 15l6-11h14l6 11-6 11H13z', paint('chrome'), ink) +
          circle(20, 15, 10, paint('steel'), '#425463') +
          circle(20, 15, 7.6, paint('recess'), '#8596a7') +
          circle(20, 15, 6, 'none', '#c4d2dd', .75) +
          circle(20, 15, 4.7, '#c6bda8', '#78838b', .75) +
          circle(20, 15, 2, '#0b1118', paint('gold'), .85) +
          path('M13 5h14m-13 20h12', 'none', glint, .7, .66);
        break;
      case 'wifi':
        svg = rect(1, 1, 38, 28, paint('dark'), 4, rim) +
          path('M8 11q12-11 24 0M12 15q8-7 16 0m-12 4q4-3 8 0', 'none', '#a8d7f2', 1.65) +
          circle(20, 23, 1.55, '#a8d7f2');
        break;
      case 'power':
        svg = rect(1, 1, 38, 28, paint('dark'), 3, rim) +
          path('M5 7l5-3h20l5 3v18H5z', paint('recess'), '#8593a0') +
          path('M7 23h26', 'none', '#687b8c', .75) +
          [12, 20, 28].map((x, i) => rect(x - 1.35, i === 1 ? 8 : 13, 2.7, 7, paint('chrome'), .4, '#a3aeb7', .45)).join('');
        break;
      default:
        svg = rect(1, 3, 38, 24, paint('dark'), 3, rim) +
          rect(5, 7, 30, 16, paint('recess'), 2, '#637281', .75);
    }
    const width = Number.isFinite(w) && w > 0 ? w : 40;
    const height = Number.isFinite(h) && h > 0 ? h : 30;
    return group(`scale(${width / 40} ${height / 30})`, svg);
  }

  function jacket(color, y = 33, height = 13, length = 61) {
    return rect(-7, y - height / 2, length + 7, height, paint(color), height / 2, ink, 1.05) +
      path(`M0 ${y - height / 2 + 2.1}h${length - 4}`, 'none', glint, .85, .44);
  }

  function boot(color, x, end, y, narrow, wide, ribs) {
    return path(`M${x} ${y - narrow}H${x + 7}L${end - 11} ${y - wide}H${end}V${y + wide}H${end - 11}L${x + 7} ${y + narrow}H${x}z`,
      paint(color), ink, .95) +
      times(ribs, i => {
        const xx = x + 3 + i * (end - x - 13) / ribs;
        const height = narrow - 1 + (wide - narrow) * i / ribs;
        return path(`M${xx} ${y - height}v${2 * height}`, 'none', ink, 1.15, .68) +
          path(`M${xx + 1.2} ${y - height + .5}v${height}`, 'none', glint, .65, .33);
      }) +
      path(`M${end - 10} ${y - wide + 2}h8`, 'none', glint, .85, .49);
  }

  const orangePair = ['#ffdaaf', '#ed7a2c'];
  const greenPair = ['#d3f0b0', '#4ab36c'];
  const bluePair = ['#c5e1fc', '#4284c7'];
  const brownPair = ['#eedac7', '#986451'];
  const wireOrders = {
    straight: [...orangePair, greenPair[0], bluePair[1], bluePair[0], greenPair[1], ...brownPair],
    crossover: [...greenPair, orangePair[0], bluePair[1], bluePair[0], orangePair[1], ...brownPair],
    console: [...brownPair].reverse().concat(greenPair[1], bluePair, greenPair[0], [...orangePair].reverse())
  };

  function rjPlug(cable) {
    const consoleCable = cable === 'console';
    const color = { straight: 'blue', crossover: 'orange', console: 'sky' }[cable];
    return jacket(color, 33, consoleCable ? 9 : 15) +
      boot(color, 30, 73, 33, consoleCable ? 5.5 : 8.8, 12.3, 7) +
      path('M65 19l10-5h55l6 5v25l-5 5H65z', '#c4e8fb', ink, 1.1, .9) +
      path('M66 20h69v23l-5 5H66z', paint('glass'), '#8daabb', .85) +
      rect(70, 21, 59, 23, '#334f63', 1.7, '#526d81', .6) +
      wireOrders[cable].map((wire, i) => {
        const y = 23.7 + i * 2.57;
        return path(`M70 ${29.3 + i * 1.15}c11 0 15 ${y - (29.3 + i * 1.15)} 25 ${y - (29.3 + i * 1.15)}h23`, 'none', '#172b39', 2.35) +
          path(`M70 ${29.3 + i * 1.15}c11 0 15 ${y - (29.3 + i * 1.15)} 25 ${y - (29.3 + i * 1.15)}h23`, 'none', wire, 1.38) +
          rect(115.5, y - .86, 15 + i * .35, 1.72, paint('gold'), .34, '#7b542c', .3) +
          path(`M118 ${y - .38}h10`, 'none', '#fff1be', .38, .85);
      }).join('') +
      path('M68 21h65v22h-6l-9-18H68z', '#e7f7ff', 'none', 1, .21) +
      path('M66 19h68m-67 28h63m1-24v19m3-22v23', 'none', '#f0f9ff', .74, .82) +
      path('M78 15l8-6h10l4 4h19l5 2h7v4h-13l-21-3-15 2z', paint('glass'), '#536f80', .85, .96) +
      path('M81 15l6-5h8l4 4h20l4 1', 'none', '#fff', .85, .9) +
      (consoleCable ? rect(4, 23.5, 25, 16, paint('sky'), 2, '#2b7293', .7) +
        label(6.6, 33, 'CONSOLA', 4.2, '#103a4f', .06) : '');
  }

  function ferrule(x, y, length = 12) {
    return rect(x, y - 2.8, length, 5.6, paint('white'), 1, '#687a86', .65) +
      path(`M${x + 2} ${y - 1.64}h${length - 3}`, 'none', '#fff', .55) +
      ellipse(x + length - .8, y, .85, 2.1, '#d4dfe8', '#9cabb4') +
      circle(x + length - .66, y, .44, '#344858');
  }

  function lcPlug(mm) {
    const cableColor = mm ? 'aqua' : 'yellow';
    const plugColor = mm ? 'aqua' : 'blue';
    const plugs = [23, 43].map(y =>
      jacket(cableColor, y, 7, 50) +
      boot(plugColor, 39, 78, y, 4.8, 7.8, 6) +
      rect(72, y - 7.6, 42, 15.2, paint(plugColor), 1.7, ink) +
      rect(105, y - 5.8, 19, 11.6, paint(plugColor), 1.1, ink, .8) +
      ferrule(122, y, 12) +
      path(`M74 ${y - 5.5}h37m-34 11h29m6-11h10`, 'none', glint, .65, .5) +
      times(3, i => rect(90 + i * 3.4, y - 2, 1.6, 4, '#142d40', .35)) +
      path(`M93 ${y - 7.5}l5-4h11l3 2h9v2h-18l-5 2z`, paint(plugColor), ink, .7)
    ).join('');
    return plugs + rect(79, 19, 8, 28, paint(plugColor), 2, ink, .9) +
      rect(80.5, 20.7, 1.3, 24.3, glint, .6) +
      label(92, 26, 'A', 4.9) + label(92, 46, 'B', 4.9) +
      path('M85 17l7-6h16l3 2h8v3h-15l-11 3h-8z', paint(plugColor), ink, .8) +
      path('M92 13h15', 'none', glint, .8, .75);
  }

  function scPlug() {
    return jacket('yellow', 33, 9) + boot('blue', 33, 73, 33, 5, 10, 6) +
      path('M68 20l9-5h43l6 5v27l-6 4H77l-9-5z', paint('blue'), ink) +
      path('M76 20l6-4h38l5 4z', '#72b6f5', '#4e86ba', .75) +
      rect(78, 20, 47, 27, paint('blue'), 1.5, '#153554') +
      rect(112, 23, 14, 20, paint('white'), 1.2, ink, .85) +
      rect(118, 27, 11, 12, paint('steel'), 1.3, ink, .7) + ferrule(126, 33, 11) +
      times(6, i => rect(81 + i * 4.5, 24, 2.15, 19, '#173e67', .65)) +
      path('M78 45h31m-30-24h31', 'none', glint, .72, .6) +
      label(96, 36, 'SC', 6.4);
  }

  function serialPlug() {
    return jacket('wine', 33, 13) + boot('wine', 29, 69, 33, 7.5, 12, 6) +
      path('M60 26l12-11h38l7 7v24l-7 6H72L60 43z', paint('wine'), ink) +
      path('M73 17h36l6 4H70z', '#d07164', '#763834', .6) +
      rect(73, 21, 42, 27, paint('dark'), 2.5, '#753e38') +
      label(78, 32, 'SMART', 5.3, '#dce4ec', .55) + label(78, 40, 'SERIAL', 5.3, '#dce4ec', .44) +
      path('M109 20h16l10 5v17l-10 5h-16z', paint('steel'), ink) +
      path('M124 23l10 3v15l-10 3z', paint('recess'), '#8493a0', .75) +
      times(3, row => times(row === 2 ? 8 : 9, i => circle(125.4 + i * .92, 28.5 + row * 4.25, .37, '#f4cc76'))) +
      rect(105, 16, 20, 4, paint('chrome'), 1.5, '#314558', .8) +
      rect(105, 46, 20, 4, paint('chrome'), 1.5, '#314558', .8) +
      screw(111, 18, 1.3) + screw(111, 48, 1.3);
  }

  function coaxPlug() {
    return jacket('black', 33, 15) +
      rect(44, 22, 29, 22, paint('chrome'), 2.2, ink) +
      times(8, i => path(`M${48 + i * 2.6} 23v20`, 'none', '#465a69', .75)) +
      rect(69, 24, 17, 18, paint('steel'), 1, ink) +
      path('M80 24l8-7h25l8 7v18l-8 7H88l-8-7z', paint('chrome'), ink) +
      path('M80 24h41v18H80z', paint('steel'), '#6c7d8b', .8) +
      path('M88 18h25l7 5H81z', '#dfe9ef', 'none', 1, .45) +
      path('M82 26h36m-36 14h36', 'none', '#eff7ff', .68, .75) +
      ellipse(119, 33, 6.8, 11, paint('steel'), ink) +
      ellipse(120, 33, 4.7, 8.5, paint('recess'), '#95a6b1') +
      path('M120 26c-4 0-5 13 0 14m2-13c-4 0-5 11 0 12', 'none', '#8e9da8', .75) +
      ellipse(119, 33, 2.4, 4.4, '#ebe0c2', '#8d8a7b') +
      path('M119 33h17', 'none', '#624624', 2.35) + path('M120 32.7h16', 'none', '#eac185', 1.15);
  }

  function dacPlug() {
    return jacket('black', 34, 15) + boot('black', 26, 63, 34, 8, 11.5, 7) +
      path('M58 25l11-8h58l8 6v19l-7 6H58z', paint('chrome'), ink) +
      path('M68 24l4-6h55l7 5z', '#d8e2eb', '#8b9baf', .75) +
      rect(63, 24, 68, 23, paint('steel'), 2, '#6c7d8b', .85) +
      rect(71, 27.5, 32, 15.5, '#e1e9ee', 1.6, '#92a0a9', .7) +
      label(73.5, 34, 'SFP+ DAC', 5.1, '#273c4d', .11) +
      path('M74 37h21m-21 2h16', 'none', '#6f8290', .62) +
      screw(109, 35, 1.55) + rect(116, 27, 11.7, 17, paint('dark'), 1, ink, .7) +
      rect(125, 29, 11, 12, '#587269', .8, ink, .6) +
      times(7, i => rect(129, 30 + i * 1.48, 6.5, .82, paint('gold'), .2)) +
      path('M74 46h-9l-12 4H29q-5 3 0 6h28l14-5h7v-4z M32 51h15v3H32z', paint('blue'), ink, .8) +
      path('M48 51h8l12-4h8', 'none', '#92ceff', .72, .8);
  }

  function powerPlug() {
    return jacket('black', 33, 15) + boot('black', 29, 69, 33, 8, 12, 7) +
      path('M62 23l12-8h45l13 7v22l-5 6H76l-14-6z', paint('black'), rim) +
      path('M69 22l7-5h43l10 5z', '#647382', '#8293a3', .7) +
      rect(77, 23, 35, 23, paint('dark'), 2, ink, .7) +
      times(5, i => path(`M${80 + 3 * i} 26v17`, 'none', '#111a22', 1.3)) +
      label(96, 35, 'C13', 5.3, '#c9d4db') +
      path('M114 24l7-4h8l7 5v19l-5 4h-17z', paint('dark'), '#748697', .9) +
      path('M119 27l4-3h5l5 3v15l-3 3h-11z', paint('recess'), '#4e6373', .75) +
      [121.2, 125.8, 130.3].map((x, i) => rect(x, i === 1 ? 27 : 33, 1.5, 6, '#0a1018', .4, '#9a8b6a', .45)).join('');
  }

  function connector(cable) {
    let svg;
    switch (cable) {
      case 'straight':
      case 'crossover':
      case 'console': svg = rjPlug(cable); break;
      case 'fiber-mm':
      case 'fiber-sm': svg = lcPlug(cable === 'fiber-mm'); break;
      case 'fiber-sc': svg = scPlug(); break;
      case 'serial': svg = serialPlug(); break;
      case 'coax': svg = coaxPlug(); break;
      case 'dac': svg = dacPlug(); break;
      case 'power': svg = powerPlug(); break;
      default:
        svg = jacket('black') + boot('dark', 32, 73, 33, 7, 11, 6) +
          rect(68, 21, 58, 24, paint('dark'), 3, rim) +
          rect(117, 24, 15, 18, paint('steel'), 1.3, ink);
    }
    return { w: 140, h: 60, svg: shadow(73, 53, 65, 6) + svg };
  }

  function connectorMini(cable) {
    return { w: 40, h: 22, svg: group('scale(.285714 .366667)', connector(cable).svg) };
  }

  function logo() {
    return '<svg xmlns="http://www.w3.org/2000/svg" width="220" height="48" viewBox="0 0 220 48" role="img" aria-label="NetForge">' +
      rect(2, 3, 42, 42, '#11283b', 10, '#397b9a') +
      path('M11 12h24v17h-7v7H18v-7h-7z', '#1d425a', '#8bdafa', 1.45) +
      path('M14 13h18m-12 19h6', 'none', '#dbf4ff', .65, .85) +
      times(8, i => path(`M${14.6 + i * 2.4} 15.5v5`, 'none', '#f1c970', 1.05)) +
      circle(23, 26, 2.3, '#66dcff') +
      '<text x="54" y="35" fill="currentColor" font-family="system-ui,sans-serif" font-weight="800" font-size="35" letter-spacing="-1.45">NetForge</text></svg>';
  }

  window.ART = { defs, deviceIcon, portSocket, connector, connectorMini, logo };
})();
