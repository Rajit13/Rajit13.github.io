// Topocentric chart in the same north-up, east-left azimuthal-equidistant projection as the PDFs.
export const W=800, H=830, CX=400, CY=416, R=330;
const RAD=Math.PI/180, MAS=Math.PI/(180*3600000), TAU=2*Math.PI;
const xyz=(lon,lat)=>[Math.cos(lat)*Math.cos(lon),Math.cos(lat)*Math.sin(lon),Math.sin(lat)];
export function fromLocal({date,time,offset}){
 const dm=/^(\d{4})-(\d{2})-(\d{2})$/.exec(date), tm=/^(\d{2}):(\d{2})$/.exec(time);
 const zm=/^([+-])(\d{2}):(\d{2})$/.exec(offset.trim());
 if(!dm||!tm||!zm)throw Error('তারিখ, সময় ও UTC পার্থক্য সঠিকভাবে লিখুন (যেমন +06:00)।');
 const [y,mo,d]=dm.slice(1).map(Number), [h,m]=tm.slice(1).map(Number);
 const oh=Number(zm[2]), om=Number(zm[3]), minutes=(oh*60+om)*(zm[1]==='-'?-1:1);
 const local=new Date(Date.UTC(y,mo-1,d,h,m));
 if(y<1900||y>2100||local.getUTCFullYear()!==y||local.getUTCMonth()!==mo-1||local.getUTCDate()!==d||h>23||m>59)
  throw Error('১৯০০ থেকে ২১০০ সালের মধ্যে সঠিক তারিখ ও সময় দিন।');
 if(om>59||minutes < -720||minutes > 840)throw Error('UTC পার্থক্য −12:00 থেকে +14:00-এর মধ্যে দিন।');
 return {utc:new Date(local.getTime()-minutes*60000),minutes};
}
function rotate(m,[x,y,z]){
 return [m[0][0]*x+m[1][0]*y+m[2][0]*z,m[0][1]*x+m[1][1]*y+m[2][1]*z,m[0][2]*x+m[1][2]*y+m[2][2]*z];
}
function project([n,w,z]){
 const rho=Math.hypot(n,w), alt=Math.atan2(z,rho), k=rho<1e-12?0:(R*(1-2*alt/Math.PI)/rho);
 return {x:CX+w*k,y:CY-n*k,z,alt};
}
export function buildSky(A,data,settings){
 const {utc}=fromLocal(settings), obs=new A.Observer(settings.lat,settings.lon,0);
 const dateToHor=A.Rotation_EQD_HOR(utc,obs).rot;
 const j2000ToHor=A.Rotation_EQJ_HOR(utc,obs).rot;
 const ectToDate=A.Rotation_ECT_EQD(utc).rot;
 const years=(utc-Date.UTC(2000,0,1,12))/31557600000;
 const vectors=data.stars.map(([ra,dec,mag,pmRa,pmDec])=>{
  ra*=RAD;dec*=RAD;
  const v=xyz(ra,dec), u=pmRa*MAS*years, w=pmDec*MAS*years;
  const d=[v[0]-u*Math.sin(ra)-w*Math.cos(ra)*Math.sin(dec),v[1]+u*Math.cos(ra)-w*Math.sin(ra)*Math.sin(dec),v[2]+w*Math.cos(dec)];
  return rotate(j2000ToHor,d);
 });
 const coords=vectors.map(project);
 const stars=data.stars.map(([ra,dec,mag,pra,pdec,hip,con,bayer,bn],i)=>({...coords[i],mag,hip,con,bayer,bn,i})).filter(s=>s.z>=0&&s.mag<=settings.mag);
 const figures=[];
 if(settings.lines||settings.constnames){
  for(const [abbr,bn,segments] of data.figures){
   const paths=[], anchors=[];
   let weight=0, x=0, y=0;
   for(const [i,j] of segments){
    let a=vectors[i],b=vectors[j];
    if(Math.max(a[2],b[2])<=0)continue;
    const lerp=(a,b,t)=>a.map((v,d)=>v+(b[d]-v)*t);
    if(a[2]<0)a=lerp(a,b,a[2]/(a[2]-b[2]));
    if(b[2]<0)b=lerp(b,a,b[2]/(b[2]-a[2]));
    const p=Array.from({length:13},(_,k)=>project(lerp(a,b,k/12)));
    if(settings.lines)paths.push(p);
    for(let k=1;k<p.length;k++){
     const l=Math.hypot(p[k].x-p[k-1].x,p[k].y-p[k-1].y);
     weight+=l;x+=l*(p[k].x+p[k-1].x)/2;y+=l*(p[k].y+p[k-1].y)/2;
    }
    anchors.push(p[0],p[3],p[6],p[9],p[12]);
   }
   figures.push({abbr,bn,paths,anchors,weight,center:weight?{x:x/weight,y:y/weight}:null});
  }
 }
 const line=(ecliptic)=>Array.from({length:721},(_,i)=>{
  const v=xyz(i*TAU/720,0);
  return project(rotate(dateToHor,ecliptic?rotate(ectToDate,v):v));
 });
 return {stars,figures,equator:settings.equator?line(false):null,ecliptic:settings.ecliptic?line(true):null};
}
