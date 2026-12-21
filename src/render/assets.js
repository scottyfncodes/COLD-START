// Loads everything the renderer needs before the first frame, reporting progress as it goes.

import * as THREE from 'three';
import { GLTFLoader } from '../../vendor/GLTFLoader.js';
import { loadTexture } from './textures.js';

const TEXTURES = {
  stoneColor: ['assets/materials/stone_basecolor.png', { srgb: true }],
  stoneNormal: ['assets/materials/stone_normal.png', {}],
  sandColor: ['assets/materials/sand_basecolor.png', { srgb: true }],
  sandNormal: ['assets/materials/sand_normal.png', {}],
  stoneOrm: ['assets/materials/stone_orm.png', {}],          // R occlusion, G roughness, B metallic
  sandOrm: ['assets/materials/sand_orm.png', {}],
  sky: ['assets/materials/sky_equirect.png', { srgb: true }],
  oceanNormals: ['assets/models/ocean_normal_flipbook.png', { repeat: false }],
  oceanFoam: ['assets/models/ocean_foam_flipbook.png', { repeat: false }],
};

function loadGlb(url) {
  return new Promise((resolve, reject) => new GLTFLoader().load(url, (gltf) => resolve(gltf.scene), undefined, () => reject(new Error(`Could not load ${url}`))));
}

export async function loadAssets(onProgress = () => {}) {
  const assets = {};
  const jobs = [];
  for (const [key, [url, opts]] of Object.entries(TEXTURES)) jobs.push(loadTexture(url, opts).then((t) => { assets[key] = t; }));
  // The far island and the swell are scenery: if they fail to load the dig still starts without them.
  jobs.push(loadGlb('assets/models/terrain.glb').then((s) => { assets.terrain = s; }).catch(() => { assets.terrain = null; }));
  jobs.push(loadGlb('assets/models/ocean_tile.glb').then((s) => { assets.oceanTile = s.getObjectByProperty('isMesh', true); }).catch(() => { assets.oceanTile = null; }));
  jobs.push(fetch('assets/models/terrain_scatter.json').then((r) => (r.ok ? r.json() : null)).then((j) => { assets.scatter = j; }).catch(() => { assets.scatter = null; }));
  // Small manifests written with the assets: how the flipbooks are laid out.
  const json = (key, url) => jobs.push(fetch(url).then((r) => (r.ok ? r.json() : null)).then((j) => { assets[key] = j; }).catch(() => { assets[key] = null; }));
  json('oceanInfo', 'assets/models/ocean.ocean.json');
  json('energyInfo', 'assets/fx/energy_flipbook.json');
  // The sky as six faces: what polished metal reflects.
  jobs.push(new Promise((ok) => new THREE.CubeTextureLoader().load(
    ['assets/materials/sky_px.png', 'assets/materials/sky_nx.png', 'assets/materials/sky_py.png', 'assets/materials/sky_ny.png', 'assets/materials/sky_pz.png', 'assets/materials/sky_nz.png'],
    (t) => { t.colorSpace = THREE.SRGBColorSpace; assets.skyCube = t; ok(); }, undefined, () => { assets.skyCube = null; ok(); })));
  jobs.push(document.fonts ? Promise.all([document.fonts.load('700 20px "Barlow Condensed"'), document.fonts.load('600 16px "IBM Plex Mono"')]).catch(() => {}) : Promise.resolve());
  let done = 0;
  await Promise.all(jobs.map((j) => j.then(() => { done++; onProgress(done / jobs.length); })));
  assets.sky.wrapS = THREE.RepeatWrapping;
  assets.sky.generateMipmaps = false; assets.sky.minFilter = THREE.LinearFilter;
  for (const t of [assets.oceanNormals, assets.oceanFoam]) { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; }
  // Nothing above 120 m uses the discharge, so it is fetched once the first screen has what it needs,
  // and not before the page has finished loading: an image still on its way holds that up.
  const loaded = new Promise((ok) => { if (document.readyState === 'complete') ok(); else window.addEventListener('load', ok, { once: true }); });
  assets.energyLater = loaded.then(() => loadTexture('assets/fx/energy_flipbook.png', { srgb: true, repeat: false })).catch(() => null);
  return assets;
}
