const {chromium}=require("playwright-core");
const http=require("node:http"),path=require("node:path"),fs=require("node:fs"),assert=require("node:assert/strict");
const qa=path.join(__dirname,"test-build"), src=path.join(__dirname,"../extension");
const log=[];
const listen=(server,host='127.0.0.1')=>new Promise(resolve=>server.listen(0,host,()=>resolve(server.address().port)));
function server(name){
 return http.createServer((req,res)=>{
   let body='';req.on('data',b=>body+=b);
   req.on('end',()=>{
     if(name==='page'||req.url==='/'){
       res.writeHead(200,{'Content-Type':'text/html'});res.end('<html><body>dev test</body></html>');return;
     }
     if(req.url==='/favicon.ico'){res.writeHead(204);res.end();return}
     log.push({name,url:req.url,method:req.method,body,token:req.headers['x-access-token'],tenant:req.headers['x-tenant-id']});
     if(name==='gw'){
       res.setHeader('Access-Control-Allow-Origin',req.headers.origin||'*');
       res.setHeader('Access-Control-Allow-Credentials','true');
       res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS');
       res.setHeader('Access-Control-Allow-Headers','x-access-token,x-tenant-id,content-type');
     }
     res.end(name);
   });
 });
}
const gw=server('gw'),local=server('local'),product=server('product'),site=server('page');
async function main(){
 const g=await listen(gw,'127.0.0.2'),t=await listen(local),u=await listen(product),p=await listen(site,'127.0.0.2');
 const gm='http://127.0.0.2:'+g, pm='http://dev.example.test/purchase/subscribe/SubscribeList';
 fs.mkdirSync(qa,{recursive:true});fs.cpSync(src,qa,{recursive:true});
 for (const f of ['routes.js','manifest.json']){
   const dest=path.join(qa,f);
   fs.writeFileSync(dest,fs.readFileSync(dest,'utf8').replaceAll('192.168.1.20','127.0.0.2').replaceAll(':9999',':'+g).replaceAll(':9095',':'+t).replaceAll(':9093',':'+u));
 }
 const ctx=await chromium.launchPersistentContext('',{
   executablePath:process.env.PROBE_BROWSER,
   args:['--disable-extensions-except='+qa,'--load-extension='+qa,'--no-proxy-server','--host-resolver-rules=MAP dev.example.test 127.0.0.2:'+p],
   headless:true,channel:'chromium',timeout:15000,viewport:{width:430,height:600}
 });
 try{
  console.log('browser',ctx.browser().version());
  const sw=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker',{timeout:6000});
  const pg=ctx.pages()[0],other=await ctx.newPage();
  const opt=await ctx.newPage();
  for(const page of [pg,opt,other]){
   page.on('pageerror',e=>console.log('PAGE ERROR',e.message));
   page.on('console',msg=>{if(msg.type()==='error') console.log('BROWSER',msg.text().slice(0,550))})
  }
  await pg.goto(pm);await other.goto(pm);
  await pg.bringToFront();
  await opt.goto(new URL(sw.url()).origin==='null'?sw.url().replace('worker.js','popup.html'):new URL(sw.url()).origin+'/popup.html');
  const status=async()=>console.log(await opt.locator('body').innerText());
  const state=async()=>sw.evaluate(async()=>({binding:(await chrome.storage.session.get('binding')).binding,rules:(await chrome.declarativeNetRequest.getSessionRules()).length}));
  const click=async selector=>{
    await opt.evaluate(selector=>document.querySelector(selector).click(),selector);
    await opt.waitForTimeout(350);
  };
  const count=()=>log.filter(r=>r.method!=='OPTIONS');
  const url='/lr-purchase/subscribe/purchaseSubscribe/list?_t=1798250171&pageNo=1&pageSize=20';
  async function call(page,route=url,post=false,xhr=false){
    return page.evaluate(async({url,post,xhr})=>{
      const headers={'X-Access-Token':'fake-token','X-Tenant-Id':'1001','Content-Type':'application/json'};
      const body=post?JSON.stringify({quantity:5}):undefined,method=post?'POST':'GET';
      if(xhr)return new Promise(resolve=>{
        const x=new XMLHttpRequest();x.open(method,url);x.withCredentials=true;
        for(const key of Object.keys(headers))x.setRequestHeader(key,headers[key]);
        x.onload=()=>resolve(x.responseText);x.onerror=()=>resolve('error');x.send(body)
      })
      try{return await(await fetch(url,{method,headers,body,credentials:'include'})).text()}catch{return 'error'}
    },{url:gm+route,post,xhr});
  }
  await opt.waitForTimeout(240);
  await status();
  assert.equal(await sw.evaluate(()=>chrome.runtime.getManifest().name),'lr-chrome-debug');
  assert.equal(await opt.title(),'LR 本地联调');
  assert.equal(await opt.locator('.brand span').textContent(),'LR');
  console.log('PASS lr-chrome-debug manifest and popup');
  assert.equal(await opt.locator('#origin').textContent(),'http://dev.example.test');
  assert.equal(await opt.locator('#start').isEnabled(),true);
  const origins=await opt.evaluate(async()=>{
    const {pageOrigin}=await import('./routes.js');
    return ['http://dev.example.test/purchase/subscribe/SubscribeList','http://dev.example.test.bad.invalid','http://other.example.test','http://localhost:8080','http://192.168.1.20:8088/'].map(pageOrigin);
  });
  assert.deepEqual(origins,['http://dev.example.test','','','http://localhost:8080','http://192.168.1.20:8088']);
  console.log('PASS dev.example.test, localhost, LAN, exact hostname');
  assert.equal(await call(pg),'gw');
  assert.equal((await state()).rules,0);
  await click('#start');await status();console.log(await state());
  assert.equal((await state()).rules,3);
  assert.equal((await state()).binding.origin,'http://dev.example.test');
  assert.equal(await call(pg,url,false,true),'local');
  assert.equal(count().at(-1).url,url.slice('/lr-purchase'.length));
  const n=count().length;
  assert.equal(await call(pg,'/lr-purchase/submit?q=a%20b&x=1&x=2',true),'local');
  assert.equal(count().length,n+1);
  assert.deepEqual(count().at(-1),{name:'local',url:'/submit?q=a%20b&x=1&x=2',method:'POST',body:'{"quantity":5}',token:'fake-token',tenant:'1001'});
  console.log('PASS POST once, query, body, token, tenant, XHR and Fetch');
  assert.equal(await call(other),'gw');
  assert.equal(await call(pg,'/lr-system/sys/test'),'gw');
  assert.equal(await call(pg,'/lr-purchase-old/list'),'gw');
  assert.equal(await call(pg,'/lr-product/detail'),'gw');
  await pg.reload();await opt.waitForTimeout(150);
  assert.equal(await call(pg),'local');
  console.log('PASS tab isolation, service boundaries and reload');
  await click('#rows .entry:nth-child(2) input[type=checkbox]');
  await click('#start');
  assert.equal(await call(pg,'/lr-product/detail'),'product');
  await click('#stop');
  assert.equal((await state()).rules,0);
  assert.equal(await call(pg),'gw');
  console.log('PASS hot enable and stop');
  await pg.goto(gm);
  await opt.reload();await opt.waitForTimeout(180);await click('#start');
  assert.equal(await call(pg,url,true,true),'local');
  console.log('PASS same origin gateway page');
  const before=count().length;
  await new Promise(resolve=>{local.close(resolve);local.closeAllConnections()});
  assert.equal(await call(pg,url,true),'error');assert.equal(count().length,before);
  console.log('PASS no fallback');
  await pg.goto(pm);await opt.waitForTimeout(300);
  assert.equal((await state()).rules,0);
  await opt.reload();await opt.waitForTimeout(150);await click('#start');
  assert.equal((await state()).rules,6);
  await pg.close();await opt.waitForTimeout(270);
  assert.equal((await state()).rules,0);
  console.log('PASS auto stop on origin change and tab close');
 }finally{await ctx.close()}
}
main().catch(e=>{console.error(e);console.error(log.slice(-4));process.exitCode=1}).finally(()=>{for(const s of [gw,local,product,site])s.close()})
