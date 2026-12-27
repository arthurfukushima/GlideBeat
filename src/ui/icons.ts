const svg = (body: string, box = 24) => `<svg viewBox="0 0 ${box} ${box}" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const ICON = {
  pause: svg('<path d="M8.5 5v14M15.5 5v14" stroke-width="3.6"/>'),
  play: svg('<path d="M8 5.2v13.6L19 12z" fill="currentColor"/>'),
  back: svg('<path d="M15 5l-7 7 7 7"/>'),
  retry: svg('<path d="M19.5 12a7.5 7.5 0 1 1-2.4-5.5"/><path d="M19.8 3.8v4h-4"/>'),
  settings: svg('<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.2"/><circle cx="9" cy="17" r="2.2"/>'),
  help: svg('<circle cx="12" cy="12" r="8.5"/><path d="M9.7 9.6a2.4 2.4 0 1 1 3.4 2.2c-.8.4-1.1.9-1.1 1.7"/><path d="M12 16.6v.01"/>'),
  style: svg('<path d="M12 9.5c0-1.6 2.3-1.7 2.3-3.6a2.3 2.3 0 0 0-4.6 0"/><path d="M12 9.5l8.6 6.4c1 .8.5 2.3-.8 2.3H4.2c-1.3 0-1.8-1.5-.8-2.3z"/>'),
  fist: svg('<path d="M6 11V8.2a1.7 1.7 0 0 1 3.4 0V7a1.7 1.7 0 0 1 3.4 0v.4a1.7 1.7 0 0 1 3.4 0v1a1.6 1.6 0 0 1 3.1.6V14a5.6 5.6 0 0 1-5.6 5.6h-2.3A5.5 5.5 0 0 1 6 14.200z" fill="currentColor" stroke="none"/><path d="M6 12h6.500a1.900 1.900 0 0 1 0 3.800H10" stroke="#0a0d2a" stroke-width="1.7"/>'),
  boss: svg('<path d="M4.2 3.2c.2 3.200 1.400 5 3.300 5.900A7 7 0 0 1 12 7.600a7 7 0 0 1 4.500 1.500c1.900-.9 3.100-2.700 3.300-5.900 1.900 3.600 1.500 7.200-.9 9.600.4 3.800-1.500 6.100-3.600 7.800h-6.600c-2.100-1.700-4-4-3.600-7.800-2.400-2.400-2.800-6-.9-9.600z" fill="currentColor" stroke="none"/><path d="M8 13.200l2.800 1.300M16 13.200l-2.800 1.300" stroke="#0a0d2a" stroke-width="1.900"/>'),
  heart: svg('<path d="M12 19.5S4.5 15 4.5 9.6A3.9 3.9 0 0 1 12 8a3.9 3.9 0 0 1 7.5 1.6C19.5 15 12 19.5 12 19.5z" fill="currentColor" stroke="none"/>'),
};

/** Small generated cover for each song. */
export function cover(id: string, [a, b]: [string, string]) {
  const g = `<defs><linearGradient id="g-${id}" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="64" height="64" fill="#0a0d2a"/>`;
  const art: Record<string, string> = {
    'candy-static': `<circle cx="22" cy="24" r="15" fill="url(#g-${id})"/><circle cx="45" cy="41" r="11" fill="${b}" opacity=".85"/><circle cx="18" cy="50" r="5" fill="#fff"/><circle cx="49" cy="17" r="4" fill="${a}"/><path d="M30 60c6-9 14-3 20-11" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round"/>`,
    'neon-skyline': `<circle cx="32" cy="27" r="15" fill="url(#g-${id})"/>${[[4, 38], [13, 28], [22, 42], [31, 34], [40, 44], [49, 30]].map(([x, y]) => `<rect x="${x}" y="${y}" width="8" height="${64 - y}" fill="#0a0d2a" stroke="${a}" stroke-width="1.6"/>`).join('')}`,
    'hyperglide': [0, 1, 2, 3].map((i) => `<path d="M${2 + i * 13} 10l14 22-14 22" fill="none" stroke="${i % 2 ? b : a}" stroke-width="${7 - i}" stroke-linejoin="round" stroke-linecap="round" opacity="${0.55 + i * 0.15}"/>`).join(''),
    'dial-up-heart': `<path d="M32 46S12 34 12 21a10 10 0 0 1 20-4 10 10 0 0 1 20 4c0 13-20 25-20 25z" fill="url(#g-${id})"/><path d="M32 46c0 5-6 3-6 7s6 4 8 1 6-4 8 0 7 3 9-1 7-2 9 1" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/><path d="M20 21a5 5 0 0 1 5-5" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round"/>`,
    'velvet-rope': `${[[13, 14], [32, 9], [51, 14]].map(([x, y]) => `<path d="M${x} ${y - 5}l1.6 3.4 3.4 1.6-3.4 1.6-1.6 3.4-1.6-3.4-3.4-1.6 3.4-1.6z" fill="#fff"/>`).join('')}<path d="M12 30q20 28 40 0" fill="none" stroke="${a}" stroke-width="7" stroke-linecap="round"/>${[12, 52].map((x) => `<path d="M${x} 28v28M${x - 6} 57h12" stroke="${b}" stroke-width="4" stroke-linecap="round"/><circle cx="${x}" cy="26" r="5" fill="${b}"/>`).join('')}`,
    'verano-04': `<circle cx="38" cy="30" r="17" fill="url(#g-${id})"/><path d="M0 50q8-6 16 0t16 0 16 0 16 0v14H0z" fill="${b}"/><path d="M17 54q5-16 1-32" fill="none" stroke="#fff" stroke-width="3.6" stroke-linecap="round"/><path d="M18 22q-11-7-17 4M18 22q-5-12-14-9M18 22q4-13 14-8M18 22q12-5 16 7" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"/>`,
    'mirrorball': `<path d="M32 0v13" stroke="#fff" stroke-width="2"/><circle cx="32" cy="34" r="21" fill="url(#g-${id})"/><path d="M11 34h42M14 23h36M14 45h36M32 13v42M32 13q-22 21 0 42M32 13q22 21 0 42" fill="none" stroke="#0a0d2a" stroke-width="1.8"/><path d="M23 20l2 4 4 2-4 2-2 4-2-4-4-2 4-2z" fill="#fff"/>`,
    'midnight-arcade': `<path d="M15 6h34v14l-3 14 5 7v19H13V41l5-7-3-14z" fill="url(#g-${id})"/><rect x="20" y="12" width="24" height="18" rx="2" fill="#0a0d2a"/><path d="M25 26v-5h4v-4h6v4h4v5" fill="none" stroke="#fff" stroke-width="2.4"/><path d="M24 43v-6" stroke="#0a0d2a" stroke-width="2.6"/><circle cx="24" cy="36" r="3" fill="#fff"/><circle cx="35" cy="41" r="2.6" fill="#0a0d2a"/><circle cx="43" cy="41" r="2.6" fill="#0a0d2a"/>`,
    'gold-shoes': `<path d="M10 20c5 3 11 3 15-1 3 9 10 14 20 16 7 1 11 4 11 11H10z" fill="url(#g-${id})"/><path d="M8 46h49v3a4 4 0 0 1-4 4H12a4 4 0 0 1-4-4z" fill="#fff"/><path d="M27 29l6-5M32 33l6-5M38 36l5-5" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/><path d="M47 9l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#fff"/><path d="M57 24l1 2.5 2.5 1-2.5 1-1 2.5-1-2.5-2.5-1 2.5-1z" fill="${a}"/>`,
    'last-bell': `<path d="M32 11c-10 0-15 7-15 17 0 9-3 13-6 16h42c-3-3-6-7-6-16 0-10-5-17-15-17z" fill="url(#g-${id})"/><circle cx="32" cy="10" r="3.4" fill="${b}"/><path d="M26 48a6 6 0 0 0 12 0z" fill="#fff"/><path d="M9 18q-5 8-2 17M55 18q5 8 2 17" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/><path d="M35 18l-8 12h7l-4 10 10-13h-7z" fill="#fff"/>`,
    'corner-store-moon': `<circle cx="45" cy="17" r="11" fill="${a}"/><circle cx="50" cy="13" r="9" fill="#0a0d2a"/><circle cx="14" cy="12" r="1.6" fill="#fff"/><circle cx="26" cy="20" r="1.2" fill="#fff"/><path d="M10 38h44v22H10z" fill="${b}"/><path d="M8 30h48l3 10H5z" fill="#fff"/>${[14, 32, 50].map((x) => `<path d="M${x - 4} 30h8l1 10H${x - 5}z" fill="url(#g-${id})"/>`).join('')}<rect x="15" y="45" width="19" height="10" rx="1" fill="${a}"/><path d="M40 60V45h9v15z" fill="#0a0d2a"/>`,
    'checkerboard-sunday': `<g transform="rotate(-14 32 32)">${Array.from({ length: 16 }, (_, i) => `<rect x="${10 + (i % 4) * 11}" y="${10 + Math.floor(i / 4) * 11}" width="11" height="11" fill="${(i + Math.floor(i / 4)) % 2 ? '#0a0d2a' : '#fff'}"/>`).join('')}<rect x="10" y="10" width="44" height="44" fill="none" stroke="${a}" stroke-width="3"/></g><circle cx="47" cy="17" r="10" fill="#ffe14d"/><path d="M47 2v3M62 17h-3M57.6 6.4l-2 2M57.6 27.6l-2-2" stroke="#ffe14d" stroke-width="2.6" stroke-linecap="round"/>`,
    'raise-the-roof-off': `${[[32, 2], [16, 6], [48, 6], [5, 17], [59, 17]].map(([x, y]) => `<path d="M32 38L${x} ${y}" stroke="${a}" stroke-width="3.4" stroke-linecap="round"/>`).join('')}<path d="M14 38h36v22H14z" fill="${b}"/><path d="M27 60V50a5 5 0 0 1 10 0v10z" fill="#0a0d2a"/><path d="M9 31l21-19 25 12-4 5-20-9-17 16z" fill="#fff"/><path d="M14 38h36" stroke="${a}" stroke-width="3"/>`,
    'lanterns-on-the-harbor': `<circle cx="32" cy="29" r="24" fill="${a}" opacity=".18"/><path d="M23 17a9 9 0 0 1 18 0" fill="none" stroke="#fff" stroke-width="2.6"/><path d="M24 16h16l3 5H21z" fill="${b}"/><rect x="23" y="21" width="18" height="19" rx="3" fill="url(#g-${id})"/><path d="M32 25q6 6 0 12-6-6 0-12z" fill="#fff"/><path d="M20 40h24v4H20z" fill="${b}"/><path d="M0 52q8-6 16 0t16 0 16 0 16 0M0 60q8-6 16 0t16 0 16 0 16 0" fill="none" stroke="${b}" stroke-width="3" stroke-linecap="round"/>`,
    'copy-my-move': `${[[22, b, 0.75], [38, a, 1]].map(([x, c, o]) => `<g transform="translate(${x} 0)" opacity="${o}" stroke="${c}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" fill="none"><circle cx="2" cy="14" r="5" fill="${c}" stroke="none"/><path d="M-10 14l5 11h12l8-9M1 25v13l-8 7 1 12M1 38l9 6 5 11"/></g>`).join('')}<path d="M6 60h52" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/>`,
  };
  return `<svg viewBox="0 0 64 64" class="cover" aria-hidden="true">${g}${art[id] ?? ''}</svg>`;
}

