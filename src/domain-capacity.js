// One limit for the CPU, wall block, camera zoom texture and shader loops.
// Moving a single cut on the seven-handle surface can require 69 walls.
// 72 walls × 4 vec4s occupy 4608 bytes of WebGL2's minimum 16 KiB block.
export const MAX_FLUID_WALLS = 72;
