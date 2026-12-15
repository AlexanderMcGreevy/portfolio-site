import * as T from 'three';

const noise = `
  varying vec3 surface;
  float hash(vec3 p){
    p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33);
    return fract((p.x+p.y)*p.z);
  }
  float n(vec3 p){
    vec3 i=floor(p), f=fract(p);f=f*f*(3.-2.*f);
    vec3 e=vec3(0.,1.,0.);
    return mix(mix(mix(hash(i),hash(i+e.yxx),f.x),mix(hash(i+e.xyx),hash(i+e.yyx),f.x),f.y),
      mix(mix(hash(i+e.xxy),hash(i+e.yxy),f.x),mix(hash(i+e.xyy),hash(i+1.),f.x),f.y),f.z);
  }
`;
const finishes = {
  basalt: [0x3c3b3b,.71,.05,`
    float dust=n(p*369.);
    float grain=n(p*117.);
    diffuseColor.rgb*=.51+.71*dust+.24*n(p*33.)+.16*grain;
    diffuseColor.rgb+=.024*smoothstep(.78,.92,dust)*grain;
    diffuseColor.rgb*=1.-.42*smoothstep(.73,.89,grain);
  `],
  bronze:[0x907452,.44,.72,`
    float oxide=n(p*14.)*.63+.28*n(p*62.)+.09*n(p*298.);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.043,.088,.074),smoothstep(.48,.74,oxide));
    diffuseColor.rgb*=.63+.54*n(p*vec3(489.,48.,489.))+.23*n(p*566.);
  `],
  brass:[0xbd9256,.37,.69,`
    diffuseColor.rgb*=.77+.43*n(p*vec3(12.,690.,59.));
  `],
  black:[0x272524,.47,.23,''],
};

function material(kind) {
  const [color,roughness,metalness,pattern]=finishes[kind];
  const mat=new T.MeshStandardMaterial({color,roughness,metalness,envMapIntensity:.72});
  if(pattern) {
    mat.customProgramCacheKey=()=>kind;
    mat.onBeforeCompile=s=>{
      s.vertexShader='varying vec3 surface;\n'+s.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nsurface=(modelMatrix*vec4(transformed,1.)).xyz;');
      s.fragmentShader=noise+s.fragmentShader.replace('#include <color_fragment>',
        '#include <color_fragment>\n{vec3 p=surface;'+pattern+'}');
    };
  }
  return mat;
}

export function bronzePedestal({w,d,top,step},y0) {
  const base=new T.Group(), mats={};
  base.position.y=y0;
  function add(geometry,name,y) {
    const mat=mats[name]??=material(name);
    const mesh=new T.Mesh(geometry,mat);
    mesh.castShadow=mesh.receiveShadow=true;
    mesh.position.y=y;
    base.add(mesh);
  }
  function slab(width,depth,low,high,name,bevel=.002) {
    const r=Math.min(bevel,(high-low)*.38);
    const a=width*.5-r,b=depth*.5-r;
    const shape=new T.Shape();
    shape.moveTo(-a,-b);shape.lineTo(a,-b);shape.lineTo(a,b);shape.lineTo(-a,b);shape.closePath();
    const geo=new T.ExtrudeGeometry(shape,{depth:high-low-r*2,bevelEnabled:true,bevelSegments:2,bevelSize:r,bevelThickness:r});
    add(geo.rotateX(-Math.PI/2),name,low+r);
  }
  function drum(points,mat) {
    const path=points.map(([r,y])=>new T.Vector2(r,y));
    add(new T.LatheGeometry(path,120),mat,0);
  }
  function signature() {
    const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=256;
    const ctx=canvas.getContext('2d');
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#e4c18a';
    ctx.font='600 103px Georgia,"Times New Roman",serif';ctx.letterSpacing='4px';
    ctx.fillText('A. McGreevy',512,132);
    const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4;
    const inscription=new T.Mesh(new T.PlaneGeometry(.232,.058),new T.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false,toneMapped:false}));
    inscription.position.set(0,.052,step.d/2+.00055);base.add(inscription);
  }

  slab(.42,.352,0,.022,'black',.004);
  slab(step.w,step.d,.022,step.h,'basalt',.004);
  slab(.369,.309,step.h,.089,'brass');
  drum([[0,.089],[.151,.089],[.151,.093],[.147,.098],[.131,.101],[.13,.112],[.104,.118],[.104,.212],[.141,.222],[.141,.229],[0,.229]],'bronze');
  // Ten samples per flute keep the ridges smooth in close-up.
  const profile=new T.CylinderGeometry(.118,.129,.108,360,1,true);
  const v=profile.attributes.position;
  for(let j=0;j<v.count;j++) {
    const x=v.getX(j),z=v.getZ(j),a=Math.atan2(x,z);
    const r=1-.052*Math.pow((1+Math.cos(36*a))/2,.68);
    v.setX(j,x*r);v.setZ(j,z*r);
  }
  profile.computeVertexNormals();add(profile,'bronze',.162);
  drum([[.118,.103],[.134,.104],[.134,.109],[.123,.111]],'brass');
  drum([[.118,.205],[.126,.207],[.126,.212],[.118,.214]],'brass');
  slab(w-.021,d-.021,.228,.238,'bronze');
  slab(w,d,.238,top-y0,'black',.003);
  signature();
  return base;
}
