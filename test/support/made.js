// made.js: a painter whose programs are made in the turns between pictures (src/programs-ahead.js), as a test has it: made.
import { shaderCompile } from '../../src/shader-compile.js';

/** What ask() answers once all that it began is made: the first to ask gets no painter, and has it made. */
export async function made(ask) {
  ask();
  await shaderCompile.whenIdle();
  return ask();
}
