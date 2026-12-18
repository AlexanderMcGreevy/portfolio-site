// Scheduled on the game's music bus, so both cartoons respect its mute switch.
export const cartoonSounds = {
  thunder({duck,noise,tone},t) {
    duck(t,1.5);
    noise(t,.19,'bandpass',2200,.21,.6,300);
    noise(t+.04,1.6,'lowpass',480,.78,.9,60);
    tone(t+.08,95,1.45,'triangle',.19,{slide:.4});
    noise(t+.43,.89,'lowpass',220,.46,1.2,75);
  },
  mumble({duck,tone},t) {
    duck(t,1);
    [205,290,230,184,246,330].forEach((f,i)=>{
      const at=t+i*.146;
      tone(at,f,.136,'sawtooth',.073,{lp:720+i%3*240,q:4,slide:i%2?.82:1.26,a:.025});
      tone(at,2*f,.1,'sine',.033,{slide:.8});
    });
  }
};
