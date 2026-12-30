import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {search,recommend,week,publicBook} from './recommend.mjs';
import {embed} from './embedding.mjs';
const port=43127;
const host='127.0.0.1:'+port;
const files={'/':'index.html','/app.js':'app.js','/style.css':'style.css'};
await embed(['책갈래']);
let busy=false;
createServer(async(req,res)=>{
 res.setHeader('X-Content-Type-Options','nosniff');
 res.setHeader('Cache-Control','no-store');
 res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; frame-ancestors 'none'; base-uri 'none'");
 const send=(data,status=200)=>{res.writeHead(status,{'content-type':'application/json; charset=utf-8'});res.end(JSON.stringify(data))};
 if(req.headers.host!==host||req.method!=='GET'||req.headers['sec-fetch-site']==='cross-site'&&req.url!=='/')return send({},403);
 const {pathname,searchParams:p}=new URL(req.url,'http://'+host);
 if(Object.hasOwn(files,pathname)){
  try{
   const f=files[pathname], body=await readFile('src/'+f);
   res.setHeader('Content-Type',({'js':'text/javascript','css':'text/css','html':'text/html'})[f.split('.')[1]]+'; charset=utf-8');
   return res.end(body);
  }catch{return send({},404)}
 }
 if(pathname==='/api/status')return send({week});
 if(!['/api/search','/api/next'].includes(pathname))return send({},404);
 if(busy)return send({error:'이전 검색을 처리 중이에요. 잠시 후 다시 시도해 주세요.'},429);
 busy=true;
 try{
  if(pathname==='/api/search'){
   const t=p.get('q')?.trim();
   if(!t||t.length>80||/[|\n]/.test(t))return send({error:'책 제목 한 개를 입력해 주세요.'},400);
   return send({books:(await search(t)).slice(0,6).map(publicBook),week});
  }
  const id=p.get('id'),why=p.get('why')?.trim();
  if(!/^\d{1,12}$/.test(id)||!why||why.length>160)return send({},400);
  send(await recommend(id,why,(p.get('seen')||'').split(',').slice(0,250),p.getAll('like').slice(-3).map(t=>t.slice(0,70))));
 }catch(e){console.error(e.name);send({error:'작품 정보를 불러오지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.'},502)}
 finally{busy=false}
}).listen(port,'127.0.0.1',()=>console.log('책갈래 http://'+host));
