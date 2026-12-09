/* ============================================================
 * 新疆广播电视台 / 丝路视听 (xjtvs.com.cn) · mytv 直播源  [修复版]
 * 基于 mytv 官方 xj.js，修复官网 2026-11 签名协议升级导致的
 * 「签名Token已失效 / 播放不了」。
 *
 * 用法：
 *   新疆卫视,javascript://<本文件地址>?id=xjws
 *   新疆维语新闻,javascript://<本文件地址>?id=xjwyzh
 *   新疆哈语新闻,javascript://<本文件地址>?id=xjhyzh
 *   新疆综艺,javascript://<本文件地址>?id=xjzy
 *   新疆维语影视,javascript://<本文件地址>?id=xjwyys
 *   新疆体育健康,javascript://<本文件地址>?id=xjtyjk
 *   新疆少儿,javascript://<本文件地址>?id=xjse
 *
 * 修复点：官网新增 PoW(x/ts/hash) 参数 + token/guid 变形签名；
 * 盐值表换成官网 xjtvs 前端当前在用的一套（60 组，含今日）。
 * 5 个在播频道实测 m3u8+TS 200（综艺/维语影视官网自身停播）。
 * 2026-12-09 追加：静态盐表过期后会自动抓官网 bundle 解当天盐值，
 * 「续期盐值表.bat」从必做降级为可选（官网混淆结构大改时仍需更新解码器）。
 * ============================================================ */

var XJ_API = 'https://slstapi.xjtvs.com.cn/';
var XJ_PATH = 'api/TVLiveV100/TVChannelList';
var XJ_REFER = 'https://www.xjtvs.com.cn/';
var XJ_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
var XJ_HEADERS = ['User-Agent: ' + XJ_UA, 'Referer: ' + XJ_REFER, 'Origin: https://www.xjtvs.com.cn'];

/* 官网频道 id（与作者版一致）*/
var XJ_CH = { xjws:1, xjwyzh:3, xjhyzh:4, xjzy:16, xjwyys:17, xjtyjk:21, xjse:23 };

/* RSA 公钥模数（官网与作者版相同）*/
var XJ_RSA_N = '93f5c257ac8165333db25963657ab9ff69fd74c1a4b6a7013e84c5d45f378ceef162b7550d5179f4013d9175eccb5d3d3f6dcaf4fd0f6889a69be059f7e798536538afa92283aeafbd22792e79083a96fcfe0fec4d64491aee2287aa4511077058d8f862e050887458d5ac868e230889c9ab580f42657fdab6937c8ec0c408ee224736b791efb9ceb702254827ac2001cfa3c7fd26916e1f30469a863248d07801e261daba7ab22f2325a17fdacb34e2b64d8147414d493b6b4159060beaa0b5eaa97043c9110116d0a66201037ecb9d460251d03803ace70df9a40c4422f66827723ca3e7dd553d6a5fd91ca72e4dd22600c214f1d51acc0e36533a949396d7';
var XJ_RSA_E = 65537n;

