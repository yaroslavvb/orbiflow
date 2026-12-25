// last-picture.js — the stage's last picture, laid over the ones that come after it, less of it in each. Pure: no DOM; `createLastPicture` is handed the stage's context.
//
// As Unfold begins, the figure takes the picture that it opens in. That is drawn for a tile that may be cut elsewhere than the closed figure's sheet, where a copy has other colours; one that the scissors had
// apart takes its print at all, and 2222 cut in two is another body. And once it has been folded back it has its own picture again. Until Thu 24 Dec 2026 each of these stood there at a stroke:
// a third of the figure's Kagome on 442 was coloured anew with the press, and two globes were one in the next picture. The whole canvas is kept, and not the figure alone: whatever stood there goes.
//
//   createLastPicture(gl, { p, u })  -> { take(w, h), draw(x0, y0, x1, y1, much), drop() }
//        take   copies what stands on the canvas now, w x h of its pixels, on the card itself
//        draw   lays it over what stands there, `much` of it (0 to 1) and so much less of the other, its corners at those places of the picture (-1 to 1)

export const LAST_VERTEX = `layout(location=0) in vec3 aPos; uniform vec4 uBox; out vec2 vAt;
void main() { vAt = 0.5 * aPos.xy + 0.5; gl_Position = vec4(mix(uBox.xy, uBox.zw, vAt), 0., 1.); }`;
export const LAST_FRAGMENT = `uniform sampler2D uLast; in vec2 vAt; out vec4 oInk;
void main() { oInk = texture(uLast, vAt); }`;

/** Where the picture is read: a place of its own beside the print's (gl3-torus-tile.js) and the shutter's (blur3.js). */
const LAST_UNIT = 4;

export function createLastPicture(gl, { p, u }) {
  const vao = gl.createVertexArray(), corners = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, corners);
  gl.bufferData(gl.ARRAY_BUFFER, Float32Array.of(-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);
  const tex = gl.createTexture(), at = (f) => { gl.activeTexture(gl.TEXTURE0 + LAST_UNIT); gl.bindTexture(gl.TEXTURE_2D, tex); f?.(); gl.activeTexture(gl.TEXTURE0); };
  // (a canvas of a laptop's width is 20 MB of the card's: given back when it has gone)
  const drop = () => at(() => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null));
  drop();
  at(() => { for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); });
  return {
    drop,
    take(w, h) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); at(() => gl.copyTexImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 0, 0, w, h, 0)); },
    draw(x0, y0, x1, y1, much) {
      gl.useProgram(p);
      gl.uniform4f(u.uBox, x0, y0, x1, y1);
      gl.uniform1i(u.uLast, LAST_UNIT);
      at();
      // (so much of the one and the rest of the other, of what is clear as well: laid over it by its own alpha, the one would show both at once half way)
      gl.enable(gl.BLEND); gl.blendColor(0, 0, 0, much); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA); gl.disable(gl.DEPTH_TEST);
      gl.bindVertexArray(vao); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.bindVertexArray(null);
      gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST);
    },
  };
}
