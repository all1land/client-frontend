import Feature from 'ol/Feature.js';
import Point from 'ol/geom/Point.js';
import VectorLayer from 'ol/layer/Vector.js';
import Cluster from 'ol/source/Cluster.js';
import VectorSource from 'ol/source/Vector.js';
import { fromLonLat } from 'ol/proj.js';
import Circle from 'ol/style/Circle.js';
import Fill from 'ol/style/Fill.js';
import Icon from 'ol/style/Icon.js';
import Stroke from 'ol/style/Stroke.js';
import Style from 'ol/style/Style.js';
import Text from 'ol/style/Text.js';

import locationIcon from '@/assets/icons/icon-location-mark.svg?url';

// 클러스터 간격: 값이 클수록 묶이는 범위가 넓어져 화면이 덜 복잡해집니다.
const CLUSTER_DISTANCE = 64;
const CLUSTER_MIN_DISTANCE = 32;

// 밀집도 단계: 개수가 많을수록 진하고 크게 표시합니다. (경로선 #127ab7 계열)
const CLUSTER_TIERS = [
  { min: 1000, radius: 24, color: '#0b4f78' },
  { min: 100, radius: 20, color: '#0d6296' },
  { min: 10, radius: 17, color: '#127ab7' },
  { min: 2, radius: 14, color: '#3b94c9' },
];
const HALO_WIDTH = 5;
const HALO_COLOR = 'rgba(18, 122, 183, 0.18)';

const singleStyle = new Style({
  image: new Icon({ src: locationIcon, anchor: [0.5, 1], width: 27 }),
});

/** 1,000 이상은 1.2k 처럼 줄여서 원 안에 들어가게 합니다. */
function formatCount(count) {
  if (count < 1000) return String(count);
  return `${(count / 1000).toFixed(1).replace(/\.0$/, '')}k`;
}

function clusterStyle(count) {
  const tier = CLUSTER_TIERS.find((item) => count >= item.min) ?? CLUSTER_TIERS.at(-1);
  return [
    // 바깥 후광
    new Style({
      image: new Circle({
        radius: tier.radius + HALO_WIDTH,
        fill: new Fill({ color: HALO_COLOR }),
      }),
    }),
    // 본체 + 개수
    new Style({
      image: new Circle({
        radius: tier.radius,
        fill: new Fill({ color: tier.color }),
        stroke: new Stroke({ color: '#ffffff', width: 2 }),
      }),
      text: new Text({
        text: formatCount(count),
        font: '600 12px sans-serif',
        fill: new Fill({ color: '#ffffff' }),
      }),
    }),
  ];
}

export function createPlaceClusters(map) {
  const places = new VectorSource({ wrapX: false });
  const clusters = new Cluster({
    source: places,
    distance: CLUSTER_DISTANCE,
    minDistance: CLUSTER_MIN_DISTANCE,
    wrapX: false,
  });
  const styles = new Map();
  const layer = new VectorLayer({
    source: clusters,
    zIndex: 90,
    style: (feature) => {
      const count = feature.get('features').length;
      if (count === 1) return singleStyle;
      if (!styles.has(count)) styles.set(count, clusterStyle(count));
      return styles.get(count);
    },
  });
  map.addLayer(layer);

  let current = [];

  function setMarkers(markers) {
    if (markers.length === current.length && markers.every((marker, index) => {
      const previous = current[index];
      return marker.id === previous.id && marker.lat === previous.lat && marker.lng === previous.lng &&
        marker.data?.categoryCode === previous.data?.categoryCode;
    })) return;

    const projection = map.getView().getProjection();
    const features = markers.map((marker) => new Feature({
      geometry: new Point(fromLonLat([marker.lng, marker.lat], projection)),
      marker,
    }));

    // Replace the batch with the cluster listener detached, then recluster once.
    clusters.setSource(null);
    places.clear(true);
    places.addFeatures(features);
    clusters.setSource(places);
    current = markers;
  }

  function destroy() {
    clusters.setSource(null);
    places.clear(true);
    map.removeLayer(layer);
    styles.clear();
    current = [];
  }

  return { layer, setMarkers, destroy };
}