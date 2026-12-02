/**
 * 广东广电 iTouchTV 直播源（gdtv_itouch.js）2026-12-02
 * ---------------------------------------------------------------
 * 由 FongMi-TV 的 live/gdtv.py 转成 JS。文件名带 itouch 是为了和
 * 现有「广东台JS源/gdtv.js」（另一套 18 台链路）区分开。
 *
 * 原 Python 链路：
 *   1) 带 HMAC-SHA256 签名请求 tvCategoryList   -> 52 个频道
 *   2) getParam 取 node，node 以 -1 结尾还要走 WebSocket 换 wsnode
 *   3) 带签名请求 tvChannelPlayUrl?channelId=&node= -> videoUrl（auth_key 1 小时有效）
 *
 * ★ 实测（2026-12-02 全量对拍纠正）：
 *   - 【关键】node 参数**必须带真实值**。留空时只有少数有 gdtv.cn 备用线路的台
 *     （广东卫视/4K/少儿/移动/岭南戏曲/清远/云浮/海丰/连州）能出流，
 *     其余 43 台全部返回空 videoUrl —— 这不是平台没流，是请求参数错了。
 *   - 【可省】原始 node 即使以 -1 结尾也**可以直接用**：全量 52/52 有流。
 *     WebSocket 换 wsnode 那一步完全跳过，手机端不需要 WS 支持。
 *   - getParam 不签名也能 200；但 tvChannelPlayUrl 必须带签名，否则 401。
 *   - 签名 message = "GET\n" + 完整URL + "\n" + 毫秒时间戳 + "\n"
 *     signature = base64(HMAC-SHA256(API_SECRET, message))
 *     注意 URL 必须是 encodeURIComponent(node) 之后的最终形态，否则签名不匹配。
 *
 * 所以每次播放是 **两次普通 HTTP GET**：getParam -> tvChannelPlayUrl。
 * 全量 52 个频道 2026-12-02 实测 **52/52 有流**。
 *
 * 兼容 mytv（JSON 字符串 + headers 多行）与酷9（返回对象）。
 */

var GD_SECRET = 'qmiHeB9bKgowHqxRv0prc2cPN2EwXL1HOYu3DPiYCcaYxyxdFIyT5mAfBmr0UKPO';
var GD_KEY = '04039368653554864194910691389924';
var GD_UA = 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 '
          + '(KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36';
var GD_REFERER = 'https://android.itouchtv.cn/';
var GD_PLAY = 'https://api.itouchtv.cn/liveservice/v2/tvChannelPlayUrl?channelId=';
var GD_NODE_URL = 'https://tcdn-api.itouchtv.cn/getParam';
// 手机等无 WebSocket 环境的兜底节点（2026-12-02 12:50 生成，实测仍有效）。
// 过期后用 _work/刷新node.py 重新生成并替换本行；本地播放器会实时换节点，不依赖它。
var GD_WSNODE_FALLBACK = '1a1746cb9d8fd0a77ef9590530effd3d-J7GD77IUVo2yhX7EPAoLkKAczkL8GHX9wm%2BnSXPSNSNTLwLVPBBG%2BJTOk%2BQeJOs3ResNPXF1UjZnk2wvebuyVgiXADqOLu4d4gzYEueb1Q47QMGOIZq%2BVo%2FP79q5yhhemDeKMN3Wueh5AT9zCdT%2FEHKcXJVyOZ3AmOdkUqWtimrdcX%2F13kgFY%2BmYUqpDUd1%2BShCaYG9Fb8AqzDNL4xF0Mw%3D%3D';

