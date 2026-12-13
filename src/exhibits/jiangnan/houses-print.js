// Sign painter and curtained window textures. The paint seed is separate from
// the geometry seed so headless geometry and browser placement stay identical.
export function housePrints(kit) {
  const ink = kit.atlas('signs',2048), glow = kit.atlas('windows',1024);
  let seed = 626;
  const rnd = () => ((seed = (Math.imul(1664525,seed)+1013904223)>>>0) / 4294967296);
  const script = '"STKaiti","KaiTi","Kaiti SC","SimSun",serif';
  const block = '"STZhongsong","SimHei","Microsoft YaHei",sans-serif';
  function age(c,w,h) {
    for(let i=0;i<w*h*.11;i++) {
      c.fillStyle = i%3 ? 'rgba(64,34,11,0.14)' : 'rgba(255,247,210,0.24)';
      c.fillRect(rnd()*w,rnd()*h,1+rnd()*3,.5+rnd()*1.4);
    }
    for(let i=0;i<30;i++) {
      c.fillStyle = 'rgba(33,22,11,.18)';
      c.fillRect(rnd()*w,0,1+rnd()*4,rnd()**3*h*.4);
    }
  }
  function characters(c,str,x,y,w,h,vertical=false,font=script) {
    const count = str.length;
    const size = Math.min(vertical?w:w/count,vertical?h/count:h);
    c.font = 'bold '+ Math.round(size*.91)+'px '+font;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    Array.from(str).forEach((char,i) => {
      const u = (i+.5)/count;
      c.fillText(char,x+w*(vertical?.5:u),y+h*(vertical?u:.52));
    });
  }
  function plate(id,text,w,h,bg,fg,vertical=false,font=block) {
    ink.stamp(id,w,h,(c,W,H)=>{
      c.fillStyle = bg; c.fillRect(0,0,W,H);
      c.strokeStyle=fg; c.lineWidth=3; c.strokeRect(5,5,W-10,H-10);
      c.fillStyle = fg;
      characters(c,text,9,9,W-18,H-18,vertical,font);
      age(c,W,H);
    });
  }
  ink.stamp('shop',1140,183,(c,w,h)=>{
    c.fillStyle='#e5dac0'; c.fillRect(0,0,w,h);
    c.strokeStyle='#244b5e'; c.lineWidth=6; c.strokeRect(6,6,w-12,h-12);
    c.lineWidth=2; c.strokeRect(13,13,w-26,h-26);
    c.fillStyle='#9e3025';
    characters(c,'永兴烟糖杂货店',40,17,w-80,h-34);
    age(c,w,h);
  });
  plate('ad','冰镇汽水',375,132,'#126468','#f1edcf');
  plate('cold','冷饮',165,104,'#e7e0c2','#bc3323');
  plate('fortune','福',150,150,'#ac2615','#291b10',false,script);
  plate('paper','出入平安',254,74,'#ae361e','#261b0c',false,script);
  for(let i=0;i<2;i++) plate('poem'+i,['四季平安福满门','一年好运随春到'][i],
    69,632,'#aa2919','#200f09',true,script);
  plate('phone','公用电话',146,560,'#f1deb1','#ac1919',true);
  plate('soda','烟酒副食',142,560,'#a8251b','#f1deb1',true);
  plate('notice','禁止停车',99,410,'#c4bd99','#6c2f23',true);
  plate('green','讲究卫生',100,400,'#d3c69e','#2d514c',true);
  plate('ice','冰棒',109,243,'#ece0b2','#316d81',true);
  ink.stamp('calendar',200,290,(c,w,h)=>{
    c.fillStyle='#d4caaf';c.fillRect(0,0,w,h);
    c.fillStyle='#b72a24';c.fillRect(0,0,w,61);
    c.fillStyle='#fff1c6';characters(c,'一九九六年',9,11,w-18,43,false,block);
    c.fillStyle='#243646';characters(c,'十九',7,130,w-14,110,false,block);
    characters(c,'七 月',20,79,w-40,42,false,script);
    characters(c,'星期五',20,230,w-40,53,false,script);
    age(c,w,h);
  });
  for(let i=0;i<30;i++) ink.stamp('number'+i,138,114,(c,w,h)=>{
    c.fillStyle='#193c68'; c.fillRect(0,0,w,h);
    c.fillStyle=c.strokeStyle='#e6e8d7';c.lineWidth=2; c.strokeRect(4,4,w-8,h-8);
    characters(c,'清水弄',11,7,w-22,36,false,block);
    characters(c,String(21+i),9,39,w-18,70,false,block);
    age(c,w,h);
  });
  // Small offset-printed boxes, drawn once into the sign atlas. The same
  // plates also wrap the bottle labels, with different foil and paper colours.
  const wrappers=[
    ['麦乳精','#92331e','#f3d693'], ['绿茶','#195d45','#eac883'],
    ['红梅','#972818','#f1dc9f'], ['五香粉','#e5b45c','#752915'],
    ['水果糖','#157b91','#f6e8c4'], ['雪花膏','#ece4cc','#19586b'],
    ['牛奶饼干','#d4ad5e','#98311b'], ['苏打','#275d6e','#ffe6c4'],
    ['花生糖','#e0ba7b','#b02d1a'], ['香皂','#afd1c5','#8b2524'],
    ['大白梨','#df762b','#f3dfbc'], ['啤酒','#eae2bf','#17513b'],
  ];
  wrappers.forEach(([text,bg,fg],i)=>{
    ink.stamp('pack'+i,154,195,(c,w,h)=>{
      c.fillStyle=bg;c.fillRect(0,0,w,h);
      c.fillStyle=c.strokeStyle=fg;
      c.lineWidth=2;c.strokeRect(5,5,w-10,h-10);
      for (const y of [11,h-17]) c.fillRect(7,y,w-14,5);
      const lower=i%3===2;
      const cy=lower?63:118;
      c.save();
      c.translate(w/2,cy);
      const m=i%3===0?5:13;
      c.beginPath();
      for(let j=0;j<=2*m;j++) {
        const r=j%2===0?38:(m===5?17:32);
        c.lineTo(r*Math.sin(Math.PI*j/m),-r*Math.cos(Math.PI*j/m));
      }
      c.fill();
      c.fillStyle=bg;
      if(m!==5) characters(c,i%2?'春':'华',-30,-31,60,60);
      c.restore();
      characters(c,text,11,lower?109:19,w-22,58,false,i%2?script:block);
      c.fillRect(20,h-30,w-40,2);
      age(c,w,h);
    });
  });
  ink.stamp('poster',302,467,(c,w,h)=>{
    c.fillStyle='#ddd6b6';c.fillRect(0,0,w,h);
    c.fillStyle='#15436b';c.fillRect(10,10,w-20,h-20);
    c.fillStyle='#f9eed4';
    characters(c,'清凉一夏',18,11,w-36,95);
    c.fillStyle='#bd3924';
    c.beginPath();c.arc(146,233,116,0,Math.PI*2);c.fill();
    c.save();c.translate(144,226);c.rotate(.322);
    c.fillStyle='#f6d843';c.fillRect(-37,-60,74,193);c.fillRect(-15,-125,30,70);
    c.fillStyle='#fff0d7';c.fillRect(-41,-15,82,88);c.fillRect(-19,-129,38,11);
    c.fillStyle='#ad3019';characters(c,'橙汁',-37,0,74,59);
    c.restore();
    c.fillStyle='#f1dc92';characters(c,'鲜果汽水',13,362,w-26,83,false,block);
    age(c,w,h);
  });
  for(let i=0;i<6;i++) glow.stamp(i,332,488,(c,w,h)=>{
    const x=w*(.22+rnd()*.57),y=h*(.10+rnd()*.32);
    const g=c.createRadialGradient(x,y,2,x,y,h*.82);
    const colors=[
      ['#fff9c8','#ffb75b','#844323','#34201b'],
      ['#fff0c0','#ed9a49','#904521','#341c1b'],
      ['#ffffde','#a0d4ce','#57757d','#252b38'],
      ['#c1dfef','#597697','#364355','#181d2c'],
      ['#fffde3','#ffc679','#a75824','#4d2620'],
      ['#ffd696','#f78b46','#9a3e1b','#291818'],
    ][i];
    colors.forEach((v,j)=>g.addColorStop([0,.23,.75,1][j],v));
    c.fillStyle=g; c.fillRect(0,0,w,h);
    c.fillStyle='rgba(34,21,19,.56)';
    for(let k=0;k<17;k++) {
      const h0=rnd()**2*112;
      c.fillRect(rnd()*w,h-h0,8+rnd()*45,h0);
    }
    for(let u=0;u<w;u++) {
      const t=u/w;
      const shade=.22+.10*Math.sin(t*75)+.08*Math.sin(t*115+Math.sin(t*19));
      if(t<.23 || t>.74 || i===1 || i===4) {
        c.fillStyle='rgba(54,22,13,'+shade+')';
        c.fillRect(u,0,1,h);
      }
    }
    for(let k=0;k<6500;k++){
      c.fillStyle='rgba(48,16,4,.075)';
      c.fillRect(rnd()*w,rnd()*h,1+rnd()*3,1+rnd()*3);
    }
    const v=c.createLinearGradient(0,0,0,h);
    v.addColorStop(0,'rgba(27,14,9,.64)');
    v.addColorStop(.16,'rgba(24,14,9,0)');
    v.addColorStop(.76,'rgba(22,14,9,0)');
    v.addColorStop(1,'rgba(9,6,3,.72)');
    c.fillStyle=v;c.fillRect(0,0,w,h);
  });
  return {print:ink.paint,curtain:glow.paint};
}
