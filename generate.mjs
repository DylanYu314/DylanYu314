// Draws the profile: one rainy night, cut into slices so each part can be its own link.
// The skyline is real data. No dependencies. Run: GITHUB_TOKEN=... node generate.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const LOGIN = 'DylanYu314';
const QUERY = `query($login:String!){user(login:$login){contributionsCollection{contributionCalendar{totalContributions weeks{contributionDays{date contributionCount}}}}}}`;
async function load() {
  if (process.env.DATA) return JSON.parse(readFileSync(process.env.DATA, 'utf8'));
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST', headers: { authorization: `bearer ${process.env.GITHUB_TOKEN}`, 'content-type': 'application/json', 'user-agent': 'profile' },
    body: JSON.stringify({ query: QUERY, variables: { login: LOGIN } }),
  });
  const body = await res.json();
  if (!res.ok || body.errors) throw new Error(JSON.stringify(body.errors || body));
  return body;
}
// Counts by type sit in activity.json. The nightly job can't see private repos, so it only refreshes them if STATS_TOKEN is set.
const statsFile = new URL('./activity.json', import.meta.url);
let stats = JSON.parse(readFileSync(statsFile, 'utf8'));
if (process.env.STATS_TOKEN) {
  const count = async (kind, q) => {
    const res = await fetch(`https://api.github.com/search/${kind}?per_page=1&q=${encodeURIComponent(`author:${LOGIN} ${q}`)}`, { headers: { authorization: `bearer ${process.env.STATS_TOKEN}`, 'user-agent': 'profile' } });
    if (!res.ok) throw new Error(`${kind} ${res.status}`);
    return (await res.json()).total_count;
  };
  const [commits, notes, prs, merged, issues, closed] = [await count('commits', ''), await count('commits', '"vault backup"'), await count('issues', 'type:pr'), await count('issues', 'type:pr is:merged'), await count('issues', 'type:issue'), await count('issues', 'type:issue is:closed')];
  if (prs < stats.prs / 2) throw new Error('STATS_TOKEN cannot see the private repos: keeping the old numbers');
  stats = { commits: commits - notes, notes, prs, merged, issues, closed };
  writeFileSync(statsFile, JSON.stringify(stats, null, 2) + '\n');
}
const calendar = (await load()).data.user.contributionsCollection.contributionCalendar;
const weeks = calendar.weeks.slice(-53);
if (weeks.length < 50) throw new Error('short calendar: keeping the old pictures');

const b64 = (f) => readFileSync(new URL(`./assets/${f}`, import.meta.url)).toString('base64');
const img = (f) => `data:image/webp;base64,${b64(f)}`;
const FONTS = `@font-face{font-family:d;src:url(data:font/woff2;base64,${b64('display.woff2')})}@font-face{font-family:b;src:url(data:font/woff2;base64,${b64('body.woff2')})}`;
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const between = (a, b) => a + rnd() * (b - a);
const f1 = (n) => +n.toFixed(1);

// Page map, in one shared coordinate system.
const W = 1000;
const Y = { hero: 0, links: 540, work: 656, tiles: 800, tools: 1520, year: 2020, stats: 2150, city: 2290, end: 2968 };
const C = { ink: '#eef4ff', soft: '#c3d4f0', dim: '#93a9d0', azure: '#6bcbf5', amber: '#ffc56b', night: '#050b20', panel: '#0a1534' };

