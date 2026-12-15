/* ============================================================
 * 视听中国（中国视听 App）电视直播源 · mytv / 酷9 原生 JS 源  v1.0
 * ------------------------------------------------------------
 * 协议：api.chinaaudiovisual.cn 官方 App 接口
 *   1) AES-256-ECB 生成 sign（key 内置，纯 JS 实现，不依赖 crypto）
 *   2) POST /web/user/getVisitor 取 token（缓存 24 小时）
 *   3) POST /column/getColumnAllList?columnId=分类 取频道列表（缓存 10 分钟）
 *   4) 频道 url：
 *      - geHuaLive?code=xxx -> 带 sign 请求拿 302 -> 真实 m3u8
 *      - 直连 m3u8 / rtmp -> 原样返回
 *   每次解析实时获取，地址不过期。共 204 路（央视/卫视/教育/地面/4K）。
 * ============================================================ */
// AES-256-ECB encrypt test — pure ES5 JS
var SBOX = [
0x63,0x7c,0x77,0x7b,0xf2,0x6b,0x6f,0xc5,0x30,0x01,0x67,0x2b,0xfe,0xd7,0xab,0x76,
0xca,0x82,0xc9,0x7d,0xfa,0x59,0x47,0xf0,0xad,0xd4,0xa2,0xaf,0x9c,0xa4,0x72,0xc0,
0xb7,0xfd,0x93,0x26,0x36,0x3f,0xf7,0xcc,0x34,0xa5,0xe5,0xf1,0x71,0xd8,0x31,0x15,
0x04,0xc7,0x23,0xc3,0x18,0x96,0x05,0x9a,0x07,0x12,0x80,0xe2,0xeb,0x27,0xb2,0x75,
0x09,0x83,0x2c,0x1a,0x1b,0x6e,0x5a,0xa0,0x52,0x3b,0xd6,0xb3,0x29,0xe3,0x2f,0x84,
0x53,0xd1,0x00,0xed,0x20,0xfc,0xb1,0x5b,0x6a,0xcb,0xbe,0x39,0x4a,0x4c,0x58,0xcf,
0xd0,0xef,0xaa,0xfb,0x43,0x4d,0x33,0x85,0x45,0xf9,0x02,0x7f,0x50,0x3c,0x9f,0xa8,
0x51,0xa3,0x40,0x8f,0x92,0x9d,0x38,0xf5,0xbc,0xb6,0xda,0x21,0x10,0xff,0xf3,0xd2,
0xcd,0x0c,0x13,0xec,0x5f,0x97,0x44,0x17,0xc4,0xa7,0x7e,0x3d,0x64,0x5d,0x19,0x73,
0x60,0x81,0x4f,0xdc,0x22,0x2a,0x90,0x88,0x46,0xee,0xb8,0x14,0xde,0x5e,0x0b,0xdb,
0xe0,0x32,0x3a,0x0a,0x49,0x06,0x24,0x5c,0xc2,0xd3,0xac,0x62,0x91,0x95,0xe4,0x79,
0xe7,0xc8,0x37,0x6d,0x8d,0xd5,0x4e,0xa9,0x6c,0x56,0xf4,0xea,0x65,0x7a,0xae,0x08,
0xba,0x78,0x25,0x2e,0x1c,0xa6,0xb4,0xc6,0xe8,0xdd,0x74,0x1f,0x4b,0xbd,0x8b,0x8a,
0x70,0x3e,0xb5,0x66,0x48,0x03,0xf6,0x0e,0x61,0x35,0x57,0xb9,0x86,0xc1,0x1d,0x9e,
0xe1,0xf8,0x98,0x11,0x69,0xd9,0x8e,0x94,0x9b,0x1e,0x87,0xe9,0xce,0x55,0x28,0xdf,
0x8c,0xa1,0x89,0x0d,0xbf,0xe6,0x42,0x68,0x41,0x99,0x2d,0x0f,0xb0,0x54,0xbb,0x16
];
var RCON = [0x01,0x02,0x04,0x08,0x10,0x20,0x40,0x80,0x1b,0x36,0x6c,0xd8,0xab,0x4d];
function xtime(a) { return ((a << 1) ^ ((a & 0x80) ? 0x1b : 0)) & 0xff; }
function utf8bytes(s) {
  var out = [], i, c;
  for (i = 0; i < s.length; i++) {
    c = s.charCodeAt(i);
    if (c < 0x80) out.push(c);
    else if (c < 0x800) { out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f)); }
    else { out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f)); }
  }
  return out;
}
function expandKey(key) {
  var w = [], i, j, t;
  for (i = 0; i < 8; i++) w[i] = [key[4*i], key[4*i+1], key[4*i+2], key[4*i+3]];
  for (i = 8; i < 60; i++) {
    t = w[i-1].slice();
    if (i % 8 === 0) {
      var tmp = t[0]; t[0] = t[1]; t[1] = t[2]; t[2] = t[3]; t[3] = tmp;
      for (j = 0; j < 4; j++) t[j] = SBOX[t[j]];
      t[0] ^= RCON[i/8 - 1];
    } else if (i % 8 === 4) {
      for (j = 0; j < 4; j++) t[j] = SBOX[t[j]];
    }
    w[i] = [];
    for (j = 0; j < 4; j++) w[i][j] = w[i-8][j] ^ t[j];
  }
  return w;
}
function aes256EcbEncrypt(data, keyBytes) {
  var w = expandKey(keyBytes);
  var out = [];
  for (var off = 0; off < data.length; off += 16) {
    var st = [], c, r;
    for (c = 0; c < 4; c++) for (r = 0; r < 4; r++) st[r + 4*c] = data[off + 4*c + r];
    function addKey(round) {
      for (var cc = 0; cc < 4; cc++) for (var rr = 0; rr < 4; rr++) st[rr + 4*cc] ^= w[4*round + cc][rr];
    }
    addKey(0);
    for (var round = 1; round < 14; round++) {
      for (var i = 0; i < 16; i++) st[i] = SBOX[st[i]];
      // shiftRows
      var t;
      t = st[1]; st[1] = st[5]; st[5] = st[9]; st[9] = st[13]; st[13] = t;
      t = st[2]; st[2] = st[10]; st[10] = t; t = st[6]; st[6] = st[14]; st[14] = t;
      t = st[3]; st[3] = st[15]; st[15] = st[11]; st[11] = st[7]; st[7] = t;
      // mixColumns
      for (cc = 0; cc < 4; cc++) {
        var i0 = 4*cc, a0 = st[i0], a1 = st[i0+1], a2 = st[i0+2], a3 = st[i0+3];
        st[i0]   = xtime(a0) ^ (xtime(a1) ^ a1) ^ a2 ^ a3;
        st[i0+1] = a0 ^ xtime(a1) ^ (xtime(a2) ^ a2) ^ a3;
        st[i0+2] = a0 ^ a1 ^ xtime(a2) ^ (xtime(a3) ^ a3);
        st[i0+3] = (xtime(a0) ^ a0) ^ a1 ^ a2 ^ xtime(a3);
      }
      addKey(round);
    }
    for (var i2 = 0; i2 < 16; i2++) st[i2] = SBOX[st[i2]];
    var t2;
    t2 = st[1]; st[1] = st[5]; st[5] = st[9]; st[9] = st[13]; st[13] = t2;
    t2 = st[2]; st[2] = st[10]; st[10] = t2; t2 = st[6]; st[6] = st[14]; st[14] = t2;
    t2 = st[3]; st[3] = st[15]; st[15] = st[11]; st[11] = st[7]; st[7] = t2;
    addKey(14);
    for (c = 0; c < 4; c++) for (r = 0; r < 4; r++) out.push(st[r + 4*c]);
  }
  return out;
}
function aes256EcbB64(text, keyStr) {
  var data = utf8bytes(text);
  var padN = 16 - (data.length % 16);
  for (var i = 0; i < padN; i++) data.push(padN);
  var enc = aes256EcbEncrypt(data, utf8bytes(keyStr));
  var chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  var s = '', i2;
  for (i2 = 0; i2 < enc.length; i2 += 3) {
    var b0 = enc[i2], b1 = enc[i2+1], b2 = enc[i2+2];
    s += chars[b0 >> 2];
    s += chars[((b0 & 3) << 4) | (b1 >> 4)];
    s += (i2 + 1 < enc.length) ? chars[((b1 & 15) << 2) | (b2 >> 6)] : '=';
    s += (i2 + 2 < enc.length) ? chars[b2 & 63] : '=';
  }
  return s;
}
var stvAesB64 = aes256EcbB64;