/* 官网盐值表 [日期, random_string, random_number]，2026-12-07 ~ 2027-02-04 */
var XJ_SALT = [
['2026-12-07','uDi6dklhu6wAOIFzGvnhqj1yPmZyxZgIrRztJv9U3EDoQwG0',20],
['2026-12-08','bdcFw6K2m0nynnWy215XZF60uVD26IviTs0i3PMopsJJami8',28],
['2026-12-09','O40dkEfK8P6md7saVLNCBGxtsY2TYR9KSs8zOUn7EHUeSzqh',28],
['2026-12-10','AVoGhzTcwVAayOZ6mj7LW6VLij4UYISYrWQPl7bcXWWrkWuS',29],
['2026-12-11','emdwg1vCGC7roLE3HgxMWycxBZmlsNNF4M23cQLtNQR88sFB',13],
['2026-12-12','DxENCzRDozpGmsrcMvnsHDyMpD5wF1QyZsgWceHacOyEv5jX',4],
['2026-12-13','PzcBpjF8G4UZkA6Z0hweu9eivFDRdOqU6mJy3SigeNAmUqbH',13],
['2026-12-14','ExdZ7Kbii0minh1Fc5SgbDvHwmT5zufibitsaJ0gc2XZy9GB',11],
['2026-12-15','VRDDunQI6ZwEnbp2MVSFMPaIUQe34zOrH6A8t0w5X8mQ2QOr',4],
['2026-12-16','nrhddMgI5RXsmV0HMCvbP5IXY5H2NE53KAbgUSJ07oOurBuC',6],
['2026-12-17','Fgq7P0ugstpfAPf0xuuaGlW7M7pZrJI11U0K3JlJz7sr02Rr',28],
['2026-12-18','ClCYlxjjdRUAGQsOlhi413dpeO8p5XTB9d8RcKf2qZlIussZ',18],
['2026-12-19','Wudop4J13tu6FOI9qCR2Dq2Bhe9QMvdFkf3noXs2huVDYZEX',25],
['2026-12-20','xOwb76Ps5x36rQDhVVYQK3jOAwz3EkVBScbcy99Z2pMxQ8MO',4],
['2026-12-21','nS0tbiWBJU33sZQw4a5Ym8DdVFl1sRZdu0xAY16XcXWkjrQg',7],
['2026-12-22','XJCSvCDKu5mjmRrepw1eH8bzbZygDyCUvpAnuNtZV87fyd8I',5],
['2026-12-23','hCuZfIlW06rfmbzqibQDvO2c9CKc23pcQKEeEitFR8sS6Slb',19],
['2026-12-24','nXyICRCOyMwvvU24F4uzYfl0eBxp89jD0F1JNpeDtr12jM8o',25],
['2026-12-25','cxfvcfMscIMKVozkneflBPtVmHGZ1CJtEqRMqbitZ1PT6Y3B',26],
['2026-12-26','QTgsL0W4rnGKc5Bx1ocaylvthUxBPtzWAohXtY3bv4dJSh3s',4],
['2026-12-27','Kwb72YIh2JHUZnamC8BIokqIneZWWNeimZJ0a5cDYab75iwE',27],
['2026-12-28','Ub4ZMuL2bmJxep6d9HRbSjyI0bJ9wrfj5lxcmlMk8K4xDjuo',6],
['2026-12-29','MqqHAkXjh6Ln6cuNVBRizkJrZqQspZoFKIt9iGre90k8ffKh',12],
['2026-12-30','YwUgL0l7EoP7KRRNhWm4nRpjLikiczyHTi2FZuOpmi5SLAZL',1],
['2026-12-31','X6468YiHfH4KvaNkWreib1xLqeofBZ9Gs9BlwwVvmOIbghy8',29],
['2027-01-01','WirMlIBmVK9FadZlyJMaNhGOFdA5LqQMyIVcuq127ICEegdv',6],
['2027-01-02','NhwC1RpBm5hQV52nmHuVgeOAuTUTAZ9qXLaxWfvd3cbURb41',2],
['2027-01-03','pENY6o22OzPHeT0uFtIg5xyM2rxIFcinUuGFJHze2tnLctoj',4],
['2027-01-04','t0BZQtWESW8H94JRND4vvfY4UgeMlpkCvjETgrWI0664c583',15],
['2027-01-05','dyrMIWXb2LnjjZdop0gRptFHtOqpY0xu9DEJdYt39vtQlqAV',15],
['2027-01-06','5R8sapRETqRsGVLDVzOcWD7JJ2mb4QBH3eTouLzlLTwFTCaa',30],
['2027-01-07','jN5zp4xFDRZOFdeTGSd1SsJVubOCkNtfj0C8G4as7WmdpwCo',11],
['2027-01-08','D8NyHKByLitbmGTWNDFptSeHkJI5AD3NfkH58Zml7PDu3Ust',19],
['2027-01-09','BbRDROA71P1JpTFvsll9uxIBkdRHOPNAPKAHCw6ozsbUEWAu',13],
['2027-01-10','kiRtF8KiDHJSg2uA0b7vtl49LVoydBkILjXPvjdiwFmuZzhe',9],
['2027-01-11','xiyeRkBi7nbc3q74M2FtvfrXJ8QPWzvNW20CVKmqwHEh7CFt',10],
['2027-01-12','qsgmI7bGXpVQYX4v4HNxkstuYMRAD9IbvITxTHdnbx503Tr3',17],
['2027-01-13','Wj53KZTbKwP18Os1OVXXkBfCi1d06yxtsd81SkDAJSLi5gOL',2],
['2027-01-14','psS16UXmM6DGlzUQSl2BaiVqdv2w3IKEksbzTEYXlSLBUT2Q',15],
['2027-01-15','XjzUy1yJeZ33OUbJAWOthlfHlbDZg1abe7iH2M7iEnyP4Bhe',18],
['2027-01-16','cV2pohEqLrsjKWZqoGfhgVRaTpIAwkIvxFkENseNXFKVQLR7',21],
['2027-01-17','8jiLHbdLDzdGNKtKYFCxwckFDFYGRaQLsZcJ8VvEw3Pk1AVl',30],
['2027-01-18','j7BVz5DZclip7hoe8pyGCjR74LMeEroCWrQ0eOaSe0F0LlTw',27],
['2027-01-19','tbPJJXphRSeEbV0EfFSLpWwkivTPFd7hHifj5baLhODPxA0L',7],
['2027-01-20','aiUB8MXkNRaHQBVuW40xq591IiiPLvmOXg0PCE9BXjPFxd4E',7],
['2027-01-21','z2n8EgRWyl7PM7KzPTbqhaunadiIMp0NcxALd7MrFvQ9Obso',30],
['2027-01-22','KBQE4e3lNKla1KuhFURoadTaWRQfBg7orYMPHilmqggU5aYs',6],
['2027-01-23','aboQuI2n8LnaP3R0ijAdHilCaQ7X8HjxychsCmR3rCNYZ1jP',21],
['2027-01-24','Izj2qaUjmdDe7ND7Vlh3YIWKRZGIabN8IDaGSUfaAtZQWhML',12],
['2027-01-25','5jFgwCngaIUzzVOUOfX2ytzsM7q2gDyeV9fJwWl3wGg6ooVP',22],
['2027-01-26','IpkZOfb6VYSwaDJpVmmgrtu7CURhcWmvLen4oDMdCUVRs4gg',1],
['2027-01-27','y2KEFYgWtlH41jBo7P8FFHTXXUMsSLDMj31jZ7BmFHGxMtUH',18],
['2027-01-28','vAsro3p2RF4xk2EsSOnH8n8LP4xnnSZ3UicC8aYYH8tncdPf',30],
['2027-01-29','etAllT0a7DmceMo3BgAlDrcdG7QwIJBr4pBbKpgbNDoT9P8x',26],
['2027-01-30','uNclTmQ5smGQNPT3Fk1282yrFf51rUclIxZr229xRlnKglEa',12],
['2027-01-31','h2fvLxwBPoKPjAjGRI3PJrMOUnif1d58Pbz5dF5txw0zuuIU',26],
['2027-02-01','utnN0XjHdeV2QOxELy9bQig3yCmAco6Zf0snwtoNQtZq5QDb',15],
['2027-02-02','vDFGhk8cP7FHm6EacGDJ5mondnIbWa6MmsXc8eWLJ4K7e9dK',20],
['2027-02-03','f7xKPSnGtQCx5cBOS99KxkeYPIeSSIgiz8JVI5jofvb4b8vO',14],
['2027-02-04','ZDWWu9bGineuu5tArZJEcdlKG6cb6vX5om457Sa86oD2SqFz',5]
];

