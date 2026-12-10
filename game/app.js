import { worlds, missions } from './curriculum.js';
import { icon } from './icons.js';
import { asset } from './media.js';
import {
  missionById, worldById, XP_PER_LEVEL, loadSave, writeSave, missionStars,
  cleared, missingMissions, missionStatus, earnStar, getStats, moves,
  runGrid, buildChoices, evaluate,
} from './engine.js';

const main = document.querySelector('#main');
const sidebar = document.querySelector('#sidebar');
const mobileNav = document.querySelector('#mobile-nav');
const settings = document.querySelector('#settings');
const live = document.querySelector('#announcement');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

const save = loadSave();
let worldId = worlds[0].id;
let selectedId = missions[0].id;
let guideId = missions[0].id;
let filter = '';
let showConnections = false;
let view = 'map';
let session;
let audioContext;
let chartObserver;

const selectedByWorld = new Map();
const navigation = [
  ['map', 'World Map', 'Map', 'map'],
  ['guide', 'Field Guide', 'Guide', 'book'],
  ['achievements', 'Achievements', 'Badges', 'trophy'],
];
const coordinates = {
  foundations: [[12, 32], [31, 58], [50, 30], [69, 58], [88, 32]],
  forge: [[13, 23], [15, 62], [45, 24], [48, 64], [84, 47]],
  pathfinder: [[13, 47], [42, 22], [42, 61], [78, 22], [78, 61]],
  frontier: [[12, 24], [34, 62], [60, 24], [77, 61], [88, 24]],
};

const format = new Intl.NumberFormat('en');
const levels = (id) => missions.filter((mission) => mission.world === id);
const needs = (mission) => mission.requires.map((id) => missionById.get(id));
const unlocks = (mission) => missions.filter((next) => next.requires.includes(mission.id));
const numberLabel = (n) => String(n).padStart(2, '0');
const levelNumber = (mission) => numberLabel(missions.indexOf(mission) + 1);
const worldNumber = (world) => numberLabel(worlds.indexOf(world) + 1);

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (symbol) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[symbol]);
}

function announce(message) {
  live.textContent = message;
}

function playSound(kind) {
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!save.sound || !Audio) return;
  try {
    audioContext ??= new Audio();
    if (audioContext.state === 'suspended') void audioContext.resume().catch(() => {});
    const tones = kind === 'success' ? [523.25, 659.25, 783.99] : [440, 349.23];
    for (const [i, frequency] of tones.entries()) {
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      const start = audioContext.currentTime + i * 0.075;
      oscillator.type = 'sine';
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.07, start + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.18);
      oscillator.connect(gain).connect(audioContext.destination);
      oscillator.start(start);
      oscillator.stop(start + 0.19);
    }
  } catch {
    // Gameplay remains available when audio is disabled by the browser.
  }
}

function statsMarkup(stats) {
  return `<div class="stats" aria-label="Campaign progress">
    <div class="stat xp-stat" title="Experience points">${icon('bolt', 18)} <strong>${format.format(stats.xp)}</strong> <span>XP</span></div>
    <div class="stat star-stat" title="Stars earned">${icon('star', 18)} <strong>${stats.stars}</strong><span class="stat-total">/ ${stats.totalStars}</span><span class="sr-only"> stars</span></div>
  </div>`;
}

function navigationLinks(compact) {
  const current = view === 'mission' ? 'map' : view;
  return navigation.map(([id, label, short, glyph]) => `<a class="nav-link ${current === id ? 'is-active' : ''}" href="#${id}" ${current === id ? 'aria-current="page"' : ''}>
      ${icon(glyph, 19)}<span>${compact ? short : label}</span></a>`).join('');
}

function renderShell() {
  const stats = getStats(save);
  const levelXp = stats.xp % XP_PER_LEVEL;
  sidebar.innerHTML = `<a href="#map" class="brand" aria-label="Algo Odyssey world map">
      <span class="brand-mark">${icon('logo', 24)}</span>
      <span>Algo<span class="brand-accent">Odyssey</span></span>
    </a>
    <nav class="desktop-nav" aria-label="Campaign">
      <p class="nav-heading">EXPLORE</p>
      ${navigationLinks(false)}
    </nav>
    <div class="sidebar-bottom">
      <button class="nav-link settings-link" data-action="settings">${icon('settings', 19)}<span>Settings</span></button>
      <div class="profile">
        <div class="profile-main">
          <div class="profile-avatar"><img src="${asset('scout.png')}" alt="" width="34" height="34"></div>
          <div class="profile-info"><strong>Explorer</strong><small>Level ${stats.level}</small></div>
          ${icon('bolt', 15, 'profile-bolt')}
        </div>
        <progress class="progress profile-progress" max="${XP_PER_LEVEL}" value="${levelXp}" aria-label="Experience toward level ${stats.level + 1}"></progress>
        <div class="profile-xp"><span>Next level</span><span>${levelXp} / ${XP_PER_LEVEL} XP</span></div>
      </div>
    </div>`;
  mobileNav.innerHTML = `${navigationLinks(true)}<button class="nav-link" data-action="settings">${icon('settings', 19)}<span>Settings</span></button>`;
}

function pageHeading(glyph, context, title, subtitle) {
  return `<header class="page-heading">
    <div>
      <div class="eyebrow heading-eyebrow">${icon(glyph, 15)} ${context}</div>
      <h1>${title}</h1>
      <p>${subtitle}</p>
    </div>
    ${statsMarkup(getStats(save))}
  </header>`;
}