/* ------- 基础工具 ------- */
var STV_API = 'https://api.chinaaudiovisual.cn';
var STV_KEY = '01234567890123450123456789012345';
var STV_COL = { '央视':36, '卫视':33, '教育':34, '地面':35, '4K':350 };

function stvLog(s) { try { console.log('[STV] ' + s); } catch (e) { } }
function stvJson(t) { try { return JSON.parse(t); } catch (e) { return null; } }
function stvCacheGet(k) { try { if (typeof ku9 !== 'undefined' && ku9 && ku9.getCache) return ku9.getCache(k) || ''; } catch (e) { } return ''; }
function stvCacheSet(k, v, ttl) { try { if (typeof ku9 !== 'undefined' && ku9 && ku9.setCache) ku9.setCache(k, v, ttl); } catch (e) { } }
function stvNow() { return new Date().getTime(); }
function stvEncode(s) { try { return encodeURIComponent(s); } catch (e) { return s; } }

/* ------- HTTP ------- */
function stvNorm(r, url) {
  if (!r) return { code: 0, body: '', url: url, headers: {} };
  if (typeof r === 'string') return { code: 0, body: r, url: url, headers: {} };
  if (typeof r !== 'object') return { code: 0, body: String(r), url: url, headers: {} };
  var u = r.url || r.furl || url;
  return { code: r.code || 0, body: r.body || '', url: u, headers: r.headers || {} };
}
function stvReq(url, method, headers, body, noRedirect) {
  var m = (method || 'GET').toUpperCase();
  var r = null, err = '';
  try {
    // 真机 mytv.request(url, method, headers, body, followRedirects)
    if (typeof mytv !== 'undefined' && mytv && typeof mytv.request === 'function') {
      r = mytv.request(url, m, headers || {}, body || '', noRedirect ? false : true);
      return stvNorm(r, url);
    }
    if (typeof ku9 !== 'undefined' && ku9 && typeof ku9.request === 'function') {
      r = ku9.request(url, m, headers || {}, body || '', noRedirect ? false : true);
      return stvNorm(r, url);
    }
    // 旧式 shim：ku9.post(url, headers, body) / ku9.get(url, headers)
    if (typeof ku9 !== 'undefined' && ku9) {
      if (m === 'POST' && typeof ku9.post === 'function') {
        r = ku9.post(url, headers || {}, body || '');
        return stvNorm(r, url);
      }
      if (typeof ku9.get === 'function') {
        r = ku9.get(url, headers || {});
        return stvNorm(r, url);
      }
    }
  } catch (e) { err = String(e); }
  return { code: 0, body: '', error: err, url: url, headers: {} };
}

