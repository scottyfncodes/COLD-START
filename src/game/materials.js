// Block types. tier: the lowest tool tier that can dig it (99 = nothing can). hp: strikes of damage 1.
// family picks the texture set and strike sound: soft (soil), rock, metal, fluid.

export const M = {
  AIR: 0, TOPSOIL: 1, SOIL: 2, CLAY: 3, SAND: 4, GRAVEL: 5,
  LIMESTONE: 6, SANDSTONE: 7, SHALE: 8, GRANITE: 9, BASALT: 10,
  COAL: 11, IRON: 12, COPPER: 13, BOULDER: 14, WATER: 15, ALLOY: 16, CURIO: 17,
  GABBRO: 18, PERIDOTITE: 19, GRANULITE: 20, TUNGSTEN: 21, VOLATILE: 22, HATCH: 23,
  ECLOGITE: 24, BRIDGMANITE: 25, NICKEL: 26, MELT: 27, MANWAY: 28,
};

export const MATERIALS = [
  { id: M.AIR, key: 'air', name: 'Open air', tier: 0, hp: 0, family: 'none' },
  { id: M.TOPSOIL, key: 'topsoil', name: 'Frozen topsoil', tier: 0, hp: 2, family: 'soft', color: '#6d6558' },
  { id: M.SOIL, key: 'soil', name: 'Soil', tier: 0, hp: 2, family: 'soft', color: '#75573f' },
  { id: M.CLAY, key: 'clay', name: 'Clay', tier: 0, hp: 3, family: 'soft', color: '#a8623f' },
  { id: M.SAND, key: 'sand', name: 'Sand', tier: 0, hp: 1.5, family: 'soft', color: '#cfae72' },
  { id: M.GRAVEL, key: 'gravel', name: 'Gravel', tier: 0, hp: 3, family: 'soft', color: '#8b8478' },
  { id: M.LIMESTONE, key: 'limestone', name: 'Limestone', tier: 1, hp: 5, family: 'rock', color: '#c9c2ad' },
  { id: M.SANDSTONE, key: 'sandstone', name: 'Sandstone', tier: 1, hp: 4, family: 'rock', color: '#c08a5a' },
  { id: M.SHALE, key: 'shale', name: 'Shale', tier: 1, hp: 8, family: 'rock', color: '#5f6e80' },
  { id: M.GRANITE, key: 'granite', name: 'Granite', tier: 2, hp: 16, family: 'rock', color: '#b9a0a3' },
  { id: M.BASALT, key: 'basalt', name: 'Basalt', tier: 2, hp: 13, family: 'rock', color: '#4a4350' },
  { id: M.COAL, key: 'coal', name: 'Coal seam', tier: 0, hp: 3, family: 'rock', color: '#22232a', yields: 'coal' },
  { id: M.IRON, key: 'iron', name: 'Iron ore', tier: 1, hp: 6, family: 'rock', color: '#b5522d', yields: 'iron' },
  { id: M.COPPER, key: 'copper', name: 'Copper ore', tier: 1, hp: 6, family: 'rock', color: '#2fa58c', yields: 'copper' },
  { id: M.BOULDER, key: 'boulder', name: 'Loose boulder', tier: 1, hp: 8, family: 'rock', color: '#8e8a86' },
  { id: M.WATER, key: 'water', name: 'Groundwater', tier: 99, hp: 0, family: 'fluid', color: '#2c6f8f' },
  { id: M.ALLOY, key: 'alloy', name: 'Unknown alloy', tier: 99, hp: 0, family: 'metal', color: '#b08a4c' },
  { id: M.CURIO, key: 'curio', name: 'Something in the rock', tier: 0, hp: 3, family: 'rock', color: '#d9c7a0', yields: 'curio' },
  { id: M.GABBRO, key: 'gabbro', name: 'Gabbro', tier: 3, hp: 16, family: 'rock', color: '#3f5450' },
  { id: M.PERIDOTITE, key: 'peridotite', name: 'Olivine sill', tier: 4, hp: 26, family: 'rock', color: '#8a9a3c' },
  { id: M.GRANULITE, key: 'granulite', name: 'Granulite', tier: 3, hp: 22, family: 'rock', color: '#7a3f36' },
  { id: M.TUNGSTEN, key: 'tungsten', name: 'Tungsten ore', tier: 3, hp: 9, family: 'rock', color: '#b9c6ee', yields: 'tungsten' },
  { id: M.VOLATILE, key: 'volatile', name: 'Volatile seam', tier: 3, hp: 5, family: 'rock', color: '#ff8a2a' },
  { id: M.HATCH, key: 'hatch', name: 'Service hatch', tier: 3, hp: 14, family: 'metal', color: '#c9a25a' },
  { id: M.ECLOGITE, key: 'eclogite', name: 'Eclogite', tier: 3, hp: 24, family: 'rock', color: '#5b46a8' },
  { id: M.BRIDGMANITE, key: 'bridgmanite', name: 'Bridgmanite', tier: 3, hp: 28, family: 'rock', color: '#27407e' },
  { id: M.NICKEL, key: 'nickel', name: 'Nickel ore', tier: 3, hp: 10, family: 'rock', color: '#e8c64e', yields: 'nickel' },
  { id: M.MELT, key: 'melt', name: 'Melt', tier: 99, hp: 0, family: 'fluid', color: '#ff7a1c' },
  { id: M.MANWAY, key: 'manway', name: 'Manway cover', tier: 99, hp: 0, family: 'metal', color: '#b08a4c' },
];