function starsMarkup(got, total, size = 13) {
  const stars = Array.from({ length: total }, (_, i) => icon('star', size, i < got ? 'earned' : '')).join('');
  return `<span class="stars" role="img" aria-label="${got} of ${total} stars">${stars}</span>`;
}

function primaryButton(action, id, label, glyph = 'play', extra = '') {
  return `<button type="button" class="button button-primary ${extra}" data-action="${action}" data-id="${id}">${icon(glyph, 17)} <span>${label}</span></button>`;
}

function renderWorldHero(world, route) {
  const done = route.filter((mission) => cleared(mission, save)).length;
  const ready = route.find((mission) => missionStatus(mission, save) === 'available');
  let cta = primaryButton('inspect', route[0].id, 'View Prerequisites', 'lock');
  if (ready) {
    cta = primaryButton('start', ready.id, missionStars(ready, save) ? 'Resume Mission' : 'Start Mission');
  } else if (done === route.length) {
    cta = primaryButton('start', selectedId, 'Replay Mission', 'repeat');
  }
  return `<section class="world-hero" aria-labelledby="world-title">
    <img class="hero-art" src="${asset(world.art + '.jpg')}" alt="" ${world.id === worlds[0].id ? 'fetchpriority="high"' : ''}>
    <div class="hero-content">
      <div class="hero-kicker"><span class="world-index">WORLD ${worldNumber(world)}</span><span class="hero-dot"></span>${world.tier}</div>
      <h2 id="world-title">${world.title}</h2>
      <p>${world.intro}</p>
      ${cta}
    </div>
    <div class="hero-progress" aria-label="World progress">
      <span>${icon('flag', 15)} World progress</span>
      <strong>${done} / ${route.length}</strong>
      <progress class="progress" value="${done}" max="${route.length}" aria-label="Missions cleared in ${world.name}"></progress>
    </div>
  </section>`;
}

function renderWorldTabs() {
  return `<div class="world-tabs" role="group" aria-label="Campaign worlds">${worlds.map((world) => `<button
      type="button" class="world-tab ${world.id === worldId ? 'is-active' : ''}" data-theme="${world.theme}"
      data-action="world" data-id="${world.id}" data-focus="world-${world.id}" aria-pressed="${world.id === worldId}">
      <span class="world-tab-icon">${icon(world.icon, 20)}</span><span class="world-tab-text"><strong>${world.name}</strong><small>${world.tier}</small></span>
      ${world.id === worldId ? '<span class="world-tab-marker" aria-hidden="true"></span>' : ''}
    </button>`).join('')}</div>`;
}

function renderRoute(world, route) {
  const marked = route.map((mission, i) => {
    const [x, y] = coordinates[world.id][i];
    const status = missionStatus(mission, save);
    const chosen = mission.id === selectedId;
    const count = missionStars(mission, save);
    const statusSymbol = status === 'locked' ? 'lock' : status === 'cleared' ? 'check' : 'play';
    return `<button type="button" class="route-node ${status} ${chosen ? 'is-selected' : ''}"
        style="--x:${x}%;--y:${y}%" data-action="mission-select" data-id="${mission.id}" data-focus="node-${mission.id}"
        aria-pressed="${chosen}" aria-label="Mission ${levelNumber(mission)} ${mission.name}, ${status}">
      <span class="node-emblem">${icon(mission.icon, 25)}
        <span class="node-status">${icon(statusSymbol, 11)}</span>
      </span>
      <span class="node-label">${mission.name}</span>
      ${starsMarkup(count, mission.trials.length)}
    </button>`;
  }).join('');
  return `<section class="route-card panel ${showConnections ? 'show-connections' : ''}" aria-labelledby="route-title">
    <div class="route-top">
      <div><div class="eyebrow route-sector">${icon('map', 13)} WORLD ${worldNumber(world)}</div><h3 id="route-title">Mission Route</h3></div>
      <button type="button" class="button button-small button-quiet" data-action="connections" data-focus="connections" aria-pressed="${showConnections}">${icon('links', 16)} <span>Connections</span></button>
    </div>
    <div class="route-scroll" data-world="${world.id}">
      <div class="route-board">
        <canvas class="route-canvas" aria-hidden="true"></canvas>
        ${marked}
      </div>
    </div>
    ${showConnections ? renderConnections(missionById.get(selectedId)) : `<div class="route-legend" aria-label="Map legend">
      <span><i class="legend-dot legend-available"></i> Available</span>
      <span><i class="legend-dot legend-cleared"></i> Cleared</span>
      <span>${icon('lock', 12)} Locked</span>
    </div>`}
  </section>`;
}

function missionLinks(list) {
  if (!list.length) return '<span class="muted">None</span>';
  return list.map((item) => `<button type="button" class="connection-chip" data-action="inspect" data-id="${item.id}" title="View ${item.name} on the map">${icon(item.icon, 14)} ${item.name}</button>`).join('');
}

function renderConnections(mission) {
  return `<div class="connections-area" aria-label="Learning connections">
    <div><span>Prerequisites</span><div class="connection-chips">${missionLinks(needs(mission))}</div></div>
    <div><span>Unlocks toward</span><div class="connection-chips">${missionLinks(unlocks(mission))}</div></div>
  </div>`;
}

function fact(glyph, kind, label, content, showText = false) {
  return `<div class="fact ${kind}">
    <span class="fact-icon">${icon(glyph, 18)}</span>
    <div><span class="fact-label">${label}</span><strong>${content[0]}</strong>${showText ? `<p>${escapeHtml(content[1])}</p>` : ''}</div>
  </div>`;
}