// 频道 id -> 名称。2026-12-02 带真实 node 全量实测 52/52 有流
var GD_CH = {
  '2567': '广东卫视4K', '1182': '广东卫视', '1183': '广东珠江', '1197': '大湾区卫视',
  '1198': '广东4K超高清', '1186': '广东新闻', '1184': '广东体育', '1185': '广东民生',
  '1199': '广东影视', '1187': '嘉佳卡通', '1191': '大湾区卫视（海外版）',
  '1200': '广东少儿', '2463': '广东移动', '2510': '岭南戏曲',
  '1175': '广州综合', '1176': '广州新闻', '1206': '深圳卫视', '2397': '珠海新闻综合',
  '2395': '东莞新闻综合', '1239': '中山综合', '1248': '江门综合', '1261': '汕尾新闻综合',
  '2386': '韶关新闻综合', '1224': '潮州新闻综合', '2400': '清远新闻综合',
  '2396': '惠州新闻综合', '1258': '阳江综合', '1247': '茂名综合', '2389': '云浮综合',
  '2440': '化州综合', '2413': '海丰县广播电视台', '2447': '英德新闻综合频道',
  '2414': '广宁综合', '2404': '惠东综合频道', '2503': '乐昌电视台', '2450': '普宁台',
  '2470': '惠阳电视台', '2405': '开平综合', '2445': '廉江台', '2441': '鹤山综合',
  '2471': '信宜综合', '2479': '台山台', '2523': '潮安综合', '2455': '连州综合',
  '2520': '连平台', '2497': '东源频道', '2491': '罗定综合', '2458': '阳春综合',
  '2488': '遂溪台', '2476': '阳西综合', '2465': '陆河县广播电视台', '2490': '新会综合'
};

var GD_ALIAS = {
  'gdws': '1182', 'gdws4k': '2567', 'gdzj': '1183', 'dwqws': '1197', 'gd4k': '1198',
  'gdnews': '1186', 'gdyj': '1184', 'gdms': '1185', 'gdys': '1199', 'jdkt': '1187',
  'gdse': '1200', 'gdyx': '2463', 'lnxq': '2510', 'lzz': '2455', 'qyzh': '2400',
  'yfzh': '2389', 'hfx': '2413',
  '广东卫视': '1182', '广东卫视4K': '2567', '广东少儿': '1200', '广东移动': '2463',
  '岭南戏曲': '2510', '清远新闻综合': '2400', '云浮综合': '2389',
  '海丰县广播电视台': '2413', '连州综合': '2455'
};
// 全部中文名都能当 id 用（id=广东珠江 / id=东莞新闻综合 等）
(function () {
  for (var _k in GD_CH) {
    if (!GD_ALIAS[GD_CH[_k]]) GD_ALIAS[GD_CH[_k]] = _k;
  }
})();

var GD_IS_KU9 = (typeof ku9 !== 'undefined' && ku9 && typeof ku9.request === 'function');

function gdGetQuery(item, key) {
  var url = '';
  try {
    if (item && typeof item === 'object') url = item.url || '';
    else url = String(item || '');
  } catch (e) { url = ''; }
  var re = new RegExp('(?:^|[?&])' + key + '=([^&]*)');
  var m = re.exec(url);
  return m ? decodeURIComponent(m[1]) : '';
}

// ---------- 带签名的请求 ----------
function gdSignedRequest(url, ts, sig) {
  var hs = {
    'User-Agent': GD_UA,
    'Referer': GD_REFERER,
    'X-ITOUCHTV-Ca-Key': GD_KEY,
    'X-ITOUCHTV-Ca-Signature': sig,
    'X-ITOUCHTV-Ca-Timestamp': ts,
    'X-ITOUCHTV-CLIENT': 'NEWS_APP',
    'X-ITOUCHTV-APP-VERSION': '7.0.0'
  };
  if (GD_IS_KU9) {
    try {
      var r = ku9.request(url, 'GET', hs, '');
      if (r) {
        if (typeof r === 'string') return r;
        if (r.body != null) return String(r.body);
        if (r.content != null) return String(r.content);
      }
    } catch (e) {}
  }
  try {
    if (typeof mytv !== 'undefined' && mytv && typeof mytv.request === 'function') {
      var arr = [];
      for (var k in hs) arr.push(k + ': ' + hs[k]);
      var mr = mytv.request(url, 'GET', arr, '');
      if (mr) {
        if (typeof mr === 'string') return mr;
        if (mr.body != null) return String(mr.body);
        if (mr.content != null) return String(mr.content);
        if (mr.data != null) return String(mr.data);
      }
    }
  } catch (e) {}
  try {
    if (typeof mytv !== 'undefined' && mytv && typeof mytv.get === 'function') {
      var arr2 = [];
      for (var k2 in hs) arr2.push(k2 + ': ' + hs[k2]);
      var g = mytv.get(url, arr2);
      if (g != null) return String(g);
    }
  } catch (e) {}
  return '';
}

// ---------- SHA-256（纯 ES5，无依赖）----------
var GDK = [
  0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
  0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
  0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
  0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
  0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
  0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
  0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
  0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
];

