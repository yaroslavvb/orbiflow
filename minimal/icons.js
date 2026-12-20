// The pattern toolbar symbols from src/page.template.html, on the same 20-unit grid.
const rings = (...radii) => [7.6, ...radii].map(r => `<circle cx="10" cy="10" r="${r}"/>`).join('');
const ring = rings();
const point = (y) => `<circle cx="10" cy="${y}" r="1" fill="currentColor" stroke="none"/>`;
const paths = {
  book: 'M10 5.6C8.4 4.5 6.4 4 3.4 4.1v10.6c3-.1 5 .4 6.6 1.5 1.6-1.1 3.6-1.6 6.6-1.5V4.1c-3-.1-5 .4-6.6 1.5zM10 5.6v10.6',
  go: 'M7.4 10h9M12.8 6.2 16.6 10l-3.8 3.8M3.6 6.2h4.6M2 10h2.6M3.6 13.8h4.6',
  center: 'M10 1.8v3.2M10 15v3.2M1.8 10h3.2M15 10h3.2',
  full: 'M3.5 7.5v-4h4M12.5 3.5h4v4M16.5 12.5v4h-4M7.5 16.5h-4v-4',
  exit: 'M3.5 7.5h4v-4M12.5 3.5v4h4M16.5 12.5h-4v4M7.5 16.5v-4h-4',
  marks: 'M10 5 6.5 3 3 5v4l3.5 2L10 9zM10 5l3.5-2L17 5v4l-3.5 2L10 9M6.5 11v4l3.5 2 3.5-2v-4',
  play: 'M6.5 4.25v11.5L15.75 10z',
  pause: 'M5.75 4.5h2.5v11h-2.5zM11.75 4.5h2.5v11h-2.5z',
  close: 'M5 5l10 10M15 5 5 15',
  layers: 'M10 2.8l7.2 3.7L10 10.2 2.8 6.5zM2.8 10l7.2 3.7 7.2-3.7M2.8 13.5l7.2 3.7 7.2-3.7',
  orbit: 'M14 4.2c-2.4.6-5.2 2.2-7.7 4.7-3.3 3.3-4.8 6.7-3.4 8.1s5-.2 8.2-3.4 4.2-5.1 4.7-7.3',
  time: 'M10 6.4V10l2.6 1.8',
  info: 'M10 9.3v4.5',
  disc: 'M10 2.4A13.16 13.16 0 0 1 3.42 13.8A13.16 13.16 0 0 1 16.58 13.8A13.16 13.16 0 0 1 10 2.4',
  uhp: 'M2.5 16.5h15M6 3.5v13M14 3.5v13M6 16.5a4 4 0 0 1 8 0',
  klein: 'M10 2.4 3.42 13.8h13.16z',
  soft: 'M10 5.29A8.16 8.16 0 0 1 5.92 12.36A8.16 8.16 0 0 1 14.08 12.36A8.16 8.16 0 0 1 10 5.29',
  peirce: 'M10 2.8 17.2 10 10 17.2 2.8 10zM10 2.8v14.4M2.8 10h14.4',
  band: 'M2.4 3.2h15.2M2.4 16.8h15.2M3.94 16.8C3.94 10.52 16.06 10.52 16.06 16.8M3.94 16.8C3.94 11.19 10 8.81 10 3.2M16.06 16.8C16.06 11.19 10 8.81 10 3.2',
  plane: 'M10 3.5 3.07 15.5h13.86z',
  stereo: 'M2 15.4h16M10 4.2 2.6 15.4M10 4.2 17.4 15.4',
  globe: 'M2.4 10h15.2',
};
const detail = {
  info: ring + point(6.4), center: '<circle cx="10" cy="10" r="5.2"/>' + point(10),
  orbit: '<circle cx="15.6" cy="4.4" r="2"/><circle cx="10" cy="10" r="6.1"/>',
  disc: ring, klein: ring, stereo: '<circle cx="10" cy="9.8" r="5.6"/>',
  area: rings(4.4, 1.9), equi: rings(5.07, 2.53), log: rings(6.3, 4.3), soft: ring,
  peirce: '<rect x="2.8" y="2.8" width="14.4" height="14.4"/>',
  globe: ring + '<ellipse cx="10" cy="10" rx="3.3" ry="7.6"/>',
  time: '<g stroke-width="2.2"><path stroke="#26abfb" d="M12.07 2.79A7.5 7.5 0 0 1 17.28 11.81"/><path stroke="#fd8223" d="M15.21 15.40A7.5 7.5 0 0 1 4.79 15.40"/><path stroke="#46cd7c" d="M2.72 11.81A7.5 7.5 0 0 1 7.93 2.79"/></g>',
};
export function icon(name) {
  const fill = name === 'play' || name === 'pause' ? 'currentColor' : 'none';
  const path = paths[name] ? `<path d="${paths[name]}"/>` : '';
  return `<svg aria-hidden="true" viewBox="0 0 20 20" width="20" height="20" fill="${fill}" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${detail[name] || ''}${path}</svg>`;
}