function renderMissionDetail(mission) {
  const status = missionStatus(mission, save);
  const count = missionStars(mission, save);
  const glyph = status === 'locked' ? 'lock' : status === 'cleared' ? 'check' : 'diamond';
  const label = status === 'locked' ? 'Locked' : status === 'cleared' ? 'Cleared' : 'Available';
  return `<section id="mission-detail" class="mission-detail panel" aria-labelledby="selected-title">
    <div class="detail-top">
      <div class="eyebrow detail-kicker">MISSION ${levelNumber(mission)}</div>
      <span class="status-pill status-${status}">${icon(glyph, 12)} ${label}</span>
    </div>
    <div class="detail-title">
      <div class="detail-emblem">${icon(mission.icon, 23)}</div>
      <div><h3 id="selected-title" tabindex="-1">${mission.name}</h3><span>${mission.trials.length} checkpoints <i></i> ${worldById.get(mission.world).xp * mission.trials.length} XP</span></div>
    </div>
    <p class="detail-summary">${mission.summary}</p>
    <div class="detail-facts">
      ${fact('math', 'math-fact', 'MATH CONNECTION', mission.math)}
      ${fact('globe', 'use-fact', 'REAL-WORLD USE', mission.use)}
    </div>
    ${status === 'locked' ? `<div class="detail-lock">${icon('lock', 15)} <span>Clear ${missingMissions(mission, save).map((item) => item.name).join(' and ')} to unlock.</span></div>` : ''}
    <div class="detail-actions">
      ${status !== 'locked' ? primaryButton('start', mission.id, status === 'cleared' ? 'Replay' : count ? 'Resume' : 'Play Mission') : ''}
      <a class="button button-quiet" href="#guide/${mission.id}">${icon('book', 16)} Field Guide</a>
    </div>
  </section>`;
}

function renderMap() {
  const world = worldById.get(worldId);
  const route = levels(world.id);
  const clearedInCampaign = getStats(save).complete;
  main.innerHTML = `<div class="page-content map-page" data-theme="${world.theme}">
    ${pageHeading('compass', 'CAMPAIGN', 'World Map', 'Explore four worlds and master the algorithms that power them.')}
    ${renderWorldHero(world, route)}
    <section class="campaign" aria-labelledby="campaign-title">
      <div class="section-heading">
        <h2 id="campaign-title">Campaign Route</h2>
        <span class="section-count">${icon('target', 15)} ${clearedInCampaign} / ${missions.length} missions cleared</span>
      </div>
      ${renderWorldTabs()}
      <div class="campaign-layout">
        ${renderRoute(world, route)}
        ${renderMissionDetail(missionById.get(selectedId))}
      </div>
    </section>
  </div>`;
  const links = [];
  for (const [i, mission] of route.entries()) {
    for (const id of mission.requires) {
      const from = route.findIndex((prior) => prior.id === id);
      if (from < 0) continue;
      const incoming = showConnections && mission.id === selectedId;
      const outgoing = showConnections && id === selectedId;
      links.push([from, i, cleared(route[from], save) || incoming || outgoing, missionStatus(route[from], save) === 'available']);
    }
  }
  const canvas = main.querySelector('.route-canvas');
  drawOnResize(canvas, (ctx, width, height) => {
    const points = coordinates[world.id].map(([x, y]) => [width * x / 100, height * y / 100]);
    const accent = getComputedStyle(canvas).getPropertyValue('--accent').trim();
    for (const [from, to, active, ready] of links) {
      const [x1, y1] = points[from];
      const [x2, y2] = points[to];
      const middle = (x1 + x2) / 2;
      ctx.beginPath();
      ctx.setLineDash(active ? [] : [3, 6]);
      ctx.lineWidth = active ? 2 : 1.4;
      ctx.strokeStyle = active ? accent : ready ? 'rgba(166, 121, 255, .62)' : 'rgba(129, 119, 154, .45)';
      ctx.moveTo(x1, y1);
      ctx.bezierCurveTo(middle, y1, middle, y2, x2, y2);
      ctx.stroke();
    }
  });
}

function drawOnResize(canvas, draw) {
  if (!canvas) return;
  const paint = () => {
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) return;
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = width * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(scale, scale);
    draw(ctx, width, height);
  };
  chartObserver = new ResizeObserver(paint);
  chartObserver.observe(canvas);
  paint();
}

const keywords = /^(?:def|return|for|in|if|else|while|and|not|break|continue|import|from|lambda|True|False|None)$/;
function colorCode(line) {
  return line.split(/(#[^\n]*|"[^"]*"|'[^']*'|\b\w+\b)/).map((token) => {
    const style = token.startsWith('#') ? 'comment'
      : token.startsWith('"') || token.startsWith("'") ? 'literal'
      : keywords.test(token) ? 'keyword'
      : /^\d+$/.test(token) ? 'constant' : '';
    return style ? `<span class="code-${style}">${escapeHtml(token)}</span>` : escapeHtml(token);
  }).join('');
}

function codeExample(lines, label = 'Python') {
  return `<div class="code-example"><div class="code-header">${icon('code', 15)} ${label}</div><pre><code>${lines.map(colorCode).join('\n')}</code></pre></div>`;
}

function guideList() {
  const query = filter.trim().toLowerCase();
  const matched = missions.filter((mission) => [
    mission.name, mission.summary, mission.math[0], mission.use[0], worldById.get(mission.world).name,
  ].some((value) => value.toLowerCase().includes(query)));
  if (!matched.length) return '<p class="empty-guide">No lessons match that search.</p>';
  return worlds.map((world) => {
    const section = matched.filter((mission) => mission.world === world.id);
    if (!section.length) return '';
    return `<div class="guide-group"><h3>${icon(world.icon, 16)} ${world.name}</h3>
      ${section.map((mission) => `<a href="#guide/${mission.id}" class="guide-link ${mission.id === guideId ? 'is-active' : ''}" ${mission.id === guideId ? 'aria-current="page"' : ''}>${icon(mission.icon, 17)} ${mission.name}</a>`).join('')}
    </div>`;
  }).join('');
}

