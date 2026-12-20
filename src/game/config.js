// Every tunable number lives here. FEEL mirrors the creative direction's play.feel block.

export const WORLD = {
  width: 7,            // the lease is 7 m wide
  rows: 126,           // rows generated for Phase One
  anomalyRow: 120,     // the top of the return line
  rockRow: 12,         // first row the shovel cannot touch
  granite: [45, 47],   // the granite shelf, inclusive
  aquifer: [79, 82],   // the flooded band, inclusive
  warmRow: 84,         // rock is warm from here down
  shaftX: 3,           // column the headframe stands over
};

export const FEEL = {
  walk_speed_m_s: 6.5,
  fall_gravity_m_s2: 42,
  fall_speed_max_m_s: 16,
  climb_speed_m_s: 4.2,
  shovel_swing_s: 0.24,
  pick_swing_s: 0.28,
  drill_tick_s: 0.07,
  input_buffer_ms: 120,
  stick_deadzone_px: 14,
  block_recoil_m: 0.06,
  hit_shake_m: 0.035,
  break_shake_m: 0.12,
  break_hit_stop_ms: 30,
  camera_follow_per_s: 7,
  hoist_speed_m_s: 38,
  debris_life_s: 0.7,
};

export const TOOLS = [
  { id: 'shovel', name: 'Shovel', tier: 0, swing: FEEL.shovel_swing_s, damage: 1, softBonus: 1 },
  { id: 'pickaxe', name: 'Pickaxe', tier: 1, swing: FEEL.pick_swing_s, damage: 2, softBonus: 1.5 },
  { id: 'drill', name: 'Pneumatic drill', tier: 2, swing: FEEL.drill_tick_s, damage: 1.15, softBonus: 2 },
];

export const PACK_SIZES = [6, 10, 16];
export const LAMP_RADII = [2.6, 4.2, 6.2];
export const MAX_CHARGES = 5;

export const HAZARD = {
  boulder_warn_s: 0.6,     // shudder before a boulder drops
  boulder_fall_m_s: 11,
  charge_fuse_s: 1.4,
  charge_radius: 1,        // 3 x 3
  incident_s: 2.6,         // how long the incident report holds before the hoist
  damage_regen_s: 2.5,     // an abandoned block heals
  close_call_pay: 15,      // hazard pay when a boulder lands in the next cell and misses
};

export const ECONOMY = {
  // funding per new metre of depth, by zone: [fromRow, perMetre]
  depthPay: [[0, 10], [45, 20], [84, 30]],
  // the Bureau pays a royalty on every piece of ore that reaches the stores: funding never runs dry
  royalty: { coal: 4, iron: 6, copper: 10 },
  smelt_s: 5,              // seconds per ingot
  hearth_factor: 0.5,      // the second hearth halves it
  ingots_per_coal: 3,
  pump_row_s: 1.1,         // seconds to drain one row of the aquifer
  lift_delay_s: 1.2,       // bucket line: seconds from pack to stores
};

// The return line can be felt before it can be seen: a slow knock from below that quickens on the way down.
export const PULSE = { fromRow: 96, far_s: 7, near_s: 1.5 };

export const CLIMATE = {
  start_c: 4.0,
  per_minute_c: -0.24,
  floor_c: -9.5,
  tap_factor: 0.5,         // the thermal tap halves the decline it can reach
  // stage n begins when the global mean falls below stages[n-1]
  stages: [2.6, 1.2, -0.4, -2.4],
};

export const SAVE_KEY = 'cold-start.save.v1';
export const SAVE_VERSION = 1;
