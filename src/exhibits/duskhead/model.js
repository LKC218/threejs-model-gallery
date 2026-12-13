import * as T from 'three';
import { buildTerrain } from './terrain.js';
import { buildTavern } from './tavern.js';
import { buildGatehouse } from './gatehouse.js';
import { buildFoliage } from './foliage.js';
import { buildStory } from './story.js';

/**
 * 统一装配 Duskhead 海岸瞭望塔村落三维总成。
 * 接受外部注入的 materials 映射，100% 脱离浏览器 DOM，可直接用于 Node 几何审计测试。
 */
export function buildDuskheadScene(materials) {
  const root = new T.Group();
  root.name = 'Duskhead_Scene';

  const terrain = buildTerrain(materials);
  const tavern = buildTavern(materials);
  const { root: gatehouse, flagMesh } = buildGatehouse(materials);
  const foliage = buildFoliage(materials);
  const story = buildStory(materials, flagMesh);

  root.add(terrain, tavern, gatehouse, foliage, story.root);

  return {
    root,
    parts: {
      terrain,
      tavern,
      gatehouse,
      foliage,
      story: story.root,
    },
    flagMesh,
    updateMotion: (timeSeconds, camera) => story.update(timeSeconds, camera),
  };
}