function renderGuide() {
  const mission = missionById.get(guideId);
  const world = worldById.get(mission.world);
  main.innerHTML = `<div class="page-content guide-page" data-theme="${world.theme}">
    ${pageHeading('book', 'ALGORITHM LIBRARY', 'Field Guide', 'Look up the ideas, math, and code behind every mission.')}
    <div class="guide-layout">
      <section class="guide-nav panel" aria-label="Find a lesson">
        <label class="guide-search">${icon('search', 17)}<input type="search" id="guide-search" aria-label="Search lessons" placeholder="Search lessons" value="${escapeHtml(filter)}"></label>
        <div id="guide-results">${guideList()}</div>
      </section>
      <article class="guide-entry panel">
        <div class="eyebrow guide-tier">${icon(world.icon, 16)} ${world.name} · ${world.tier}</div>
        <h2>${mission.name}</h2>
        <p class="guide-intro">${mission.summary}</p>
        <div class="guide-facts">
          ${fact('math', 'math-fact', 'MATH CONNECTION', mission.math, true)}
          ${fact('globe', 'use-fact', 'REAL-WORLD USE', mission.use, true)}
        </div>
        <h3>See it in code</h3>
        ${codeExample(mission.python)}
        <h3>Connected missions</h3>
        ${renderConnections(mission)}
        ${mission.source ? `<p class="guide-source"><a href="${mission.source[1]}" target="_blank" rel="noopener noreferrer">${mission.source[0]}</a></p>` : ''}
        <button type="button" class="button button-quiet guide-map-button" data-action="inspect" data-id="${mission.id}">${icon('map', 17)} View on World Map</button>
      </article>
    </div>
  </div>`;
}

function renderAchievements() {
  const stats = getStats(save);
  const badges = [
    { name: 'Signal Found', goal: 'Earn your first star.', count: Math.min(1, stats.stars), max: 1, icon: 'star', theme: 'violet' },
    ...worlds.map((world) => ({
      name: world.reward, goal: 'Clear every mission in ' + world.title + '.', icon: world.icon, theme: world.theme,
      count: levels(world.id).filter((mission) => cleared(mission, save)).length, max: levels(world.id).length,
    })),
    { name: 'Atlas Complete', goal: 'Earn every star in the campaign.', count: stats.stars, max: stats.totalStars, icon: 'trophy', theme: 'amber' },
  ];
  const earned = badges.filter((badge) => badge.count >= badge.max).length;
  main.innerHTML = `<div class="page-content achievements-page">
    ${pageHeading('trophy', 'EXPLORER RECORD', 'Achievements', 'See what you’ve earned and what’s still out on the route.')}
    <div class="badge-banner panel">
      <span class="badge-banner-icon">${icon('medal', 31)}</span><div><strong>${earned} of ${badges.length} badges earned</strong><p>${stats.complete} missions cleared · ${stats.stars} stars collected</p></div>
    </div>
    <div class="badge-grid">${badges.map((badge) => {
      const done = badge.count >= badge.max;
      return `<article class="badge-card panel" data-theme="${badge.theme}">
        <div class="badge-top"><div class="badge-icon">${icon(badge.icon, 28)}</div><span class="status-pill ${done ? 'status-cleared' : 'status-locked'}">${icon(done ? 'check' : 'lock', 13)} ${done ? 'Earned' : 'In progress'}</span></div>
        <h2>${badge.name}</h2><p>${badge.goal}</p>
        <div class="badge-progress"><progress class="progress" value="${badge.count}" max="${badge.max}" aria-label="${badge.name} progress"></progress><span>${badge.count} / ${badge.max}</span></div>
      </article>`;
    }).join('')}</div>
  </div>`;
}

function renderVisual(visual) {
  if (!visual) return '';
  if (visual.type === 'code') return codeExample(visual.lines, visual.caption);
  if (visual.type === 'strip') {
    return `<figure class="array-visual"><figcaption>${visual.caption}</figcaption><div class="array-cells">
      ${visual.values.map((value, i) => `<div class="array-cell ${visual.active.includes(i) ? 'highlight' : ''}">
        <small>${i}</small><strong>${escapeHtml(value)}</strong>
      </div>`).join('')}</div></figure>`;
  }
  const edgeText = visual.edges.map(([a, b, cost]) => a + ' to ' + b + (cost ? ', cost ' + cost : '')).join('; ');
  return `<figure class="graph-visual"><figcaption>${visual.caption}</figcaption>
    <div class="graph-board" role="img" aria-label="${escapeHtml(edgeText)}">
      <canvas class="graph-canvas" aria-hidden="true"></canvas>
      ${visual.nodes.map(([label, x, y]) => `<span class="graph-node" aria-hidden="true" style="--x:${x}%;--y:${y}%">${label}</span>`).join('')}
    </div>
  </figure>`;
}

function drawGraph(visual) {
  if (visual?.type !== 'graph') return;
  drawOnResize(main.querySelector('.graph-canvas'), (ctx, width, height) => {
    const points = new Map(visual.nodes.map(([id, x, y]) => [id, [width * x / 100, height * y / 100]]));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '600 13px system-ui';
    for (const [a, b, cost] of visual.edges) {
      const [x1, y1] = points.get(a);
      const [x2, y2] = points.get(b);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.strokeStyle = '#5a5872';
      ctx.lineWidth = 2;
      ctx.stroke();
      if (cost !== undefined) {
        const x = (x1 + x2) / 2;
        const y = (y1 + y2) / 2;
        ctx.beginPath();
        ctx.arc(x, y, 11, 0, Math.PI * 2);
        ctx.fillStyle = '#232137';
        ctx.fill();
        ctx.fillStyle = '#f5de9c';
        ctx.fillText(cost, x, y + 1);
      }
    }
  });
}