/* 北京日期 YYYY-MM-DD */
function xjDate(){
  var d = new Date(Date.now() + 8*3600*1000);
  var m = d.getUTCMonth()+1, day = d.getUTCDate();
  return d.getUTCFullYear()+'-'+(m<10?'0':'')+m+'-'+(day<10?'0':'')+day;
}
/* ---- 官网 bundle 动态解码：静态表过期时自动抓当天盐值 ---- */
/* 计算混淆表达式：支持 parseInt(n(数字)) / n(数字) / 四则运算 / 括号 */
function xjEvalObfExpr(src, S, PI){
  var pos = 0;
  function skip(){ while (pos < src.length && /\s/.test(src.charAt(pos))) pos++; }
  function primary(){
    skip();
    if (src.charAt(pos) === '(') {
      pos++;
      var v = add();
      skip();
      if (src.charAt(pos) === ')') pos++;
      return v;
    }
    var m = /^parseInt\(\s*([A-Za-z_$][\w$]*)\s*\(\s*(\d+)\s*\)\s*(?:,\s*\d+\s*)?\)/.exec(src.substring(pos));
    if (m) { pos += m[0].length; return PI(S(parseInt(m[2],10))); }
    m = /^([A-Za-z_$][\w$]*)\s*\(\s*(\d+)\s*\)/.exec(src.substring(pos));
    if (m) { pos += m[0].length; return PI(S(parseInt(m[2],10))); }
    m = /^\d+/.exec(src.substring(pos));
    if (m) { pos += m[0].length; return parseInt(m[0],10); }
    throw new Error('bad expr at ' + pos);
  }
  function unary(){
    skip();
    if (src.charAt(pos) === '-') { pos++; return -unary(); }
    if (src.charAt(pos) === '+') { pos++; return unary(); }
    return primary();
  }
  function mul(){
    var v = unary();
    while (true) {
      skip();
      var c = src.charAt(pos);
      if (c === '*' || c === '/') { pos++; var r = unary(); v = (c === '*') ? v*r : v/r; }
      else break;
    }
    return v;
  }
  function add(){
    var v = mul();
    while (true) {
      skip();
      var c = src.charAt(pos);
      if (c === '+' || c === '-') { pos++; var r = mul(); v = (c === '+') ? v+r : v-r; }
      else break;
    }
    return v;
  }
  return add();
}