/** Results badge in the spirit of the reference: three stars over an ornate neon frame. */
export function badge(lines: [string, string, string], stars: number) {
  const star = (x: number, y: number, s: number, on: boolean, i: number) =>
    `<g transform="translate(${x} ${y}) scale(${s})"><path class="star ${on ? 'on' : ''}" style="--i:${i}" d="M0-22 6.6-7.4 22-5.6 10.6 5.4 13.4 21 0 13.4-13.4 21-10.6 5.4-22-5.6-6.6-7.4z"/></g>`;
  const swirl = (sx: number, sy: number) => `<g transform="translate(160 88) scale(${sx} ${sy})"><path d="M148 14c10-2 14-14 5-19-8-4-15 5-9 11M150 28c14 2 22-10 17-20M122 46c14 6 28-2 28-16" /></g>`;
  return `<svg viewBox="0 0 320 172" class="badge" role="img" aria-label="${lines.join(' ')}">
    <defs>
      <linearGradient id="bd" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#5ff0ff"/><stop offset=".5" stop-color="#ffb8f0"/><stop offset="1" stop-color="#ffc861"/></linearGradient>
      <linearGradient id="gold" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#fff7c2"/><stop offset=".5" stop-color="#ffd34d"/><stop offset="1" stop-color="#ff9a2e"/></linearGradient>
      <linearGradient id="hot" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#fff0c0"/><stop offset=".55" stop-color="#ff9fb8"/><stop offset="1" stop-color="#ff5fb4"/></linearGradient>
      <linearGradient id="ice" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#fff"/><stop offset=".55" stop-color="#8feaff"/><stop offset="1" stop-color="#5a9bff"/></linearGradient>
    </defs>
    <g class="orn" fill="none" stroke="url(#bd)" stroke-width="3" stroke-linecap="round">${swirl(1, 1)}${swirl(-1, 1)}${swirl(1, -0.9)}${swirl(-1, -0.9)}</g>
    <path d="M46 50Q160 28 274 50Q290 53 290 68V132Q290 148 274 150Q160 162 46 150Q30 148 30 132V68Q30 53 46 50Z" fill="#17105acc" stroke="url(#bd)" stroke-width="4.5"/>
    <path d="M52 58Q160 38 268 58Q280 60 280 72V128Q280 140 268 142Q160 153 52 142Q40 140 40 128V72Q40 60 52 58Z" fill="none" stroke="#ffffff55" stroke-width="1.4"/>
    ${star(98, 40, 1.05, stars > 1, 1)}${star(222, 40, 1.05, stars > 2, 2)}${star(160, 30, 1.45, stars > 0, 0)}
    <text x="160" y="82" class="b1">${lines[0]}</text><text x="160" y="113" class="b2" textLength="${Math.min(218, lines[1].length * 21)}" lengthAdjust="spacingAndGlyphs">${lines[1]}</text><text x="160" y="138" class="b1">${lines[2]}</text>
  </svg>`;
}