function renderGrid(trial) {
  const path = session.path;
  const [x, y] = path.at(-1) ?? trial.start;
  const key = (cell) => cell.join(',');
  const tiles = Array.from({ length: trial.width * trial.height }, (_, index) => {
    const cell = [index % trial.width, Math.floor(index / trial.width)];
    let tile = '';
    if (key(cell) === key(trial.goal)) tile = `<span class="board-beacon">${icon('diamond', 29)}</span>`;
    else if (trial.walls.some((wall) => key(wall) === key(cell))) tile = '<span class="board-rock"></span>';
    return `<div class="board-cell ${path.some((step) => key(step) === key(cell)) ? 'visited' : ''}" data-cell="${key(cell)}">${tile}</div>`;
  });
  const square = ([col, row]) => 'row ' + (row + 1) + ' column ' + (col + 1);
  const alt = 'Scout starts at ' + square(trial.start) + '. Beacon at ' + square(trial.goal) + '. Rocks at ' + trial.walls.map(square).join(', ') + '.';
  return `<div class="grid-puzzle">
    <figure class="scout-stage">
      <div class="scout-board" style="--cols:${trial.width};--rows:${trial.height};--rx:${x};--ry:${y}" role="img" aria-label="${alt}">
        ${tiles.join('')}<img class="scout-sprite" src="${asset('scout.png')}" alt="" width="52" height="52">
      </div>
      <figcaption><span><i class="legend-dot legend-available"></i> Scout</span><span>${icon('diamond', 14)} Beacon</span><span><i class="rock-key"></i> Rock</span></figcaption>
    </figure>
    <div class="program-panel">
      <div class="program-heading"><strong>Your program</strong><span>${session.plan.length} / ${trial.limit} moves</span></div>
      <div class="move-slots" aria-label="Program moves">
        ${Array.from({ length: trial.limit }, (_, i) => {
          const move = moves[session.plan[i]];
          return move ? `<button type="button" title="Remove move ${i + 1}" aria-label="Remove move ${i + 1}: ${move.label}" class="move-slot filled"
              data-action="remove-move" data-index="${i}" data-focus="move-slot-${i}" ${session.running || session.solved ? 'disabled' : ''}>${icon(move.icon, 19)}</button>`
            : `<span class="move-slot empty" aria-hidden="true">${i + 1}</span>`;
        }).join('')}
      </div>
      ${trial.repeats ? `<label class="repeat-select">${icon('repeat', 17)} Repeat the pattern <select id="repeat-count" ${session.running || session.solved ? 'disabled' : ''}>
        ${Array.from({ length: trial.repeats }, (_, i) => `<option value="${i + 1}" ${session.repeat === i + 1 ? 'selected' : ''}>${i + 1}×</option>`).join('')}
      </select></label>` : ''}
      <div class="move-palette" role="group" aria-label="Add a move">
        ${Object.entries(moves).map(([id, move]) => `<button type="button" class="move-button" data-action="add-move" data-id="${id}" data-focus="move-${id}"
          ${session.running || session.solved || session.plan.length >= trial.limit ? 'disabled' : ''}>${icon(move.icon, 20)}<span>${move.label}</span></button>`).join('')}
      </div>
      <button class="text-button undo-button" type="button" data-action="clear-program" data-focus="clear-program" ${session.running || session.solved || !session.plan.length ? 'disabled' : ''}>${icon('undo', 15)} Clear program</button>
    </div>
  </div>`;
}

function renderBuild(trial) {
  const chosen = session.plan;
  const choices = buildChoices(trial);
  return `<div class="build-puzzle">
    <div class="program-heading"><strong>Your sequence</strong><span>${chosen.length} / ${trial.steps.length} lines</span></div>
    <div class="build-slots">
      ${Array.from({ length: trial.steps.length }, (_, i) => {
        const item = choices.find((choice) => choice.id === chosen[i]);
        return item ? `<button class="build-slot filled" type="button" data-action="remove-line" data-index="${i}" data-focus="build-slot-${i}" ${session.solved ? 'disabled' : ''}
          aria-label="Remove line ${i + 1}: ${escapeHtml(item.label.trim())}"><span>${i + 1}</span><code>${colorCode(item.label)}</code>${icon('close', 13)}</button>`
          : `<div class="build-slot"><span>${i + 1}</span><span>Add a tile</span></div>`;
      }).join('')}
    </div>
    <div class="program-heading"><strong>Available tiles</strong></div>
    <div class="build-palette" role="group" aria-label="Available tiles">
      ${choices.map((choice) => `<button class="code-tile" type="button" data-action="add-line" data-index="${choice.id}" data-focus="tile-${choice.id}"
        ${session.solved || chosen.includes(choice.id) || chosen.length >= trial.steps.length ? 'disabled' : ''}><code>${colorCode(choice.label)}</code></button>`).join('')}
    </div>
  </div>`;
}