// The world behind everything -------------------------------------------------
const world = [];
const put = (x, y, w, h, svg) => world.push({ x, y, w, h, svg });
for (let i = 0; i < 70; i++) { const x = between(0, W), y = between(0, 900); put(x - 2, y - 2, 4, 4, `<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(between(0.6, 1.5))}" fill="#cfe0ff" opacity="${f1(between(0.3, 0.8))}"/>`); }
// Towers that begin high up and get denser as you go down.
[['#0d1a3d', 1080, 0.55, 15], ['#0b1633', 1500, 0.8, 17]].forEach(([fill, topY, op, count], layer) => {
  for (let i = 0; i < count; i++) {
    const w = between(38, 86), x = (i / count) * W + between(-24, 16), y = topY + between(0, 620);
    let o = `<rect x="${f1(x)}" y="${f1(y)}" width="${f1(w)}" height="${Y.end - y}" fill="${fill}" opacity="${op}"/>`;
    if (rnd() < 0.5) o += `<rect x="${f1(x + w / 2 - 1)}" y="${f1(y - 34)}" width="2" height="34" fill="${fill}"/><circle class="tw" cx="${f1(x + w / 2)}" cy="${f1(y - 35)}" r="2.4" fill="#ff5a5a"/>`;
    put(x, y - 40, w, Y.end - y + 40, o);
    for (let wy = y + 16; wy < Y.end - 30; wy += 24) for (let wx = x + 8; wx < x + w - 9; wx += 14) if (rnd() < 0.1) put(wx, wy, 6, 10, `<rect x="${f1(wx)}" y="${f1(wy)}" width="6" height="10" fill="#ffc56b" opacity="${layer ? 0.26 : 0.16}"/>`);
  }
});

const P = 300, SLANT = -42, LAP = 1050; // LAP is 25 slants, so the loop has no seam
const drops = (n, len) => { let d = ''; for (let i = 0; i < n; i++) d += `M${f1(between(0, LAP))} ${f1(between(0, P))}l${f1((SLANT / P) * len)} ${len}`; return d; };
const RAIN = [drops(75, 16), drops(42, 30)];
function rain(k, y, h, dur, color, width, op) {
  const a = Math.floor(y / P) - 1, z = Math.ceil((y + h) / P);
  let uses = '';
  for (let i = a; i <= z; i++) { const o = -((((i * -SLANT) % LAP) + LAP) % LAP); for (const x of [o, o + LAP]) uses += `<use href="#r${k}" x="${x}" y="${i * P}"/>`; }
  return `<g class="rain" style="animation-duration:${dur}s" stroke="${color}" stroke-width="${width}" stroke-linecap="round" opacity="${op}">${uses}</g>`;
}
const cloud = (x, y, s, dur, delay, op, fill = '#24386e') => `<g class="drift" style="animation-duration:${dur}s;animation-delay:-${delay}s"><g transform="translate(${x} ${y}) scale(${s})" fill="${fill}" opacity="${op}"><path d="M20 80q-34-2-32-28 3-22 28-22 6-34 44-34 26 0 38 20 12-10 30-6 22 5 24 24 32-4 38 20 2 26-34 26z"/><path d="M16 52q4-16 22-14 8-28 38-26" stroke="#6d8ccb" stroke-width="3" fill="none" opacity=".5" stroke-linecap="round"/></g></g>`;

const CSS = `text{font-family:b,system-ui,sans-serif}.d{font-family:d,system-ui,sans-serif;letter-spacing:-.015em}
.rain{animation:fall linear infinite}@keyframes fall{to{transform:translate(${SLANT}px,${P}px)}}
.drift{animation:drift linear infinite alternate}@keyframes drift{from{transform:translateX(-140px)}to{transform:translateX(140px)}}
.tw{animation:tw 3s ease-in-out infinite}@keyframes tw{50%{opacity:.2}}
.run{animation:run steps(558) infinite}@keyframes run{from{transform:translateX(var(--a))}to{transform:translateX(var(--b))}}
.spr{image-rendering:pixelated;transform-box:fill-box;animation:spr .72s steps(8) infinite}@keyframes spr{to{transform:translateX(-100%)}}
.strip{animation:wave 7s ease-in-out infinite}@keyframes wave{0%,34%,100%{transform:none}8%{transform:translateY(-16px)}18%{transform:translateY(11px)}26%{transform:translateY(-4px)}}
.burn{animation:burn 4.500s ease-in-out infinite}@keyframes burn{0%,100%{opacity:.55}50%{opacity:1}}
.ember{animation:ember linear infinite;opacity:0}@keyframes ember{0%{opacity:0;transform:none}15%{opacity:1}100%{opacity:0;transform:translate(34px,-170px)}}
.eq{transform-box:fill-box;transform-origin:50% 100%;animation:eq .9s ease-in-out infinite alternate}@keyframes eq{to{transform:scaleY(.35)}}
.fl{animation:fl 3s ease-in-out infinite alternate}@keyframes fl{to{transform:translateY(-7px)}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}`;

