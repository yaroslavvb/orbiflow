// Fold the viewing normal into the octahedral mirror chamber x >= y >= z >= 0.
// Every band and dot is evaluated in the rotating frame. The light stays in the room.
import { qmul, qpow, qrot, qconj } from '../../src/turn.js';
const matrix = q => [...qrot(q,[1,0,0]),...qrot(q,[0,1,0]),...qrot(q,[0,0,1])];
const fragment = `#version 300 es
precision highp float;
out vec4 color;
uniform vec3 screen;
uniform mat3 start, stepRotation;
uniform int count;
float disk(float d,float r,float aa) { return 1.0-smoothstep(r-aa,r+aa,d); }
vec3 ink(vec3 p,float aa) {
  vec3 a=abs(p);
  float x=max(max(a.x,a.y),a.z), z=min(min(a.x,a.y),a.z), y=a.x+a.y+a.z-x-z;
  float seam=min(z,min(x-y,y-z)*0.707107);
  vec3 navy=vec3(.006,.028,.065), gold=vec3(.99,.56,.123), ivory=vec3(.93,.93,.80);
  vec3 base=mix(navy,vec3(.009,.13,.20),smoothstep(0.,.18,seam));
  float r4=length(vec2(y,z)), r3=length(vec2(x-y,(x+y-2.*z)*.57735))*.707107;
  float r2=length(vec2((x-y)*.707107,z));
  // Turquoise lozenges about the four-fold points, then the small brass hubs.
  float petal=length(vec2((r4-.38)*.49, min(z,(y-z)*.707107)));
  base=mix(base,vec3(.03,.68,.57),disk(petal,.095,aa));
  base=mix(base,gold,disk(abs(petal-.101),.008,aa));
  base=mix(base,navy,disk(seam,.014,aa));
  base=mix(base,ivory,disk(seam,.0038,aa));
  base=mix(base,gold,disk(min(abs(r3-.218),abs(r2-.131)),.013,aa));
  base=mix(base,navy,disk(min(r3-.19,r2-.11),0.,aa));
  base=mix(base,vec3(.99,.235,.068),disk(r3,.155,aa));
  base=mix(base,ivory,disk(min(min(r2,r4),r3),.066,aa));
  return mix(base,gold,disk(abs(r4-.123),.025,aa));
}
void main() {
  vec2 uv=(gl_FragCoord.xy-screen.xy*.5)/screen.z;
  float r=length(uv), px=1./screen.z;
  if(r>1.+px) discard;
  vec3 n=vec3(uv,sqrt(max(0.,1.-r*r)));
  float aa=.77*px/max(.18,n.z);
  vec3 light=normalize(vec3(-.46,.68,.81)), v=start*n;
  vec3 c=vec3(0.);
  for(int i=0;i<32;i++) {
    c+=ink(v,aa);
    if(i+1>=count) break;
    v=stepRotation*v;
  }
  c/=float(count);
  c*=.34+.66*max(0.,dot(n,light));
  c+=.185*pow(max(0.,dot(n,normalize(light+vec3(0.,0.,1.)))),54.);
  c+=vec3(.025,.085,.115)*pow(1.-n.z,3.);
  vec3 srgb=mix(12.92*c,1.055*pow(c,vec3(1./2.4))-.055,step(vec3(.0031308),c));
  color=vec4(srgb,1.-smoothstep(1.-px,1.+px,r));
}`;
export function renderer(canvas) {
  const gl=canvas.getContext('webgl2',{alpha:true,premultipliedAlpha:false,antialias:false,depth:false});
  if(!gl) throw Error('WebGL 2');
  const program=gl.createProgram();
  function shader(type, source) {
    const s=gl.createShader(type);
    gl.shaderSource(s,source);
    gl.compileShader(s);
    if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
    gl.attachShader(program,s);
    gl.deleteShader(s);
  }
  shader(gl.VERTEX_SHADER,`#version 300 es
  void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}`);
  shader(gl.FRAGMENT_SHADER, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const loc=k=>gl.getUniformLocation(program,k);
  const size=loc('screen'), rot=loc('start'), pitch=loc('stepRotation'), count=loc('count');
  return (radius,current,previous,exposure,samples)=>{
    // Equal times along the actual turn, entirely behind today's pose.
    const head=qconj(current), delta=qmul(qconj(previous),current);
    const step=qpow(delta,exposure/samples);
    gl.viewport(0,0,canvas.width,canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform3f(size,canvas.width,canvas.height,radius);
    gl.uniformMatrix3fv(rot,false,matrix(qmul(qpow(step,.5),head)));
    gl.uniformMatrix3fv(pitch,false,matrix(step));
    gl.uniform1i(count,samples);
    gl.drawArrays(gl.TRIANGLES,0,3);
  };
}
