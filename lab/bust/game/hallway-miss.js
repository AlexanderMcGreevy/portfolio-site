import { stage, ease, ink, cream, coral, gold, aqua } from './pin-cast.js';

export const hallwayMiss = {
  d: 6.4, fullscreen: true,
  cues: [[.15,'ding'],[1.26,'mumble'],[2.46,'crickets'],[4.4,'laugh'],[5.15,'laugh']],
  draw(g,w,h,t) {
    stage(g,w,h,t,this.d,({box,oval,path,line,actor,title})=>{
      const walk=ease(t,.08,1.29), pan=ease(t,2.99,5.12);
      const talking=t>1.25 && t<2.22, recoil=ease(t,2.19,2.49), slump=ease(t,2.59,3.1);
      g.translate(-672*pan,0);
      // Two banks of lockers, a tiled floor and the corner by the gym.
      box(0,0,1472,450,'#ffbf89'); box(0,305,1472,145,'#e7d5b7');
      for(let j=0;j<4;j++){
        for(let i=-2;i<21;i++){
          const x=i*82-j*14,y=305+j*39;
          if((i+j)%2)path([x,y,x+82,y,x+68,y+39,x-14,y+39],'#b4cace');
        }
      }
      box(0,34,1344,287,ink);box(0,39,1344,6,'#587292');
      for(let i=0;i<14;i++){
        const x=i*96;
        box(x+2,49,92,262,i%3?'#317e91':'#3b8896',3);
        box(x+4,50,84,252,i%3?'#66bcb9':'#78cdc7',3);
        box(x+6,50,4,250,'#a2e5cd');
        for(const y of [76,84,92,264,272,280])box(x+27,y,39,4,'#23536a',2);
        box(x+67,151,13,36,'#365070',3,2);oval(x+73,161,6,6,cream,2);
        if((i%5===1 && i<9) || i===13) {
          g.save();g.translate(x+32,151);g.rotate(-.16);
          box(-19,-27,38,50,cream);box(-9,-30,18,8,gold);
          oval(0,-6,12,12,coral);line(ink,3,-10,13,10,13);g.restore();
        }
      }
      path([1344,0,1472,0,1472,356,1344,321],'#be5b56');
      box(1358,90,116,238,ink);box(1364,97,110,228,'#924957');
      box(1381,116,69,83,'#fff1ba',3,5);box(1355,46,110,30,ink,4);
      g.fillStyle=cream;g.font='bold 19px monospace';g.fillText('GYM →',1379,68);
      for(let i=0;i<3;i++)box(83+i*501,0,197,14,'#fff9d6',6,3);
      const x=72+257*walk;
      actor(x,389,240,{hat:'cap',color:'#6287f3',lean:.08-.22*slump,step:walk*6*Math.PI,
        mood:slump?'sad':'calm',talk:talking?.5+.5*Math.sin(36*t):0});
      actor(515+24*recoil,385,237,{dir:-1,hat:'bow',color:'#fa5396',lean:-.21*recoil,mood:recoil?'gross':'calm'});
      if(talking){
        // Unintelligible, even in the speech bubble.
        oval(355,91,100,44,cream,4);
        path([316,119,329,149,351,123],cream,ink,3);
        const wave=[];
        for(let i=0;i<44;i++)wave.push(282+i*3.3,91+Math.sin(i*1.12+t*13)*(6+12*Math.cos(i*.38)));
        line(ink,5,...wave);
      }
      if(recoil && t<3.3){
        for(let i=-1;i<=1;i++)line(ink,6,603,178+i*22,629,178+i*36);
        oval(288,209+slump*36,6,10,aqua,2);
      }
      // Different phases and heights keep the three laughs from moving in lockstep.
      for(let i=0;i<3;i++){
        const giggle=Math.sin(17*t+2*i);
        actor(909+151*i,382+10*(i%2)-Math.abs(giggle)*8,[212,245,224][i],{
          dir:-1,hat:['beanie','quiff','cap'][i],color:[coral,'#784350',gold][i],
          mood:'laugh',lean:.1+.075*giggle,point:i===0 && t>4.1});
        for(const d of [-1,1])line(ink,4,917+i*151+d*42,191+i%2*-28,917+i*151+d*53,181+giggle*6+i%2*-28);
      }
      title('MISS',1066,103,98,ease(t,4.79,5.22));
    });
  }
};
