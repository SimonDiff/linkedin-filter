// Small pictures for the settings panel: what each option hides, and what a
// hidden item looks like. Plain SVG strings, drawn in LinkedIn's palette.
(function (root) {
  const W = 160;
  const H = 96;
  const svg = (body) => `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">${body}</svg>`;

  const BG = '#f4f2ee';
  const CARD = '#ffffff';
  const LINE = '#e0dfdc';
  const TEXT = '#c9c7c3';
  const DARK = '#8c8c8c';
  const BLUE = '#0a66c2';
  const PINK = '#fd2ec0';

  const card = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="${CARD}" stroke="${LINE}"/>`;
  const lines = (x, y, widths, gap = 7) => widths.map((w, i) => `<rect x="${x}" y="${y + i * gap}" width="${w}" height="3.5" rx="1.75" fill="${TEXT}"/>`).join('');
  const avatar = (cx, cy, r, fill = '#7a8cff') => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"/>`;
  const funnel = (x, y, s = 1, c = DARK) => `<path transform="translate(${x} ${y}) scale(${s})" d="M0 0h10l-3.8 4.4V8L3.8 9V4.4z" fill="none" stroke="${c}" stroke-width="1.2" stroke-linejoin="round"/>`;
  const post = (x, y, w, h, extra = '') => card(x, y, w, h) + avatar(x + 10, y + 10, 5) + lines(x + 19, y + 7, [36, 22], 5) + lines(x + 6, y + 21, [w - 12, w - 24, w - 40].filter((n) => n > 0).slice(0, Math.max(1, Math.floor((h - 24) / 7)))) + extra;

  // The collapsed line between two posts, or just the two posts.
  const modeCollapse = svg(
    `<rect width="${W}" height="${H}" fill="${BG}"/>` +
    post(14, 6, 132, 30) +
    `<rect x="14" y="41" width="132" height="14" rx="5" fill="${CARD}" stroke="${PINK}" stroke-width="1.2"/>` +
    funnel(19, 43.5, 0.9) + `<rect x="32" y="46.5" width="56" height="3.5" rx="1.75" fill="${DARK}"/><rect x="122" y="46" width="18" height="4.5" rx="2.25" fill="${BLUE}"/>` +
    post(14, 60, 132, 30),
  );
  const modeRemove = svg(
    `<rect width="${W}" height="${H}" fill="${BG}"/>` +
    post(14, 6, 132, 40) +
    post(14, 50, 132, 40),
  );

  const games = svg(
    `<rect width="${W}" height="${H}" fill="${BG}"/>` + card(30, 6, 100, 84) +
    `<rect x="38" y="13" width="54" height="5" rx="2.5" fill="${DARK}"/>` +
    `<rect x="38" y="24" width="48" height="42" rx="6" fill="none" stroke="${DARK}" stroke-width="1.2"/>` +
    [[46, 32, '#b7b8ff'], [62, 32, '#b7b8ff'], [78, 32, '#7ec8f5'], [46, 46, '#b7b8ff'], [62, 46, '#b7b8ff'], [78, 46, '#7ec8f5'], [46, 58, '#9fe39a'], [62, 58, '#7ec8f5'], [78, 58, '#7ec8f5']]
      .map(([cx, cy, f]) => avatar(cx, cy, 5, f)).join('') +
    lines(92, 36, [30, 26, 20], 6) +
    `<rect x="38" y="72" width="84" height="11" rx="5.5" fill="none" stroke="${DARK}"/>`,
  );

  const railAds = svg(
    `<rect width="${W}" height="${H}" fill="${BG}"/>` + card(30, 6, 100, 84) +
    `<text x="110" y="17" font-size="7" font-family="system-ui, sans-serif" fill="${DARK}">Ad ···</text>` +
    lines(44, 22, [72], 6) + avatar(66, 44, 10, PINK) + avatar(94, 44, 10, BLUE) +
    lines(52, 60, [56], 6) +
    `<rect x="58" y="70" width="44" height="12" rx="6" fill="none" stroke="${BLUE}" stroke-width="1.2"/>`,
  );

  const promoted = svg(
    `<rect width="${W}" height="${H}" fill="${BG}"/>` + card(14, 8, 132, 80) +
    `<rect x="22" y="16" width="16" height="16" rx="2" fill="#f5a623"/>` +
    lines(43, 17, [40], 5) +
    `<text x="43" y="31" font-size="7" font-family="system-ui, sans-serif" fill="${PINK}" font-weight="600">Promoted</text>` +
    lines(22, 40, [116, 100], 6) +
    `<rect x="22" y="54" width="116" height="26" rx="3" fill="#e8f0f9"/>`,
  );

  const suggested = svg(
    `<rect width="${W}" height="${H}" fill="${BG}"/>` + card(14, 8, 132, 80) +
    `<text x="22" y="19" font-size="7" font-family="system-ui, sans-serif" fill="${PINK}" font-weight="600">Suggested</text>` +
    `<line x1="22" y1="24" x2="138" y2="24" stroke="${LINE}"/>` +
    avatar(29, 35, 6) + lines(40, 31, [44, 28], 5) +
    lines(22, 48, [116, 108, 90, 70], 7),
  );

  const follow = svg(
    `<rect width="${W}" height="${H}" fill="${BG}"/>` + card(30, 6, 100, 84) +
    `<rect x="38" y="13" width="54" height="5" rx="2.5" fill="${DARK}"/>` +
    [26, 46, 66].map((y) => avatar(46, y + 6, 6, y === 46 ? '#222' : '#7a8cff') + lines(57, y + 2, [36, 26], 5) +
      `<rect x="57" y="${y + 12}" width="26" height="7" rx="3.5" fill="none" stroke="${DARK}"/>`).join(''),
  );

  const news = svg(
    `<rect width="${W}" height="${H}" fill="${BG}"/>` + card(30, 6, 100, 84) +
    `<rect x="38" y="13" width="54" height="5" rx="2.5" fill="${DARK}"/>` +
    [26, 40, 54, 68].map((y) => `<circle cx="41" cy="${y + 2}" r="1.6" fill="${DARK}"/>` + lines(46, y, [70, 40], 5)).join(''),
  );

  // Before → after.
  const face = (cx, cy) => avatar(cx, cy, 16, '#f2b8a0') + `<path d="M${cx - 16} ${cy - 2} a16 16 0 0 1 32 0 c-4-8-24-8-32 0z" fill="#5a3825"/>` +
    `<circle cx="${cx - 5}" cy="${cy + 1}" r="1.6" fill="#333"/><circle cx="${cx + 5}" cy="${cy + 1}" r="1.6" fill="#333"/><path d="M${cx - 5} ${cy + 7} q5 4 10 0" fill="none" stroke="#333" stroke-width="1.3"/>`;
  const silhouette = (cx, cy) => `<circle cx="${cx}" cy="${cy}" r="16" fill="#d9dde3"/><circle cx="${cx}" cy="${cy - 4}" r="6" fill="#a3abb5"/><path d="M${cx - 11} ${cy + 12}c1.5-6.5 6-9.5 11-9.5s9.5 3 11 9.5" fill="#a3abb5"/>`;
  const arrow = `<path d="M70 48h18m-5-5 5 5-5 5" fill="none" stroke="${DARK}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`;
  const avatars = svg(`<rect width="${W}" height="${H}" fill="${BG}"/>` + face(40, 48) + arrow + silhouette(120, 48));
  const logos = svg(
    `<rect width="${W}" height="${H}" fill="${BG}"/>` +
    `<rect x="24" y="32" width="32" height="32" rx="4" fill="#ff6a3d"/><path d="M32 56V42h8v4h8v10z" fill="#fff"/>` + arrow +
    `<rect x="104" y="32" width="32" height="32" rx="4" fill="#d9dde3"/><path d="M112 56V42h8v4h8v10z" fill="#a3abb5"/>`,
  );

  root.LF = Object.assign(root.LF || {}, {
    pictures: { modeCollapse, modeRemove, games, railAds, promoted, suggested, follow, news, avatars, logos },
  });
})(globalThis);
