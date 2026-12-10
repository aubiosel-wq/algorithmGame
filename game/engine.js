import { missions, worlds } from './curriculum.js';

export const missionById = new Map(missions.map((mission) => [mission.id, mission]));
export const worldById = new Map(worlds.map((world) => [world.id, world]));
export const XP_PER_LEVEL = 250;

const SAVE_KEY = 'algo-odyssey-progress-v1';

export function loadSave() {
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(SAVE_KEY));
  } catch {
    saved = null;
  }

  const stars = {};
  for (const mission of missions) {
    const count = saved?.stars?.[mission.id];
    if (Number.isInteger(count) && count > 0) {
      stars[mission.id] = Math.min(count, mission.trials.length);
    }
  }

  return { stars, sound: saved?.sound === true, reducedMotion: saved?.reducedMotion === true };
}

export function writeSave(save) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
    return true;
  } catch {
    return false;
  }
}

export function missionStars(mission, save) {
  return save.stars[mission.id] ?? 0;
}

export function cleared(mission, save) {
  return missionStars(mission, save) === mission.trials.length;
}

export function missingMissions(mission, save) {
  return mission.requires.map((id) => missionById.get(id)).filter((prior) => !cleared(prior, save));
}

export function missionStatus(mission, save) {
  if (cleared(mission, save)) return 'cleared';
  return missingMissions(mission, save).length ? 'locked' : 'available';
}

export function earnStar(mission, checkpoint, save) {
  const previous = missionStars(mission, save);
  if (checkpoint !== previous || checkpoint >= mission.trials.length) return 0;

  save.stars[mission.id] = previous + 1;
  writeSave(save);
  return worldById.get(mission.world).xp;
}

export function getStats(save) {
  const stars = missions.reduce((total, mission) => total + missionStars(mission, save), 0);
  const totalStars = missions.reduce((total, mission) => total + mission.trials.length, 0);
  const xp = missions.reduce((total, mission) => {
    return total + missionStars(mission, save) * worldById.get(mission.world).xp;
  }, 0);
  const complete = missions.filter((mission) => cleared(mission, save)).length;

  return { stars, totalStars, xp, complete, level: Math.floor(xp / XP_PER_LEVEL) + 1 };
}

export const moves = {
  up: { label: 'Up', icon: 'up', delta: [0, -1] },
  right: { label: 'Right', icon: 'right', delta: [1, 0] },
  down: { label: 'Down', icon: 'down', delta: [0, 1] },
  left: { label: 'Left', icon: 'left', delta: [-1, 0] },
};

const sameCell = ([x1, y1], [x2, y2]) => x1 === x2 && y1 === y2;

export function runGrid(trial, plan, repeat) {
  const path = [trial.start];
  const program = Array.from({ length: repeat }, () => plan).flat();

  for (const [index, move] of program.entries()) {
    const [x, y] = path.at(-1);
    const [dx, dy] = moves[move].delta;
    const next = [x + dx, y + dy];
    const outside = next[0] < 0 || next[0] >= trial.width || next[1] < 0 || next[1] >= trial.height;
    if (outside || trial.walls.some((wall) => sameCell(wall, next))) {
      const obstacle = outside ? 'the edge of the platform' : 'a rock';
      return { path, ok: false, message: 'Move ' + (index + 1) + ' hit ' + obstacle + '. Edit your program and try again.' };
    }
    path.push(next);
  }

  const ok = sameCell(path.at(-1), trial.goal);
  return { path, ok, message: ok ? trial.explain : 'Your scout stopped before reaching the beacon. Trace the moves and adjust the program.' };
}

export function buildChoices(trial) {
  const choices = [...trial.steps, ...trial.decoys].map((label, id) => ({ label, id }));
  const first = choices.shift();
  const shuffled = choices.reverse();
  shuffled.splice(1, 0, first);
  return shuffled;
}

export function evaluate(trial, entry) {
  if (trial.type === 'pick') return entry === trial.answer;
  if (trial.type === 'build') {
    return entry.length === trial.steps.length && entry.every((id, index) => id === index);
  }
  const normalized = entry.trim().replace(/^−/, '-');
  return /^-?\d+(?:\.\d+)?$/.test(normalized) && Number(normalized) === trial.answer;
}
