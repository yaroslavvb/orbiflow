import test from 'node:test';
import assert from 'node:assert/strict';
import { apply3, gapOf, invIso } from '../src/tc-group.js';
import { tcGroup } from '../src/tc-kernel.js';
import { apply, det, dot, horo, I3, kernel, matDiff, mul, rebase } from '../minimal/geometry.js';
import { surface } from '../minimal/surface.js';
import { solve } from '../minimal/symmetry.js';

const close = (a,b) => Math.abs(a-b) < 1e-8*(1+Math.abs(b));
const same = (a,b) => a.every((v,i) => close(v,b[i]));

test('walls agree with the original group metric, including cut and cusp domains', () => {
  for (const spec of ['*532','*642','*iii','oo',{sig:'o',e:'1.7_0.18'},
    {sig:'3333',p:'02a.a13',c:'2.8_0.1_0'}]) {
    const scene = kernel(surface(spec)), { kind, center, G } = scene;
    const { faces } = tcGroup(scene.base);
    for (const [i,M] of faces.entries()) {
      const { matrix, normal, distance } = scene.walls[i];
      const other = apply3(M,center);
      assert.ok(same(matrix,invIso(kind,M)),scene.sig);
      assert.ok(close(2*distance,gapOf(kind,center,other)),scene.sig);
      assert.ok(close(dot(normal,G.mix(center,other,.5)),0),scene.sig);
    }
  }
});

test('camera crossings use the shader wall order, offsets and both orientation signs', () => {
  for (const [sig,token] of [['*642','c2.0.0.1_t2.0.0.1'],['*532','c2.1.1.1_t12.6.6.6'],
    ['o','c3.1.2_t4.r2.2'],['**','t6.0.0.1']]) {
    const s = kernel(surface(sig)), tc = solve(s,token);
    const { crossWall, shifts, walls } = s.uniforms(tc);
    const copy = [.17,-.23,-1,1];
    for (const [i,M] of crossWall.entries()) {
      const neighbor = mul(invIso(s.kind,M),s.world);
      const point = apply(neighbor,s.G.origin);
      assert.ok(dot(walls.slice(3*i,3*i+3),point)>0,sig);
      const [hue,time,sign,hand] = shifts.slice(4*i,4*i+4);
      const action = tc.walls[i];
      assert.ok(same([hue,time,sign,hand],[action.color/tc.n,-action.time/tc.m,
        action.reverse ? -1 : 1,Math.sign(det(M))]),sig);
      const home = rebase(s,tc,{matrix:neighbor,copy});
      assert.ok(same(apply(home.matrix,s.G.origin),s.center),sig);
      assert.ok(same(home.copy,[(copy[0]+hue)%1,(copy[1]+time)*sign%1,
        copy[2]*sign,copy[3]*hand]),sig);
    }
  }
});

test('horocycle motion fixes its ideal point and inverts with the opposite step', () => {
  for (const u of [-3,-.25,0,.25,3]) {
    assert.ok(same(apply(horo(u),[0,-1,1]),[0,-1,1]));
    assert.ok(matDiff(mul(horo(u),horo(-u)),I3)<1e-12);
  }
});