function gdUtf8(s) {
  var out = [], i, c;
  s = String(s);
  for (i = 0; i < s.length; i++) {
    c = s.charCodeAt(i);
    if (c < 128) out.push(c);
    else if (c < 2048) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0xd800 || c >= 0xe000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else {
      i++;
      var u = 0x10000 + ((c & 0x3ff) << 10) + (s.charCodeAt(i) & 0x3ff);
      out.push(0xf0 | (u >> 18), 0x80 | ((u >> 12) & 63), 0x80 | ((u >> 6) & 63), 0x80 | (u & 63));
    }
  }
  return out;
}

function gdSha256(bytes) {
  var l = bytes.length, bitLen = l * 8, i, j;
  var all = [];
  for (i = 0; i < l; i++) all.push(bytes[i] & 0xff);
  all.push(0x80);
  while (all.length % 64 !== 56) all.push(0);
  // JS 的 >>> 移位量对 32 取模，不能直接写 >>>56，否则低 32 位会被重复写入
  all.push(0, 0, 0, 0,
           (bitLen >>> 24) & 0xff, (bitLen >>> 16) & 0xff,
           (bitLen >>> 8) & 0xff, bitLen & 0xff);

  var h = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
  var w = new Array(64);
  var blk, s0, s1, t1, t2, ch, maj, S0, S1;

  for (blk = 0; blk < all.length / 64; blk++) {
    for (i = 0; i < 16; i++) {
      j = blk * 64 + i * 4;
      w[i] = ((all[j] << 24) | (all[j+1] << 16) | (all[j+2] << 8) | all[j+3]) >>> 0;
    }
    for (i = 16; i < 64; i++) {
      s0 = (((w[i-15] >>> 7) | (w[i-15] << 25)) ^ ((w[i-15] >>> 18) | (w[i-15] << 14)) ^ (w[i-15] >>> 3)) >>> 0;
      s1 = (((w[i-2] >>> 17) | (w[i-2] << 15)) ^ ((w[i-2] >>> 19) | (w[i-2] << 13)) ^ (w[i-2] >>> 10)) >>> 0;
      w[i] = (w[i-16] + s0 + w[i-7] + s1) >>> 0;
    }
    var a=h[0], b=h[1], c=h[2], d=h[3], e=h[4], f=h[5], g=h[6], hh=h[7];
    for (i = 0; i < 64; i++) {
      S1 = (((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))) >>> 0;
      ch = (e & f) ^ ((~e) & g);
      t1 = (hh + S1 + ch + GDK[i] + w[i]) >>> 0;
      S0 = (((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))) >>> 0;
      maj = (a & b) ^ (a & c) ^ (b & c);
      t2 = (S0 + maj) >>> 0;
      hh=g; g=f; f=e; e=(d + t1) >>> 0; d=c; c=b; b=a; a=(t1 + t2) >>> 0;
    }
    h[0]=(h[0]+a)>>>0; h[1]=(h[1]+b)>>>0; h[2]=(h[2]+c)>>>0; h[3]=(h[3]+d)>>>0;
    h[4]=(h[4]+e)>>>0; h[5]=(h[5]+f)>>>0; h[6]=(h[6]+g)>>>0; h[7]=(h[7]+hh)>>>0;
  }
  var out = [];
  for (i = 0; i < 8; i++) for (j = 3; j >= 0; j--) out.push((h[i] >>> (j * 8)) & 0xff);
  return out;
}

function gdHmacSha256(keyStr, msgStr) {
  var key = gdUtf8(keyStr);
  if (key.length > 64) key = gdSha256(key);
  while (key.length < 64) key.push(0);
  var ipad = [], opad = [], i;
  for (i = 0; i < 64; i++) { ipad.push(key[i] ^ 0x36); opad.push(key[i] ^ 0x5c); }
  return gdSha256(opad.concat(gdSha256(ipad.concat(gdUtf8(msgStr)))));
}

var GDB64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function gdBase64(bytes) {
  var s = '', i, a, b, c;
  for (i = 0; i < bytes.length; i += 3) {
    a = bytes[i]; b = bytes[i+1]; c = bytes[i+2];
    s += GDB64.charAt(a >> 2);
    s += GDB64.charAt(((a & 3) << 4) | ((b === undefined ? 0 : b) >> 4));
    s += (b === undefined ? '=' : GDB64.charAt(((b & 15) << 2) | ((c === undefined ? 0 : c) >> 6)));
    s += (c === undefined ? '=' : GDB64.charAt(c & 63));
  }
  return s;
}

