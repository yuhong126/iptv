// 5gtv.js —— mytv / 酷9 JS 版（符合 mytv main(item) 规范）
// 源：广播电视直播中国 / CBN，两步签名取流，等价于原 PHP 脚本。
// 用法：javascript://<订阅地址>/5gtv.js?id=<resId>
// 频道表见同目录 频道表.txt；id 即 resId。
// 无写死签名：每次播放动态签发，缓存由 App 层处理（本脚本不落盘）。

/* ---- 纯 JS MD5（不依赖 CryptoJS，兼容 mytv QuickJS）---- */
function mgMd5(str) {
  function add(x,y){var lsw=(x&0xffff)+(y&0xffff);var msw=(x>>16)+(y>>16)+(lsw>>16);return (msw<<16)|(lsw&0xffff);}
  function rotl(x,n){return (x<<n)|(x>>>(32-n));}
  function cmn(q,a,b,x,s,t){return add(rotl(add(add(a,q),add(x,t)),s),b);}
  function ff(a,b,c,d,x,s,t){return cmn((b&c)|((~b)&d),a,b,x,s,t);}
  function gg(a,b,c,d,x,s,t){return cmn((b&d)|(c&(~d)),a,b,x,s,t);}
  function hh(a,b,c,d,x,s,t){return cmn(b^c^d,a,b,x,s,t);}
  function ii(a,b,c,d,x,s,t){return cmn(c^(b|(~d)),a,b,x,s,t);}
  var x=[], len=str.length, i;
  for(i=0;i<len;i++) x[i>>2]|=((str.charCodeAt(i)&255)<<((i%4)*8));
  x[len>>2]|=0x80<<((len%4)*8);
  x[(((len+8)>>6)<<4)+14]=len*8;
  var a=1732584193,b=-271733879,c=-1732584194,d=271733878;
  for(i=0;i<x.length;i+=16){
    var oa=a,ob=b,oc=c,od=d;
    a=ff(a,b,c,d,x[i],7,-680876936); d=ff(d,a,b,c,x[i+1],12,-389564586);
    c=ff(c,d,a,b,x[i+2],17,606105819); b=ff(b,c,d,a,x[i+3],22,-1044525330);
    a=ff(a,b,c,d,x[i+4],7,-176418897); d=ff(d,a,b,c,x[i+5],12,1200080426);
    c=ff(c,d,a,b,x[i+6],17,-1473231341); b=ff(b,c,d,a,x[i+7],22,-45705983);
    a=ff(a,b,c,d,x[i+8],7,1770035416); d=ff(d,a,b,c,x[i+9],12,-1958414417);
    c=ff(c,d,a,b,x[i+10],17,-42063); b=ff(b,c,d,a,x[i+11],22,-1990404162);
    a=ff(a,b,c,d,x[i+12],7,1804603682); d=ff(d,a,b,c,x[i+13],12,-40341101);
    c=ff(c,d,a,b,x[i+14],17,-1502002290); b=ff(b,c,d,a,x[i+15],22,1236535329);
    a=gg(a,b,c,d,x[i+1],5,-165796510); d=gg(d,a,b,c,x[i+6],9,-1069501632);
    c=gg(c,d,a,b,x[i+11],14,643717713); b=gg(b,c,d,a,x[i],20,-373897302);
    a=gg(a,b,c,d,x[i+5],5,-701558691); d=gg(d,a,b,c,x[i+10],9,38016083);
    c=gg(c,d,a,b,x[i+15],14,-660478335); b=gg(b,c,d,a,x[i+4],20,-405537848);
    a=gg(a,b,c,d,x[i+9],5,568446438); d=gg(d,a,b,c,x[i+14],9,-1019803690);
    c=gg(c,d,a,b,x[i+3],14,-187363961); b=gg(b,c,d,a,x[i+8],20,1163531501);
    a=gg(a,b,c,d,x[i+13],5,-1444681467); d=gg(d,a,b,c,x[i+2],9,-51403784);
    c=gg(c,d,a,b,x[i+7],14,1735328473); b=gg(b,c,d,a,x[i+12],20,-1926607734);
    a=hh(a,b,c,d,x[i+5],4,-378558); d=hh(d,a,b,c,x[i+8],11,-2022574463);
    c=hh(c,d,a,b,x[i+11],16,1839030562); b=hh(b,c,d,a,x[i+14],23,-35309556);
    a=hh(a,b,c,d,x[i+1],4,-1530992060); d=hh(d,a,b,c,x[i+4],11,1272893353);
    c=hh(c,d,a,b,x[i+7],16,-155497632); b=hh(b,c,d,a,x[i+10],23,-1094730640);
    a=hh(a,b,c,d,x[i+13],4,681279174); d=hh(d,a,b,c,x[i],11,-358537222);
    c=hh(c,d,a,b,x[i+3],16,-722521979); b=hh(b,c,d,a,x[i+6],23,76029189);
    a=hh(a,b,c,d,x[i+9],4,-640364487); d=hh(d,a,b,c,x[i+12],11,-421815835);
    c=hh(c,d,a,b,x[i+15],16,530742520); b=hh(b,c,d,a,x[i+2],23,-995338651);
    a=ii(a,b,c,d,x[i],6,-198630844); d=ii(d,a,b,c,x[i+7],10,1126891415);
    c=ii(c,d,a,b,x[i+14],15,-1416354905); b=ii(b,c,d,a,x[i+5],21,-57434055);
    a=ii(a,b,c,d,x[i+12],6,1700485571); d=ii(d,a,b,c,x[i+3],10,-1894986606);
    c=ii(c,d,a,b,x[i+10],15,-1051523); b=ii(b,c,d,a,x[i+1],21,-2054922799);
    a=ii(a,b,c,d,x[i+8],6,1873313359); d=ii(d,a,b,c,x[i+15],10,-30611744);
    c=ii(c,d,a,b,x[i+6],15,-1560198380); b=ii(b,c,d,a,x[i+13],21,1309151649);
    a=ii(a,b,c,d,x[i+4],6,-145523070); d=ii(d,a,b,c,x[i+11],10,-1120210379);
    c=ii(c,d,a,b,x[i+2],15,718787259); b=ii(b,c,d,a,x[i+9],21,-343485551);
    a=add(a,oa); b=add(b,ob); c=add(c,oc); d=add(d,od);
  }
  var hex='0123456789abcdef', out='', arr=[a,b,c,d];
  for(var j=0;j<4;j++) for(var k=0;k<4;k++){
    var byte=(arr[j]>>>(k*8))&255;
    out+=hex.charAt((byte>>4)&15)+hex.charAt(byte&15);
  }
  return out;
}

