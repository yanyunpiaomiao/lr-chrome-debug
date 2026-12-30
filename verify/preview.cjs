const {chromium} = require('playwright-core'),path=require('node:path');
(async()=>{
const ext=path.resolve(__dirname,'../extension');
const ctx=await chromium.launchPersistentContext('',{executablePath:process.env.PROBE_BROWSER,headless:true,channel:'chromium',args:['--disable-extensions-except='+ext,'--load-extension='+ext,'--no-proxy-server','--host-resolver-rules=MAP dev.example.test 127.0.0.2'],viewport:{width:430,height:600}});
try{
 const sw=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker',{timeout:5000});
 const pg=ctx.pages()[0],popup=await ctx.newPage();
 await pg.route('http://dev.example.test/**',route=>route.fulfill({contentType:'text/html',body:'<html>Test</html>'}));
 await pg.goto('http://dev.example.test/purchase/subscribe/SubscribeList');await pg.bringToFront();
 await popup.goto(sw.url().replace('worker.js','popup.html'));await popup.waitForTimeout(400);
 await popup.locator('body').screenshot({path:path.join(__dirname,'../preview.png')});
 const sample=await popup.evaluate(async()=>{
 const routes=await import('./routes.js');
 const rules=routes.makeRules(1,'http://dev.example.test',routes.defaults);
 const {regexFilter}=rules[0].condition;
 const {regexSubstitution}=rules[0].action.redirect;
 const url='http://192.168.1.20:9999/lr-purchase/subscribe/purchaseSubscribe/list?_t=1798250171&pageNo=1&pageSize=20';
 return url.replace(new RegExp(regexFilter),regexSubstitution.replace('\\1','$1'))
 });
 console.log('sample',sample)
}finally{await ctx.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
