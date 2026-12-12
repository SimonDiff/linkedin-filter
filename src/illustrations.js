// Small pictures for the settings panel: before and after, for the picture
// options. Plain SVG strings.
(function (root) {
  const W = 160;
  const H = 96;
  const svg = (body) => `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">${body}</svg>`;
  const BG = `<rect width="${W}" height="${H}" fill="#f4f2ee"/>`;
  const arrow = '<path d="M70 48h18m-5-5 5 5-5 5" fill="none" stroke="#8c8c8c" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>';

  // A profile photo, head and shoulders, the way LinkedIn crops them.
  const photo = (cx, cy, r) => {
    const id = `ph${cx}`;
    return `<defs><clipPath id="${id}"><circle cx="${cx}" cy="${cy}" r="${r}"/></clipPath></defs>` +
      `<g clip-path="url(#${id})">` +
      `<rect x="${cx - r}" y="${cy - r}" width="${2 * r}" height="${2 * r}" fill="#9ec9e8"/>` +
      // Jacket, shirt and collar.
      `<path d="M${cx - 22} ${cy + r} c0-12 8-17 22-18 c14 1 22 6 22 18z" fill="#2f3e57"/>` +
      `<path d="M${cx - 6} ${cy + 3} l6 8 l6-8 l2 16 h-16z" fill="#fff"/>` +
      `<path d="M${cx} ${cy + 11} l-2.2 3 l2.2 8 l2.2-8z" fill="#c0392b"/>` +
      // Neck, head, ears, hair.
      `<rect x="${cx - 4.5}" y="${cy - 2}" width="9" height="8" fill="#e0a98c"/>` +
      `<circle cx="${cx - 10}" cy="${cy - 9}" r="2.6" fill="#e0a98c"/><circle cx="${cx + 10}" cy="${cy - 9}" r="2.6" fill="#e0a98c"/>` +
      `<ellipse cx="${cx}" cy="${cy - 9}" rx="10" ry="11.5" fill="#f0bfa3"/>` +
      `<path d="M${cx - 10.5} ${cy - 10} c-1-10 4-14 10.5-14 c7 0 11.5 4 10.5 14 c-2-5-5-7-10.5-7 c-5 0-8.5 2-10.5 7z" fill="#4a3222"/>` +
      // Face.
      `<circle cx="${cx - 3.8}" cy="${cy - 9}" r="1.1" fill="#2b2b2b"/><circle cx="${cx + 3.8}" cy="${cy - 9}" r="1.1" fill="#2b2b2b"/>` +
      `<path d="M${cx - 3.2} ${cy - 3.5} q3.2 2.4 6.4 0" fill="none" stroke="#9a4a3a" stroke-width="1.1" stroke-linecap="round"/>` +
      '</g>' +
      `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#fff" stroke-width="2"/>`;
  };
  // The same grey head-and-shoulders the extension puts in its place.
  const silhouette = (cx, cy, r) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#d9dde3"/>` +
    `<circle cx="${cx}" cy="${cy - 4}" r="${r * 0.33}" fill="#a3abb5"/>` +
    `<path d="M${cx - r * 0.67} ${cy + r * 0.83}c1.5-7.5 6-11 ${r * 0.67}-11s${r * 0.67 - 1.5} 3.5 ${r * 0.67} 11z" fill="#a3abb5"/>` +
    `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#fff" stroke-width="2"/>`;

  const avatars = svg(BG + photo(40, 48, 24) + arrow + silhouette(120, 48, 24));

  // A made-up brand logo, then the grey page placeholder.
  const logos = svg(BG +
    '<defs><linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7b2ff7"/><stop offset="1" stop-color="#f107a3"/></linearGradient></defs>' +
    '<rect x="16" y="24" width="48" height="48" rx="8" fill="url(#lg)"/>' +
    '<path d="M28 60 L40 34 L52 60" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<circle cx="40" cy="53" r="3.5" fill="#fff"/>' +
    arrow +
    '<rect x="96" y="24" width="48" height="48" rx="8" fill="#d9dde3"/><path d="M108 62V38h16v8h10v16z" fill="#a3abb5"/>');

  root.LF = Object.assign(root.LF || {}, { pictures: { avatars, logos } });
})(globalThis);