/* ---- 频道表：resId -> 名称 ---- */
var CH = {
  '30167': '川渝戏曲(cwjdHD)',
  '30181': '湘八1', '30182': '湘八2', '30183': '湘八3',
  '30188': '江苏城市(导播)', '30196': 'DBC-2',
  '30200': '江苏卫视(导播)', '30203': '江苏体育(导播)',
  '30204': '湖南经视(导播)', '30205': '江苏新闻(导播)',
  '30206': '村超', '30207': 'JC-1', '30209': 'JC-2',
  '30211': '备用2', '30212': '备用3',
  '30213': 'ChinaFTV-1', '30214': 'ChinaFTV-2', '30215': 'ChinaFTV-3',
  '30216': 'ChinaFTV-4', '30217': 'ChinaFTV-5',
  '30219': '备用4', '30220': '备用1',
  // 以下实测 dispatcher 403，仅保留备查
  '30058': '湖南经视', '30177': '浙江76', '30179': '三沙卫视',
  '30185': '重庆卫视', '30189': '江苏综艺', '30192': '江苏教育',
  '30193': '江西卫视', '30195': 'DBC-3', '30197': 'DBC-4', '30198': 'DBC-1'
};

function md5(s) {
  if (typeof CryptoJS !== 'undefined' && CryptoJS.MD5) {
    try { return CryptoJS.MD5(s).toString(); } catch (e) {}
  }
  return mgMd5(s);
}

