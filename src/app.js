const $=id=>document.getElementById(id), panel=$('panel');
const key='tree-v1';
let nodes=JSON.parse(localStorage.getItem(key)||'[]'), current, rev=0;
const historyStack=[];
function el(parent,tag,text='',cls=''){
 const e=document.createElement(tag);
 e.className=cls;e.textContent=text;parent.append(e);return e;
}
function btn(parent,label,fn,cls=''){
 const b=el(parent,'button',label,cls);b.onclick=fn;return b;
}
function reset(step){
 rev++;panel.replaceChildren();$('status').textContent='';
 document.querySelector('.over').textContent=step;
}
function form(label,action,fn,len){
 const f=el(panel,'form'),i=el(f,'input');
 i.placeholder=label;i.setAttribute('aria-label',label);i.required=true;i.maxLength=len;
 el(f,'button',action,'primary');
 f.onsubmit=e=>{e.preventDefault();if(i.value.trim())fn(i.value.trim())};
}
async function request(path,params,render){
 const version=++rev;
 panel.inert=true;$('status').textContent='작품 정보를 확인하고 있어요…';
 try{
  const res=await fetch('/api/'+path+'?'+params);
  const data=await res.json();
  if(!res.ok)throw Error(data.error||'입력 내용을 확인해 주세요.');
  if(version===rev){$('status').textContent='';render(data)}
 }catch(e){if(version===rev)$('status').textContent=e.message}
 finally{panel.inert=false}
}
function home(){
 current=null;reset('01　/　시작할 책');draw();
 const h=el(panel,'h1','좋아한 한 권에서,');el(h,'br');el(h,'em','다음 가지로.');
 el(panel,'p','재밌게 읽은 책을 알려줘. 젠랭크의 이번 분석에 잡히지 않은 작품 중에서 네가 좋아한 점과 닮은 책을 찾을게.');
 form('책 제목을 입력해 줘','검색',search,80);
 const chips=el(panel,'div','','chips');
 for(const t of ['데미안','어린 왕자','채식주의자','돈키호테'])btn(chips,t,()=>search(t));
 el(panel,'div','소설부터 시작해 봐. 한국어 위키백과에 소개와 분류가 있는 작품을 찾을 수 있어.','guide');
}
function card(b){
 const a=el(panel,'article');el(a,'h3',b.title);
 if(b.same)el(a,'small','공통 분류 · '+b.same.join(', '));
 el(a,'p',b.intro);
 const line=el(a,'div','','line'),link=el(line,'a','위키백과 원문 ↗');
 link.href='https://ko.wikipedia.org/?curid='+Number(b.id);link.target='_blank';link.rel='noopener';return line;
}
function search(q){
 request('search',new URLSearchParams({q}),({books})=>{
  reset('01　/　검색 결과');btn(panel,'← 다시 검색',home,'link');
  el(panel,'h2',books.length?'읽은 작품을 골라 줘':'작품을 찾지 못했어. 다른 제목으로 검색해 봐.');
  for(const b of books){
   const n=nodes.find(x=>x.id===b.id);
   btn(card(b),n?'나무에서 열기':'이 책에서 시작',()=>n?openBook(n):add({...b,read:true}),'primary');
  }
 });
}
function change(fn){
 historyStack.push(structuredClone(nodes));fn();localStorage.setItem(key,JSON.stringify(nodes));
}
function add(b){change(()=>nodes.push(b));openBook(b)}
function openBook(b){
 current=b;reset(b.read?'02　/　읽은 책':'읽을 책');draw();
 el(panel,'h2',b.title);
 if(b.why)el(panel,'p','이 가지를 고른 이유 · '+b.why);
 if(!b.read){
  btn(card(b),'다 읽었어',()=>{change(()=>b.read=true);openBook(b)},'primary');
  btn(panel,'이전 책에서 다시 찾기',()=>openBook(nodes.find(x=>x.id===b.parent)),'link');return;
 }
 el(panel,'p','어떤 점을 다음 책에서도 만나고 싶어? 하나를 고르거나 직접 적어 줘.');
 const run=why=>{
  const p=new URLSearchParams({id:b.id,why,seen:nodes.map(x=>x.id).join(',')});
  nodes.filter(x=>x.read&&x.why).slice(-3).forEach(x=>p.append('like',x.why));
  request('next',p,({books,removed})=>{
   reset('03　/　다음 책');btn(panel,'← 이유 바꾸기',()=>openBook(b),'link');
   el(panel,'h2',b.title+'에서 뻗은 가지');
   el(panel,'p','“'+why+'” · 젠랭크에 잡힌 후보 '+removed+'권 제외');
   if(!books.length)el(panel,'p','조건에 맞는 새 책이 없어. 다른 작품에서 이어가 봐.');
   for(const x of books)btn(card(x),'읽을 책에 추가',()=>add({...x,parent:b.id,why,read:false}),'primary');
  });
 };
 form('예를 들면, 낯선 세계를 탐험하는 설렘','추천 받기',run,160);
 const chips=el(panel,'div','','chips');
 for(const t of [...b.topics.slice(0,3),'자아를 찾아가는 성장과 내면의 갈등','철학 소설 속 삶의 의미와 실존에 대한 질문','인물의 성장과 관계'])btn(chips,t,()=>run(t));
}
$('new').onclick=home;
$('back').onclick=()=>{
 nodes=historyStack.pop();localStorage.setItem(key,JSON.stringify(nodes));
 if(nodes.length)openBook(nodes.at(-1));else home();
};
function draw(){
 const area=$('tree');area.replaceChildren();
 $('back').disabled=!historyStack.length;$('save').disabled=!nodes.length;
 $('count').textContent='읽음 '+nodes.filter(b=>b.read).length+'　읽을 책 '+nodes.filter(b=>!b.read).length;
 $('treenote').textContent=nodes.length?'책을 눌러 다른 가지를 만들어 봐. 점선은 읽을 책이야.':'첫 책을 고르면 여기에 독서 나무가 자라.';
 let leaves=0,depth=0;
 const points=[];
 function layout(book,d){
  depth=Math.max(d,depth);
  const children=nodes.filter(b=>b.parent===book.id).map(b=>layout(b,d+1));
  const x=children.length?(children[0].x+children.at(-1).x)/2:leaves++;
  const p={book,x,d,children};points.push(p);return p;
 }
 const roots=nodes.filter(b=>!b.parent).map(b=>layout(b,0));
 const w=Math.max(300,$('scroll').clientWidth,leaves*158),h=Math.max(350,depth*110+210);
 area.style.width=w+'px';area.style.height=h+'px';
 const s=document.createElementNS('http://www.w3.org/2000/svg','svg');
 area.append(s);s.setAttribute('viewBox',[0,0,w,h].join(' '));
 function shape(tag,attrs){
  const item=document.createElementNS(s.namespaceURI,tag);
  for(const [k,v] of Object.entries(attrs))item.setAttribute(k,v);
  s.append(item);return item;
 }
 shape('rect',{width:w,height:h,fill:'#edf0e4'});
 shape('circle',{cx:w*.67,cy:82,r:47,fill:'#f6cc83'});
 shape('ellipse',{cx:w/2,cy:h-30,rx:w*.42,ry:16,fill:'#d2dfc7'});
 function branch(x,y,u,v,width){
  shape('path',{d:['M',x,y,'Q',x,(y+v)/2,u,v].join(' '),fill:'none',stroke:'#606747','stroke-width':width,'stroke-linecap':'round'});
 }
 function crown(x,y,r){
  for(let j=-3;j<=3;j++){
   const u=x+j*r*.3,v=y-r*(1.3-Math.abs(j)*.19);
   branch(x,y,u,v,Math.max(2,r*.045));
   for(let i=0;i<6;i++){
    const a=i*60+j*9;
    shape('ellipse',{cx:u,cy:v-r*.16,rx:r*.075,ry:r*.19,transform:'rotate('+a+' '+u+' '+v+')',fill:['#548567','#85a275','#aec28a','#34755f'][(i+j+4)%4]});
   }
  }
 }
 if(!roots.length){branch(w/2,h-30,w/2,203,13);crown(w/2,212,111)}
 for(const p of points){p.u=(p.x+.5)*w/leaves;p.v=h-105-p.d*110}
 for(const p of roots)branch(p.u,h-30,p.u,p.v,10);
 for(const p of points){
  if(!p.children.length)crown(p.u,p.v,57);
  for(const c of p.children)branch(p.u,p.v,c.u,c.v,5);
 }
 for(const p of points){
  const b=p.book,name=b.title.length>18?b.title.slice(0,17)+'…':b.title;
  const n=btn(area,name,()=>openBook(b),'n'+(current===b?' active':'')+(b.read?'':' unread'));
  n.style.left=p.u+'px';n.style.top=p.v+'px';n.title=b.title;
  if(current===b){$('scroll').scrollLeft=p.u-$('scroll').clientWidth/2;$('scroll').scrollTop=p.v-200}
  shape('rect',{x:p.u-73,y:p.v-22,width:146,height:44,rx:10,fill:'#fffdf6',stroke:b.read?'#629079':'#ac754b','stroke-dasharray':b.read?'none':'4 3'});
  shape('text',{x:p.u,y:p.v+4,'text-anchor':'middle','font-size':12,fill:'#163e33',textLength:Math.min(130,name.length*12),lengthAdjust:'spacingAndGlyphs'}).textContent=name;
 }
 $('save').onclick=()=>{
  const a=document.createElement('a');a.download='책갈래.svg';
  a.href=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(s)],{type:'image/svg+xml'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
 };
}
window.onresize=draw;
fetch('/api/status').then(r=>r.json()).then(d=>$('week').textContent=d.week+' 주차').catch(()=>$('week').textContent='연결 확인 필요');
if(nodes.length)openBook(nodes.at(-1));else home();