function renderPick(trial) {
  return `<div class="pick-options" role="group" aria-label="Choose an answer">${trial.options.map((option, i) => `<button class="pick-option ${i === session.choice ? 'chosen' : ''}"
      type="button" data-action="pick" data-index="${i}" data-focus="pick-${i}" aria-pressed="${i === session.choice}" ${session.solved ? 'disabled' : ''}>
      <span class="pick-letter">${String.fromCharCode(65 + i)}</span><span>${escapeHtml(option)}</span>${i === session.choice ? icon('check', 16) : ''}
    </button>`).join('')}</div>`;
}

function renderNumber() {
  return `<label class="number-label">Your answer<input id="number-answer" data-focus="number-answer" type="text" inputmode="decimal" autocomplete="off"
    value="${escapeHtml(session.input)}" placeholder="Enter a number" ${session.solved ? 'disabled' : ''}></label>`;
}

function readyToCheck(trial) {
  if (session.running || session.solved) return false;
  if (trial.type === 'grid') return session.plan.length > 0;
  if (trial.type === 'build') return session.plan.length === trial.steps.length;
  if (trial.type === 'pick') return session.choice !== null;
  return session.input.trim().length > 0;
}

function checkpointList(mission) {
  return `<ol class="checkpoint-list">${mission.trials.map((trial, i) => {
    const done = missionStars(mission, save) > i;
    const current = !session.finished && session.stage === i;
    return `<li class="${current ? 'current' : ''} ${done ? 'done' : ''}" ${current ? 'aria-current="step"' : ''}>
      <span class="checkpoint-icon">${done ? icon('check', 15) : String(i + 1)}</span><span>${trial.title}</span>${done ? icon('star', 15, 'earned') : ''}
    </li>`;
  }).join('')}</ol>`;
}

function renderSuccess(mission) {
  const next = session.newlyUnlocked[0]
    ?? levels(mission.world).find((item) => missionStatus(item, save) === 'available')
    ?? missions.find((item) => missionStatus(item, save) === 'available');
  return `<section class="puzzle-card mission-victory panel" aria-labelledby="completed-title">
    <span class="victory-emblem">${icon('trophy', 43)}</span>
    ${starsMarkup(mission.trials.length, mission.trials.length, 28)}
    <div class="eyebrow">${session.newlyUnlocked.length ? 'ROUTE EXPANDED' : 'MISSION RECORD'}</div>
    <h2 id="completed-title" tabindex="-1">Mission cleared!</h2>
    <p>You cleared all ${mission.trials.length} checkpoints in <strong>${mission.name}</strong>.</p>
    ${session.newlyUnlocked.length ? `<p class="unlocked-summary">Unlocked ${session.newlyUnlocked.map((item) => item.name).join(', ')}.</p>` : ''}
    <div class="victory-actions">
      ${next ? primaryButton('start', next.id, 'Next Mission') : ''}
      <a class="button ${next ? 'button-quiet' : 'button-primary'}" href="#map/${mission.id}">${icon('map', 17)} Return to Map</a>
    </div>
  </section>`;
}

function renderPuzzle(mission, trial) {
  let answer = renderNumber();
  if (trial.type === 'grid') answer = renderGrid(trial);
  if (trial.type === 'pick') answer = renderPick(trial);
  if (trial.type === 'build') answer = renderBuild(trial);

  const feedback = session.feedback;
  const ready = readyToCheck(trial);
  return `<section class="puzzle-card panel" aria-labelledby="trial-title">
    <div class="trial-label eyebrow"><span class="trial-dot"></span> CHECKPOINT ${session.stage + 1} OF ${mission.trials.length}</div>
    <h2 id="trial-title" tabindex="-1">${trial.title}</h2>
    <p class="trial-prompt">${trial.prompt}</p>
    <form id="solve-form">
      ${renderVisual(trial.visual)}
      ${answer}
      ${session.hint ? `<div class="hint-box" id="hint-text">${icon('light', 18)} <p>${trial.hint}</p></div>` : ''}
      ${feedback ? `<div class="feedback ${feedback.ok ? 'correct' : 'retry'}" id="answer-feedback" tabindex="-1">
        <span class="feedback-icon">${icon(feedback.ok ? 'check' : 'info', 19)}</span>
        <div><strong>${feedback.ok ? 'Checkpoint cleared' : 'Give it another try'}${feedback.xp ? `<span> +${feedback.xp} XP</span>` : ''}</strong><p>${feedback.message}</p></div>
      </div>` : ''}
      <div class="puzzle-actions">
        <button type="button" class="button button-quiet" data-action="hint" data-focus="hint" aria-expanded="${session.hint}" ${session.running || session.solved ? 'disabled' : ''}>${icon('light', 17)} ${session.hint ? 'Hide Hint' : 'Show Hint'}</button>
        ${session.solved ? primaryButton('advance', '', session.stage === mission.trials.length - 1 ? 'Finish Mission' : 'Next Checkpoint', 'check')
          : `<button type="submit" class="button button-primary" id="check-answer" ${ready ? '' : 'disabled'}>${icon(trial.type === 'grid' ? 'play' : 'check', 17)}
            ${session.running ? 'Running…' : trial.type === 'grid' ? 'Run Program' : 'Check Answer'}
          </button>`}
      </div>
    </form>
  </section>`;
}

