export const gateway = 'http://192.168.1.20:9999';
export const defaults = [
  {service: 'lr-purchase', address: '127.0.0.1:9095', enabled: true},
  {service: 'lr-product', address: '127.0.0.1:9093', enabled: false},
  {service: 'lr-wms', address: '192.168.1.20:9094', enabled: false}
];

function privateIP(host) {
  const parts = host.split('.');
  if (parts.length !== 4 || parts.some(x => !/^(0|[1-9]\d{0,2})$/.test(x) || Number(x)>255)) return false;
  const [a,b] = parts.map(Number);
  return a===127 || a===10 || (a===172 && b>=16 && b<=31) || (a===192 && b===168);
}

export function pageOrigin(url) {
  try {
    const u = new URL(url);
    if (u.protocol === 'http:' && (u.hostname === 'dev.example.test' || u.hostname === 'localhost' || privateIP(u.hostname))) return u.origin;
  } catch {}
  return '';
}

export function validate(rows) {
  if (!Array.isArray(rows) || !rows.length || rows.length>12) throw Error('请保留 1 到 12 条服务配置。');
  const seen = new Set();
  return rows.map((row,i)=>{
    const service = row.service.trim();
    const prefix = '第 '+(i+1)+' 行';
    if (!/^lr-[a-z0-9][a-z0-9-]{0,47}$/.test(service)) throw Error(prefix+'的服务名请用 lr- 加小写字母、数字或短横线。');
    if (seen.has(service)) throw Error('服务名重复，请检查 '+service+'。');
    seen.add(service);
    const match = row.address.trim().match(/^(localhost|[0-9.]+):([1-9]\d{0,4})$/);
    if (!match || Number(match[2])>65535) throw Error(prefix+'请填写 IP:端口，端口为 1 到 65535。');
    const ip = match[1]==='localhost' ? '127.0.0.1' : match[1];
    if (!privateIP(ip)) throw Error(prefix+'只支持本机或局域网 IPv4 地址。');
    const address = ip+':'+match[2];
    if (gateway==='http://'+address) throw Error(prefix+'不能指回原网关。');
    return {service,address,enabled:row.enabled===true};
  });
}

export function permissionsFor(rows) {
  return [...new Set(rows.filter(r=>r.enabled).map(r=>'http://'+r.address.split(':')[0]+'/*'))];
}

const escape = value => value.replace(/[.*+?^$()|[\]\\]/g,'\\$&');
const set = (header,value) => ({header,operation:'set',value});
const allowedHeaders = [
  'Content-Type','Accept','X-Access-Token','X-Tenant-Id','Tenant-Id','X-Sign','X-Timestamp',
  'X-Version','X-Low-App-ID','X-Requested-With','X-Request-Id','X-Locale','X-Client-Id',
  'Cache-Control','Pragma','If-Modified-Since','If-None-Match'
].join(', ');

export function makeRules(tabId, origin, rows) {
  if (!Number.isInteger(tabId) || tabId<0 || !pageOrigin(origin)) throw Error('请在 dev 页面打开插件。');
  const active = validate(rows).filter(row=>row.enabled);
  if (!active.length) throw Error('请至少勾选一个服务。');
  const scope = {tabIds:[tabId], initiatorDomains:[new URL(origin).hostname],resourceTypes:['xmlhttprequest']};
  // 跨源请求再次跨源重定向时，Chromium 序列化后的 Origin 是 null。
  const cors = [set('Access-Control-Allow-Origin',origin===gateway?origin:'null'),
    set('Access-Control-Allow-Credentials','true')];
  const rules = [];
  const targets = new Set();
  for (const {service,address} of active) {
    const target = new URL('http://'+address).origin;
    if (target===origin) throw Error('请在 dev 前端开启联调，目标不能是网页本身。');
    rules.push({
      id: rules.length+1, priority: 10,
      condition:{...scope, regexFilter:'^'+escape(gateway)+'/'+service+'([/?].*)?$',isUrlFilterCaseSensitive:true},
      action:{type:'redirect',redirect:{regexSubstitution:target+'\\1'}}
    });
    if (targets.has(target)) continue;
    targets.add(target);
    const urlFilter = '|'+target+'/';
    // 预检在跨域重定向后没有原始 initiator。仅匹配当前标签页、目标端口和 OPTIONS。
    rules.push({
      id: rules.length+1,
      condition:{tabIds:[tabId],urlFilter,requestMethods:['options'],resourceTypes:['xmlhttprequest','other']},
      action:{type:'modifyHeaders', responseHeaders:[...cors,
        set('Access-Control-Allow-Methods','GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS'),
        set('Access-Control-Allow-Headers',allowedHeaders),
        set('Access-Control-Max-Age','0')]}
    });
    rules.push({
      id: rules.length+1,
      condition:{...scope,urlFilter,excludedRequestMethods:['options']},
      action:{type:'modifyHeaders',responseHeaders:[...cors,
        set('Access-Control-Expose-Headers','Content-Disposition, X-Request-Id'),
        set('Cache-Control','no-store')]}
    });
  }
  return rules;
}
