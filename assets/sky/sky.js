import {buildSky,fromLocal,W,H,CX,CY,R} from './engine.js?v=2';

const $=id=>document.getElementById(id);
const form=$('controls'),chart=$('chart'),status=$('status'),err=$('form-error');
const buttons=['png','svg','share','zoom'], switches=['lines','constnames','starnames','equator','ecliptic','grid','directions'];
const name='Fahim Rajit Hossain', credit='Map © '+name;
const dictionary='https://rajit13.github.io/astro-bangla-dict.html#bn-star-names';
const STAR_SIZE=8, CONST_SIZE=10.67;
const cities={
 dhaka:{lat:'23.8103',lon:'90.4125',title:'ঢাকার তারাচিত্র'},
 rajshahi:{lat:'24.3740',lon:'88.60114',title:'রাজশাহীর তারাচিত্র'}
};
const xmlns='http://www.w3.org/2000/svg';
const bangla=(value)=>String(value).replace(/[0-9]/g,d=>'০১২৩৪৫৬৭৮৯'[Number(d)]);
const months=['জানুয়ারি','ফেব্রুয়ারি','মার্চ','এপ্রিল','মে','জুন','জুলাই','আগস্ট','সেপ্টেম্বর','অক্টোবর','নভেম্বর','ডিসেম্বর'];
const metrics=document.createElement('canvas').getContext('2d');
let data, embeddedFont, last, frame, busy=false;

