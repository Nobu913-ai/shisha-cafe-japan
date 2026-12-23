/* トップページ専用（2026-12-23「街から、席まで」）。画面の切り替え・景色の重ね替え・煙・営業状況の表示。
   景色の絵は data/mock/render_scene.html で描いた静止画（images/home/）。変更したら index.html の ?v= を更新する。 */
(function(){
var $=function(i){return document.getElementById(i)},m=$('m'),secs=[].slice.call(m.querySelectorAll('.sc')),ins=secs.map(function(s){return s.querySelector('.in')}),btn=[].slice.call($('bar').querySelectorAll('button')),N=secs.length-1,V=3, // N=最後の画面、V=最後の景色（5枚目は席の景色を暗くして使う）

still=matchMedia('(prefers-reduced-motion:reduce)').matches,cur=-1,pos=0,sc=['city','bay','shopf','seat'].map($),ZM=[2.4,3.4,2.4,0];
$('menu').onclick=function(){this.setAttribute('aria-expanded',$('nav').classList.toggle('is-open'))};
var D='日月火水木金土';
function hours(note,now){ // now: 日本時間の{d,m}
  if(!note)return'';
  function day(i){var m=note.match(new RegExp(D[i]+'曜日: ([^、]+)'));return m?m[1]:''}
  function spans(t){return t.split(/,\s*/).map(function(x){var m=x.match(/(\d+)時(\d+)分[～〜](\d+)時(\d+)分/);if(!m)return null;var a=+m[1]*60+ +m[2],b=+m[3]*60+ +m[4];return[a,b<=a?b+1440:b]}).filter(Boolean)}
  function f(x){x%=1440;return Math.floor(x/60)+':'+('0'+x%60).slice(-2)}
  var today=day(now.d),y=spans(day((now.d+6)%7)),t=spans(today),i;
  if(/24 ?時間/.test(today))return'<span class="open">24時間営業</span>';
  for(i=0;i<y.length;i++)if(now.m<y[i][1]-1440)return'<span class="open">営業中・'+f(y[i][1])+'まで</span>';
  for(i=0;i<t.length;i++){if(now.m>=t[i][0]&&now.m<t[i][1])return'<span class="open">営業中・'+f(t[i][1])+'まで</span>';if(now.m<t[i][0])return'本日 '+f(t[i][0])+'から'}
  if(/定休日/.test(today))return'本日 定休日';
  return t.length?'本日の営業は終了':'';
}
var j=new Date(Date.now()+9*36e5),now={d:j.getUTCDay(),m:j.getUTCHours()*60+j.getUTCMinutes()};

// ランキングのカードは gen_top_shops.py が書き出したHTML。営業状況だけ、見ている時刻に合わせて足す。
// タブの切り替えは script.js（.rank-tab）が受け持つ。
[].forEach.call(document.querySelectorAll('.rank-card'),function(card){
  var shop;try{shop=JSON.parse(card.getAttribute('data-shop'))}catch(e){return}
  var h=hours(shop.hoursNote,now),el=card.querySelector('.hours');if(el&&h)el.innerHTML=h;
  // 押したら店舗ページへ移らず、いままでどおり店舗詳細を開く（新しいタブで開く操作はそのまま通す）
  card.addEventListener('click',function(e){
    if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||typeof window.openShopModal!=='function')return;
    e.preventDefault();window.openShopModal(shop)});
});

// 2枚目以降の景色は、最初の表示を遅くしないようにあとから読む
function rest(){[].forEach.call(document.querySelectorAll('.scene template'),function(t){t.parentNode.replaceChild(document.importNode(t.content,true),t)})}
if(document.readyState==='complete'||location.hash)rest();else addEventListener('load',rest);

function ss(a,b,x){x=Math.min(1,Math.max(0,(x-a)/(b-a)));return x*x*(3-2*x)}
function where(){var y=m.scrollTop,i=0;while(i<N&&secs[i+1].offsetTop<=y+1)i++;if(i===N)return N;var a=secs[i].offsetTop+Math.max(0,secs[i].offsetHeight-m.clientHeight),b=secs[i+1].offsetTop;return i+Math.min(1,Math.max(0,(y-a)/(b-a||1)))}
function onscroll(){pos=Math.min(N,Math.max(0,where()));var vp=Math.min(V,pos);$('bar').style.setProperty('--p',vp);$('dim').style.opacity=.9*(pos-vp);$('bar').querySelector('i').style.opacity=1-(pos-vp);document.querySelector('.head').classList.toggle('solid',pos>N-.3);if(!still){var aw=Math.abs(pos-1);if(aw<.35)$('areas').classList.remove('wait');else if(aw>.9)$('areas').classList.add('wait')}
 var n=Math.round(pos);if(n!==cur){cur=n;btn.forEach(function(b,k){b.setAttribute('aria-current',k===n)})}
 // 前の景色へ近づきながら消え、次の景色が現れる
 sc.forEach(function(e,k){var f=vp-k;e.style.visibility=f>.8||f<-.98?'hidden':'';e.style.opacity=1-ss(.38,.78,f);
  if(!still)e.style.transform='scale('+(f>0?1+f*f*ZM[k]:1.14-.14*ss(-.7,0,f))+')'});
 if(!still)ins.forEach(function(e,k){e.style.opacity=Math.max(0,1-Math.max(0,Math.abs(pos-k)-.05)*2.4)});
 if(!on)paint(pos)}
function go(i){i=Math.max(0,Math.min(N,i));m.scrollTo({top:secs[i].offsetTop,behavior:still?'auto':'smooth'})}
btn.forEach(function(b,i){b.onclick=function(){go(i)}});
addEventListener('keydown',function(e){if(document.body.style.overflow==='hidden'||e.altKey||e.ctrlKey||e.metaKey||/INPUT|TEXTAREA/.test(e.target.tagName))return;var d={ArrowDown:1,ArrowRight:1,PageDown:1,End:1,ArrowUp:-1,ArrowLeft:-1,PageUp:-1,Home:-1}[e.key];
 if(!d)return;
 // 画面より長い5枚目は、端に着くまで普通にスクロールさせる
 var s=secs[cur],y=m.scrollTop-s.offsetTop,o=s.offsetHeight-m.clientHeight;if(o>4&&/Down|Up/.test(e.key)&&(d>0?y<o-2:y>2))return;e.preventDefault();if(e.key==="Home")go(0);else if(e.key==="End")go(N);else go(cur+d)});
var wl=0,wt=0,wd=0;m.addEventListener('wheel',function(e){if(e.ctrlKey)return;var s=secs[cur],y=m.scrollTop-s.offsetTop,o=s.offsetHeight-m.clientHeight;
 if(o>4&&((e.deltaY>0&&y<o-2)||(e.deltaY<0&&y>2)))return;e.preventDefault();var t=performance.now(),a=Math.abs(e.deltaY),tail=t-wt<80&&a<=wd;wt=t;wd=a;if(t<wl||tail||a<4)return;if(!secs[cur+(e.deltaY>0?1:-1)])return;wl=t+750;go(cur+(e.deltaY>0?1:-1))},{passive:false});

// ── 煙（絵の上に重ねる）: 街では店の扉から細く、席ではシーシャの上から濃く ──
var cv=$('smoke'),gl=cv.getContext('webgl',{antialias:false,alpha:true,premultipliedAlpha:true,powerPreference:'low-power'}),on=!still,ok=false,raf=0,scale=.5,T=40,last=0,n=0,acc=0,u={},P=0;
// 煙の出どころ（絵の中の位置 x,y）を画面の位置に直す
function src(k){var tall=innerWidth<=innerHeight,W=innerWidth,H=innerHeight,ar=tall?800/1400:1.6,s=Math.max(W/ar,H),w=s*ar,q=(tall?POS.m:POS.p)[k];return[((q[0]-.5)*w+W/2)/W,1-((q[1]-.5)*s+H/2)/H]}
var POS={p:[[.665,.60],[.765,.75],[.66,.50],[.663,.30]],m:[[.76,.50],[.5,.59],[.50,.34],[.49,.13]]},OP=[.85,.42,.7,1],KD=[.0,.0,.4,1],ZO={p:[[.52,.42],[.76,.24],[.66,.38],[.5,.5]],m:[[.46,.48],[.5,.40],[.5,.58],[.5,.5]]};
var FS=`precision highp float;uniform vec2 R;uniform float T,K;uniform vec2 S;
float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float v(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*v(p);p=mat2(1.6,1.2,-1.2,1.6)*p+3.1;a*=.5;}return s;}
void main(){vec2 uv=gl_FragCoord.xy/R;float asp=R.x/R.y,t=T*.055;vec2 p=vec2((uv.x-S.x)*asp,uv.y-S.y);float y=p.y,up=max(y,0.);
 vec2 q=vec2(fbm(p*1.7+vec2(0.,-t)),fbm(p*1.7+vec2(5.2,1.3-t*.8)));
 vec2 w=vec2(p.x+(q.x-.47)*(.06+up*1.5)+up*mix(.35,-.10,K),p.y);
 float r=fbm(vec2(w.x*3.2,w.y*1.5-t*1.5)+q*1.9),veil=smoothstep(.3,.78,r);
 float rid=pow(clamp(1.-abs(2.*fbm(vec2(w.x*4.6,w.y*1.7-t*1.9)+q*2.4)-.95),0.,1.),3.);
 float wd=mix(.07,.045,K)+up*mix(.34,.52,K);
 float plume=exp(-w.x*w.x/(wd*wd))*smoothstep(-.02,.06,y);
 float room=.30*K*smoothstep(-.55,.25,y);
 float d=(veil*veil*.75+rid*.42)*(plume*mix(1.05,1.3,K)*(1.+.9*exp(-up*5.))+room);d+=.34*exp(-w.x*w.x/(.0016+up*.03))*smoothstep(-.015,.03,y)*exp(-up*5.)*(.45+.9*veil);d=clamp(d,0.,.8);
 float L=exp(-length(p)*2.1);
 vec3 c=mix(vec3(.80,.72,.66),vec3(1.,.84,.67),clamp(L*1.4,0.,1.));
 gl_FragColor=vec4(c*d,d);}`;
function sh(ty,s){var o=gl.createShader(ty);gl.shaderSource(o,s);gl.compileShader(o);if(!gl.getShaderParameter(o,gl.COMPILE_STATUS))throw gl.getShaderInfoLog(o);return o}
function size(){var w=Math.min(innerWidth*scale,760);cv.width=Math.max(2,w|0);cv.height=Math.max(2,innerHeight*w/innerWidth|0);if(ok)gl.viewport(0,0,cv.width,cv.height)}
function paint(p){if(!ok)return;p=Math.min(V,p);var i=Math.min(V-1,Math.floor(p)),f=p-i,a=src(i),b=src(i+1),k=ss(.4,.9,f),z=1+f*f*ZM[i],o=(innerWidth>innerHeight?ZO.p:ZO.m)[i];
 a=[o[0]+(a[0]-o[0])*z,o[1]+(a[1]-o[1])*z];cv.style.opacity=(OP[i]+(OP[i+1]-OP[i])*k)*(.7+.3*Math.abs(2*f-1));
 gl.uniform2f(u.R,cv.width,cv.height);gl.uniform1f(u.T,T);gl.uniform1f(u.K,KD[i]+(KD[i+1]-KD[i])*k);gl.uniform2f(u.S,a[0]+(b[0]-a[0])*k,a[1]+(b[1]-a[1])*k);gl.drawArrays(gl.TRIANGLES,0,3)}
function loop(ts){raf=requestAnimationFrame(loop);var dt=ts-last;if(dt<31)return;if(dt>500)dt=33;last=ts;T+=dt/1000;P+=(pos-P)*Math.min(1,dt/90);paint(P);
 acc+=dt;if(++n===30){if(30000/acc<20){if(scale>.2){scale*=.7;size()}else{on=false;sync();paint(pos)}}n=0;acc=0}}
function sync(){cancelAnimationFrame(raf);n=0;acc=0;if(on&&ok&&!document.hidden){last=performance.now();raf=requestAnimationFrame(loop)}}
if(gl)try{var G=gl.createProgram();gl.attachShader(G,sh(gl.VERTEX_SHADER,'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'));gl.attachShader(G,sh(gl.FRAGMENT_SHADER,FS));gl.bindAttribLocation(G,0,'a');gl.linkProgram(G);gl.useProgram(G);
 gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
 'RTKS'.split('').forEach(function(k){u[k]=gl.getUniformLocation(G,k)});ok=true;
 cv.addEventListener('webglcontextlost',function(){ok=on=false;cv.style.display='none';sync()});
}catch(e){cv.style.display='none'}else cv.style.display='none';
if(!ok)on=false;
m.addEventListener('scroll',onscroll,{passive:true});
addEventListener('resize',function(){size();onscroll();paint(on?P:pos)});document.addEventListener('visibilitychange',sync);
size();var st=secs.map(function(s){return'#'+s.id}).indexOf(location.hash);if(st>0)m.scrollTop=secs[st].offsetTop;onscroll();P=pos;paint(P);sync();
})();
