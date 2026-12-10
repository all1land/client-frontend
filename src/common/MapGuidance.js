import Feature from 'ol/Feature.js';
import LineString from 'ol/geom/LineString.js';
import Point from 'ol/geom/Point.js';
import VectorLayer from 'ol/layer/Vector.js';
import VectorSource from 'ol/source/Vector.js';
import Icon from 'ol/style/Icon.js';
import Stroke from 'ol/style/Stroke.js';
import Style from 'ol/style/Style.js';

import { createDriveSimulation } from '@/common/DriveSimulation.js';
import { createGuidanceBaseMap } from '@/common/GuidanceBaseMap.js';
import vehicleIcon from '@/assets/icons/icon-navigation-mark.svg?url';

// 안내 시점의 확대 수준. 도보는 느려서 더 가까이 봅니다.
const GUIDANCE_ZOOM = { DRIVING: 17.5, WALKING: 18.5 };
// 하단 안내 패널 위쪽 끝에서 차량까지의 거리(px)
const VEHICLE_GAP = 120;
// 한 프레임에 진행하는 최대 시간(초). 다른 탭에 다녀와도 차량이 순간 이동하지 않게 합니다.
const MAX_FRAME_SECONDS = 0.1;
// 남은 거리 등 화면의 숫자를 갱신하는 간격(ms)
const PROGRESS_INTERVAL = 1000;

// 지나온 경로는 회색으로, 남은 경로는 파란색으로 그립니다. 회색 선은 아래 파란 선이 비치지 않게 조금 더 굵습니다.
// - 차량: MapRoute의 차량 경로와 같은 실선. 남은 경로를 차량 위치부터 다시 그려, 같은 길을 다시 지날 때도 남은 경로가 위에 보입니다.
// - 도보: MapRoute의 도보 경로와 같은 점선. 점선은 선의 시작점부터 점을 찍어서, 남은 경로를 사람 위치부터 다시 그리면
//   점들이 사람과 함께 밀려 보입니다. 그래서 전체 경로를 처음 한 번만 그려 두고, 지나온 부분만 같은 자리에 회색 점으로 덮습니다.
const WALKING_DASH = [0.1, 12];
const PATH_STYLES = {
  DRIVING: {
    passed: createLineStyle('#8b95a1', 9.5, '#b4bcc6', 7, 0),
    remaining: createLineStyle('rgb(17, 70, 168)', 8, '#127ab7', 6, 2),
  },
  WALKING: {
    passed: createLineStyle('#ffffff', 10, '#a3abb6', 8, 2, WALKING_DASH),
    remaining: createLineStyle('#ffffff', 9, '#127ab7', 7, 0, WALKING_DASH),
    fixedRemaining: true,
  },
};

