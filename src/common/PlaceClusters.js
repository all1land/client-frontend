import Feature from 'ol/Feature.js';
import Point from 'ol/geom/Point.js';
import { unByKey } from 'ol/Observable.js';
import VectorLayer from 'ol/layer/Vector.js';
import VectorSource from 'ol/source/Vector.js';
import { fromLonLat } from 'ol/proj.js';
import Icon from 'ol/style/Icon.js';
import Style from 'ol/style/Style.js';

import locationIcon from '@/assets/icons/icon-location-mark.svg?url';

// ----- LOD 설정 ----- //
// 줌 MIN_ZOOM 미만: 마커 숨김 / MIN_ZOOM ~ SHOW_ALL_ZOOM 미만: 격자당 1개만 표시 / SHOW_ALL_ZOOM 이상: 전체 표시
const MIN_ZOOM = 11;
const SHOW_ALL_ZOOM = 17;
// 화면 기준 격자 크기(px). 클수록 마커가 적게 보입니다. 줌 소수점에 따라 실제로는 이 값의 0.7~1.4배로 보입니다.
const CELL_PX = 80;
// 큰 마커(강조)와 화면에서 이 거리(px) 안에 있는 작은 마커는 숨깁니다. 같은 건물의 장소처럼 좌표가 겹치면 큰 마커 뒤로 비쳐 보여서.
const HIDE_NEAR_PX = 8;

const markerStyle = new Style({
  image: new Icon({ src: locationIcon, anchor: [0.5, 1], width: 27 }),
});

/** id 문자열을 고정된 우선순위 숫자로 바꿉니다(FNV-1a). 같은 id는 항상 같은 값이라 패닝/줌에도 마커가 바뀌지 않습니다. */
function priorityOf(id) {
  let hash = 2166136261;
  for (const char of String(id)) {
    hash ^= char.codePointAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * 줌 단계(LOD)에 따라 보이는 마커 수를 조절합니다. (카카오맵/네이버맵 방식)
 * - 격자는 지도 좌표에 고정되고 줌마다 크기가 절반씩 줄어, 멀리서 보이던 마커는 가까이서도 계속 보입니다.
 * - 격자 안에서는 우선순위(id 해시)가 가장 낮은 마커 1개만 보입니다.
 */
export function createPlaceMarkers(map) {
  const view = map.getView();
  const source = new VectorSource({ wrapX: false });
  const visible = new Set();
  let hiddenAt = null; // 큰 마커로 강조 중인 장소의 좌표: 그 자리의 작은 마커가 겹쳐 보이지 않게 숨깁니다.
  const layer = new VectorLayer({
    source,
    zIndex: 90,
    style: (feature, resolution) => (visible.has(feature) && !isUnderHighlight(feature, resolution) ? markerStyle : null),
  });

  function isUnderHighlight(feature, resolution) {
    if (!hiddenAt) return false;
    const [x, y] = feature.getGeometry().getCoordinates();
    return Math.hypot(x - hiddenAt[0], y - hiddenAt[1]) <= HIDE_NEAR_PX * resolution;
  }
  map.addLayer(layer);

  let current = [];
  let level = null;

  const resolutionKey = view.on('change:resolution', () => {
    if (zoomLevel() !== level) updateVisible();
  });

  function zoomLevel() {
    return Math.round(view.getZoom() ?? 0);
  }

  function updateVisible() {
    level = zoomLevel();
    visible.clear();
    const features = source.getFeatures();

    if (level >= SHOW_ALL_ZOOM) {
      features.forEach((feature) => visible.add(feature));
    } else if (level >= MIN_ZOOM) {
      const cellSize = view.getResolutionForZoom(level) * CELL_PX;
      const best = new Map();
      for (const feature of features) {
        const [x, y] = feature.getGeometry().getCoordinates();
        const key = `${Math.floor(x / cellSize)}:${Math.floor(y / cellSize)}`;
        const prev = best.get(key);
        if (!prev || feature.get('priority') < prev.get('priority')) best.set(key, feature);
      }
      best.forEach((feature) => visible.add(feature));
    }
    layer.changed();
  }

  function setMarkers(markers) {
    if (markers.length === current.length && markers.every((marker, index) => {
      const previous = current[index];
      return marker.id === previous.id && marker.lat === previous.lat && marker.lng === previous.lng &&
        marker.data?.categoryCode === previous.data?.categoryCode;
    })) return;

    const projection = view.getProjection();
    const features = markers.map((marker) => {
      const feature = new Feature({
        geometry: new Point(fromLonLat([marker.lng, marker.lat], projection)),
        marker,
        priority: priorityOf(marker.id),
      });
      // 기존 클러스터 코드(feature.get('features')[0])와 호환
      feature.set('features', [feature]);
      return feature;
    });

    source.clear(true);
    source.addFeatures(features);
    current = markers;
    updateVisible();
  }

  function destroy() {
    unByKey(resolutionKey);
    source.clear(true);
    visible.clear();
    map.removeLayer(layer);
    current = [];
  }

  /** 강조 중인 마커({ lat, lng })를 알려 주면 그 자리의 작은 마커를 숨깁니다. null이면 다시 보입니다. */
  function setHighlight(marker = null) {
    const next = marker ? fromLonLat([marker.lng, marker.lat], view.getProjection()) : null;
    if (next?.[0] === hiddenAt?.[0] && next?.[1] === hiddenAt?.[1]) return;
    hiddenAt = next;
    layer.changed();
  }

  return { layer, setMarkers, setHighlight, destroy };
}

// 기존 import 이름 그대로 교체할 수 있도록 별칭 제공
export { createPlaceMarkers as createPlaceClusters };