export const isSolid = (id) => id !== M.AIR && id !== M.WATER;
export const isOre = (id) => id === M.COAL || id === M.IRON || id === M.COPPER || id === M.TUNGSTEN || id === M.NICKEL;

// The rock a row is made of when nothing special is in the cell: used for ore hosts, back walls and unlit rock.
export function hostOf(row) {
  if (row <= 0) return M.TOPSOIL;
  if (row < 12) return M.SOIL;
  if (row < 30) return M.LIMESTONE;
  if (row < 45) return M.SANDSTONE;
  if (row < 48) return M.GRANITE;
  if (row < 84) return M.SHALE;
  if (row < 120) return M.BASALT;
  if (row < 128) return M.ALLOY;
  if (row < 176) return M.GABBRO;
  if (row < 179) return M.PERIDOTITE;
  if (row < 230) return M.GRANULITE;
  if (row < 238) return M.ALLOY;
  if (row < 268) return M.ECLOGITE;
  if (row < 298) return M.BRIDGMANITE;
  return M.ALLOY;
}

export const LAYERS = [
  { from: 0, name: 'Surface', sub: 'Topsoil' },
  { from: 12, name: 'Upper crust', sub: 'Limestone' },
  { from: 30, name: 'Upper crust', sub: 'Sandstone' },
  { from: 45, name: 'Upper crust', sub: 'The granite shelf' },
  { from: 48, name: 'Upper crust', sub: 'Shale' },
  { from: 79, name: 'Upper crust', sub: 'Aquifer' },
  { from: 84, name: 'Upper crust', sub: 'Warm basalt' },
  { from: 120, name: 'Unsurveyed', sub: 'Not rock' },
  { from: 128, name: 'Deep crust', sub: 'Hot gabbro' },
  { from: 176, name: 'Deep crust', sub: 'The olivine sill' },
  { from: 179, name: 'Deep crust', sub: 'Granulite' },
  { from: 230, name: 'Unsurveyed', sub: 'Also not rock' },
  { from: 238, name: 'Mantle', sub: 'Eclogite' },
  { from: 268, name: 'Mantle', sub: 'Bridgmanite' },
  { from: 298, name: 'Unsurveyed', sub: 'The core' },
];

export function layerAt(row) {
  let found = LAYERS[0];
  for (const l of LAYERS) if (row >= l.from) found = l;
  return found;
}