function renderMission() {
  const mission = session.mission;
  const world = worldById.get(mission.world);
  const trial = mission.trials[session.stage];
  main.innerHTML = `<div class="page-content mission-page" data-theme="${world.theme}">
    <div class="mission-breadcrumb">
      <a class="back-link" href="#map/${mission.id}">${icon('map', 17)} World Map</a>
      <span>/</span><span>${world.name}</span>
    </div>
    <header class="mission-heading">
      <div class="mission-heading-main"><div class="mission-heading-icon">${icon(mission.icon, 30)}</div><div>
        <div class="eyebrow">MISSION ${levelNumber(mission)}</div><h1>${mission.name}</h1>
      </div></div>
      ${statsMarkup(getStats(save))}
    </header>
    <div class="mission-layout">
      ${session.finished ? renderSuccess(mission) : renderPuzzle(mission, trial)}
      <aside class="mission-side" aria-label="Mission help">
        <section class="checkpoints-card panel">
          <h2>Checkpoints</h2>
          ${checkpointList(mission)}
        </section>
        <section class="lesson-card panel">
          <h2>In this mission</h2>
          ${fact('math', 'math-fact', 'MATH CONNECTION', mission.math, true)}
          ${fact('globe', 'use-fact', 'REAL-WORLD USE', mission.use, true)}
          <a href="#guide/${mission.id}" class="button button-quiet">${icon('book', 16)} Open Field Guide</a>
        </section>
      </aside>
    </div>
  </div>`;
  if (!session.finished) drawGraph(trial.visual);
}

function emptyCheckpoint(mission, stage, newlyUnlocked = []) {
  return {
    mission, stage, newlyUnlocked, plan: [], repeat: 1, choice: null, input: '',
    path: [], feedback: null, solved: false, hint: false, running: false, finished: false,
  };
}

function renderSettings() {
  settings.innerHTML = `<div class="settings-content">
    <header><div><div class="eyebrow">GAME OPTIONS</div><h2 id="settings-title">Settings</h2></div>
      <button type="button" class="button button-icon button-quiet" data-action="close-settings" aria-label="Close settings" autofocus>${icon('close', 19)}</button>
    </header>
    <button type="button" class="setting" data-action="sound" role="switch" aria-checked="${save.sound}">
      <span class="setting-icon">${icon(save.sound ? 'volume' : 'mute', 21)}</span><span><strong>Sound effects</strong><small>Play a tone when you check an answer.</small></span><span class="toggle" aria-hidden="true"></span>
    </button>
    <button type="button" class="setting" data-action="motion" role="switch" aria-checked="${save.reducedMotion}">
      <span class="setting-icon">${icon('sparkles', 21)}</span><span><strong>Reduce motion</strong><small>Skip the scout movement animation.</small></span><span class="toggle" aria-hidden="true"></span>
    </button>
    <p class="settings-note">${icon('info', 15)} Your game progress is saved in this browser.</p>
  </div>`;
}

function focusToken(token) {
  if (!token) return;
  const target = main.querySelector('[data-focus="' + CSS.escape(token) + '"]');
  if (target && !target.disabled) {
    target.focus({ preventScroll: true });
  }
}

function render(token) {
  chartObserver?.disconnect();
  chartObserver = null;
  document.documentElement.toggleAttribute('data-reduced-motion', save.reducedMotion);
  renderShell();
  if (view === 'guide') renderGuide();
  else if (view === 'achievements') renderAchievements();
  else if (view === 'mission') renderMission();
  else {
    const oldRoute = main.querySelector('.route-scroll');
    const offset = oldRoute?.dataset.world === worldId ? oldRoute.scrollLeft : 0;
    renderMap();
    main.querySelector('.route-scroll').scrollLeft = offset;
  }
  focusToken(token);
}

function chooseMission(mission) {
  worldId = mission.world;
  selectedId = mission.id;
  selectedByWorld.set(worldId, selectedId);
}

function syncRoute({ focus = true, scroll = true } = {}) {
  const [target, id] = location.hash.slice(1).split('/');
  let title = 'World Map';

  if (target === 'mission' && missionById.has(id) && missionStatus(missionById.get(id), save) !== 'locked') {
    const mission = missionById.get(id);
    if (session?.mission !== mission || view !== 'mission') {
      const stage = cleared(mission, save) ? 0 : missionStars(mission, save);
      session = emptyCheckpoint(mission, stage);
    }
    chooseMission(mission);
    view = 'mission';
    title = mission.name;
  } else {
    session = null;
    if (target === 'guide') {
      view = 'guide';
      if (missionById.has(id)) guideId = id;
      title = 'Field Guide';
    } else if (target === 'achievements') {
      view = 'achievements';
      title = 'Achievements';
    } else {
      view = 'map';
      if (missionById.has(id)) chooseMission(missionById.get(id));
      if (target === 'mission') history.replaceState(null, '', '#map/' + selectedId);
    }
  }

  document.title = 'Algo Odyssey · ' + title;
  render();
  if (scroll) window.scrollTo(0, 0);
  if (focus) main.focus({ preventScroll: true });
}

function navigate(hash) {
  if (location.hash !== hash) history.pushState(null, '', hash);
  syncRoute();
}

function inspectMission(id) {
  const mission = missionById.get(id);
  if (view !== 'map') {
    navigate('#map/' + mission.id);
  } else {
    chooseMission(mission);
    history.replaceState(null, '', '#map/' + mission.id);
    render('node-' + id);
  }
  main.querySelector('#mission-detail')?.scrollIntoView({ block: 'nearest' });
}

function resetResult() {
  session.feedback = null;
  session.path = [];
}

function answerResult(ok, message) {
  const previouslyLocked = ok ? missions.filter((item) => missionStatus(item, save) === 'locked') : [];
  const xp = ok ? earnStar(session.mission, session.stage, save) : 0;
  session.solved = ok;
  session.feedback = { ok, message, xp };
  if (ok && xp) {
    session.newlyUnlocked.push(...previouslyLocked.filter((item) => missionStatus(item, save) === 'available'));
  }
  playSound(ok ? 'success' : 'retry');
  render();
  main.querySelector('#answer-feedback')?.focus({ preventScroll: true });
  announce(ok ? 'Checkpoint cleared. ' + (xp ? xp + ' experience points earned.' : '') : message);
}

