import { fromLonLat } from 'ol/proj.js';
import { getDistance } from 'ol/sphere.js';

// 이보다 느린 구간(m/s)은 신호 대기 시간이나 도보 접근이 섞인 구간이라 주행 속도로 쓰지 않습니다.
const MIN_DRIVING_SPEED = 3.5;
const DEFAULT_DRIVING_SPEED = 8;
// 이동·정지를 눌렀을 때 속도가 바뀌는 데 걸리는 시간(초)
const SPEED_RESPONSE = 0.5;
// 도착 지점 앞에서 줄이는 속도(m/s²)
const ARRIVAL_BRAKE = 2.5;
// 진행 방향을 정할 때 내다보는 거리(m)와 그 방향으로 도는 데 걸리는 시간(초)
const TURN_RESPONSE = 0.4;
// 도보 안내의 이동 속도(m/s). 실제 보행 속도(1.1m/s)로는 화면에서 거의 움직이지 않아 시연용으로 4배 빠르게 걷습니다.
const WALKING_SIMULATION_SPEED = 1.1 * 4;

// 이동 수단별 설정
// - bendGap: 이 거리(m) 안에서 꺾인 것끼리 하나의 회전으로 묶습니다. 차량은 교차로 하나를 여러 링크로 지나가서
//   U턴이 90도씩 두 번 꺾이고, 도보는 짧은 거리에서 연달아 꺾이는 일이 많아 따로 안내합니다.
// - skipAccess: 차량은 출발지·주차장과 도로를 잇는 직선(도보 접근 구간)에서 꺾이는 것을 회전으로 보지 않습니다.
const MODE_OPTIONS = {
  DRIVING: { lookAhead: 15, bendGap: 25, skipAccess: true },
  WALKING: { lookAhead: 6, bendGap: 8, skipAccess: false, speed: WALKING_SIMULATION_SPEED },
};

// 회전 안내: 이보다 크게 꺾인 지점(도)들을 찾아, 가까이 붙은 것끼리 하나의 회전으로 묶습니다.
const BEND_ANGLE = 20;
// 묶은 각도의 합이 이보다 커야 회전으로 안내합니다. 링크 중간에서만 꺾이면 굽은 도로일 수 있어 기준을 높입니다.
const TURN_ANGLE = 40;
const ROAD_BEND_ANGLE = 60;
const U_TURN_ANGLE = 150;

/**
 * 안내할 구간: 차량(DRIVING)은 주차장까지의 차량 구간, 도보(WALKING)는 주차장에서 도착지까지의 도보 구간입니다.
 * 출발지에서 차량까지 걷는 도보 구간은 안내하지 않습니다.
 */
export function getGuidanceSegments(route, mode) {
  const segments = [...(route?.segments ?? [])].sort((a, b) => a.sequence - b.sequence);
  const lastDriving = segments.findLastIndex((segment) => segment.mode === 'DRIVING');
  if (mode === 'DRIVING') return segments.filter((segment) => segment.mode === 'DRIVING');
  return lastDriving === -1 ? [] : segments.slice(lastDriving + 1).filter((segment) => segment.mode === 'WALKING');
}

/** POST /routes/all 응답 data의 차량(DRIVING) 또는 도보(WALKING) 구간을 따라 움직이는 모의 이동을 만듭니다. */
export function createDriveSimulation(route, projection, mode = 'DRIVING') {
  const options = MODE_OPTIONS[mode];
  const { points, sections } = buildPath(getGuidanceSegments(route, mode), projection, options.speed);
  const turns = findTurns(points, sections, options);
  const length = points.at(-1)?.distance ?? 0;
  if (!(length > 0)) throw new Error(mode === 'DRIVING' ? '안내할 차량 경로가 없습니다.' : '안내할 도보 경로가 없습니다.');

  let distance = 0; // 출발점부터 이동한 거리(m)
  let speed = 0;
  let heading = headingAt(0) ?? 0; // 라디안, 북쪽 0, 시계 방향

  /** 시간을 seconds만큼 진행합니다. moving이 false면 속도를 줄여 멈춥니다. */
  function step(seconds, moving) {
    const remaining = length - distance;
    const cruise = moving ? sections.find((section) => section.end > distance)?.speed ?? 0 : 0;
    speed += (cruise - speed) * easing(seconds, SPEED_RESPONSE);
    speed = Math.min(speed, Math.sqrt(2 * ARRIVAL_BRAKE * remaining));
    if (!moving && speed < 0.3) speed = 0;
    distance = Math.min(length, distance + speed * seconds);
    if (length - distance < 0.3) {
      distance = length;
      speed = 0;
    }
    const target = headingAt(distance);
    if (target !== null && speed > 0) {
      heading += angleBetween(heading, target) * easing(seconds, TURN_RESPONSE);
    }
  }

  /** 현재 속도(m/s), 남은 거리·시간과 다음 회전. 시간은 API 기준이라 차량은 신호 대기 시간이 들어 있습니다. */
  function getProgress() {
    let remainingMeters = 0;
    let remainingSeconds = 0;
    for (const section of sections) {
      if (section.end <= distance) continue;
      const ratio = section.start >= distance ? 1 : (section.end - distance) / (section.end - section.start);
      remainingMeters += section.distanceMeters * ratio;
      remainingSeconds += section.durationSeconds * ratio;
    }
    return { mode, speed, remainingMeters, remainingSeconds, nextTurn: getNextTurn(), arrived: distance >= length };
  }

  // 다음 회전({ type, meters }). 남은 회전이 없으면 null
  function getNextTurn() {
    const turn = turns.find(({ end }) => end > distance);
    return turn ? { type: turn.type, meters: Math.max(0, turn.start - distance) } : null;
  }

  /** 지나온 경로와 남은 경로의 좌표 */
  function getPaths() {
    const position = positionAt(distance);
    const index = points.findIndex((point) => point.distance > distance);
    const split = index === -1 ? points.length : index;
    const coordinates = points.map((point) => point.coordinate);
    return {
      passed: [...coordinates.slice(0, split), position],
      remaining: [position, ...coordinates.slice(split)],
    };
  }

  function positionAt(meters) {
    const index = points.findIndex((point) => point.distance >= meters);
    if (index === -1) return points.at(-1).coordinate;
    if (index === 0) return points[0].coordinate;
    const from = points[index - 1];
    const to = points[index];
    const ratio = (meters - from.distance) / (to.distance - from.distance);
    return from.coordinate.map((value, axis) => value + (to.coordinate[axis] - value) * ratio);
  }

  // 조금 앞을 바라보는 방향이라 교차로에서 자연스럽게 돕니다. 도착 직전에는 정하지 않습니다.
  function headingAt(meters) {
    if (length - meters < 1) return null;
    const [x, y] = positionAt(meters);
    const [nextX, nextY] = positionAt(meters + options.lookAhead);
    if (Math.hypot(nextX - x, nextY - y) < 1) return null;
    return Math.atan2(nextX - x, nextY - y);
  }

  return {
    step,
    getProgress,
    getPaths,
    getPosition: () => positionAt(distance),
    getHeading: () => heading,
    isStopped: () => speed === 0,
  };
}

