// One limit for the CPU, wall block, camera zoom texture and shader loops.
// The whole piece of seven handles has 78 walls (12 for a handle, less 6), and eight handles have 90.
// 96 walls × 4 vec4s occupy 6144 bytes of WebGL2's minimum 16 KiB block.
export const MAX_FLUID_WALLS = 96;
