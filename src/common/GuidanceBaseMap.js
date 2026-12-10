import VectorTileLayer from 'ol/layer/VectorTile.js';

// 경로 안내 화면의 배경지도. 벡터 지도라 화면을 돌려도 글자가 뒤집히지 않습니다.
// https://openfreemap.org (무료, API 키 없음)
const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';
const STYLE_SOURCE = 'openmaptiles';

const LABEL_FONTS = ['Pretendard Medium', 'Apple SD Gothic Neo Medium', 'Malgun Gothic Regular'];
const LABEL_SIZE = 15;

// 안내 시점에서 도로 등급별 폭(px). 기본 스타일은 간선도로가 실제보다 많이 가늘게 그려집니다.
const ROAD_WIDTH = ['case',
  ['==', ['get', 'ramp'], 1], 13,
  ['match', ['get', 'class'], ['trunk', 'primary'], 34, 'secondary', 26, 'tertiary', 20, 12],
];

/** 안내 중에만 기본 지도(baseLayer) 대신 벡터 지도를 보여 줍니다. 불러오지 못하면 기본 지도가 그대로 남습니다. */
export function createGuidanceBaseMap(map, baseLayer) {
  let layer = null;
  let loading = null;
  let shown = false;
  let ready = false; // 벡터 타일을 한 장이라도 받았는지
  let disposed = false;

  async function show() {
    shown = true;
    update();
    loading ??= load();
    try {
      await loading;
    } catch (error) {
      loading = null; // 다음 안내 때 다시 시도합니다.
      console.warn('안내용 지도를 불러오지 못해 기본 지도를 사용합니다.', error);
    }
  }

  function hide() {
    shown = false;
    update();
  }

  async function load() {
    const [{ applyStyle }, style] = await Promise.all([import('ol-mapbox-style'), fetchStyle()]);
    const vectorLayer = new VectorTileLayer({ declutter: true, visible: false });
    vectorLayer.set('name', 'guidance-base');
    await applyStyle(vectorLayer, style, { source: STYLE_SOURCE, webfonts: false });
    if (disposed) return;

    // 첫 타일이 도착한 뒤에 기본 지도를 숨겨, 타일 서버가 응답하지 않아도 빈 화면이 되지 않게 합니다.
    vectorLayer.getSource().once('tileloadend', () => {
      ready = true;
      vectorLayer.setBackground(getBackgroundColor(style));
      update();
    });
    const layers = map.getLayers();
    layers.insertAt(layers.getArray().indexOf(baseLayer) + 1, vectorLayer);
    layer = vectorLayer;
    update();
  }

  function update() {
    layer?.setVisible(shown);
    baseLayer.setVisible(!(shown && ready));
  }

  function destroy() {
    disposed = true;
    hide();
    if (layer) map.removeLayer(layer);
  }

  return { show, hide, destroy };
}

async function fetchStyle() {
  const response = await fetch(STYLE_URL);
  if (!response.ok) throw new Error(`지도 스타일 응답 오류 (${response.status})`);
  return customizeStyle(await response.json());
}

// 지명은 한글만 표시하고, 도로와 글자는 안내 화면에서 잘 보이게 키웁니다.
function customizeStyle(style) {
  for (const styleLayer of style.layers) {
    const { id, layout, paint } = styleLayer;

    if (layout?.['text-field']) {
      layout['text-font'] = LABEL_FONTS;
      if (JSON.stringify(layout['text-field']).includes('name')) {
        layout['text-field'] = ['coalesce', ['get', 'name:ko'], ['get', 'name']];
      }
      if (id.startsWith('highway-name')) layout['text-size'] = LABEL_SIZE;
    }

    if (id === 'highway_major_casing' || id === 'highway_major_inner') {
      const width = id === 'highway_major_casing' ? ['+', ROAD_WIDTH, 2] : ROAD_WIDTH;
      // 스타일의 zoom은 OpenLayers보다 1 작습니다.
      paint['line-width'] = ['interpolate', ['exponential', 1.6], ['zoom'], 11, 2, 17, width, 18, ['*', width, 1.6]];
      layout['line-cap'] = 'round';
      layout['line-join'] = 'round';
      delete paint['line-dasharray'];
    }
  }
  return style;
}

function getBackgroundColor(style) {
  return style.layers.find((styleLayer) => styleLayer.type === 'background')?.paint?.['background-color'];
}