// 경로 좌표마다 출발점부터의 거리(m)를, 구간마다 이동 속도(m/s)를 계산합니다. fixedSpeed가 있으면 모든 구간에 씁니다.
function buildPath(segments, projection, fixedSpeed) {
  const points = [];
  let previous = null;
  let distance = 0;
  const sections = segments.map(({ coordinates, distanceMeters, durationSeconds }) => {
    const start = distance;
    for (const coordinate of coordinates) {
      if (previous) distance += getDistance(previous, coordinate);
      previous = coordinate;
      points.push({ coordinate: fromLonLat(coordinate, projection), distance });
    }
    return { start, end: distance, distanceMeters, durationSeconds };
  });

  // 교차로처럼 신호 대기 시간이 섞인 구간은 직전 구간의 속도로 지나갑니다.
  const speeds = sections.map(({ distanceMeters, durationSeconds }) =>
    durationSeconds > 0 ? distanceMeters / durationSeconds : 0);
  let speed = speeds.find((value) => value >= MIN_DRIVING_SPEED) ?? DEFAULT_DRIVING_SPEED;
  sections.forEach((section, index) => {
    section.slow = speeds[index] < MIN_DRIVING_SPEED;
    if (!section.slow) speed = speeds[index];
    section.speed = fixedSpeed ?? speed;
  });
  return { points, sections };
}

// 경로 모양에서 좌회전(LEFT)·우회전(RIGHT)·U턴(U_TURN) 지점을 찾습니다.
function findTurns(points, sections, { bendGap, skipAccess }) {
  if (!sections.length) return [];
  // 출발지·주차장과 도로를 잇는 직선(도보 접근 구간)에서 꺾이는 것은 회전이 아닙니다.
  const first = sections[0];
  const last = sections.at(-1);
  const from = skipAccess && first.slow ? first.end + 1 : 0;
  const to = skipAccess && last.slow ? last.start - 1 : last.end;

  const path = points.filter(({ distance }, index) => index === 0 || distance - points[index - 1].distance > 0.5);
  const groups = [];
  for (let index = 1; index < path.length - 1; index++) {
    const { distance } = path[index];
    const angle = angleBetween(direction(path[index - 1], path[index]), direction(path[index], path[index + 1]))
      * 180 / Math.PI;
    if (distance < from || distance > to || Math.abs(angle) < BEND_ANGLE) continue;

    const atLinkEnd = sections.some(({ end }) => Math.abs(end - distance) < 1);
    const group = groups.at(-1);
    if (group && distance - group.end <= bendGap) {
      group.end = distance;
      group.angle += angle;
      group.atLinkEnd ||= atLinkEnd;
    } else {
      groups.push({ start: distance, end: distance, angle, atLinkEnd });
    }
  }

  return groups
    .filter(({ angle, atLinkEnd }) => Math.abs(angle) >= (atLinkEnd ? TURN_ANGLE : ROAD_BEND_ANGLE))
    .map(({ start, end, angle }) => ({
      start,
      end,
      type: angle <= -U_TURN_ANGLE ? 'U_TURN' : angle < 0 ? 'LEFT' : 'RIGHT',
    }));
}

function direction(from, to) {
  return Math.atan2(to.coordinate[0] - from.coordinate[0], to.coordinate[1] - from.coordinate[1]);
}

// 프레임 간격이 달라도 같은 빠르기로 목표값에 다가가게 하는 비율
function easing(seconds, response) {
  return 1 - Math.exp(-seconds / response);
}

// from에서 to로 도는 가장 짧은 각도(-π ~ π)
function angleBetween(from, to) {
  const difference = to - from;
  return Math.atan2(Math.sin(difference), Math.cos(difference));
}