/* ------- sign ------- */
function stvSign(url, params, timeMs) {
  var payload = '{"url":' + JSON.stringify(url) + ',"params":' + JSON.stringify(params) + ',"time":' + timeMs + '}';
  return stvAesB64(payload, STV_KEY);
}

/* ------- token ------- */
var STV_TOKEN = '+QjgPPc9VyLlysZVmMjUElYl7nXEiExGECVRcJigGjE=';
function stvToken() {
  var tok = stvCacheGet('stv_token_v1');
  if (tok) return tok;
  // 内置游客 token（App 抓取，长期有效）
  if (STV_TOKEN) return STV_TOKEN;
  var u = STV_API + '/web/user/getVisitor';
  var t = stvNow();
  var s = stvSign(u, '', t);
  var r = stvReq(u, 'POST', { 'Content-Type': 'application/json', 'headers': '1.1.3', 'sign': s }, '{}', false);
  var j = stvJson(r.body);
  if (j && j.data && j.data.token) {
    tok = j.data.token;
    stvCacheSet('stv_token_v1', tok, 24 * 3600 * 1000);
    return tok;
  }
  return '';
}

/* ------- 频道列表（按分类，缓存 10 分钟） ------- */
function stvColumn(cid) {
  var key = 'stv_col_' + cid + '_v1';
  var cached = stvCacheGet(key);
  if (cached) { var cj = stvJson(cached); if (cj) return cj; }
  var tok = stvToken();
  if (!tok) return null;
  var u = STV_API + '/column/getColumnAllList';
  var params = 'cityId=0&columnId=' + cid + '&provinceId=0&token=' + stvEncode(tok) + '&version=1.1.4';
  var s = stvSign(u, params, stvNow());
  var r = stvReq(u, 'POST', {
    'Content-Type': 'application/x-www-form-urlencoded',
    'User-Agent': 'okhttp/3.11.0',
    'headers': '1.1.3',
    'sign': s
  }, params, false);
  var j = stvJson(r.body);
  if (j && j.data && j.data.length) {
    stvCacheSet(key, JSON.stringify(j.data), 10 * 60 * 1000);
    return j.data;
  }
  return null;
}

