// What a cut-out card (vegetation.js, aquatic.js) needs to know of the target it is drawn into, set per pass
import * as THREE from 'three';
export const COVER = {
  uCardCover: { value: 1 }, // 1 where the target has samples and the edge's coverage is spread over them; 0: a plain cut at the middle
  uLodBias: { value: 0 },   // how much sharper a texture is read than the pixels ask for: the scene drawn small, gathered large (temporal.js)
};
// the view's bias, set by temporal.js round its own frame; the mirror and the shadows drawn meanwhile read plainly
export const VIEW = { bias: 0, camera: null };
export const coverFor = (renderer, scene, camera) => {
  const t = renderer.getRenderTarget();
  COVER.uCardCover.value = t && t.samples > 0 ? 1 : 0;
  COVER.uLodBias.value = camera === VIEW.camera ? VIEW.bias : 0;
};