/* 从官网前端 bundle 解出 [日期, random_string, random_number] 数组 */
function xjDecodeSalt(bundle){
  if (!bundle || bundle.indexOf('const S=jh;') < 0 || bundle.indexOf('const ms=') < 0) return null;
  try {
    var seg = bundle.substring(bundle.indexOf('const S=jh;'));
    var fnMatch = /function\s+([A-Za-z_$][\w$]*)\s*\(\)\s*\{\s*const\s+t\s*=\s*\[/.exec(seg);
    if (!fnMatch) return null;
    var lb = seg.indexOf('[', fnMatch.index), depth = 0, le = -1;
    for (var i=lb;i<seg.length;i++){
      if (seg.charAt(i) === '[') depth++;
      else if (seg.charAt(i) === ']') { depth--; if (depth === 0) { le = i; break; } }
    }
    if (le < 0) return null;
    var arr = JSON.parse(seg.substring(lb, le+1));
    var sAlias = /const\s+S\s*=\s*([A-Za-z_$][\w$]*)\s*;/.exec(seg);
    if (!sAlias) return null;
    var realFn = sAlias[1];
    var jhMatch = new RegExp('function\\s+'+realFn+'\\s*\\([^)]*\\)\\s*\\{\\s*return\\s+\\w+\\s*=\\s*\\w+\\s*-\\s*(\\d+)').exec(seg);
    if (!jhMatch) return null;
    var BASE = parseInt(jhMatch[1],10);
    function S(k){ return arr[k-BASE]; }
    function PI(v){ var m = /^\s*(-?\d+)/.exec(''+v); return m ? parseInt(m[1],10) : 0; }
    var rotMatch = /\(function\(t,e\)\{[\s\S]*?\}\)\(\s*([A-Za-z_$][\w$]*)\s*,\s*(\d+)\s*\)/.exec(seg);
    if (!rotMatch) return null;
    var TARGET = parseInt(rotMatch[2],10);
    var rotHead = seg.indexOf('(function(t,e)');
    var ifPos = seg.indexOf('if(', rotHead);
    var eqPos = seg.indexOf('===e', ifPos);
    if (ifPos < 0 || eqPos < 0) return null;
    var exprSrc = seg.substring(ifPos+3, eqPos);
    var hit = false;
    for (var k=0;k<arr.length*3;k++){
      var val = NaN;
      try { val = xjEvalObfExpr(exprSrc, S, PI); } catch(e) {}
      if (val === TARGET) { hit = true; break; }
      arr.push(arr.shift());
    }
    if (!hit) return null;

    var objRe = /const\s+([A-Za-z_$][\w$]*)\s*=\s*\{\};/g;
    var names = [], mm;
    while ((mm = objRe.exec(seg))) names.push(mm[1]);
    var rows = [];
    for (var n=0;n<names.length;n++){
      var name = names[n];
      var esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      var re = new RegExp(esc+'(?:\\.(?:([A-Za-z_$][\\w$]*)|S\\((\\d+)\\))|\\[S\\((\\d+)\\)\\])\\s*=\\s*("[^"]*"|S\\(\\d+\\)|-?\\d+)\\s*[,;]', 'g');
      var d = {}, a;
      while ((a = re.exec(seg))) {
        var prop = a[1] || (a[2] ? S(parseInt(a[2],10)) : S(parseInt(a[3],10)));
        var raw = a[4], v2;
        if (raw.charAt(0) === '"') v2 = raw.substring(1, raw.length-1);
        else if (/^S\(\d+\)$/.test(raw)) v2 = S(parseInt(raw.substring(2, raw.length-1),10));
        else v2 = parseInt(raw,10);
        d[prop] = v2;
      }
      if (d.date && d.random_string && typeof d.random_number === 'number')
        rows.push([d.date, d.random_string, d.random_number]);
    }
    var seen = {}, uniq = [];
    for (var u=0;u<rows.length;u++){
      if (!seen[rows[u][0]]) { seen[rows[u][0]] = 1; uniq.push(rows[u]); }
    }
    uniq.sort(function(a,b){ return a[0] < b[0] ? -1 : (a[0] > b[0] ? 1 : 0); });
    return uniq.length ? uniq : null;
  } catch(e) { return null; }
}

/* 静态表没有今天时，实时抓官网 JS 解出今天的盐值 */
function xjFetchLiveSalt(date){
  try {
    var html = mytv.get('https://www.xjtvs.com.cn/column/tv/434', XJ_HEADERS);
    if (!html) return null;
    var re = /\/_nuxt\/[A-Za-z0-9_-]+\.js/g, m, seen = {}, files = [];
    while ((m = re.exec(html))) {
      var f = m[0];
      if (!seen[f]) { seen[f] = 1; files.push(f); }
    }
    for (var i=0;i<files.length;i++){
      var bundle = mytv.get('https://www.xjtvs.com.cn'+files[i], XJ_HEADERS);
      if (!bundle || bundle.indexOf('const S=jh;') < 0 || bundle.indexOf('const ms=') < 0) continue;
      var rows = xjDecodeSalt(bundle);
      if (!rows) continue;
      for (var j=0;j<rows.length;j++){
        if (rows[j][0] === date) return rows[j];
      }
    }
  } catch(e) {}
  return null;
}

/* 按日期取盐值：先查静态表；没有则实时抓官网；再没有则取 <= 今天的最近一条 */
function xjGetSalt(){
  var date = xjDate();
  for (var i=0;i<XJ_SALT.length;i++){
    if (XJ_SALT[i][0] === date) return XJ_SALT[i];
  }
  var live = xjFetchLiveSalt(date);
  if (live) return live;
  var pick = XJ_SALT[0];
  for (var j=0;j<XJ_SALT.length;j++){
    if (XJ_SALT[j][0] <= date) pick = XJ_SALT[j];
  }
  return pick;
}
/* token = random_string 去掉第 num 位 */
function xjToken(saltRow){
  var s = saltRow[1], n = saltRow[2];
  return s.substring(0,n) + s.substring(n+1);
}
/* BigInt 模幂 */
function xjModPow(b,e,m){
  var r=1n; b%=m;
  while(e>0n){ if(e&1n) r=r*b%m; b=b*b%m; e>>=1n; }
  return r;
}
/* RSA PKCS#1 v1.5 加密 -> base64（与官网/作者版一致）*/
function xjRsaB64(text){
  var bytes=[];
  for(var i=0;i<text.length;i++) bytes.push(text.charCodeAt(i)&255);
  var KEYLEN=XJ_RSA_N.length/2;  // 256
  var buf=[0,2];  // PKCS#1 v1.5 类型块
  var need=KEYLEN-bytes.length-3;
  for(var j=0;j<need;j++) buf.push(Math.floor(Math.random()*254)+1);
  buf.push(0);    // 分隔符
  for(var k=0;k<bytes.length;k++) buf.push(bytes[k]);
  var x=0n; for(var q=0;q<buf.length;q++) x=(x<<8n)|BigInt(buf[q]);
  var c=xjModPow(x,XJ_RSA_E,BigInt('0x'+XJ_RSA_N));
  var KEYLEN=XJ_RSA_N.length/2;  // 256 字节 = 2048 位
  var out=new Array(KEYLEN).fill(0);
  for(var t=KEYLEN-1;t>=0;t--){ out[t]=Number(c&255n); c>>=8n; }
  var B64='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/', s='';
  for(var p=0;p<out.length;p+=3){
    var a=out[p], b2=p+1<out.length?out[p+1]:0, c2=p+2<out.length?out[p+2]:0;
    s+=B64.charAt(a>>2)+B64.charAt(((a&3)<<4)|(b2>>4))+
       (p+1<out.length?B64.charAt(((b2&15)<<2)|(c2>>6)):'=')+
       (p+2<out.length?B64.charAt(c2&63):'=');
  }
  return s;
}
/* PoW: 找 x 使 SHA256(ts+x) 前 3 个 hex=0 */
function xjPow(ts){
  var x=0, h='';
  do { h=CryptoJS.SHA256(''+ts+x).toString(); x++; }
  while (h.substring(0,3)!=='000');
  return { x:x-1, hash:h };
}
/* 生成签名后的频道列表 URL */
function xjSignedUrl(cb){
  var salt=xjGetSalt(), token=xjToken(salt), num=salt[2];
  var guid=Date.now().toString(36)+'-'+Math.random().toString(36).substring(2,9);
  var f=guid.substring(0,11)+'c'+guid.substring(12);  // 2026-12 官网新版：8位+y 改 11位+c
  var powTs=Date.now(), pw=xjPow(powTs);
  var url0=XJ_API+'api/Func/Timestamp?json=true';
  var r0=mytv.get(url0, XJ_HEADERS);
  var stamp;
  try { stamp=JSON.parse(r0).data; } catch(e){ stamp=''+Date.now(); }
  var md5str=token+(num>=15?f:'')+stamp+XJ_PATH;  // 新版：XJ_PATH 本就不带'/',直接拼接
  var md5=CryptoJS.MD5(md5str).toString();
  var sign=encodeURIComponent(md5+xjRsaB64(token));
  var url=XJ_API+XJ_PATH+'?type=1&x='+pw.x+'&ts='+powTs+'&hash='+pw.hash+
          '&stamp='+stamp+'&guid='+guid+'&sign='+sign+'&json=true';
  cb(url);
}

function main(item){
  var raw='';
  if(typeof item==='string') raw=item;
  else if(item&&typeof item==='object'){
    if(item.url) raw=String(item.url);
    else if(item.id!==undefined&&item.id!==null) raw='id='+item.id;
  }
  var id='';
  var m=/(?:^|[?&,])id=([a-zA-Z0-9_]+)/.exec(raw);
  if(m&&m[1]) id=m[1];
  if(!id&&raw) id=raw.replace(/^\s+|\s+$/g,'');
  if(!id) id='xjws';
  var alias={'卫视':'xjws','新疆卫视':'xjws','维语':'xjwyzh','哈语':'xjhyzh','综艺':'xjzy','影视':'xjwyys','体育':'xjtyjk','少儿':'xjse'};
  if(alias[id]) id=alias[id];
  var chId=XJ_CH[id];
  if(!chId) return JSON.stringify({error:'未知频道 id='+id});

  var result={error:'获取中'};
  xjSignedUrl(function(url){
    try{
      var body=mytv.get(url, XJ_HEADERS);
      var j=JSON.parse(body);
      var playUrl='';
      var list=(j&&j.data)||[];
      for(var i=0;i<list.length;i++){
        if(list[i].Id===chId && list[i].PlayStreamUrl){ playUrl=list[i].PlayStreamUrl; break; }
      }
      if(playUrl){ result={url:playUrl, referer:XJ_REFER, userAgent:XJ_UA}; }
      else { result={error:'未取到播放地址(频道可能停播)'}; }
    }catch(e){ result={error:'获取失败:'+(e.message||e)}; }
  });
  // xjSignedUrl 内 mytv.get 为同步，result 已在回调中赋值
  return JSON.stringify(result);
}
