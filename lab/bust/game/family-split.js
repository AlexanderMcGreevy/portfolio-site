import { stage, ease, ink, cream, coral, gold, aqua } from './pin-cast.js';

export const familySplit = {
  d: 5.6, fullscreen: true,
  cues: [[.26,'honk'],[.95,'honk'],[1.67,'thunder'],[3.55,'wind']],
  draw(g,w,h,t) {
    stage(g,w,h,t,this.d,({box,oval,path,line,actor,title})=>{
      const snap=ease(t,1.6,1.94), leave=ease(t,2.5,5.18);
      const flash=Math.max(0,1-Math.abs(t-1.73)*5);
      const shout=side=>Math.abs(Math.sin(t*16))*Number(t<1.6 && (t<.85)===(side===1));
      // A rainy evening, seen through the living room window.
      box(0,0,800,450,'#49345f');
      for(let x=0;x<810;x+=34) box(x,0,8,340,'#533c6b');
      box(0,314,800,136,'#764c67'); box(0,304,800,12,ink);
      for(let y=342;y<450;y+=38) line('#56394f',3,0,y,800,y);
      oval(400,372,344,58,'#432e58',4); oval(400,372,324,49,'#a05069',3);
      oval(400,372,305,42,'#803e60');
      box(215,22,370,264,ink,8); box(225,32,350,235,'#243869');
      for(let i=0;i<15;i++){
        const x=225+23*i,y=170+Math.sin(i*42)*30;
        box(x,y,24,267-y,'#192044');
        for(let j=0;j<3;j++) if((i+j)%3)box(x+5,y+j*18+7,5,8,'#f8be76');
      }
      for(let i=0;i<78;i++){
        const y=(i*61+t*330)%213;
        const x=241+(i*73)%326;
        line('#8cc5ff88',2,x,34+y,x-8,50+y);
      }
      if(flash)box(225,32,350,235,'rgba(222,233,255,'+flash*.66+')');
      box(395,30,10,244,ink); box(223,137,354,9,ink); box(205,266,390,18,'#c9856c',4,4);
      for(const side of [-1,1]){
        g.save(); g.translate(400,0); g.scale(side,1);
        path([135,18,218,18,208,282,162,282,183,164],'#ae4166',ink,4);
        line(gold,10,179,165,209,165); g.restore();
      }
      // The argument is in indecipherable comic-book punctuation.
      if(t<1.62){
        const x=t<.85?294:506;
        g.save();g.translate(x,88);g.rotate(.07*Math.sin(t*24));
        path([-82,5,-61,-12,-76,-46,-30,-38,-12,-61,11,-35,68,-46,59,-13,86,4,44,13,57,38,7,27,-10,55,-20,29,-68,34,-49,11],cream,ink,4);
        title(t<.85?'#?!':'!!?',0,10,36,1);g.restore();
      }
      // The same fracture divides the window, rug and family.
      if(snap){
        g.save();g.beginPath();g.rect(0,0,800,450*snap);g.clip();
        const bolt=[421,0,378,93,416,89,377,207,427,184,391,308,423,300,370,450];
        line(ink,17,...bolt);line(flash?'#fff':gold,7,...bolt);g.restore();
      }
      const turn=t>2.38?-1:1, step=leave*32;
      const dad=305-47*snap-434*leave, son=135-14*snap-434*leave;
      const mom=495+45*snap, girl=663;
      // Hand positions follow the walk cycle so the held hand and the suitcase handle stay attached.
      const stride=Math.sin(step), sonStride=Math.sin(step*1.4), wave=t>3.05;
      if(t>2.38){
        line(ink,7,dad-1.125*(42-stride*10),312-5.6*Math.abs(stride),son+.67*(42-sonStride*10),350-3.4*Math.abs(sonStride));
        if(!wave) line(ink,7,mom+45,314,girl-.62*42,353);
        // Packed suitcase, pulled along by its handle.
        const x=dad+62, hx=dad+1.125*(42-stride*10), hy=312-5.6*Math.abs(stride);
        line(ink,5,hx,hy,x-6,320);
        box(x-15,319,30,23,gold,6,4);box(x-40,331,80,51,'#d68742',7,4);
        for(const d of [-1,1])box(x+d*23-3,333,6,47,ink);
        oval(x,355,12,10,aqua,2);
      }
      actor(dad,375,225,{dir:turn,hat:'tie',color:aqua,mood:snap?'sad':'angry',step,
        lean:!snap?.14+.09*shout(1):.06,talk:shout(1)});
      // The son looks back once on the way out.
      const look=leave>.28 && leave<.52;
      actor(son,388,134,{dir:look?1:turn,hat:'cap',color:aqua,mood:'sad',step:step*1.4,cry:t>2.4?t:0});
      actor(mom,375,217,{dir:-1,hat:'bow',mood:snap?'sad':'angry',lean:!snap?.14+.09*shout(-1):-.04,talk:shout(-1),cry:t>3.4?t:0});
      actor(girl,388,124,{dir:-1,hat:'bow',color:gold,mood:'sad',cry:t>2.4?t:0,
        reach:wave?-118+16*Math.sin(t*13):0});
      title('SPLIT!',400,109,86,ease(t,2.8,3.25));
    });
  }
};