function genSign(input, flag) {
  var ts = Math.floor(Date.now() / 1000);
  var charset = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
  var randLen = Math.floor(Math.random() * 8);
  if (randLen < 4) randLen += 4;
  var randStr = '';
  for (var i = 0; i < randLen; i++) randStr += charset.charAt(Math.floor(Math.random() * charset.length));
  var suffix = flag ? '01234ibcp9' : '0123456789';
  var s1 = input + '-' + ts + '-' + randStr + '-' + suffix;
  return ts + '-' + randStr + '-' + md5(s1);
}

function commonHeaders() {
  var deviceId = md5(String(Math.floor(Date.now() / 1000)));
  return [
    'charset: UTF-8',
    'channelId: cbn',
    'deviceType: 2048',
    'releaseVersion: 2.0.4',
    'releaseVersionCode: 204',
    'uId: ',
    'os: Android',
    'deviceId: ' + deviceId,
    'API-VERSION: 2',
    'orgCode: ',
    'token: ',
    'isGd: ',
    'User-Agent: okhttp/3.14.9',
    'Accept: */*',
    'Connection: keep-alive'
  ];
}

function req(url, method, headers, body) {
  if (typeof mytv !== 'undefined' && mytv.request) {
    return mytv.request(url, method, headers, body);
  }
  if (typeof ku9 !== 'undefined') {
    if (method === 'POST') return { body: ku9.post(url, headers, body) };
    return { body: ku9.get(url, headers) };
  }
  throw new Error('无可用网络接口');
}

function bodyOf(res) {
  if (!res) return '';
  if (typeof res === 'string') return res;
  return res.body || res.content || '';
}

function main(item) {
  var id = '';
  if (typeof item === 'string') id = item;
  else if (item && typeof item === 'object') {
    if (item.id !== undefined && item.id !== null) id = String(item.id);
    else if (item.url) {
      var mm = /(?:^|[?&])id=([^&#]+)/.exec(String(item.url));
      if (mm) id = decodeURIComponent(mm[1]);
    }
  }
  id = id.replace(/\D/g, '');
  if (!id) id = '30167';
  var name = CH[id] || ('resId=' + id);

  // 第一步：资源鉴权
  var h1 = commonHeaders().concat([
    'sign: ' + genSign('/v1/resourceProductRightsAuth', true),
    'Host: saleservice.5gtv.com.cn',
    'Content-Type: application/json'
  ]);
  var payload = JSON.stringify({ resId: id, resourceStreamId: id });
  var r1, j1;
  try {
    r1 = req('https://saleservice.5gtv.com.cn/v1/resourceProductRightsAuth', 'POST', h1, payload);
    j1 = JSON.parse(bodyOf(r1));
  } catch (e) {
    return { url: '', error: '5gtv 鉴权失败: ' + (e.message || e) };
  }
  if (!j1.data || !j1.data.url) {
    return { url: '', error: '5gtv 鉴权无地址(code=' + j1.code + ',msg=' + (j1.msg || '') + ')' };
  }
  var firstUrl = j1.data.url + '&t=1&v=204';

  // 第二步：dispatcher 换最终 m3u8
  var uri;
  try {
    var u = new URL(firstUrl);
    uri = u.pathname + u.search;
  } catch (e) {
    var mm = /^https?:\/\/[^/]+(\/[^#]*)/.exec(firstUrl);
    uri = mm ? mm[1] : firstUrl;
  }
  var hostM = /^https?:\/\/([^/]+)/.exec(firstUrl);
  var host = hostM ? hostM[1] : 'live-dispatcher.5gtv.com.cn';
  var h2 = commonHeaders().concat([
    'sign: ' + genSign(uri, true),
    'Host: ' + host
  ]);
  var r2, j2;
  try {
    r2 = req(firstUrl, 'GET', h2, null);
    j2 = JSON.parse(bodyOf(r2));
  } catch (e) {
    return { url: '', error: '5gtv 取流失败: ' + (e.message || e) };
  }
  if (!j2.data || !j2.data.url) {
    return { url: '', error: '5gtv 该频道被限制(403): ' + name };
  }
  var finalUrl = j2.data.url;
  return { url: finalUrl, userAgent: 'okhttp/3.14.9' };
}
