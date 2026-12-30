import {defaults,gateway,pageOrigin,permissionsFor,validate} from './routes.js';

const $ = id => document.getElementById(id);
let tab, origin, binding, busy;
$('gateway').textContent=gateway;
function notice(text,fail=false) {
  $('message').textContent=text;
  $('message').classList.toggle('error',fail);
}
function append(item) {
  const row=$('item').content.firstElementChild.cloneNode(true);
  const [check,name,target]=row.querySelectorAll('input');
  check.checked=item.enabled;
  name.value=item.service;
  target.value=item.address;
  row.querySelector('button').onclick=()=>{row.remove();edited()};
  $('rows').append(row);
  return row;
}
function readRows(){
  return validate([...$('rows').children].map(row=>{
    const [check,name,target]=row.querySelectorAll('input');
    return {service:name.value,address:target.value,enabled:check.checked};
  }));
}
function edited(){
  $('add').disabled=$('rows').childElementCount>=12;
  notice(binding?'修改尚未应用，原规则仍然生效。':'只填写可信的服务地址，请求可能携带登录信息。');
}
$('add').onclick=()=>{
  const row=append({service:'lr-',address:'127.0.0.1:',enabled:true});
  row.querySelector('input[type=text]').focus();
  edited();
};
$('rows').oninput=edited;
function buttons(){
  const here=binding?.tabId===tab?.id && !!binding;
  const elsewhere=binding && !here;
  $('state').textContent=here?'联调中':elsewhere?'其他页联调中':'未启用';
  $('state').classList.toggle('on',!!binding);
  $('start').textContent=here?'应用修改':'在当前页启用';
  $('start').disabled=!!(busy||!origin||elsewhere);
  $('stop').hidden=!binding;
  $('stop').disabled=!!busy;
  $('stop').textContent=elsewhere?'停止其他页联调':'停止联调';
  $('add').disabled=!!busy||$('rows').childElementCount>=12;
  for (const input of $('rows').querySelectorAll('button,input')) input.disabled=!!busy;
}
async function refresh(){
  const [current]=await chrome.tabs.query({active:true,currentWindow:true});
  tab=current;
  origin=pageOrigin(tab?.url);
  $('origin').textContent=origin||'请打开 dev.example.test';
  ({binding}=await chrome.storage.session.get('binding'));
  const {rows=defaults}=await chrome.storage.local.get('rows');
  $('rows').replaceChildren();
  rows.forEach(append);
  buttons();
  if(binding && binding.tabId!==tab?.id) return notice('另一个标签页正在联调。如需切换，请先停止。');
  if(!origin) return notice('请打开 http://dev.example.test、HTTP 内网 IP 或 localhost 页面。',true);
  if(!binding) return notice('请确认目标地址可信，登录信息会随请求发送。');
  notice('已生效。目标连接失败时不会自动切回 dev。');
  try {
    const {rulesMatchedInfo}=await chrome.declarativeNetRequest.getMatchedRules({tabId:tab.id,minTimeStamp:binding.since});
    const count=rulesMatchedInfo.filter(r=>binding.ids.includes(r.rule.ruleId)).length;
    $('note').textContent='本轮命中 '+count+' 次 · 关闭标签页自动停止';
  } catch {}
}
async function apply(start){
  if(busy) return;
  busy=true;
  try {
    let payload={type:'stop'};
    if(start){
      const rows=readRows();
      const origins=permissionsFor(rows);
      if(!origins.length) throw Error('请至少勾选一个服务。');
      if(!await chrome.permissions.request({origins})) throw Error('未授予目标地址访问权限，未应用修改。');
      payload={type:'start',tabId:tab.id,origin,rows};
    }
    buttons();
    const response=await chrome.runtime.sendMessage(payload);
    if(!response?.ok) throw Error(response?.error||'操作未完成，请重新打开插件。');
    $('note').textContent='关闭标签页后自动停止';
    await refresh();
    if(!start) notice('已停止，后续请求走原网关。');
  }catch(e){notice(e.message,true)}
  finally{busy=false;buttons()}
}
$('start').onclick=()=>apply(true);
$('stop').onclick=()=>apply(false);
refresh().catch(e=>notice(e.message,true));