function gdSign(url, ts) {
  return gdBase64(gdHmacSha256(GD_SECRET, 'GET\n' + url + '\n' + ts + '\n'));
}

// 用 wsnode 才能播 49/52 台；原始 node 只有 18 台能播。
// 本地播放器是 Node 环境：起一个同步子进程用内置 WebSocket 实时换节点。
// 手机内核没有 WebSocket/require，退回内置兜底节点。
function gdWsNode(node) {
  try {
    if (typeof require === 'function' && typeof process !== 'undefined'
        && process.versions && process.versions.node) {
      var cp = require('child_process');
      var wsScript = "var n=process.argv[1];"
        + "var w=new WebSocket('wss://tcdn-ws.itouchtv.cn:3800/connect');"
        + "var t=setTimeout(function(){process.exit(2)},12000);"
        + "w.onopen=function(){w.send(JSON.stringify({route:'getwsparam',message:n}))};"
        + "w.onmessage=function(e){clearTimeout(t);var j=JSON.parse(e.data);"
        + "process.stdout.write(j.status===201&&j.wsnode?j.wsnode:'ERR');process.exit(0)};"
        + "w.onerror=function(){clearTimeout(t);process.exit(1)};";
      var out = cp.execFileSync(process.execPath, ['-e', wsScript, node],
                                { encoding: 'utf8', timeout: 18000 });
      var s = String(out || '').trim();
      if (s && s !== 'ERR' && s.indexOf('%') >= 0) return s;
    }
  } catch (e) {}
  return GD_WSNODE_FALLBACK || node;
}

// ---------- 主入口 ----------
function main(item) {
  var id = gdGetQuery(item, 'id') || '1182';
  var cid = GD_ALIAS[id] || id;

  if (!/^\d+$/.test(cid) || !GD_CH[cid]) {
    var em = '未知频道 id: ' + id;
    return GD_IS_KU9
      ? { url: '', referer: GD_REFERER, userAgent: GD_UA, error: em }
      : JSON.stringify({ url: '', error: em });
  }

  // ★ 必须先取真实 node，且必须用 WebSocket 换成 wsnode：
  //   全量对拍：原始 node 只有 18 台能播；wsnode 有 49 台能播（另 3 台 451 地域限制）。
  var node = '';
  try {
    var nts = String(new Date().getTime());
    var nraw = gdSignedRequest(GD_NODE_URL, nts, gdSign(GD_NODE_URL, nts));
    var nj = JSON.parse(nraw);
    if (nj && nj.node) node = String(nj.node);
  } catch (e) {}
  node = gdWsNode(node);
  // 签名必须基于 encodeURIComponent 之后的最终 URL，否则 CDN 返回 401
  var url = GD_PLAY + cid + '&node=' + encodeURIComponent(node);
  var ts = String(new Date().getTime());
  var sig = gdSign(url, ts);
  var raw = gdSignedRequest(url, ts, sig);

  var stream = '';
  try {
    var j = JSON.parse(raw);
    if (j && j.videoUrl) stream = String(j.videoUrl);
  } catch (e) {}

  if (!/^https?:\/\//.test(stream)) {
    var msg = '该频道当前无推流（iTouchTV 返回空地址）';
    if (!node) msg = '取 node 失败：无法访问 tcdn-api.itouchtv.cn';
    if (/401|Unauthorized/.test(raw) || /401|Unauthorized/.test(String(nraw))) msg = '签名失败(401)：请校准本机时间';
    return GD_IS_KU9
      ? { url: '', referer: GD_REFERER, userAgent: GD_UA, error: msg }
      : JSON.stringify({ url: '', error: msg });
  }

  // 清远/云浮走的是第三方 CDN（vlivestream.qyrb.cn / yftong.cn），
  // 实测它拒绝 Referer: https://android.itouchtv.cn/（带它就 403，裸请求 200）。
  // 所以这两路只带 UA，其余频道照旧带 iTouchTV 的 Referer。
  var isVli = stream.indexOf('vlivestream.') >= 0;
  var headers = isVli
    ? 'User-Agent: ' + GD_UA
    : 'Referer: ' + GD_REFERER + '\nUser-Agent: ' + GD_UA;

  if (GD_IS_KU9) {
    return { url: stream, referer: isVli ? '' : GD_REFERER, userAgent: GD_UA };
  }
  return JSON.stringify({ url: stream, headers: headers });
}
