import { randomStream, spec } from './specs.js';

// Procedural sound only. Nothing is loaded or played until the listener opts in.
export function soundscape(car,waterAt=()=>0){
  const random=randomStream(1866);
  let ctx,noise,bus,clock=0,enabled=false;
  let engine,tyres,lastZ,lastTime,kitchen,dishesAt=1.6,chirpAt=.3;
  const harmonics=[];
  function play(hz,volume,length,dest,type='bandpass',sweep=1,delay=0){
    const t=ctx.currentTime+delay;
    const source=type==='bandpass'?ctx.createBufferSource():ctx.createOscillator();
    const gain=ctx.createGain(),filter=ctx.createBiquadFilter();
    filter.type='bandpass';filter.frequency.value=hz; filter.Q.value=.84;
    if(type==='bandpass') source.buffer=noise;
    else{
      source.type=type;source.frequency.setValueAtTime(hz,t);
      source.frequency.exponentialRampToValueAtTime(hz*sweep,t+length);
    }
    gain.gain.setValueAtTime(0,t);
    gain.gain.linearRampToValueAtTime(volume,t+Math.min(.03,length*.08));
    gain.gain.exponentialRampToValueAtTime(.00001,t+length);
    source.connect(filter).connect(gain).connect(dest);
    if(type==='bandpass')source.start(t,random()*(noise.duration-length));
    else source.start(t);
    source.stop(t+length);
  }
  function hiss(dest,hz,gain){
    const src=ctx.createBufferSource(),f=ctx.createBiquadFilter(),g=ctx.createGain();
    src.buffer=noise;src.loop=true;f.type='bandpass';f.frequency.value=hz;
    g.gain.value=gain;
    src.connect(f).connect(g).connect(dest);src.start(0,random()*3);
    return g.gain;
  }
  function moveEngine(){
    if(!car)return;
    const {x,y,z}=car.position,angle=car.rotation.y;
    engine.positionX.value=x+1.35*Math.sin(angle);
    engine.positionY.value=y+.5;
    engine.positionZ.value=z+1.35*Math.cos(angle);
    const t=ctx.currentTime;
    if(lastTime!==undefined && t-lastTime<.05)return;
    const speed=lastTime===undefined?0:Math.min(1,Math.abs(z-lastZ)*2/(t-lastTime));
    lastZ=z;lastTime=t;
    tyres.setTargetAtTime(speed*.052,t,.12);
    const hz=30+speed*5+.34*Math.sin(t*3.7)+.16*Math.sin(t*9);
    harmonics.forEach((osc,i)=>osc.frequency.setTargetAtTime(hz*(i+1),t,.09));
  }
  function at(side,s){
    const a=ctx.createPanner();
    a.positionX.value=spec.center(s)+side*2.25;a.positionZ.value=-s;
    a.positionY.value=1;a.refDistance=2.5;a.rolloffFactor=1.35;a.connect(bus);return a;
  }
  const gutters=[];
  function start(){
    ctx=new AudioContext();
    bus=ctx.createGain();bus.gain.value=.5;bus.connect(ctx.destination);
    noise=ctx.createBuffer(1,ctx.sampleRate*4,ctx.sampleRate);
    const data=noise.getChannelData(0);
    for(let i=0;i<data.length;i++)data[i]=random()*2-1;
    for(let s=-5;s<58;s+=7){
      const a=at(s%2?1:-1,s);gutters.push(a);
      hiss(a,940+random()*1400,.032);
    }
    engine=at(0,31);
    tyres=hiss(engine,1220,0);
    kitchen=at(1,9.6);
    kitchen.positionY.value=1.65;
    hiss(kitchen,3100,.013);
    for(const [where,hz,levels] of [[at(-1,8),99,[.023,.01,.005]],[engine,30,[.021,.042,.021,.013,.008]]]){
      for(const [i,level] of levels.entries()){
        const o=ctx.createOscillator(),g=ctx.createGain();
        o.frequency.value=hz*(i+1)+.6*random();g.gain.value=level;
        if(where===engine)harmonics.push(o);
        o.connect(g).connect(where);o.start();
      }
    }
  }
  return {
    async toggle(){
      if(!ctx)start();
      enabled=!enabled;
      lastTime=undefined;
      if(enabled)await ctx.resume();else await ctx.suspend();
      return enabled;
    },
    foot(p){
      if(!enabled)return;
      const wet=waterAt(p.x,p.z);
      play(131+random()*25,.46-.09*wet,.26,bus);
      play(830+random()*200,.14-.055*wet,.19,bus);
      if(wet>.04){
        play(1660+random()*460,.18*wet,.31,bus);
        play(3270,.11*wet,.27,bus,'bandpass',1,.045+random()*.04);
        play(610+random()*270,.027*wet,.085,bus,'sine',1.6,.094+random()*.057);
      }
    },
    update(p,yaw){
      if(!enabled)return;
      ctx.listener.setPosition(p.x,p.y,p.z);
      ctx.listener.setOrientation(-Math.sin(yaw),0,-Math.cos(yaw),0,1,0);
      moveEngine();
      if(clock>ctx.currentTime)return;
      clock=ctx.currentTime+.075+random()*.24;
      const dest=gutters[Math.floor(random()*gutters.length)];
      play(1000+random()*1600,.052,.12,dest,'sine',1.6);
      play(3800,.065,.16,dest);
      if(ctx.currentTime>=chirpAt){
        chirpAt=ctx.currentTime+.55+random()*1.8;
        const insect=gutters[random()<.5?1:3],hz=3860+random()*440;
        for(let i=0;i<4;i++)play(hz,.009,.073,insect,'sine',1.043,.078*i);
      }
      if(ctx.currentTime>=dishesAt){
        dishesAt=ctx.currentTime+4+random()*11;
        for(const delay of [0,.11+random()*.21]){
          const hz=960+random()*310;
          play(1800,.052,.084,kitchen,'bandpass',1,delay);
          play(hz,.021,.31,kitchen,'sine',1,delay);
          play(hz*2.66,.009,.18,kitchen,'sine',1,delay);
        }
      }
      if(random()<.009){play(1992,.048,1.55,dest,'sine');play(3010,.018,1.2,dest,'sine');}
    }
  };
}
