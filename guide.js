/* シーシャガイド(guide.html)専用。変更したら guide.html の ?v= を更新 */
(function(){
var toc=document.getElementById('toc'),mob=matchMedia('(max-width:760px)'),now=document.getElementById('now');function fit(){toc.open=!mob.matches}fit();mob.addEventListener('change',fit);
var secs=[].slice.call(document.querySelectorAll('section')),links=[].slice.call(toc.querySelectorAll('a'));toc.addEventListener('click',function(e){if(e.target.closest('a')&&mob.matches)toc.open=false});
var seg=document.getElementById('seg'),bars=seg.children,sub=document.getElementById('sub'),no=document.getElementById('no'),cur=null,subs=[];links=links.filter(function(a){return a.querySelector('i')});
function shown(h){var d=h.closest('.acc details');return !d||d.open}
function pick(c){ // PCの目次: いま読んでいる章だけ、中の見出しを開いて見せる
 var o=toc.querySelector('.sub');if(o)o.remove();subs=[].slice.call(c.querySelectorAll('h3')).filter(function(h){return !h.closest('.acc')&&!h.closest('.memo')&&!h.closest('table')});if(subs.length<2)return;
 var u=document.createElement('ul');u.className='sub';subs.forEach(function(h,k){var l=document.createElement('li'),a=document.createElement('a');a.href='#'+h.id;a.textContent=h.textContent;l.appendChild(a);u.appendChild(l)});
 links.forEach(function(a){if(a.getAttribute('href')==='#'+c.id)a.parentNode.appendChild(u)})}
function sc(){var line=mob.matches?190:170,k=0;document.querySelector('.head').classList.toggle('solid',scrollY>innerHeight*.5);
 secs.forEach(function(s,i){if(s.getBoundingClientRect().top<line)k=i});var c=secs[k];
 if(c!==cur){cur=c;links.forEach(function(a,i){a.classList.toggle('on',i===k);a.classList.toggle('past',i<k);if(i===k){a.setAttribute('aria-current','true');now.textContent=a.querySelector('span').textContent}else a.removeAttribute('aria-current')});no.textContent=(k+1)+' / '+secs.length;pick(c)}
 var t='',id='';[].forEach.call(c.querySelectorAll('h3'),function(h){if(shown(h)&&!h.closest('table')&&h.getBoundingClientRect().top<line){t=h.textContent;id=h.id}});sub.textContent=t;[].forEach.call(toc.querySelectorAll('.sub a'),function(a){a.classList.toggle('cur',a.getAttribute('href')==='#'+id)});
 secs.forEach(function(s,i){var b=s.getBoundingClientRect();bars[i].style.setProperty('--f',i<k?1:i>k?0:Math.max(.04,Math.min(1,(line-b.top)/b.height)))});seg.classList.toggle('show',secs[0].getBoundingClientRect().top<innerHeight*.35)}
document.addEventListener('toggle',function(){requestAnimationFrame(sc)},true);
addEventListener('scroll',sc,{passive:true});sc();
document.querySelectorAll('#faq .acc,#brands .acc').forEach(function(b){var l=[].slice.call(b.children);l.forEach(function(d){d.addEventListener('toggle',function(){if(d.open)l.forEach(function(o){if(o!==d)o.open=false})})})});
var menu=document.getElementById('menu'),nav=document.getElementById('nav');function openMenu(o){menu.setAttribute('aria-expanded',o);nav.classList.toggle('is-open',o)}
menu.onclick=function(){openMenu(!nav.classList.contains('is-open'))};
document.addEventListener('click',function(e){if(!e.target.closest('.head'))openMenu(false)});document.addEventListener('keydown',function(e){if(e.key==='Escape'&&nav.classList.contains('is-open')){openMenu(false);menu.focus()}});
var ds=[].slice.call(document.querySelectorAll('.parts details')),dots=[].slice.call(document.querySelectorAll('.dot'));
function mark(){dots.forEach(function(d){d.classList.toggle('on',ds[+d.dataset.i].open)})}
ds.forEach(function(d){d.addEventListener('toggle',function(){if(d.open)ds.forEach(function(o){if(o!==d)o.open=false});mark()})});mark();
dots.forEach(function(b){b.onclick=function(){var d=ds[+b.dataset.i];d.open=true;var r=d.getBoundingClientRect();if(r.bottom>innerHeight-10||r.top<110)setTimeout(function(){d.scrollIntoView({block:'nearest'})},60)}});
// 冒頭の煙（home.js と同じもの）。見えている間だけ動かす
var cv=document.getElementById('smoke'),gl=!matchMedia('(prefers-reduced-motion:reduce)').matches&&cv.getContext('webgl',{alpha:true,antialias:false,powerPreference:'low-power'});if(!gl)return;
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
function sh(t,s){var o=gl.createShader(t);gl.shaderSource(o,s);gl.compileShader(o);return o}
var G=gl.createProgram();gl.attachShader(G,sh(gl.VERTEX_SHADER,'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'));gl.attachShader(G,sh(gl.FRAGMENT_SHADER,FS));gl.bindAttribLocation(G,0,'a');gl.linkProgram(G);if(!gl.getProgramParameter(G,gl.LINK_STATUS))return;gl.useProgram(G);
gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
var u=function(k){return gl.getUniformLocation(G,k)},UR=u('R'),UT=u('T'),UK=u('K'),US=u('S'),last=0,T=40,vis=true,raf;
function draw(){var W=cv.clientWidth,H=cv.clientHeight,m=mob.matches,ar=m?800/1400:1.6,s=Math.max(W/ar,H),w=s*ar,q=m?[.49,.13]:[.663,.30],py=m?0:.4;var k=Math.min(.5,760/W);if(cv.width!==(W*k|0)||cv.height!==(H*k|0)){cv.width=W*k|0;cv.height=H*k|0;gl.viewport(0,0,cv.width,cv.height)}
 gl.uniform2f(UR,cv.width,cv.height);gl.uniform1f(UT,T);gl.uniform1f(UK,1);gl.uniform2f(US,((q[0]-.5)*w+W/2)/W,1-(q[1]*s-(s-H)*py)/H);gl.drawArrays(gl.TRIANGLES,0,3)}
function loop(t){raf=requestAnimationFrame(loop);if(t-last<31)return;T+=Math.min(.1,(t-last)/1000);last=t;draw()}
function sync(){cancelAnimationFrame(raf);if(vis&&!document.hidden)raf=requestAnimationFrame(loop)}
new IntersectionObserver(function(e){vis=e[0].isIntersecting;sync()}).observe(cv);document.addEventListener('visibilitychange',sync);
})();
