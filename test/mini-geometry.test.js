import test from 'node:test';
import assert from 'node:assert/strict';
import { apply3, gapOf, invIso } from '../src/tc-group.js';
import { apply, det, dot, horo, I3, kernel, matDiff, mul, rebase } from '../mini/fold.js';
import { scrollLayoutDomain } from '../src/fluid-domain.js';
import { decode } from '../src/model.js';
import { tcGens, tcGroup } from '../src/tc-kernel.js';
import { catalog } from '../mini/catalog.js';
import { surface } from '../mini/surface.js';
import { solve } from '../mini/time-color.js';

const close = (a,b) => Math.abs(a-b) < 1e-8*(1+Math.abs(b));
const same = (a,b) => a.every((v,i) => close(v,b[i]));

test('saved assignments keep the same ordered generators wherever the old list was unambiguous', () => {
  for (const sig of catalog) {
    const scene = surface(sig);
    // The full viewer would list the slides of an exact square the other way round.
    const metric = sig==='o' ? {e:'1.41421_0'} : {};
    const domain = scrollLayoutDomain(decode(new URLSearchParams({k:sig,...metric})));
    const previous = tcGens(domain);
    if (sig==='oooo' || sig==='ooooooo') {
      const {faces} = tcGroup(domain);
      const oldWalls = previous.map(({M})=>{
        const distances = faces.map(f=>matDiff(M,f));
        return distances.indexOf(Math.min(...distances));
      });
      assert.ok(new Set(oldWalls).size<previous.length,sig);
      assert.equal(scene.walls.length,12*sig.length-6,sig);
      const token = 'c2.'+previous.map((_,i)=>i===1?1:0).join('.');
      assert.throws(()=>solve(scene,token),/generator list/);
      continue;
    }
    assert.equal(scene.generators.length,previous.length,sig);
    for (const [i,g] of scene.generators.entries()) {
      // The full viewer has more digits in its usual lengths.
      const scale = Math.max(...g.matrix.map(Math.abs));
      assert.ok(matDiff(g.matrix,previous[i].M)<1e-5*scale,sig+' '+g.name);
    }
  }
});

test('walls agree with the original group metric, including cut and cusp domains', () => {
  for (const sig of ['*532','*642','*iii','oo','3333','o']) {
    const scene = kernel(surface(sig)), { kind, center, G } = scene;
    const { faces } = scene;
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
      assert.ok(same([hue,time,sign,hand],[action.perm[0]/tc.n,(action.reverse ? 1 : -1)*action.time/tc.m,
        action.reverse ? -1 : 1,Math.sign(det(M))]),sig);
      const home = rebase(s,tc,{matrix:neighbor,copy});
      assert.ok(same(apply(home.matrix,s.G.origin),s.center),sig);
      assert.ok(same(home.copy,[(copy[0]+hue)%1,(copy[1]*sign+time)%1,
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