/* ------- geHuaLive 302 -> 真实 m3u8 ------- */
function stvResolve(code) {
  var u = STV_API + '/storage/geHuaLive?code=' + code;
  var s = stvSign(u, '', stvNow());
  var r = stvReq(u, 'GET', { 'sign': s, 'User-Agent': 'okhttp/3.11.0' }, '', true);
  var finalUrl = (r && r.url) ? r.url : '';
  if (finalUrl && /^https?:\/\//i.test(finalUrl) && finalUrl.indexOf('geHuaLive') < 0) return finalUrl;
  // 有些实现把跳转放在 header
  var hs = (r && r.headers) ? r.headers : {};
  var loc = hs['Location'] || hs['location'] || '';
  if (loc && /^https?:\/\//i.test(loc)) return loc;
  return '';
}

/* ------- 频道表：[名称, columnId, 分类] ------- */
var STV_CHANS = [
['北京卫视',33,0,'卫视'],
['天津卫视',33,1,'卫视'],
['河北卫视',33,2,'卫视'],
['山西卫视',33,3,'卫视'],
['内蒙古卫视',33,4,'卫视'],
['辽宁卫视',33,5,'卫视'],
['吉林卫视',33,6,'卫视'],
['黑龙江卫视',33,7,'卫视'],
['东方卫视',33,8,'卫视'],
['江苏卫视',33,9,'卫视'],
['浙江卫视',33,10,'卫视'],
['安徽卫视',33,11,'卫视'],
['东南卫视',33,12,'卫视'],
['江西卫视',33,13,'卫视'],
['山东卫视',33,14,'卫视'],
['河南卫视',33,15,'卫视'],
['湖北卫视',33,16,'卫视'],
['湖南卫视',33,17,'卫视'],
['广东卫视',33,18,'卫视'],
['广西卫视',33,19,'卫视'],
['海南卫视',33,20,'卫视'],
['重庆卫视',33,21,'卫视'],
['四川卫视',33,22,'卫视'],
['贵州卫视',33,23,'卫视'],
['云南卫视',33,24,'卫视'],
['西藏卫视',33,25,'卫视'],
['陕西卫视',33,26,'卫视'],
['甘肃卫视',33,27,'卫视'],
['青海卫视',33,28,'卫视'],
['宁夏卫视',33,29,'卫视'],
['新疆卫视',33,30,'卫视'],
['兵团卫视',33,31,'卫视'],
['深圳卫视',33,32,'卫视'],
['厦门卫视',33,33,'卫视'],
['三沙卫视',33,34,'卫视'],
['金鹰卡通',33,35,'卫视'],
['CETV-1',34,0,'教育'],
['山东教育卫视',34,1,'教育'],
['经济生活',35,0,'地面'],
['都市',35,1,'地面'],
['文旅体育',35,2,'地面'],
['少儿科教',35,3,'地面'],
['三农',35,4,'地面'],
['吕梁新闻综合',35,5,'地面'],
['朔州新闻综合',35,6,'地面'],
['朔州生活娱乐',35,7,'地面'],
['晋中新闻综合',35,8,'地面'],
['内蒙古蒙古语卫视',35,9,'地面'],
['内蒙古广播电视台新闻综合频道',35,10,'地面'],
['内蒙古广播电视台少儿频道',35,11,'地面'],
['内蒙古广播电视台蒙古语文化频道',35,12,'地面'],
['内蒙古广播电视台文体娱乐频道',35,13,'地面'],
['内蒙古广播电视台农牧频道',35,14,'地面'],
['内蒙古广播电视台经济生活频道',35,15,'地面'],
['呼和浩特台新闻综合',35,16,'地面'],
['包头台新闻综合',35,17,'地面'],
['呼伦贝尔台新闻综合',35,18,'地面'],
['兴安盟台新闻综合',35,19,'地面'],
['通辽台新闻综合',35,20,'地面'],
['赤峰台新闻综合',35,21,'地面'],
['锡林郭勒盟台新闻综合',35,22,'地面'],
['乌兰察布台新闻综合',35,23,'地面'],
['鄂尔多斯台新闻综合',35,24,'地面'],
['巴彦淖尔台新闻综合',35,25,'地面'],
['乌海台新闻综合',35,26,'地面'],
['阿拉善盟台新闻综合',35,27,'地面'],
['吉林都市频道',35,28,'地面'],
['吉林生活频道',35,29,'地面'],
['吉林影视频道',35,30,'地面'],
['吉林乡村频道',35,31,'地面'],
['吉林综艺文化频道',35,32,'地面'],
['长春综合频道',35,33,'地面'],
['吉林新闻综合频道',35,34,'地面'],
['延边卫视',35,35,'地面'],
['四平新闻综合频道',35,36,'地面'],
['辽源新闻综合频道',35,37,'地面'],
['白城新闻综合频道',35,38,'地面'],
['通化新闻综合频道',35,39,'地面'],
['白山新闻综合频道',35,40,'地面'],
['黑龙江文体频道',35,41,'地面'],
['黑龙江影视频道',35,42,'地面'],
['黑龙江新闻法治频道',35,43,'地面'],
['黑龙江都市频道',35,44,'地面'],
['黑龙江农业・科教频道',35,45,'地面'],
['齐齐哈尔新闻综合频道',35,46,'地面'],
['七台河新闻综合频道',35,47,'地面'],
['鹤岗新闻综合频道',35,48,'地面'],
['黑河新闻综合频道',35,49,'地面'],
['大兴安岭新闻综合频道',35,50,'地面'],
['江苏城市频道',35,51,'地面'],
['江苏综艺频道',35,52,'地面'],
['江苏影视频道',35,53,'地面'],
['江苏新闻频道',35,54,'地面'],
['江苏体育休闲频道',35,55,'地面'],
['江苏优漫卡通频道',35,56,'地面'],
['常州新闻综合频道',35,57,'地面'],
['钱江都市',35,58,'地面'],
['经济生活',35,59,'地面'],
['教科影视',35,60,'地面'],
['公共新闻',35,61,'地面'],
['民生休闲',35,62,'地面'],
['浙江少儿',35,63,'地面'],
['之江记录',35,64,'地面'],
['浙江国际',35,65,'地面'],
['杭州电视台综合频道',35,66,'地面'],
['温州新闻综合',35,67,'地面'],
['衢州新闻综合',35,68,'地面'],
['安徽公共频道',35,69,'地面'],
['安徽国际频道',35,70,'地面'],
['安徽经济生活频道',35,71,'地面'],
['安徽农业科教频道',35,72,'地面'],
['安徽影视频道',35,73,'地面'],
['安徽综艺体育频道',35,74,'地面'],
['淮北新闻综合',35,75,'地面'],
['亳州综合频道',35,76,'地面'],
['蚌埠新闻',35,77,'地面'],
['芜湖新闻综合',35,78,'地面'],
['宣城综合',35,79,'地面'],
['黄山新闻综合',35,80,'地面'],
['宿州新闻综合',35,81,'地面'],
['江西都市频道',35,82,'地面'],
['江西经济·生活频道',35,83,'地面'],
['江西公共·农业频道',35,84,'地面'],
['江西少儿频道',35,85,'地面'],
['江西新闻频道',35,86,'地面'],
['南昌市广播电视台',35,87,'地面'],
['九江市广播电视台',35,88,'地面'],
['景德镇市广播电视台',35,89,'地面'],
['萍乡市广播电视台',35,90,'地面'],
['新余市广播电视台',35,91,'地面'],
['鹰潭市广播电视台',35,92,'地面'],
['宜春市广播电视台',35,93,'地面'],
['上饶市广播电视台',35,94,'地面'],
['吉安市广播电视台',35,95,'地面'],
['抚州市广播电视台',35,96,'地面'],
['黄冈新闻综合',35,97,'地面'],
['黄石新闻综合',35,98,'地面'],
['荆门新闻综合',35,99,'地面'],
['随州综合',35,100,'地面'],
['随州农村',35,101,'地面'],
['襄阳经济生活',35,102,'地面'],
['孝感新闻综合',35,103,'地面'],
['孝感生活',35,104,'地面'],
['宜昌新闻综合',35,105,'地面'],
['宜昌旅游生活',35,106,'地面'],
['长沙新闻综合',35,107,'地面'],
['长沙政法',35,108,'地面'],
['长沙文旅',35,109,'地面'],
['长沙移动电视',35,110,'地面'],
['郴州新闻',35,111,'地面'],
['常德新闻综合',35,112,'地面'],
['广州综合',35,113,'地面'],
['珠海新闻综合',35,114,'地面'],
['韶关新闻综合',35,115,'地面'],
['河源综合',35,116,'地面'],
['梅州综合',35,117,'地面'],
['惠州新闻综合',35,118,'地面'],
['汕尾新闻综合',35,119,'地面'],
['东莞新闻综合',35,120,'地面'],
['中山综合',35,121,'地面'],
['江门综合',35,122,'地面'],
['阳江综合',35,123,'地面'],
['湛江新闻综合',35,124,'地面'],
['茂名综合',35,125,'地面'],
['潮州新闻综合',35,126,'地面'],
['重庆新闻',35,127,'地面'],
['巴中综合频道',35,128,'地面'],
['德宏新闻综合频道',35,129,'地面'],
['文山综合频道',35,130,'地面'],
['红河综合频道',35,131,'地面'],
['临沧新闻综合频道',35,132,'地面'],
['昭通综合频道',35,133,'地面'],
['楚雄新闻频道',35,134,'地面'],
['大理新闻综合频道',35,135,'地面'],
['丽江新闻综合频道',35,136,'地面'],
['玉溪新闻综合频道',35,137,'地面'],
['迪庆新闻综合频道',35,138,'地面'],
['怒江新闻综合频道',35,139,'地面'],
['保山综合频道',35,140,'地面'],
['曲靖综合频道',35,141,'地面'],
['藏语卫视',35,142,'地面'],
['拉萨汉语综合',35,143,'地面'],
['日喀则汉语',35,144,'地面'],
['日喀则藏语',35,145,'地面'],
['宁夏公共频道',35,146,'地面'],
['宁夏经济频道',35,147,'地面'],
['宁夏文旅频道',35,148,'地面'],
['宁夏少儿频道',35,149,'地面'],
['CCTV-1综合',36,0,'央视'],
['CCTV-2财经',36,1,'央视'],
['CCTV-7国防军事',36,2,'央视'],
['CCTV-10科教',36,3,'央视'],
['CCTV-13新闻',36,4,'央视'],
['CCTV-17农业农村',36,5,'央视'],
['CGTN-中国国际电视台',36,6,'央视'],
['北京卫视4K超高清',350,0,'4K'],
['东方卫视4K超高清',350,1,'4K'],
['江苏卫视4K超高清',350,2,'4K'],
['浙江卫视4K超高清',350,3,'4K'],
['山东卫视4K超高清',350,4,'4K'],
['湖南卫视4K超高清',350,5,'4K'],
['广东卫视4K超高清',350,6,'4K'],
['四川卫视4K超高清',350,7,'4K'],
['深圳卫视4K超高清',350,8,'4K']
];

function stvFind(id) {
  id = String(id || '').replace(/^\s+|\s+$/g, '');
  if (!id) return STV_CHANS[0];
  // 数字编号 1-based
  if (/^\d+$/.test(id)) {
    var n = parseInt(id, 10) - 1;
    if (n >= 0 && n < STV_CHANS.length) return STV_CHANS[n];
  }
  // 名称精确 / 包含
  for (var i = 0; i < STV_CHANS.length; i++) {
    if (STV_CHANS[i][0] === id) return STV_CHANS[i];
  }
  for (var j = 0; j < STV_CHANS.length; j++) {
    if (STV_CHANS[j][0].indexOf(id) >= 0) return STV_CHANS[j];
  }
  return null;
}

function main(item) {
  var raw = '';
  if (typeof item === 'string') raw = item;
  else if (item && typeof item === 'object') {
    if (item.id !== undefined && item.id !== null) raw = String(item.id);
    else if (item.url !== undefined && item.url !== null) {
      raw = String(item.url);
      var mm = /(?:^|[?&])id=([^&#]+)/.exec(raw);
      if (mm) raw = decodeURIComponent(mm[1]);
    }
  }
  var ch = stvFind(raw);
  if (!ch) return JSON.stringify({ url: '', error: '视听中国：未知频道 ' + raw });

  var name = ch[0], cid = ch[1], cat = ch[2];
  var data = stvColumn(cid);
  if (!data) return JSON.stringify({ url: '', error: '视听中国：获取频道列表失败（' + cat + '）' });

  var url = '';
  for (var i = 0; i < data.length; i++) {
    var ma = data[i].mediaAsset || {};
    if ((ma.title || '').replace(/\s+/g, '') === name.replace(/\s+/g, '') || ma.id === undefined) {
      // 按索引匹配（STV_CHANS 的 index 在表里第二位之后补充）
    }
  }
  // 用名称匹配
  for (var k = 0; k < data.length; k++) {
    var m = data[k].mediaAsset || {};
    var t = (m.title || '').replace(/\s+/g, '');
    if (t === name.replace(/\s+/g, '')) { url = m.url || ''; break; }
  }
  if (!url) return JSON.stringify({ url: '', error: '视听中国：未找到频道 ' + name });

  var finalUrl = '';
  if (url.indexOf('geHuaLive') >= 0) {
    var cm = /code=(\d+)/.exec(url);
    if (cm) finalUrl = stvResolve(cm[1]);
  } else if (/^(https?:|rtmp:)/i.test(url)) {
    finalUrl = url;
  }
  if (!finalUrl) return JSON.stringify({ url: '', error: '视听中国：' + name + ' 解析失败' });
  stvLog(name + ' -> ' + finalUrl.slice(0, 90));
  // UA 按线路区分：geHua 强制 okhttp；芒果 mgtv 强制浏览器 UA
  var ua = 'okhttp/3.11.0';
  if (finalUrl.indexOf('mgtv.com') >= 0 || finalUrl.indexOf('hlsal') >= 0) ua = 'Mozilla/5.0';
  return { url: finalUrl, userAgent: ua };
}
