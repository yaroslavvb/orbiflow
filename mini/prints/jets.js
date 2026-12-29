// Jets of ink from every feature of the surface, in a fluid that carries them away.
import { atlasGLSL } from './jets/atlas.js';
import { fluid } from './jets/fluid.js';

export default {
  id: 'jets',
  name: 'Jets',
  animated: true,
  create: fluid,
  glsl: `
    ${atlasGLSL}
    uniform sampler2D dye;
    vec3 paint(Sample s) {
      // The far side of a bare sphere is not on the page. The ink fades before it.
      float seen = 1.-smoothstep(3.9,5.,length(fromPage(s.uv)));
      // Derivatives of atlas addresses jump at seams. Pick the mip level
      // from the continuous area a screen pixel covers before folding.
      // In small copies take a softer one, or thin streams would twinkle.
      float width = inradius*s.pixel / conformal(fromPage(s.uv));
      vec2 texels = vec2(textureSize(dye,0))/(side*span);
      float lod = log2(max(1.,width*sqrt(texels.x*texels.y)));
      lod += min(.25,lod);
      vec4 ink = textureLod(dye,address(s.uv,s.clock,shifted(0,s.shift)),lod);
      // Ink over black, a bright one a little brighter. It is cut at one only
      // after that, or an ink would change its hue as it fades.
      float bright = dot(ink.rgb,vec3(.30,.59,.11))/max(ink.a,.001);
      return seen*min(vec3(1.),ink.rgb*(1.+.3*smoothstep(.15,.75,bright)));
    }`,
};