/** 경로 안내 모드의 지도 시점(진행 방향이 위, 차량은 화면 아래쪽), 차량 표시, 모의 주행, 배경지도를 관리합니다. */
export function createMapGuidance(map, baseLayer) {
  const view = map.getView();
  const source = new VectorSource({ wrapX: false });
  // 따로 둔 캔버스에 그려 배경지도 글자가 차량을 덮지 않게 합니다.
  const layer = new VectorLayer({ source, zIndex: 110, className: 'ol-layer guidance-vehicle' });
  layer.set('name', 'map-guidance');
  map.addLayer(layer);

  // 경로(30) 위, 마커(100) 아래
  const pathSource = new VectorSource({ wrapX: false });
  const pathLayer = new VectorLayer({ source: pathSource, zIndex: 31 });
  pathLayer.set('name', 'map-guidance-path');
  map.addLayer(pathLayer);
  const baseMap = createGuidanceBaseMap(map, baseLayer);

  let active = false;
  let route = null;
  let target = null; // 안내 시점 { center, zoom, rotation }
  let bottomInset = 0;

  // 모의 주행
  let simulation = null;
  let vehicle = null;
  let passedPath = null;
  let remainingPath = null;
  let pathStyle = null; // 지금 구간의 PATH_STYLES
  let notifyProgress = null;
  let moving = false; // 이동 버튼을 누른 상태
  let running = false; // 차량이 움직이는 중(정지를 누른 뒤 감속하는 동안 포함)
  let frameId = null;
  let lastFrameTime = null;
  let lastProgressTime = null;
  let lockedInteractions = [];

  /**
   * POST /routes/all 응답 data의 차량 구간 시작점에 차량을 놓고 안내 시점으로 전환합니다.
   * onProgress에는 시작할 때와 이동하는 동안 1초마다 { mode, speed, remainingMeters, remainingSeconds, nextTurn, arrived }를 전달합니다.
   */
  function start(routeData, onProgress) {
    const drivingSimulation = createDriveSimulation(routeData, view.getProjection(), 'DRIVING');
    route = routeData;
    notifyProgress = onProgress;
    vehicle = new Feature(new Point([0, 0]));
    vehicle.setStyle(new Style({
      image: new Icon({ src: vehicleIcon, width: 56, rotateWithView: true }),
    }));
    source.clear();
    source.addFeature(vehicle);
    pathSource.clear();
    getRouteLayer()?.setVisible(true);

    if (!active) map.on('change:size', updateLayout);
    active = true;
    void baseMap.show();
    beginStage('DRIVING', drivingSimulation);
  }

  /** 주차장에 도착한 뒤 주차장에서 도착지까지의 도보 안내로 전환합니다. */
  function startWalking() {
    if (!active || running || simulation?.getProgress().mode !== 'DRIVING') return;
    const walkingSimulation = createDriveSimulation(route, view.getProjection(), 'WALKING');
    // 차량 경로는 모두 지나온 경로(회색)로 남기고, 원래 경로 레이어의 도보 점선은 겹치지 않게 숨깁니다.
    pathSource.removeFeature(remainingPath);
    getRouteLayer()?.setVisible(false);
    beginStage('WALKING', walkingSimulation);
  }

  // 이동 구간(차량 또는 도보)의 시작점으로 시점을 옮깁니다.
  function beginStage(mode, stageSimulation) {
    simulation = stageSimulation;
    target = { zoom: Math.min(GUIDANCE_ZOOM[mode], view.getMaxZoom()) };
    pathStyle = PATH_STYLES[mode];
    passedPath = new Feature(new LineString([]));
    passedPath.setStyle(pathStyle.passed);
    // 출발 전이라 남은 경로가 곧 전체 경로입니다.
    remainingPath = new Feature(new LineString(simulation.getPaths().remaining));
    remainingPath.setStyle(pathStyle.remaining);
    pathSource.addFeatures([passedPath, remainingPath]);
    updateVehicle();

    view.cancelAnimations();
    view.padding = getPadding();
    view.animate({ ...target, duration: 700 });
    notifyProgress?.(simulation.getProgress());
  }

  function stop() {
    if (!active) return;
    active = false;
    moving = false;
    finishDriving();
    baseMap.hide();
    map.un('change:size', updateLayout);
    source.clear();
    pathSource.clear();
    getRouteLayer()?.setVisible(true);
    view.cancelAnimations();
    view.padding = undefined;
    view.setRotation(0);
  }

  /** 이동: 정지를 누르거나 도착할 때까지 경로를 따라 전진합니다. 차량과 도보 모두 같습니다. */
  function drive() {
    if (!active || moving || simulation.getProgress().arrived) return;
    moving = true;
    if (running) return; // 감속 중이었으면 그대로 다시 속도를 올립니다.
    running = true;
    lockMap();
    // 멈춘 동안 지도를 움직였다면 차량이 있는 곳으로 되돌린 뒤 출발합니다.
    view.cancelAnimations();
    view.animate({ ...target, duration: 400 }, () => {
      if (!running || frameId !== null) return;
      lastFrameTime = null;
      lastProgressTime = null;
      frameId = requestAnimationFrame(driveFrame);
    });
  }

  /** 정지: 속도를 줄여 멈춥니다. */
  function pause() {
    moving = false;
  }

  function driveFrame(time) {
    const seconds = lastFrameTime === null ? 0 : Math.min((time - lastFrameTime) / 1000, MAX_FRAME_SECONDS);
    lastFrameTime = time;
    simulation.step(seconds, moving);
    updateVehicle();
    view.setCenter(target.center);
    view.setRotation(target.rotation);

    const progress = simulation.getProgress();
    if (progress.arrived) moving = false;
    if (!moving && simulation.isStopped()) finishDriving();
    else frameId = requestAnimationFrame(driveFrame);
    if (!running || lastProgressTime === null || time - lastProgressTime >= PROGRESS_INTERVAL) {
      lastProgressTime = time;
      notifyProgress?.(progress);
    }
  }

  function finishDriving() {
    cancelAnimationFrame(frameId);
    frameId = null;
    running = false;
    unlockMap();
  }

  // 차량을 현재 위치와 방향으로 옮기고 안내 시점과 지나온 경로 표시도 맞춥니다.
  function updateVehicle() {
    const heading = simulation.getHeading();
    target.center = simulation.getPosition();
    target.rotation = toViewRotation(heading);
    vehicle.getStyle().getImage().setRotation(heading);
    vehicle.getGeometry().setCoordinates(target.center);
    const { passed, remaining } = simulation.getPaths();
    passedPath.getGeometry().setCoordinates(passed);
    if (!pathStyle.fixedRemaining) remainingPath.getGeometry().setCoordinates(remaining);
  }

  // MapRoute가 그린 전체 경로 레이어
  function getRouteLayer() {
    return map.getLayers().getArray().find((item) => item.get('name') === 'map-routes');
  }

  // 달리는 동안 손이 닿아 시점이 흔들리지 않게 지도 조작을 막습니다.
  function lockMap() {
    lockedInteractions = map.getInteractions().getArray().filter((interaction) => interaction.getActive());
    lockedInteractions.forEach((interaction) => interaction.setActive(false));
  }

  function unlockMap() {
    lockedInteractions.forEach((interaction) => interaction.setActive(true));
    lockedInteractions = [];
  }

  /** 하단 안내 패널이 가리는 높이(px)를 알려 차량이 패널에 가려지지 않게 합니다. */
  function setBottomInset(height) {
    bottomInset = height;
    if (active) updateLayout();
  }

  // 위쪽 여백을 크게 두면 지도 중심(차량)이 화면 아래쪽에 놓입니다.
  function getPadding() {
    const height = map.getSize()?.[1] ?? 0;
    return [Math.max(0, height - bottomInset - VEHICLE_GAP * 2), 0, bottomInset, 0];
  }

  function updateLayout() {
    const padding = getPadding();
    if (padding.every((value, index) => value === view.padding?.[index])) return;
    // 여백을 바꾸면 진행 중인 전환 애니메이션이 취소되므로, 그때는 최종 시점으로 바로 맞춥니다.
    const animating = view.getAnimating();
    view.padding = padding;
    if (animating) {
      view.setZoom(target.zoom);
      view.setRotation(target.rotation);
    }
    view.setCenter(target.center);
  }

  function destroy() {
    stop();
    baseMap.destroy();
    map.removeLayer(layer);
    map.removeLayer(pathLayer);
  }

  return { start, startWalking, stop, drive, pause, setBottomInset, destroy };
}

function createLineStyle(outlineColor, outlineWidth, color, width, zIndex, lineDash) {
  const createStroke = (strokeColor, strokeWidth) =>
    new Stroke({ color: strokeColor, width: strokeWidth, lineCap: 'round', lineJoin: 'round', lineDash });
  return [
    new Style({ zIndex, stroke: createStroke(outlineColor, outlineWidth) }),
    new Style({ zIndex: zIndex + 1, stroke: createStroke(color, width) }),
  ];
}

// 진행 방향이 위로 오는 지도 회전각. OpenLayers는 회전각이 0에 가까우면(±5도) 0으로 붙여 버려
// 북쪽으로 달릴 때 화면이 튑니다. 한 바퀴를 더한 같은 각도(2π ~ 4π)를 써서 피합니다.
function toViewRotation(heading) {
  const turn = 2 * Math.PI;
  return ((-heading % turn) + turn) % turn + turn;
}