const files = {};
function slice(name, x, y, w, h, alt, content, { front = true } = {}) {
  const seen = world.filter((o) => o.x < x + w && o.x + o.w > x && o.y < y + h && o.y + o.h > y).map((o) => o.svg).join('');
  files[name] = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${alt}"><title>${alt}</title><style>${FONTS}${CSS}</style><defs>
<linearGradient id="sky" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="${Y.end}"><stop offset="0" stop-color="#040919"/><stop offset=".3" stop-color="#0b1739"/><stop offset=".7" stop-color="#16295a"/><stop offset=".93" stop-color="#2c4580"/><stop offset="1" stop-color="#1a2d5c"/></linearGradient>
<path id="r0" fill="none" d="${RAIN[0]}"/><path id="r1" fill="none" d="${RAIN[1]}"/></defs>
<rect x="${x - 1}" y="${y - 1}" width="${w + 2}" height="${h + 2}" fill="url(#sky)"/>${seen}${rain(0, y, h, 1.7, '#8fb2ea', 1.2, 0.35)}${content}${front ? rain(1, y, h, 0.95, '#c5dcff', 1.6, 0.17) : ''}</svg>`;
}
const text = (x, y, size, str, o = {}) => `<text x="${x}" y="${y}" font-size="${size}" fill="${o.fill || C.ink}"${o.d ? ' class="d"' : ''}${o.anchor ? ` text-anchor="${o.anchor}"` : ''}>${str}</text>`;
const lines = (x, y, size, arr, o = {}) => arr.map((l, i) => text(x, y + i * size * 1.35, size, l, o)).join('');
const panel = (x, y, w, h, op = 0.6) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="14" fill="${C.panel}" fill-opacity="${op}" stroke="#5f7fc0" stroke-opacity=".45"/>`;
// A runner starts at x (that is also where it stands when motion is off) and loops across the page.
const runner = (name, x, y, dur, o = {}) => { const a = -160 - x, b = W + 160 - x, now = (-a / (b - a)) * dur; return `<g class="run" style="--a:${a}px;--b:${b}px;animation-duration:${dur}s;animation-delay:-${f1(now)}s">${o.trail ? `<g transform="translate(${x} ${y})">${o.trail}</g>` : ''}${sprite(name, x, y, o.step)}</g>`; };

// Pixel sprites: frames side by side in one PNG. One art pixel is PX units, which is exactly 2 screen pixels in GitHub's 846px column.
const PX = 2000 / 846;
const sprite = (name, x, y, dur = 0.72, frames = 8) => {
  const png = readFileSync(new URL(`./assets/px-${name}.png`, import.meta.url)), w = png.readUInt32BE(16) / frames, h = png.readUInt32BE(20);
  const snap = (v) => +(Math.round(v / PX) * PX).toFixed(3);
  return `<svg x="${snap(x - (w * PX) / 2)}" y="${(y - h * PX).toFixed(3)}" width="${(w * PX).toFixed(3)}" height="${(h * PX).toFixed(3)}" viewBox="0 0 ${w} ${h}"><image class="spr" style="animation-duration:${dur}s;animation-timing-function:steps(${frames})" href="data:image/png;base64,${png.toString('base64')}" width="${w * frames}" height="${h}"/></svg>`;
};
// 1. Hero ----------------------------------------------------------------------
const MW = 372, MH = Math.round((372 * 900) / 843), N = 31;
let strips = '';
for (let i = 0; i < N; i++) { const x = (i * MW) / N; strips += `<g class="strip" style="animation-delay:${f1(i * 0.07)}s"><svg x="${f1(x)}" y="-20" width="${f1(MW / N + 0.4)}" height="${MH + 40}" viewBox="${f1(x)} -20 ${f1(MW / N + 0.4)} ${MH + 40}"><use href="#mask"/></svg></g>`; }
slice('hero.svg', 0, Y.hero, W, Y.links, 'Dylan Yu. I study AI in Edinburgh. I built a music player, a blog engine and a chatbot.',
  `<circle cx="862" cy="92" r="44" fill="#e9f0ff"/><circle cx="848" cy="82" r="8" fill="#cbd8f2"/><circle cx="876" cy="106" r="11" fill="#cbd8f2"/>
${cloud(700, 60, 1.3, 38, 10, 0.95)}${cloud(330, 10, 1, 52, 30, 0.7)}${cloud(20, 30, 1.5, 60, 5, 0.6)}
<defs><image id="mask" href="${img('mask.webp')}" width="${MW}" height="${MH}"/></defs><g transform="translate(572 82)">${strips}</g>
${text(56, 246, 104, 'Dylan Yu', { d: 1 })}
${lines(60, 304, 27, ['I built a music player, a blog engine', 'and a chatbot that tries to be a friend.'], { fill: C.soft })}
${text(60, 398, 22, 'Studying AI in Edinburgh, where it rains like this.', { fill: C.dim })}
${sprite('yui', 150, 541, 0.6, 6)}`);

// 2. Links ---------------------------------------------------------------------
slice('link-site.svg', 0, Y.links, 460, 116, 'Visit my website, dlany.uk', `<rect x="40" y="${Y.links + 1}" width="408" height="96" rx="14" fill="${C.azure}"/>${text(244, Y.links + 62, 38, 'Visit dlany.uk', { d: 1, anchor: 'middle', fill: '#04112e' })}`);
[['link-blog.svg', 460, 160, 'Blog', 'Read my blog'], ['link-linkedin.svg', 620, 180, 'LinkedIn', 'Find me on LinkedIn'], ['link-email.svg', 800, 200, 'Email', 'Email me']].forEach(([f, x, w, t, alt]) => {
  const right = f === 'link-email.svg' ? 40 : 8;
  slice(f, x, Y.links, w, 116, alt, panel(x + 8, Y.links + 2, w - 8 - right, 94, 0.75) + text(x + 8 + (w - 8 - right) / 2, Y.links + 58, 27, t, { anchor: 'middle' }));
});

// 3. Projects ------------------------------------------------------------------
slice('work.svg', 0, Y.work, W, Y.tiles - Y.work, 'Things I have made', `${cloud(560, Y.work + 6, 1.1, 46, 12, 0.5)}${text(40, Y.work + 88, 54, 'Things I have made', { d: 1 })}${runner('konata', 790, Y.tiles + 2, 30, { step: 0.9 })}`);
const bubble = (x, y, w, fill, flip) => `<path d="M${x} ${y + 10}q0-10 10-10h${w - 20}q10 0 10 10v22q0 10-10 10h-${flip ? 14 : w - 34}l${flip ? '-2 12-12-12' : '-12 12-2-12'}h-${flip ? w - 34 : 0}q-10 0-10-10z" fill="${fill}"/>`;
const art = {
  mio: (x, y) => `<g class="fl"><image href="${img('mio.webp')}" x="${x - 6}" y="${y}" width="112" height="92"/></g>`,
  theoria: (x, y) => `<g class="fl"><rect x="${x + 10}" y="${y}" width="84" height="84" rx="18" fill="#fdfdfc"/><path transform="translate(${x + 10} ${y}) scale(1.3125)" d="M20 16h13c10.500 0 17 6.200 17 16s-6.500 16-17 16H20V16zm9 8v16h3.600c5.600 0 9-3 9-8s-3.400-8-9-8H29z" fill="#17171a"/></g>`,
  paper: (x, y) => `<g class="fl">${bubble(x - 4, y + 2, 78, C.azure)}</g><g class="fl" style="animation-delay:-1.5s">${bubble(x + 26, y + 44, 78, C.amber, true)}</g><path d="M${x + 14} ${y + 22}h40M${x + 44} ${y + 64}h40" stroke="#04112e" stroke-width="5" stroke-linecap="round"/>`,
  hiphop: (x, y) => [38, 70, 52, 88, 60, 34, 76].map((h, i) => `<rect class="eq" style="animation-delay:-${f1(i * 0.23)}s;animation-duration:${f1(0.6 + (i % 3) * 0.2)}s" x="${x + i * 15}" y="${y + 90 - h}" width="10" height="${h}" rx="3" fill="${i % 2 ? '#e88bd0' : '#8b8bff'}"/>`).join(''),
  archive: (x, y) => [[16, 0, -9, '#46609c'], [10, 6, 5, '#7f9ad6'], [4, 12, 0, '#e9f0ff']].map(([dx, dy, r, c]) => `<rect x="${x + dx}" y="${y + dy}" width="78" height="78" rx="8" fill="${c}" transform="rotate(${r} ${x + 50} ${y + 50})"/>`).join('') + `<path d="M${x + 12} ${y + 74}l20-26 14 16 10-10 18 20z" fill="#5f7fc0"/><circle cx="${x + 60}" cy="${y + 34}" r="7" fill="${C.amber}"/>`,
  home: (x, y) => `<path d="M${x + 4} ${y + 44}l46-40 46 40v44h-92z" fill="#e8505b"/><path d="M${x + 56} ${y + 26}l-24 32h16l-6 24 26-34h-17z" fill="#ffe26b"/>`,
};
const work = [
  ['mio', 'MiO', ['Your whole music library on', 'your phone, no account needed.'], 'Android app, React Native', 'MiO, a music app for Android'],
  ['theoria', 'Theoria', ['Press publish and the post is', 'live. It runs my own blog.'], 'Blog engine, Next.js', 'Theoria, the engine behind my blog'],
  ['paper', 'Friend or Coach?', ['Can the way a chatbot talks', 'keep you going? 24 people tried.'], 'Published at BCS HCI 2026', 'My paper on motivating chatbots'],
  ['hiphop', 'Hit or miss', ['Can a model hear a hip-hop hit?', 'From audio alone, barely.'], 'Machine learning, Python', 'Predicting hip-hop track popularity'],
  ['archive', 'IG Archiver', ['Save an Instagram profile', 'before it disappears.'], 'Browser script and Python', 'IG Archiver, saves Instagram profiles'],
  ['home', 'Iteration Inc', ['Six students try to bring down', 'one home’s energy use.'], 'Team project, React', 'Iteration Inc, a home energy app'],
];
work.forEach(([key, title, desc, meta, alt], i) => {
  const x = (i % 2) * 500, y = Y.tiles + Math.floor(i / 2) * 240, px = i % 2 ? x + 10 : x + 40;
  slice(`work-${key}.svg`, x, y, 500, 240, alt, panel(px, y + 10, 450, 220) + text(px + 26, y + 72, 36, title, { d: 1 }) + lines(px + 26, y + 136, 22, desc, { fill: C.soft }) + text(px + 26, y + 208, 19, meta, { fill: C.amber }) + `<g transform="translate(${px + 340} ${y + 26}) scale(.88)">${art[key](0, 0)}</g>`);
});

// 4. Tools ---------------------------------------------------------------------
const tools = [['On the phone', ['React Native', 'Expo', 'Kotlin']], ['In the browser', ['TypeScript', 'React', 'Next.js']], ['On the server', ['FastAPI', 'SQLite', 'Docker']], ['With data', ['Python', 'scikit-learn', 'TensorFlow']]];
const dust = '<g stroke="#e9f0ff" stroke-width="3" stroke-linecap="round" opacity=".6"><path d="M-70-14h-46M-76-36h-70M-72-58h-38"/></g>';
slice('tools.svg', 0, Y.tools, W, Y.year - Y.tools, `What I build with. ${tools.map(([a, b]) => `${a}: ${b.join(', ')}`).join('. ')}.`,
  `${text(40, Y.tools + 92, 54, 'What I build with', { d: 1 })}${panel(40, Y.tools + 128, 920, 192)}${tools.map(([h, list], i) => { const x = 70 + i * 226; return text(x, Y.tools + 172, 20, h, { fill: C.amber }) + lines(x, Y.tools + 212, 27, list); }).join('')}
<path d="M0 ${Y.year - 3}h${W}" stroke="#5f7fc0" stroke-opacity=".5" stroke-width="2"/>${runner('tamamo', 640, Y.year - 2, 11, { trail: dust, step: 0.48 })}`);

// 5. Activity, with the badges tucked beside the title ---------------------------
slice('year.svg', 0, Y.year, 640, Y.stats - Y.year, 'My GitHub so far', text(40, Y.year + 92, 54, 'My GitHub so far', { d: 1 }));
const badges = ['pull-shark', 'pair-extraordinaire', 'quickdraw', 'yolo'];
slice('badges.svg', 640, Y.year, 360, Y.stats - Y.year, 'Badges: Pull Shark ×3, Pair Extraordinaire, Quickdraw, YOLO',
  badges.map((f, i) => `<image href="${img(`badge-${f}.webp`)}" x="${690 + i * 69}" y="${Y.year + 44}" width="60" height="60"/>`).join(''));
const num = (v) => v.toLocaleString('en-GB');
const cols = [[num(stats.prs), 'pull requests', `${num(stats.merged)} merged`], [num(stats.issues), 'issues', `${num(stats.closed)} closed`], [num(stats.commits), 'commits', `plus ${num(stats.notes)} automatic note backups`]];
slice('stats.svg', 0, Y.stats, W, Y.city - Y.stats, cols.map((c) => `${c[0]} ${c[1]}, ${c[2]}`).join('. '),
  panel(40, Y.stats + 4, 920, 120) + cols.map(([v, l, d], i) => { const x = [70, 346, 604][i]; return `<text x="${x}" y="${Y.stats + 66}" fill="${C.ink}"><tspan class="d" font-size="50">${v}</tspan><tspan dx="10" font-size="23" fill="${C.soft}">${l}</tspan></text>` + text(x, Y.stats + 100, 19, d, { fill: C.amber }); }).join(''));

// 6. The year ------------------------------------------------------------------
const totals = weeks.map((w) => w.contributionDays.reduce((n, d) => n + d.contributionCount, 0));
const peak = Math.max(...totals, 1), top = totals.indexOf(peak);
const X0 = 60, BW = 880 / 53, BASE = Y.end - 84, TALL = 270;
const month = (i) => new Date(`${weeks[i].contributionDays[0].date}T00:00:00Z`);
let bars = '', months = '', wet = '', lastX = -99;
weeks.forEach((w, i) => {
  const x = X0 + i * BW, h = Math.max(5, (totals[i] / peak) * TALL), y = BASE - h, hot = i === top;
  bars += `<rect x="${f1(x)}" y="${f1(y)}" width="${f1(BW - 1.6)}" height="${f1(h)}" fill="${hot ? '#c98a35' : '#33529b'}"/><rect x="${f1(x)}" y="${f1(y)}" width="${f1(BW - 1.6)}" height="2.500" fill="${hot ? C.amber : '#9dbdf5'}"/>`;
  for (let wy = y + 8; wy < BASE - 8; wy += 11) [3, 9.2].forEach((dx) => { if (rnd() < 0.72) bars += `<rect x="${f1(x + dx)}" y="${f1(wy)}" width="3.400" height="5.500" fill="#ffd488"/>`; });
  if (totals[i]) wet += `<rect x="${f1(x + 2)}" y="${BASE + 44}" width="${f1(BW - 6)}" height="${f1(6 + h * 0.13)}" fill="#ffc56b" opacity=".16"/>`;
  if (i && month(i).getUTCMonth() !== month(i - 1).getUTCMonth() && x - lastX > 40) { months += text(f1(x), BASE + 30, 19, month(i).toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' }), { fill: C.ink }); lastX = x; }
});
// The longest quiet stretch is where Godzilla stands.
let best = [0, 0], start = -1;
totals.concat(peak).forEach((t, i) => { if (t < peak * 0.03) { if (start < 0) start = i; } else { if (start >= 0 && i - start > best[1] - best[0]) best = [start, i]; start = -1; } });
const gx = Math.min(760, Math.max(440, X0 + ((best[0] + best[1]) / 2) * BW));
const n = calendar.totalContributions.toLocaleString('en-GB');
const px = X0 + (top + 0.5) * BW, when = month(top).toLocaleString('en-GB', { month: 'long', timeZone: 'UTC' });
const embers = Array.from({ length: 14 }, () => `<rect class="ember" style="animation-duration:${f1(between(3, 6))}s;animation-delay:-${f1(between(0, 6))}s" x="${f1(gx + between(-170, 60))}" y="${f1(BASE - between(60, 330))}" width="${f1(PX * 1.2)}" height="${f1(PX * 1.2)}" fill="#ff5a3a"/>`).join('');
const kx = Math.min(930, Math.max(70, px)), side = kx > 780 ? 'end' : 'start';
slice('city.svg', 0, Y.city, W, Y.end - Y.city, `${n} contributions in the last year. The busiest week was in ${when}, with ${peak}.`,
  `<defs><radialGradient id="heat"><stop offset="0" stop-color="#ff3a1e" stop-opacity=".5"/><stop offset="1" stop-color="#ff3a1e" stop-opacity="0"/></radialGradient><linearGradient id="mist" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4a69ae" stop-opacity="0"/><stop offset="1" stop-color="#4a69ae" stop-opacity=".5"/></linearGradient></defs>
<ellipse class="burn" cx="${f1(gx - 40)}" cy="${BASE - 210}" rx="330" ry="280" fill="url(#heat)"/>
${sprite('godzilla', gx - 30, BASE + 2, 2.8)}${embers}
<rect x="0" y="${BASE - 80}" width="${W}" height="80" fill="url(#mist)"/>
<rect x="0" y="${BASE}" width="${W}" height="${Y.end - BASE + 2}" fill="#081029"/><path d="M0 ${BASE}h${W}" stroke="#7fa0e0" stroke-width="2"/>${wet}${bars}${months}
${text(40, Y.city + 48, 26, 'The last year, one tower per week', { fill: C.ink })}${text(40, Y.city + 80, 20, `${n} contributions, note backups included`, { fill: C.soft })}
${sprite('kokoro', kx, BASE - TALL + 4, 0.8)}${lines(f1(kx + (side === 'end' ? -62 : 62)), BASE - TALL - 76, 22, ['Busiest week:', `${peak} in ${when}`], { fill: C.amber, anchor: side })}`);

for (const [f, svg] of Object.entries(files)) writeFileSync(new URL(`./art/${f}`, import.meta.url), svg + '\n');
console.log(Object.entries(files).map(([f, s]) => `${f} ${Math.round(s.length / 1024)}k`).join('  '));
console.log('quiet weeks', best, 'gx', gx, 'peak', peak, when);