const movementDelay = () => new Promise((resolve) => setTimeout(resolve, 260));

async function playProgram(trial) {
  const running = session;
  const result = runGrid(trial, running.plan, running.repeat);
  running.running = true;
  running.path = [trial.start];
  running.feedback = null;
  render();

  const board = main.querySelector('.scout-board');
  if (!save.reducedMotion && !reducedMotion.matches) {
    for (const cell of result.path.slice(1)) {
      await movementDelay();
      if (session !== running) return;
      running.path.push(cell);
      board.style.setProperty('--rx', cell[0]);
      board.style.setProperty('--ry', cell[1]);
      board.querySelector('[data-cell="' + cell.join(',') + '"]')?.classList.add('visited');
    }
    await movementDelay();
    if (session !== running) return;
  }

  running.path = result.path;
  running.running = false;
  answerResult(result.ok, result.message);
}

function submitAnswer(event) {
  if (event.target.id !== 'solve-form') return;
  event.preventDefault();
  const { mission, stage } = session;
  const trial = mission.trials[stage];
  if (!readyToCheck(trial)) return;

  if (trial.type === 'grid') {
    void playProgram(trial);
    return;
  }

  const entry = trial.type === 'pick' ? session.choice : trial.type === 'build' ? session.plan : session.input;
  const ok = evaluate(trial, entry);
  answerResult(ok, ok ? trial.explain : 'Review the steps and adjust your answer. You can open a hint any time.');
}

function handleMissionAction(action, button) {
  if (!session || session.running || session.finished) return;
  const trial = session.mission.trials[session.stage];
  const index = Number(button.dataset.index);
  let token = button.dataset.focus;

  if (action === 'advance' && session.solved) {
    const { mission, stage, newlyUnlocked } = session;
    if (stage + 1 === mission.trials.length) session.finished = true;
    else session = emptyCheckpoint(mission, stage + 1, newlyUnlocked);
    render();
    main.querySelector('#trial-title, #completed-title')?.focus();
    return;
  }

  if (session.solved) return;
  if (action === 'hint') {
    session.hint = !session.hint;
    if (session.hint) announce(trial.hint);
  } else if (action === 'pick') {
    session.choice = index;
    resetResult();
  } else if (action === 'add-move' || action === 'add-line') {
    session.plan.push(action === 'add-move' ? button.dataset.id : index);
    resetResult();
    if (session.plan.length === (trial.limit ?? trial.steps.length)) token = 'check-answer';
    else if (action === 'add-line') {
      const next = buildChoices(trial).find((choice) => !session.plan.includes(choice.id));
      token = next ? 'tile-' + next.id : '';
    }
  } else if (action === 'remove-move' || action === 'remove-line') {
    const [removed] = session.plan.splice(index, 1);
    token = (action === 'remove-move' ? 'move-' : 'tile-') + removed;
    resetResult();
  } else if (action === 'clear-program') {
    session.plan = [];
    token = 'move-up';
    resetResult();
  } else {
    return;
  }

  render(token);
  if (token === 'check-answer') main.querySelector('#check-answer')?.focus({ preventScroll: true });
}

document.querySelector('.skip-link').addEventListener('click', (event) => {
  event.preventDefault();
  main.focus();
});

document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const { action, id } = button.dataset;

  if (action === 'world') {
    const next = levels(id);
    const candidate = missionById.get(selectedByWorld.get(id))
      ?? next.find((item) => missionStatus(item, save) === 'available') ?? next[0];
    chooseMission(candidate);
    history.replaceState(null, '', '#map/' + candidate.id);
    render(button.dataset.focus);
  } else if (action === 'mission-select') {
    chooseMission(missionById.get(id));
    history.replaceState(null, '', '#map/' + id);
    render(button.dataset.focus);
    if (event.detail > 0 && window.matchMedia('(max-width: 740px)').matches) {
      main.querySelector('#selected-title')?.focus({ preventScroll: true });
      main.querySelector('#mission-detail')?.scrollIntoView({ block: 'nearest' });
    }
  } else if (action === 'connections') {
    showConnections = !showConnections;
    render(button.dataset.focus);
  } else if (action === 'inspect') {
    inspectMission(id);
  } else if (action === 'start') {
    if (missionStatus(missionById.get(id), save) !== 'locked') navigate('#mission/' + id);
  } else if (action === 'settings') {
    renderSettings();
    settings.showModal();
  } else if (action === 'close-settings') {
    settings.close();
  } else if (action === 'sound' || action === 'motion') {
    const field = action === 'sound' ? 'sound' : 'reducedMotion';
    save[field] = !save[field];
    writeSave(save);
    if (field === 'sound' && save.sound) playSound('success');
    document.documentElement.toggleAttribute('data-reduced-motion', save.reducedMotion);
    renderSettings();
    settings.querySelector('[data-action="' + action + '"]').focus();
  } else {
    handleMissionAction(action, button);
  }
});

document.addEventListener('input', (event) => {
  if (event.target.id === 'guide-search') {
    filter = event.target.value;
    main.querySelector('#guide-results').innerHTML = guideList();
  } else if (event.target.id === 'number-answer') {
    session.input = event.target.value;
    main.querySelector('#check-answer').disabled = !session.input.trim();
  } else if (event.target.id === 'repeat-count') {
    session.repeat = Number(event.target.value);
    resetResult();
  }
});

document.addEventListener('submit', submitAnswer);
window.addEventListener('hashchange', () => syncRoute());
syncRoute({ focus: false, scroll: false });
