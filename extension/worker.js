import {validate,makeRules,pageOrigin,permissionsFor} from './routes.js';

const dnr = chrome.declarativeNetRequest;
let pending = Promise.resolve();
function serialize(job) {
  const current = pending.then(job);
  pending = current.catch(()=>{});
  return current;
}
async function active() {
  return (await chrome.storage.session.get('binding')).binding;
}
async function replace(addRules) {
  const existing = await dnr.getSessionRules();
  await dnr.updateSessionRules({removeRuleIds:existing.map(r=>r.id),addRules});
}
async function stop() {
  const previous = await active();
  await replace([]);
  await chrome.storage.session.remove('binding');
  if (previous) await chrome.action.setBadgeText({tabId:previous.tabId,text:''}).catch(()=>{});
}
async function start(message) {
  const {tabId,origin} = message;
  const rows = validate(message.rows);
  const tab = await chrome.tabs.get(tabId);
  if (!tab.active || pageOrigin(tab.url)!==origin) throw Error('页面已变化，请回到 dev 标签页重新打开插件。');
  const previous = await active();
  if (previous && previous.tabId!==tabId) throw Error('请先停止另一个标签页的联调。');
  if (!await chrome.permissions.contains({origins:permissionsFor(rows)})) throw Error('缺少访问目标地址的权限。');
  const rules = makeRules(tabId,origin,rows);
  await replace(rules);
  try {
    const binding = {tabId,origin,since:Date.now(),ids:rules.filter(r=>r.action.type==='redirect').map(r=>r.id)};
    await chrome.storage.session.set({binding});
    await chrome.storage.local.set({rows});
    await chrome.action.setBadgeBackgroundColor({tabId,color:'#087d67'});
    await chrome.action.setBadgeText({tabId,text:'ON'});
  } catch(e) {
    await stop();
    throw e;
  }
}
chrome.runtime.onMessage.addListener((message,sender,respond)=>{
  if (sender.url!==chrome.runtime.getURL('popup.html')) return;
  serialize(async()=>{
    if (message.type==='start') await start(message);
    else if(message.type==='stop') await stop();
    else throw Error('无法识别的操作。');
  }).then(()=>respond({ok:true}),e=>respond({error:e.message}));
  return true;
});
function stopIfBound(id) {
  serialize(async()=>{ if ((await active())?.tabId===id) await stop(); });
}
chrome.tabs.onRemoved.addListener(stopIfBound);
chrome.tabs.onReplaced.addListener((added,removed)=>stopIfBound(removed));
chrome.tabs.onUpdated.addListener((id,change,tab)=>{
  if (!change.url && change.status!=='loading') return;
  serialize(async()=>{
    const binding=await active();
    if (binding?.tabId===id && pageOrigin(change.url||tab.url)!==binding.origin) await stop();
  });
});
chrome.permissions.onRemoved.addListener(()=>serialize(stop));
chrome.runtime.onInstalled.addListener(()=>serialize(stop));
