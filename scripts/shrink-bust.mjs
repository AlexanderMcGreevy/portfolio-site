import {NodeIO} from '@gltf-transform/core';import {EXTMeshoptCompression,KHRMeshQuantization} from '@gltf-transform/extensions';import {MeshoptEncoder,MeshoptDecoder} from 'meshoptimizer';import {reorder} from '@gltf-transform/functions';import fs from 'fs';
const [,,src,out]=process.argv;await MeshoptEncoder.ready;await MeshoptDecoder.ready;
const io=new NodeIO().registerExtensions([EXTMeshoptCompression,KHRMeshQuantization]).registerDependencies({'meshopt.encoder':MeshoptEncoder,'meshopt.decoder':MeshoptDecoder});
const d=await io.read(src);const m=d.getRoot().listMeshes()[0].listPrimitives()[0],p=m.getAttribute('POSITION').getArray();
console.log('nodes',d.getRoot().listNodes().map(n=>[n.getName(),n.getTranslation(),n.getScale(),n.getRotation()]),'bounds',m.getAttribute('POSITION').getMin([]),m.getAttribute('POSITION').getMax([]),'mats',d.getRoot().listMaterials().map(x=>[x.getName(),!!x.getBaseColorTexture()]));
// round positions to a 1/131072 m grid (max move 4 microns). Float32, so the box's extreme vertices can stay exact.
const lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9],B=(x,y)=>y>1.3&&y>1.3+1.25*(x-.13)&&y>1.3-1.25*(x+.13);
for(let i=0;i<p.length;i+=3)if(B(p[i],p[i+1]))for(let k=0;k<3;k++){lo[k]=Math.min(lo[k],p[i+k]);hi[k]=Math.max(hi[k],p[i+k])}
const q=new Float32Array(p),G=131072;for(let i=0;i<p.length;i+=3){for(let k=0;k<3;k++){const v=p[i+k];q[i+k]=v===lo[k]||v===hi[k]?v:Math.min(hi[k]>v?hi[k]:9,Math.max(lo[k]<v?lo[k]:-9,Math.round(v*G)/G))}}
m.getAttribute('POSITION').setArray(q);
for(const t of d.getRoot().listTextures())t.dispose();
await d.transform(reorder({encoder:MeshoptEncoder,target:'size'}));
d.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({method:EXTMeshoptCompression.EncoderMethod.QUANTIZE});
fs.writeFileSync(out,await io.writeBinary(d));console.log(fs.statSync(src).size,'->',fs.statSync(out).size);