function svgElement(tag,attrs={},text=null){
 const e=document.createElementNS(xmlns,tag);
 for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));
 if(text!==null)e.textContent=text;
 return e;
}
function setEnabled(on){for(const id of buttons)$(id).disabled=!on;}
function announce(message){status.textContent=message;}
function restore(){
 const day=new Date(Date.now()+6*3600000).toISOString().slice(0,10);
 $('date').value=day;
 const p=new URLSearchParams(location.hash.slice(1));
 for(const id of ['lat','lon','date','time','offset','mode','mag']){
  const v=p.get(id);
  if(v!==null&&v.length<=30)$(id).value=v;
 }
 for(const id of switches)if(p.has(id))$(id).checked=p.get(id)==='1';
}
function settings(){
 const s=Object.fromEntries(['lat','lon','date','time','offset','mode','mag'].map(k=>[k,$(k).value]));
 for(const k of ['lat','lon','mag']){if(!s[k].trim())throw Error('অক্ষাংশ ও দ্রাঘিমাংশ লিখুন।');s[k]=Number(s[k]);}
 if(!Number.isFinite(s.lat)||s.lat<-90||s.lat>90||!Number.isFinite(s.lon)||s.lon<-180||s.lon>180)
  throw Error('অক্ষাংশ −90 থেকে +90 এবং দ্রাঘিমাংশ −180 থেকে +180-এর মধ্যে দিন।');
 if(!Number.isFinite(s.mag)||s.mag<2||s.mag>4.5||!['bangla','practice','print'].includes(s.mode))
  throw Error('দেখার ধরন ও তারার মানের সীমা যাচাই করুন।');
 s.offset=s.offset.trim();
 fromLocal(s);
 for(const k of switches)s[k]=$(k).checked;
 return s;
}
function momentInOffset(){
 const {minutes}=fromLocal({date:'2027-01-01',time:'00:00',offset:$('offset').value});
 const local=new Date(Date.now()+minutes*60000).toISOString();
 $('date').value=local.slice(0,10);$('time').value=local.slice(11,16);
}
const dist=(p,b)=>Math.hypot(Math.max(b.x-p.x,p.x-b.x-b.w,0),Math.max(b.y-p.y,p.y-b.y-b.h,0));
const overlap=(a,b,g=3)=>!(a.x+a.w+g<b.x||b.x+b.w+g<a.x||a.y+a.h+g<b.y||b.y+b.h+g<a.y);
const inside=(b,m=2)=>[b.x,b.x+b.w].every(x=>[b.y,b.y+b.h].every(y=>Math.hypot(x-CX,y-CY)<R-m));
const fmt=x=>Number(x.toFixed(2));
function area(str,size){
 metrics.font=size+'px Kalpurush, serif';
 const t=metrics.measureText(str);
 const left=Math.max(0,t.actualBoundingBoxLeft||0);
 const width=Math.max(t.width,t.actualBoundingBoxRight||0);
 const asc=Math.max(size*.7,t.actualBoundingBoxAscent||0), desc=Math.max(size*.25,t.actualBoundingBoxDescent||0);
 return {w:left+width+5,h:asc+desc+4,dx:left+2.5,dy:asc+2};
}
function markerRadius(mag){return 0.66+1.9*Math.pow(10,-.18*(mag+1.46));}
// Every visible catalogued α, β, and γ within the user's magnitude limit
// gets a label; retain the original bright-star rule for other Bayer letters.
const primary=s=>typeof s.bayer==='string'&&/^[αβγ]/u.test(s.bayer);
const markGreen=s=>primary(s)&&!s.bn;
function labelable(stars){
 const picked=[];
 const eligible=stars.filter(s=>s.bayer&&(primary(s)||s.mag<=2.5)).sort((a,b)=>a.mag-b.mag);
 for(const s of eligible){
  // At this scale, close components with the same name or Bayer letter share
  // one label, but each keeps its own plotted position.
  const existing=picked.find(t=>t.con===s.con&&t.bn===s.bn&&markGreen(t)===markGreen(s)
   &&(s.bn||s.bayer[0]===t.bayer[0])&&Math.hypot(s.x-t.x,s.y-t.y)<3);
  if(existing){
   if(!existing.codes.includes(s.bayer))existing.codes.push(s.bayer);
   existing.members.push(s);
   continue;
  }
  picked.push({...s,codes:[s.bayer],members:[s]});
 }
 return picked.map(s=>({...s,required:s.members.some(primary),label:s.bn?s.bn+' ('+s.codes.join(', ')+')':s.codes.join(', ')}));
}
function arrange(stars,figures,settings){
 if(settings.mode==='practice')return {starLabels:[],figLabels:[],leaders:[]};
 const candidates=settings.starnames?labelable(stars):[], occupied=[], placed=[], figLabels=[], leaders=[];
 const marks=candidates.flatMap(s=>s.members), bright=new Set(marks.map(s=>s.i));
 const crowd=s=>marks.filter(p=>p.i!==s.i&&Math.hypot(s.x-p.x,s.y-p.y)<27).length+Math.max(0,Math.hypot(s.x-CX,s.y-CY)-R+24)/9;
 const order=candidates.map(s=>({s,rank:crowd(s)})).sort((a,b)=>Number(b.s.required)-Number(a.s.required)||b.rank-a.rank||a.s.mag-b.s.mag);
 for(const {s} of order){
  const m=area(s.label,STAR_SIZE), rr=markerRadius(s.mag), ownMembers=new Set(s.members.map(p=>p.i));let best;
  const place=(b,uy)=>{
   if(!inside(b)||occupied.some(c=>overlap(b,c))||marks.some(p=>dist(p,b)<markerRadius(p.mag)+3))return;
   const own=dist(s,b);
   let other=Infinity,fainter=0;
   for(const p of marks)if(!ownMembers.has(p.i))other=Math.min(other,dist(p,b));
   for(const p of stars)if(!bright.has(p.i)&&dist(p,b)<markerRadius(p.mag)+1)fainter++;
   const cost=Math.abs(own-rr-4)*1.4+Math.max(0,own+3-other)*2.2+fainter*3+(uy+.5)*.12;
   if(!best||cost<best.cost)best={s,b,cost,own,other};
  };
  for(const step of [4,6,9,13,18,25,33,44,58,75,96]){
   if(step>25&&(best||!s.required))break;
   for(let a=0;a<24;a++){
    const ux=Math.cos(a*Math.PI/12),uy=Math.sin(a*Math.PI/12);
    const reach=Math.min((m.w/2)/Math.max(.001,Math.abs(ux)),(m.h/2)/Math.max(.001,Math.abs(uy)));
    place({...m,x:s.x+ux*(reach+rr+step)-m.w/2,y:s.y+uy*(reach+rr+step)-m.h/2},uy);
   }
  }
  if(best){placed.push(best);occupied.push(best.b);}
 }
 // Keep a name for every above-horizon stick figure, even if only a short
 // portion is visible. Search around the visible figure, never over a marker.
 if(settings.constnames)for(const f of figures.filter(f=>f.center).sort((a,b)=>a.weight-b.weight)){
  let best;
  const select=(px,py,m,size)=>{
   const b={...m,x:px-m.w/2,y:py-m.h/2};
   if(!inside(b,3)||occupied.some(c=>overlap(b,c))||marks.some(p=>dist(p,b)<markerRadius(p.mag)+3)||stars.some(p=>dist(p,b)<markerRadius(p.mag)+.8))return;
   const center=Math.hypot(px-f.center.x,py-f.center.y);
   const near=Math.min(...f.anchors.map(p=>Math.hypot(px-p.x,py-p.y)));
   const cost=.75*center+.25*near+(CONST_SIZE-size)*11;
   if(!best||cost<best.cost)best={b,label:f.bn,abbr:f.abbr,cost,size};
  };
  for(const size of [CONST_SIZE,10,9.5]){
   const m=area(f.bn,size);
   for(const d of [0,4,8,12,16,20,24,29,34,39,44,49,54,59,64,69,75,81,87,94,102]){
    if(best&&.75*d+(CONST_SIZE-size)*11>best.cost)break;
    const n=d?Math.max(12,Math.ceil(2*Math.PI*d/4)):1;
    for(let a=0;a<n;a++){
     const t=2*Math.PI*a/n;
     select(f.center.x+d*Math.cos(t),f.center.y+d*Math.sin(t),m,size);
    }
   }
  }
  // Find the nearest free spot on a denser grid in exceptionally crowded views.
  if(!best){
   const size=9.5,m=area(f.bn,size);
   for(let py=CY-R+6;py<CY+R-6;py+=4)for(let px=CX-R+6;px<CX+R-6;px+=4){
    if(best&&.75*Math.hypot(px-f.center.x,py-f.center.y)+(CONST_SIZE-size)*11>best.cost)continue;
    select(px,py,m,size);
   }
  }
  if(best){figLabels.push(best);occupied.push(best.b);}
 }
 for(const {s,b,own,other} of placed){
  const crowded=marks.some(p=>p.i!==s.i&&Math.hypot(s.x-p.x,s.y-p.y)<20);
  if(own<11&&other>own+5&&!crowded)continue;
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const attach=[{x:clamp(s.x,b.x,b.x+b.w),y:clamp(s.y,b.y,b.y+b.h)}];
  for(const f of [.2,.5,.8])attach.push({x:b.x+f*b.w,y:b.y},{x:b.x+f*b.w,y:b.y+b.h},{x:b.x,y:b.y+f*b.h},{x:b.x+b.w,y:b.y+f*b.h});
  attach.sort((p,q)=>Math.hypot(p.x-s.x,p.y-s.y)-Math.hypot(q.x-s.x,q.y-s.y));
  for(const q of attach){
   const dx=q.x-s.x,dy=q.y-s.y,d=Math.hypot(dx,dy), rr=markerRadius(s.mag), start=rr+1.1,end=d-1.1;
   if(start>=end)continue;
   const points=Array.from({length:14},(_,i)=>{const t=(start+(end-start)*i/13)/d;return {x:s.x+dx*t,y:s.y+dy*t};});
   if(points.some(p=>occupied.some(c=>c!==b&&dist(p,c)<1.4)||stars.some(q=>q.i!==s.i&&Math.hypot(p.x-q.x,p.y-q.y)<markerRadius(q.mag)+.65)||leaders.some(l=>l.points.some(q=>Math.hypot(p.x-q.x,p.y-q.y)<1.6))))continue;
   leaders.push({a:points[0],b:points.at(-1),points,green:markGreen(s)});break;
  }
 }
 return {starLabels:placed,figLabels,leaders};
}
const polyline=p=>p.map((v,i)=>(i?'L':'M')+fmt(v.x)+' '+fmt(v.y)).join('');
function draw(s,sky){
 const mode=s.mode, print=mode==='print', layout=arrange(sky.stars,sky.figures,s);
 const ink='#17232e', paper='#fff', red=print?'#171717':'#b91826', green=print?'#171717':'#07583a', gray=print?'#565656':'#526474', guide=print?'#747474':'#879aab';
 const blue=print?'#3a3a3a':'#2669bd', ecl=print?'#171717':'#bd3941';
 const svg=svgElement('svg',{width:W,height:H,viewBox:'0 0 '+W+' '+H,role:'img','aria-labelledby':'sky-title sky-description',id:'sky-svg',style:'background:#fff; font-family:Kalpurush,serif'});
 svg.append(svgElement('title',{id:'sky-title'},'বাংলা তারাচিত্র: '+s.date+' '+s.time+' UTC'+s.offset),
  svgElement('desc',{id:'sky-description'},credit+'. North up, east left. Star data HYG and Stellarium Modern, CC BY-SA 4.0. Bangla type: Kalpurush, Tanbin Islam Siyam, SIL OFL.'));
 const def=svgElement('defs'), clip=svgElement('clipPath',{id:'sky-horizon'});
 clip.append(svgElement('circle',{cx:CX,cy:CY,r:R}));def.append(clip);svg.append(def);
 svg.append(svgElement('rect',{x:0,y:0,width:W,height:H,fill:paper}));
 const g=svgElement('g',{'clip-path':'url(#sky-horizon)'});svg.append(g);
 if(s.grid)for(const f of [1/3,2/3])g.append(svgElement('circle',{cx:CX,cy:CY,r:R*f,fill:'none',stroke:'#e0e6ea','stroke-width':.95}));
 for(const f of sky.figures)for(const points of f.paths)g.append(svgElement('path',{d:polyline(points),fill:'none',stroke:guide,'stroke-width':.85,'stroke-linecap':'round'}));
 if(sky.equator)g.append(svgElement('path',{d:polyline(sky.equator),fill:'none',stroke:blue,'stroke-width':1.3,'stroke-dasharray':print?'4 3':'none'}));
 if(sky.ecliptic)g.append(svgElement('path',{d:polyline(sky.ecliptic),fill:'none',stroke:ecl,'stroke-width':1.3}));
 svg.append(svgElement('circle',{cx:CX,cy:CY,r:R,fill:'none',stroke:ink,'stroke-width':1.35}));
 const tagged=new Set(layout.starLabels.flatMap(x=>x.s.members.map(p=>p.i)));
 const stars=sky.stars.slice().sort((a,b)=>Number(tagged.has(a.i))-Number(tagged.has(b.i))||b.mag-a.mag);
 for(const p of stars){
  const marked=tagged.has(p.i);
  svg.append(svgElement('circle',{cx:fmt(p.x),cy:fmt(p.y),r:fmt(markerRadius(p.mag)+(marked?.32:0)),fill:marked?(markGreen(p)?green:red):ink,'data-star':p.hip??'','data-catalog-index':p.i,'data-labeled':marked?'1':'0','data-note':marked?(markGreen(p)?'greek-only':'regular'):'none'}));
 }
 for(const l of layout.leaders)svg.append(svgElement('line',{x1:fmt(l.a.x),y1:fmt(l.a.y),x2:fmt(l.b.x),y2:fmt(l.b.y),stroke:l.green?green:red,'stroke-width':.65,'stroke-opacity':.73,'data-leader':'1'}));
 function boxText(b,text,size,fill,attrs){
  svg.append(svgElement('rect',{x:fmt(b.x),y:fmt(b.y),width:fmt(b.w),height:fmt(b.h),rx:1,fill:paper,'fill-opacity':.94,'data-label-bg':'1'}));
  svg.append(svgElement('text',{x:fmt(b.x+b.dx),y:fmt(b.y+b.dy),fill,'font-size':size,...attrs},text));
 }
 for(const l of layout.figLabels)boxText(l.b,l.label,l.size,gray,{'data-constellation':l.abbr});
 for(const {s:p,b} of layout.starLabels)boxText(b,p.label,STAR_SIZE,'#171717',{'data-star-label':'1','data-catalog-indices':p.members.map(v=>v.i).join(','),'data-bayer':p.codes.join(',')});
 const dirs=['উত্তর','উত্তর-পূর্ব','পূর্ব','দক্ষিণ-পূর্ব','দক্ষিণ','দক্ষিণ-পশ্চিম','পশ্চিম','উত্তর-পশ্চিম'];
 if(s.directions)for(const [i,d] of dirs.entries()){
  const a=i*Math.PI/4, r=R+19,x=CX-r*Math.sin(a),y=CY-r*Math.cos(a);
  const anchor=i===0||i===4?'middle':i>4?'start':'end';
  svg.append(svgElement('text',{x:fmt(x),y:fmt(y+4),fill:ink,'text-anchor':anchor,'font-size':14,'data-direction':i},d));
 }
 const [yy,mm,dd]=s.date.split('-'), city=Object.values(cities).find(c=>Math.abs(s.lat-Number(c.lat))<.00011&&Math.abs(s.lon-Number(c.lon))<.00011);
 const t=(x,y,txt,size=13,anchor='start',fill=ink)=>svgElement('text',{x,y,'text-anchor':anchor,'font-size':size,fill},txt);
 svg.append(t(23,30,city?.title??'বাংলা তারাচিত্র',25),t(23,54,bangla(+dd)+' '+months[+mm-1]+' '+bangla(yy)+' · '+bangla(s.time)+' (UTC'+s.offset+')',13),
  t(777,30,'φ: '+s.lat.toFixed(4)+'° · λ: '+s.lon.toFixed(4)+'°',12,'end'),t(777,50,'তারার আপাত মান ≤ '+bangla(s.mag),12,'end'));
 let ly=32;
 for(const [enabled,color,label] of [[s.equator,blue,'খ-বিষুবরেখা'],[s.ecliptic,ecl,'সৌরপথ']])if(enabled){
  svg.append(svgElement('line',{x1:395,x2:417,y1:ly-4,y2:ly-4,stroke:color,'stroke-width':1.5,'stroke-dasharray':print&&color===blue?'4 3':'none'}),t(424,ly,label,11));ly+=18;
 }
 if(!print&&mode!=='practice'&&layout.starLabels.some(l=>markGreen(l.s))){
  svg.append(
   svgElement('circle',{cx:26,cy:779,r:2.7,fill:green,'data-legend':'greek-only'}),
   t(34,782,'বাংলা নাম নেই: α, β ও γ',11,'start',gray),
   svgElement('circle',{cx:158,cy:779,r:2.7,fill:red,'data-legend':'regular'}),
   t(166,782,'অন্যান্য চিহ্নিত তারা',11,'start',gray));
 }
 svg.append(t(23,798,'HYG v4.1 · Stellarium Modern · CC BY-SA 4.0',11,'start',gray),t(23,815,'খ-মধ্য কেন্দ্রিক সমদূরত্ব প্রক্ষেপণ',11,'start',gray));
 const author=svgElement('a',{href:dictionary,'aria-label':credit});
 author.append(svgElement('text',{x:777,y:808,'text-anchor':'end','font-size':14,'font-family':'Georgia, serif',fill:ink,id:'map-credit'},credit));svg.append(author);
 return {svg,labelCount:layout.starLabels.length};
}
function redraw(){
 if(!data)return;
 try{
  const s=settings(),sky=buildSky(globalThis.Astronomy,data,s),{svg,labelCount}=draw(s,sky);
  chart.replaceChildren(svg);chart.setAttribute('aria-busy','false');err.hidden=true;
  last={svg,s};$('mag-value').value=bangla(s.mag);$('constnames').disabled=$('starnames').disabled=s.mode==='practice';
  setEnabled(!busy);announce(bangla(sky.stars.length)+'টি তারা'+(labelCount?' · '+bangla(labelCount)+'টি নাম বা চিহ্ন':'')+'।');
 }catch(e){
  err.textContent=e.message;err.hidden=false;chart.setAttribute('aria-busy','false');last=null;setEnabled(false);
 }
}
function requestDraw(){cancelAnimationFrame(frame);frame=requestAnimationFrame(redraw);}
function download(blob,ext,settings){
 const url=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=url;a.download='bangla-sky-'+settings.date+'-'+settings.time.replace(':','')+'.'+ext;
 document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
function serialize(svg){
 const clone=svg.cloneNode(true);
 const style=svgElement('style',{},'@font-face{font-family:Kalpurush;src:url("'+embeddedFont+'") format("truetype");font-weight:400;font-style:normal}');
 clone.querySelector('defs').prepend(style);
 return '<?xml version="1.0" encoding="UTF-8"?>\n'+new XMLSerializer().serializeToString(clone);
}
async function png(){
 if(!last||busy)return;
 const {svg,s}=last;busy=true;setEnabled(false);
 const source=new Blob([serialize(svg)],{type:'image/svg+xml;charset=utf-8'}), url=URL.createObjectURL(source);
 try{
  const im=new Image();im.src=url;await im.decode();
  const cv=document.createElement('canvas');cv.width=W*3;cv.height=H*3;
  cv.getContext('2d').drawImage(im,0,0,cv.width,cv.height);
  const blob=await new Promise((resolve,reject)=>cv.toBlob(v=>v?resolve(v):reject(Error('PNG export failed')),'image/png'));
  download(blob,'png',s);announce('PNG ডাউনলোড প্রস্তুত।');
 }catch(e){announce('PNG তৈরি করা যায়নি। আবার চেষ্টা করুন অথবা SVG ডাউনলোড করুন।');console.error(e);}
 finally{URL.revokeObjectURL(url);busy=false;setEnabled(Boolean(last));}
}
async function share(){
 if(!last)return;
 const p=new URLSearchParams();
 for(const [k,v] of Object.entries(last.s))p.set(k,typeof v==='boolean'?(v?'1':'0'):String(v));
 const u=new URL(location.href);u.search='';u.hash=p.toString();
 try{await navigator.clipboard.writeText(u.href);$('share-url').hidden=true;announce('এই মানচিত্রের লিংক কপি হয়েছে।');}
 catch{$('share-url').value=u.href;$('share-url').hidden=false;$('share-url').select();announce('নিচের লিংকটি কপি করুন।');}
}
function readFont(blob){return new Promise((resolve,reject)=>{const f=new FileReader();f.onload=()=>resolve(f.result);f.onerror=reject;f.readAsDataURL(blob);});}
form.addEventListener('submit',e=>{e.preventDefault();requestDraw();});
form.addEventListener('input',()=>{$('share-url').hidden=true;requestDraw();});
form.addEventListener('change',requestDraw);
for(const [id,city] of Object.entries(cities))$(id).addEventListener('click',()=>{
 $('lat').value=city.lat;$('lon').value=city.lon;$('offset').value='+06:00';
 $('share-url').hidden=true;requestDraw();
});
$('now').addEventListener('click',()=>{try{momentInOffset();requestDraw();}catch(e){err.textContent=e.message;err.hidden=false;}});
$('svg').addEventListener('click',()=>{if(last&&!busy){download(new Blob([serialize(last.svg)],{type:'image/svg+xml;charset=utf-8'}),'svg',last.s);announce('SVG ডাউনলোড প্রস্তুত।');}});
$('png').addEventListener('click',png);
$('share').addEventListener('click',share);
$('zoom').addEventListener('click',()=>{
 const active=chart.classList.toggle('zoomed');
 $('zoom').setAttribute('aria-pressed',active);
 $('zoom').textContent=active?'পুরো মানচিত্র দেখুন':'বড় করে দেখুন';
 if(active)chart.tabIndex=0;
 else chart.removeAttribute('tabindex');
 chart.scrollTo({
  left:active?(chart.scrollWidth-chart.clientWidth)/2:0,
  top:active?(chart.scrollHeight-chart.clientHeight)/2:0
 });
 announce(active?'মানচিত্র বড় হয়েছে। অন্য অংশ দেখতে মানচিত্রটি স্ক্রল করুন।':'পুরো মানচিত্র দেখানো হচ্ছে।');
});
window.addEventListener('hashchange',()=>{for(const id of switches)$(id).checked=true;restore();requestDraw();});
restore();
try{
 const [catalog,font]=await Promise.all([fetch(new URL('./catalog.json?v=6',import.meta.url)),fetch(new URL('./kalpurush.ttf',import.meta.url))]);
 if(!catalog.ok||!font.ok||!globalThis.Astronomy)throw Error('Missing data or engine');
 [data,embeddedFont]=await Promise.all([catalog.json(),font.blob().then(readFont),document.fonts.load('12px Kalpurush')]);
 redraw();
}catch(e){chart.setAttribute('aria-busy','false');chart.querySelector('.loading').textContent='তারার তথ্য লোড হয়নি। পাতা আবার খুলে চেষ্টা করুন।';console.error(e);}
