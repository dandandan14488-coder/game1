const {PNG}=require('pngjs');const fs=require('fs');
const f=process.argv[2];
const p=PNG.sync.read(fs.readFileSync('shots/'+f+'.png'));
const CW=parseInt(process.argv[3]||'96'),CH=parseInt(process.argv[4]||'30');
const chars=' .:-=+*#%@';let out='';
for(let cy=0;cy<CH;cy++){let line='';
 for(let cx=0;cx<CW;cx++){
  let r=0,g=0,b=0,n=0;
  const x0=Math.floor(cx*p.width/CW),x1=Math.floor((cx+1)*p.width/CW);
  const y0=Math.floor(cy*p.height/CH),y1=Math.floor((cy+1)*p.height/CH);
  for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){const i=(y*p.width+x)*4;r+=p.data[i];g+=p.data[i+1];b+=p.data[i+2];n++;}
  r/=n;g/=n;b/=n;const lum=(0.3*r+0.5*g+0.2*b)/255;
  let ch=chars[Math.min(9,Math.floor(lum*10))];
  if(g>r+25&&g>b+25)ch='G';else if(r>g+25&&r>b+25)ch='R';else if(b>r+20&&b>g+10)ch='B';
  line+=ch;}
 out+=line+'\n';}
console.log('=== '+f+' ===');console.log(out);
