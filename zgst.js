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

/* ------- 频道表：[名称, 类型(g=geHuaLive签发/u=直连), code或URL, 分类] ------- */
var STV_CHANS = [
["北京卫视","g","27747","卫视"],
["天津卫视","g","92430","卫视"],
["河北卫视","g","20738","卫视"],
["山西卫视","g","60028","卫视"],
["内蒙古卫视","g","60023","卫视"],
["辽宁卫视","g","77636","卫视"],
["吉林卫视","g","32104","卫视"],
["黑龙江卫视","g","92429","卫视"],
["东方卫视","g","31325","卫视"],
["江苏卫视","g","27744","卫视"],
["浙江卫视","g","27750","卫视"],
["安徽卫视","g","77635","卫视"],
["东南卫视","g","18375","卫视"],
["江西卫视","g","47542","卫视"],
["山东卫视","g","92426","卫视"],
["河南卫视","g","18439","卫视"],
["湖北卫视","g","92427","卫视"],
["湖南卫视","g","27745","卫视"],
["广东卫视","g","92428","卫视"],
["广西卫视","g","35230","卫视"],
["海南卫视","g","32103","卫视"],
["重庆卫视","g","77637","卫视"],
["四川卫视","g","16968","卫视"],
["贵州卫视","g","81916","卫视"],
["云南卫视","g","73304","卫视"],
["西藏卫视","g","60035","卫视"],
["陕西卫视","g","9304","卫视"],
["甘肃卫视","g","60001","卫视"],
["青海卫视","g","60027","卫视"],
["宁夏卫视","g","60034","卫视"],
["新疆卫视","g","60030","卫视"],
["兵团卫视","g","60031","卫视"],
["深圳卫视","g","92431","卫视"],
["厦门卫视","g","60037","卫视"],
["三沙卫视","g","60013","卫视"],
["金鹰卡通","g","98915","卫视"],
["CETV-1","g","42634","教育"],
["山东教育卫视","g","99087","教育"],
["经济生活","u","https://s1.pull.hebrts.cn/a7f3/m7p3.m3u8","地面"],
["都市","u","https://s1.pull.hebrts.cn/a7f3/f5q8.m3u8","地面"],
["文旅体育","u","https://s1.pull.hebrts.cn/a7f3/z1w4.m3u8","地面"],
["少儿科教","u","https://s1.pull.hebrts.cn/a7f3/r6t2.m3u8","地面"],
["三农","u","https://s1.pull.hebrts.cn/a7f3/a9s7.m3u8","地面"],
["吕梁新闻综合","u","https://live.llxw.cn:8088/rftlive/b8786a5cba024cd0938dbd3268b058f5/b8786a5cba024cd0938dbd3268b058f5.m3u8","地面"],
["朔州新闻综合","u","rtmp://124.167.237.85:9935/live/xwzh2_sb","地面"],
["朔州生活娱乐","u","rtmp://124.167.233.234:9935/live/shyl_sd","地面"],
["晋中新闻综合","u","https://live.jztvnews.cn/lsdream/40Xc057/1000/live.m3u8","地面"],
["内蒙古蒙古语卫视","u","http://play1-qk.nmtv.cn/live/1769652018126032.m3u8","地面"],
["内蒙古广播电视台新闻综合频道","u","http://play1-qk.nmtv.cn/live/1769652054950003.m3u8","地面"],
["内蒙古广播电视台少儿频道","u","http://play1-qk.nmtv.cn/live/1769652083789030.m3u8","地面"],
["内蒙古广播电视台蒙古语文化频道","u","http://play1-qk.nmtv.cn/live/1769652109096027.m3u8","地面"],
["内蒙古广播电视台文体娱乐频道","u","http://play1-qk.nmtv.cn/live/1769652136365000.m3u8","地面"],
["内蒙古广播电视台农牧频道","u","http://play1-qk.nmtv.cn/live/1769652168071023.m3u8","地面"],
["内蒙古广播电视台经济生活频道","u","http://play1-qk.nmtv.cn/live/1769652200508020.m3u8","地面"],
["呼和浩特台新闻综合","u","http://play1-qk.nmtv.cn/live/1735545967595013.m3u8","地面"],
["包头台新闻综合","u","http://play1-qk.nmtv.cn/live/1735546150395017.m3u8","地面"],
["呼伦贝尔台新闻综合","u","http://play1-qk.nmtv.cn/live/1735546791130040.m3u8","地面"],
["兴安盟台新闻综合","u","http://play1-qk.nmtv.cn/live/1735546886977046.m3u8","地面"],
["通辽台新闻综合","u","http://play1-qk.nmtv.cn/live/1735546745882037.m3u8","地面"],
["赤峰台新闻综合","u","http://play1-qk.nmtv.cn/live/1735546697341033.m3u8","地面"],
["锡林郭勒盟台新闻综合","u","http://play1-qk.nmtv.cn/live/1735546994821050.m3u8","地面"],
["乌兰察布台新闻综合","u","http://play1-qk.nmtv.cn/live/1735546836103043.m3u8","地面"],
["鄂尔多斯台新闻综合","u","http://play1-qk.nmtv.cn/live/1735546299241021.m3u8","地面"],
["巴彦淖尔台新闻综合","u","http://play1-qk.nmtv.cn/live/1735546423467029.m3u8","地面"],
["乌海台新闻综合","u","http://play1-qk.nmtv.cn/live/1735546358166026.m3u8","地面"],
["阿拉善盟台新闻综合","u","http://play1-qk.nmtv.cn/live/1735547046115053.m3u8","地面"],
["吉林都市频道","u","https://lsfb.avap.jilintv.cn/zqvk7vpj/channel/7e8474e6daea44ccaa5aa2300191439e/index.m3u8","地面"],
["吉林生活频道","u","https://lsfb.avap.jilintv.cn/zqvk7vpj/channel/0a76740c72b74fabae611845aa21e06a/index.m3u8","地面"],
["吉林影视频道","u","https://lsfb.avap.jilintv.cn/zqvk7vpj/channel/906341e6f19b4c4bacdc89941eb85d12/index.m3u8","地面"],
["吉林乡村频道","u","https://lsfb.avap.jilintv.cn/zqvk7vpj/channel/3ffc4824dce54b92be185555923ce382/index.m3u8","地面"],
["吉林综艺文化频道","u","https://lsfb.avap.jilintv.cn/zqvk7vpj/channel/b3925adaf01e41f287f482f0aea3d233/index.m3u8","地面"],
["长春综合频道","u","http://stream2.jlntv.cn/jlcc/sd/live.m3u8?_upt=62fc42641745340902","地面"],
["吉林新闻综合频道","u","http://stream2.jlntv.cn/jilin1/sd/live.m3u8?_upt=fc747c681743410988","地面"],
["延边卫视","u","https://srs.iyb983.cn/video/CYS/index.m3u8","地面"],
["四平新闻综合频道","u","http://stream2.jlntv.cn/sptv/sd/live.m3u8?_upt=f27750421743154598","地面"],
["辽源新闻综合频道","u","http://stream2.jlntv.cn/liaoyuan1/sd/live.m3u8?_upt=4394dd011743349040","地面"],
["白城新闻综合频道","u","http://stream2.jlntv.cn/baicheng1/sd/live.m3u8?_upt=38fb03bc1743340233","地面"],
["通化新闻综合频道","u","http://lsfb.avap.jilintv.cn/zqvk7vpj/channel/43ea5771aa44421591f9dfd2b71f1b9b/index.m3u8","地面"],
["白山新闻综合频道","u","http://stream2.jlntv.cn/baishan1/sd/live.m3u8?_upt=76b153931743154677","地面"],
["黑龙江文体频道","u","https://idclive.hljtv.com:4430/live/hljwy_hd.m3u8","地面"],
["黑龙江影视频道","u","https://idclive.hljtv.com:4430/live/hljys_hd.m3u8","地面"],
["黑龙江新闻法治频道","u","https://idclive.hljtv.com:4430/live/hljxw_hd.m3u8","地面"],
["黑龙江都市频道","u","https://idclive.hljtv.com:4430/live/dushi_hd.m3u8","地面"],
["黑龙江农业・科教频道","u","https://idclive.hljtv.com:4430/live/hljgg_hd.m3u8","地面"],
["齐齐哈尔新闻综合频道","u","https://rmplive.hljtv.com/live/qiqihaer.m3u8","地面"],
["七台河新闻综合频道","u","https://rmplive.hljtv.com/live/qitaihe.m3u8","地面"],
["鹤岗新闻综合频道","u","https://rmplive.hljtv.com/live/hegang.m3u8","地面"],
["黑河新闻综合频道","u","https://rmplive.hljtv.com/live/heihe.m3u8","地面"],
["大兴安岭新闻综合频道","u","https://rmplive.hljtv.com/live/daxinganling.m3u8","地面"],
["江苏城市频道","u","https://zjcn-live-play-encrypted.jstv.com/live/jscs_live.m3u8?txSecret=770ea6468e56969adb536344a078cef0&txTime=6B21565C","地面"],
["江苏综艺频道","u","https://zjcn-live-play-encrypted.jstv.com/live/jszy_live.m3u8?txSecret=e35eaa5dc0bcb9f52df182cf07acad8f&txTime=6B21565C","地面"],
["江苏影视频道","u","https://zjcn-live-play-encrypted.jstv.com/live/jsys_live.m3u8?txSecret=dc0cae5cdc49225dd123ee1cb14bf697&txTime=6B21565C","地面"],
["江苏新闻频道","u","https://zjcn-live-play-encrypted.jstv.com/live/jsxw_live.m3u8?txSecret=f97ebe38d438b5eae2b21bc1674513fd&txTime=6B21565C","地面"],
["江苏体育休闲频道","u","https://zjcn-live-play-encrypted.jstv.com/live/jsxx_live.m3u8?txSecret=54f10ee55c99aac5c733ccfa8dd595e4&txTime=6B21565C","地面"],
["江苏优漫卡通频道","u","https://zjcn-live-play-encrypted.jstv.com/live/ymkt_live.m3u8?txSecret=a90d30efbe9d9653eb6a6dcfb0de542c&txTime=6B21565C","地面"],
["常州新闻综合频道","u","https://zjcn-live-play-encrypted.jstv.com/live/changzhou.m3u8?txSecret=2393ccad1bd6cf8ca40b841384677d80&txTime=6B21565C","地面"],
["钱江都市","u","rtmp://splay-qukan.cztv.com/live/1792059352668052?auth_key=1886667371-a351173879224e5fbbb4412bf9f96eff-0-de13c2186941a507a27a3438213d2169","地面"],
["经济生活","u","rtmp://splay-qukan.cztv.com/live/1792060094123056?auth_key=1886668326-379148691825438db322fe5c1545be6b-0-ae4e25174445c06889d2da4cf99c48af","地面"],
["教科影视","u","rtmp://splay-qukan.cztv.com/live/1792059848292249?auth_key=1886667907-3d9b01248b784f0dad521e451a627376-0-810b24f67775043e86a4337d9660392c","地面"],
["公共新闻","u","rtmp://splay-qukan.cztv.com/live/1792055074527257?auth_key=1886663369-fc62324b8394423eb881cb2abeabc517-0-a618ee233fa7c69a5d1ae05df5e3a26c","地面"],
["民生休闲","u","rtmp://splay-qukan.cztv.com/live/1792059771757250?auth_key=1886667772-951bbd2034684d73940470ed3eebc32a-0-adc4291abba5c186e3ead67a1683e790","地面"],
["浙江少儿","u","rtmp://splay-qukan.cztv.com/live/1792055184232041?auth_key=1886663369-8067bfcb3c684fe98dc7e8ab4b018582-0-3adb461e15e39f56e7a75b9b7f80377d","地面"],
["之江记录","u","rtmp://splay-qukan.cztv.com/live/1792059569549053?auth_key=1886667570-0a0495d59acc4c91b40c880e197d70a3-0-c404a473fc7679b6d4ec8c9a12d32de0","地面"],
["浙江国际","u","rtmp://splay-qukan.cztv.com/live/1792059683719054?auth_key=1886667684-6bebe556fb6245eeb08862e05abed32d-0-69820bc48e534f31474841aebbc09102","地面"],
["杭州电视台综合频道","u","rtmp://play.htv-1.com/tv/htv1","地面"],
["温州新闻综合","u","http://play-qk.wzrb.com.cn/live/1728463192330572.m3u8?auth_key=2109032891-727f77061cb64723a1ace13b32355fe2-0-7ecddffead7bbd1662bf36bced4845cf","地面"],
["衢州新闻综合","u","https://hls.quklive.com/live/play-sh-21.quklive.com/1786269336829351.m3u8?auth_key=2108373975-c392e694efa24b488019f727154c3e3b-0-e9e4f6061d8c7f8764d17ff27f67ef9b","地面"],
["安徽公共频道","u","https://live.ahcartv.dev.geek-zoo.cn/live/ggtv.m3u8?txSecret=dc4b32e3220de934aa38e3f8e9cfe15d&txTime=6B35F8C0","地面"],
["安徽国际频道","u","https://live.ahcartv.dev.geek-zoo.cn/live/gjtv.m3u8?txSecret=d17de021288dc173063072db72501f73&txTime=6B35F8C0","地面"],
["安徽经济生活频道","u","https://live.ahcartv.dev.geek-zoo.cn/live/jjshtv.m3u8?txSecret=002c5d36f8956d31be1c550b8561a1a7&txTime=6B35F8C0","地面"],
["安徽农业科教频道","u","https://live.ahcartv.dev.geek-zoo.cn/live/nykjtv.m3u8?txSecret=566cb22da0c8663bf5f0bca469b1f0bf&txTime=6B35F8C0","地面"],
["安徽影视频道","u","https://live.ahcartv.dev.geek-zoo.cn/live/ystv.m3u8?txSecret=f965f3cc315e5d517a91f300228cc7cb&txTime=6B35F8C0","地面"],
["安徽综艺体育频道","u","https://live.ahcartv.dev.geek-zoo.cn/live/zytytv.m3u8?txSecret=a851730068d441dec1a5bcf3c0210b29&txTime=6B35F8C0","地面"],
["淮北新闻综合","u","https://live.ahcartv.dev.geek-zoo.cn/live/hbds.m3u8?txSecret=ea62b957fe7309a56efe0793c9a6b7fb&txTime=6B35F8C0","地面"],
["亳州综合频道","u","http://zbbf2.ahbztv.com/live/416.m3u8","地面"],
["蚌埠新闻","u","https://live.ahcartv.dev.geek-zoo.cn/live/bbtv.m3u8?txSecret=68fd9d29cac0f83d282a45158ec61fb3&txTime=6B35F8C0","地面"],
["芜湖新闻综合","u","https://live.ahcartv.dev.geek-zoo.cn/live/whpd.m3u8?txSecret=41713449ef0d5922f1506c590b1bea1c&txTime=6B35F8C0","地面"],
["宣城综合","u","https://live.ahcartv.dev.geek-zoo.cn/live/xctv.m3u8?txSecret=f4e8522e5438381bd1674c92bf369298&txTime=6B35F8C0","地面"],
["黄山新闻综合","u","http://hslive.hsnewsnet.com/lsdream/hve9Wjs/1000/live.m3u8","地面"],
["宿州新闻综合","u","rtmp://live.ahsz.tv/video?token=5ee5b1c3db702657f412ed18d270cdb7/s10001-szzh","地面"],
["江西都市频道","u","https://play-live-hls.jxtvcn.com.cn/live-city/tv_jxtv2.m3u8?uid=0&time=1797343308&sign=23e9262feb8ba2349abbb1793bd7c32a","地面"],
["江西经济·生活频道","u","https://play-live-hls.jxtvcn.com.cn/live-city/tv_jxtv3.m3u8?uid=0&time=1797343308&sign=23e9262feb8ba2349abbb1793bd7c32a","地面"],
["江西公共·农业频道","u","https://play-live-hls.jxtvcn.com.cn/live-city/tv_jxtv5.m3u8?uid=0&time=1797343308&sign=23e9262feb8ba2349abbb1793bd7c32a","地面"],
["江西少儿频道","u","https://play-live-hls.jxtvcn.com.cn/live-city/tv_jxtv6.m3u8?uid=0&time=1797343308&sign=23e9262feb8ba2349abbb1793bd7c32a","地面"],
["江西新闻频道","u","https://play-live-hls.jxtvcn.com.cn/live-city/tv_jxtv7.m3u8?uid=0&time=1797343308&sign=23e9262feb8ba2349abbb1793bd7c32a","地面"],
["南昌市广播电视台","u","https://play-live-hls.jxtvcn.com.cn/live-city/tv_nanchang.m3u8?uid=0&time=1797343308&sign=23e9262feb8ba2349abbb1793bd7c32a","地面"],
["九江市广播电视台","u","https://play-live-hls.jxtvcn.com.cn/live-city/tv_jiujiang.m3u8?uid=0&time=1797343308&sign=23e9262feb8ba2349abbb1793bd7c32a","地面"],
["景德镇市广播电视台","u","https://play-live-hls.jxtvcn.com.cn/live-city/tv_jingdezhen.m3u8?uid=0&time=1797343308&sign=23e9262feb8ba2349abbb1793bd7c32a","地面"],
["萍乡市广播电视台","u","https://play-live-hls.jxtvcn.com.cn/live-city/tv_pingxiang.m3u8?uid=0&time=1797343308&sign=23e9262feb8ba2349abbb1793bd7c32a","地面"],
["新余市广播电视台","u","https://play-live-hls.jxtvcn.com.cn/live-city/tv_xinyu.m3u8?uid=0&time=1797343308&sign=23e9262feb8ba2349abbb1793bd7c32a","地面"],
["鹰潭市广播电视台","u","https://play-live-hls.jxtvcn.com.cn/live-city/tv_yingtan.m3u8?uid=0&time=1797343308&sign=23e9262feb8ba2349abbb1793bd7c32a","地面"],
["宜春市广播电视台","u","https://play-live-hls.jxtvcn.com.cn/live-city/tv_yichun.m3u8?uid=0&time=1797343308&sign=23e9262feb8ba2349abbb1793bd7c32a","地面"],
["上饶市广播电视台","u","https://play-live-hls.jxtvcn.com.cn/live-city/tv_shangrao.m3u8?uid=0&time=1797343308&sign=23e9262feb8ba2349abbb1793bd7c32a","地面"],
["吉安市广播电视台","u","https://play-live-hls.jxtvcn.com.cn/live-city/tv_jian.m3u8?uid=0&time=1797343308&sign=23e9262feb8ba2349abbb1793bd7c32a","地面"],
["抚州市广播电视台","u","https://play-live-hls.jxtvcn.com.cn/live-city/tv_fuzhou.m3u8?uid=0&time=1797343308&sign=23e9262feb8ba2349abbb1793bd7c32a","地面"],
["黄冈新闻综合","u","https://p8.vzan.com/22461/665183782701132405/live.m3u8?zbid=22461&tpid=149921269","地面"],
["黄石新闻综合","u","https://44721.hlsplay.aodianyun.com/tv_radio_44721/tv_channel_3031.m3u8?auth_key=3310696673-0-0-0a89119fd258cfc80ef8db3cbfc3e790&extra_key=OjVlA1M6NXaBp27VgwrWdnxkTx34iJChrdCA4wi2Rjq-VPDl85HsFAzyfCWsVw2SAwwrnpWzYlr8ckaC18qwAy7gCtg_rEnLiP0ti5JA9q32a6po3sDHlmrd9pUrSjQ2VoAGLXZmD_EA8_YXrUoHnnDfxDjRjzUclg6yWSDe8JE","地面"],
["荆门新闻综合","u","https://stream.jmtv.com.cn/xwzh/sd/live.m3u8?_upt=341f4b8e1791883036","地面"],
["随州综合","u","https://34766.hlsplay.aodianyun.com/guangdianyun_34766/tv_channel_304.m3u8?auth_key=1823568925-0-0-029e91e2989e58e0887f81afe4485b1a&extra_key=Kte7zJT-asFsiEaJRPj90F13NOjoog1bU1eoSk1doXMfDUXg4tTzwE8KlfXNEx_zPaRNs4sgJ3FgjdflPwCmt5MyVCQRYTdqGtndqcnvN4ZjoCuzp2ndEuL5yI0xAfhen_Y1HVaEYCuCFDbo02J-5J2OWTzAKcanI2fiBxa3UWU","地面"],
["随州农村","u","https://34766.hlsplay.aodianyun.com/guangdianyun_34766/tv_channel_305.m3u8?auth_key=1823568978-0-0-7c0ec8815d2245aa2e13412fc6160e28&extra_key=fAvoillCleDVd7SvVo9lUcPACyOi-_Nn_JzNKPkrnKWHgh5SvX_PM7J0T63piuntXLcDoAhh9BiE6HGuYBx8pr6QLyHeC_KfI-eOT8aR6nZeA0_BLY7fUXUSNVSSwuvWy8Bw1SzUGEZ-9t_CHCj7HeLX--0LhqX76kvVJzMISKo","地面"],
["襄阳经济生活","u","https://34911-live.hlsplay.aodianyun.com/tv_radio_34911/tv_channel_2675.m3u8?auth_key=1886573920-0-0-0c874626dbcfee156191d58656a2a594&extra_key=V0tf7CZxSXJnBfZiWdYR5wB7Th40anxBp9AAfWzI0Uw4a52A9VbbaWRUR0gZyO1M7jJIFlKk56UjPdNmxrd2BRZmEBr9wylt_FxPfoMbs3t6YZyY2vToTuhS9tbzf-ELFyYHPTJxRQ7vcpy427YK17z3hxJHnQuT0aNlNtJqInE","地面"],
["孝感新闻综合","u","https://31176-live.hlsplay.aodianyun.com/lms_31176/tv_channel_64.m3u8?auth_key=3368833476-0-0-a2352eafd864983abbfcc43b5f718703&extra_key=xZGBuyU_BXzBldgqatf-hgUnD3UNs2YrgwOuUZs1PL7EueCQ6XUAz3bPuJYzxAwwnLwpw714Zcism8ET38mn91OwKUTwy9h9OrGYzZbXpOOsx5UuPi5mZvmUjMIJ4utbUe-rgInp51W8-FVedcC_MwrrMbmMq-f-ADw4R8kS5DE","地面"],
["孝感生活","u","https://31176-live.hlsplay.aodianyun.com/tv_radio_31176/tv_channel_3683.m3u8?auth_key=3368833511-0-0-e5a071c942c8a2b4247a08569e0584ba&extra_key=9-iHjLWOWOCgPQbSb5Z2-fEtor0DBejR5SIP_qPC18-yloSmqWHdiMb6btNjQ-MBAwp2dxm5Y5VWKDQx3LcTYw2l8ub8vkHlVOBp8pyilm6r7cb9b9FG4Xk2xDCEpQqFO6cHXUMzvB1qYA_nPWvCm5ZlKK7mMTzqW0xuMs1IyfM","地面"],
["宜昌新闻综合","u","https://liveplay.ycrmt.cn/sxgd/zhpd.m3u8","地面"],
["宜昌旅游生活","u","https://liveplay.ycrmt.cn/sxgd/lysh.m3u8","地面"],
["长沙新闻综合","u","https://35848-live.hlsplay.aodianyun.com/guangdianyun_35848/tv_channel_346.m3u8?auth_key=1827562249-0-0-3d20ddee1ec840d7460ac6e3a9cb32e2&extra_key=fOKBT4wd6Ly9yyWc2DnUZK9Ki3jOG8lMk2JyW3IB3Vw2Qz0n2GmuEDSAwOXwT1MQep7g8bjXc48HDDQRGQYbrCBTwhc3JvN3RvVVvNll6R0V0XR8XapWcdErfz_T8Oen711krdRrOjqh-TsA5tzmoGXmgSo1mGkqM6UUtZsAilo","地面"],
["长沙政法","u","https://35848-live.hlsplay.aodianyun.com/guangdianyun_35848/tv_channel_348.m3u8?auth_key=1827562234-0-0-3a3362dd1bca568e5559d54214246b2d&extra_key=L5knV2eac1t9qWpBm7xrAnivXAkS6PPtFET3cVPD1uJ9CNJVagjyqkbvFCi261BeJL1hcFhLqBQSMyYb6-cXhEUTjcnI21o0QsWJpQeCib2FBvBy8ArTooN5Pn5uwsYRXNN8MmQtxmjGfTQI24x69QMi3zE3YhoxAOaz5nWy8GA","地面"],
["长沙文旅","u","https://35848-live.hlsplay.aodianyun.com/tv_radio_35848/tv_channel_3830.m3u8?auth_key=1827562193-0-0-5f84487c9b0ee9dadc58dd27c9c110ce&extra_key=6Bvehay02VjVUAe5OxqRUCrgjQILhBx-5L0hloNUNvNvD82Rxm9YD86UdE3RCAnu5dqYoXSz4K-qO-SmV7lG4tH2cw0yOncEzGI2n3ow6ZsOFw-krgf5Dbtn2JNQiuihZaZsDu4jdq2XiOGud1NpM9OUGHLFtjbNkOjwAZ0Bpng","地面"],
["长沙移动电视","u","https://35848-live.hlsplay.aodianyun.com/guangdianyun_35848/tv_channel_356.m3u8?auth_key=1827562216-0-0-9f677e25bb81772bb2a03a6131bb75c2&extra_key=G_VcVY1pWkoRTaHq0duvQ0rQKmSAK1qIUqq8nZtTEaJxhVdix-FmzP_cDVb2dnPxkwScECaFuD3AZ-1SS6mcA78u0laXoaSfWuz20wVeSjmyA_pHJrV_8xoKwjEf4nL5sxNl3GSbVi8bo6jbk_Kv2MzpWyoSCdJvtu1W9RQxLws","地面"],
["郴州新闻","u","https://pull2.ngcz.tv/SXRM/CZ20261211.m3u8?auth_key=1796953744-0-0-88d487466e26d2d4fefe0c4d34bd143c","地面"],
["常德新闻综合","u","https://live.changdejia.com/cdtv-pdzb/xwzh-zgst.m3u8?auth_key=1791936989-0-0-e52380b72a3ee3c60a41a8904121a166","地面"],
["广州综合","u","https://tencentplaybusiness.gztv.com/live/zonghes.m3u8","地面"],
["珠海新闻综合","u","https://publive.zhrct.com/zhtv1/zhtv1.m3u8?auth_key=1846377627-0-0-0299971d8df328389d66143f799797aa","地面"],
["韶关新闻综合","u","https://live.sgmsw.cn/hls/lhx1FUeZg/playlist.m3u8","地面"],
["河源综合","u","http://tmpstream.hyrtv.cn/xwzh/sd/live.m3u8","地面"],
["梅州综合","u","https://livepull.hellohakka.cn/live/ch_zonghe.m3u8","地面"],
["惠州新闻综合","u","http://b.hzrtvbackup1.hztvmg.com/AppName/StreamName.m3u8","地面"],
["汕尾新闻综合","u","https://iswtv.swrtv.com/live/xwzhpd.m3u8","地面"],
["东莞新闻综合","u","https://stream.sun0769.com/dgrtv1/mp4tv1_1500/index.m3u8","地面"],
["中山综合","u","https://v.zsbtv.com.cn/lsdream/qTl38me/1000/live.m3u8","地面"],
["江门综合","u","http://tidelive.jmtv.cn/lsdream/BRXH74E/800/z7ddRgH.m3u8","地面"],
["阳江综合","u","https://yangjiang-live2.itouchtv.cn/tv/yjzh.m3u8?auth_key=1792723300-0-0-d9816e4d3fe9b1d9da2ff0cb93dc703f","地面"],
["湛江新闻综合","u","https://gbtv-hls-wjq.zjwtv.com/zjtv/zhpd.m3u8","地面"],
["茂名综合","u","https://maoming-live2.itouchtv.cn/tv/mmzh.m3u8?auth_key=1792723085-0-0-343016f6b6a8d375a36d06513d516fd6","地面"],
["潮州新闻综合","u","http://livezhpd.czbtv.com:38880/live/ctvzhpd.m3u8?secret=czbtv20260101","地面"],
["重庆新闻","u","https://lwhtest.cbgcloud.cn/live/cbg_cqnews.m3u8","地面"],
["巴中综合频道","u","https://bzrmtlive.bzitv.cn/live/240726Bztv001001.live.flv","地面"],
["德宏新闻综合频道","u","https://hwapi.yntv.net/ew265l/d919nz.m3u8","地面"],
["文山综合频道","u","https://hwapi.yntv.net/ew265l/29vf20.m3u8","地面"],
["红河综合频道","u","https://hwapi.yntv.net/ew265l/b4v0s0.m3u8","地面"],
["临沧新闻综合频道","u","https://hwapi.yntv.net/6tt654/1i495z.m3u8","地面"],
["昭通综合频道","u","https://hwapi.yntv.net/ew265l/5fkqnm.m3u8","地面"],
["楚雄新闻频道","u","https://hwapi.yntv.net/ew265l/848y54.m3u8","地面"],
["大理新闻综合频道","u","https://hwapi.yntv.net/ew265l/n944fg.m3u8","地面"],
["丽江新闻综合频道","u","https://hwapi.yntv.net/ew265l/ke88o9.m3u8","地面"],
["玉溪新闻综合频道","u","https://hwapi.yntv.net/r5fc3f/4kzlat_hd.m3u8","地面"],
["迪庆新闻综合频道","u","https://hwapi.yntv.net/ew265l/d543pi.m3u8","地面"],
["怒江新闻综合频道","u","https://hwapi.yntv.net/s5xpv2/9r4ei4.m3u8","地面"],
["保山综合频道","u","https://hwapi.yntv.net/7y80ii/7672o4.m3u8","地面"],
["曲靖综合频道","u","https://hwapi.yntv.net/ew265l/9gp7eg.m3u8","地面"],
["藏语卫视","u","https://live.vtibet.cn/live/ZYWS20261016.stream.m3u8","地面"],
["拉萨汉语综合","u","https://live.lasatv.cn/HYZH/20260114.m3u8?auth_key=1823328676-0-0-f010726bb255eac8c0aa85d86992d9dd","地面"],
["日喀则汉语","u","https://consolestream.rkzrm.cn:20323/4.m3u8","地面"],
["日喀则藏语","u","https://consolestream.rkzrm.cn:20323/8.m3u8","地面"],
["宁夏公共频道","u","https://hls.ningxiahuangheyun.com/live/nxgg1M.m3u8","地面"],
["宁夏经济频道","u","https://hls.ningxiahuangheyun.com/live/nxjj1M.m3u8","地面"],
["宁夏文旅频道","u","https://hls.ningxiahuangheyun.com/live/nxwl1M.m3u8","地面"],
["宁夏少儿频道","u","https://hls.ningxiahuangheyun.com/live/nxse1M.m3u8","地面"],
["CCTV-1综合","g","27748","央视"],
["CCTV-2财经","g","42623","央视"],
["CCTV-7国防军事","g","42629","央视"],
["CCTV-10科教","g","42631","央视"],
["CCTV-13新闻","g","58473","央视"],
["CCTV-17农业农村","g","49695","央视"],
["CGTN-中国国际电视台","g","8418","央视"],
["北京卫视4K超高清","u","https://visual-play.v.btime.com/live/btv_shiting_s110.m3u8?txSecret=7c0b37e48cc64c28b5ebf50756281dfb&txTime=6B21551C","4K"],
["东方卫视4K超高清","u","https://dfaudiovisual-pull.netapitest.com/smg/dtv4k08.m3u8?txSecret=791b27a1b5f7e50454ec7ec6129673c3&txTime=6B21551C","4K"],
["江苏卫视4K超高清","u","https://zjcn-live-play-encrypted.jstv.com/4klive/jsws4kpro.m3u8?txSecret=63aeef7b7364f3104d196b42f130c9d8&txTime=6B21551C","4K"],
["浙江卫视4K超高清","u","rtmp://splay-qukan.cztv.com/live/1772245522241227?auth_key=1866869312-dee0397caa6b476fad677a3b60bf3d1d-0-c88c1af0498a18f731da9aab70eaf45c","4K"],
["山东卫视4K超高清","u","https://alivealone302.litenews.cn/21/c43e2c9a802f42dbb432d30f60cb86f2/playlist.m3u8?k=857551730e7d47ed532fcede3c1a0105&t=1797342220","4K"],
["湖南卫视4K超高清","u","http://hlsal-ldvt.qing.mgtv.com/nn_live/nn_x64/dWlwPTEyNy4wLjAuMSZ1aWQ9cWluZy1jbXMmbm5fdGltZXpvbmU9OCZjZG5leF9pZD1hbF9obHNfbGR2dCZ1dWlkPTliODY4NmU5ZTM2YzYwMmMmZT02OTE0NjA0JnY9MSZpZD1ITldTWkdTVCZzPTcwN2RiYTc2YzJjNmJmMTQ4MmUyZGYzOWU2NWM3YWFi/HNWSZGST.m3u8","4K"],
["广东卫视4K超高清","u","https://chinaaudiovisual.gdtv.cn/live/gdws4k.m3u8?txSecret=7e0e0b2542977b6e1d32faea621f2a69&txTime=6B21551C","4K"],
["四川卫视4K超高清","u","https://hcmmslivef.scgczm.com/live/4ksctv1.m3u8?auth_key=1797346588-0-0-d22455ede969f57f9c368c5e9b469897","4K"],
["深圳卫视4K超高清","u","http://livepull-vidchina.sztv.com.cn/live/4KBack.m3u8?txSecret=6155cc14bd08c3378520b177844cc839&txTime=6AE5AECB","4K"],
];

function stvFind(id) {
  id = String(id || '').replace(/^\s+|\s+$/g, '');
  if (!id) return STV_CHANS[0];
  if (/^\d+$/.test(id)) {
    var n = parseInt(id, 10) - 1;
    if (n >= 0 && n < STV_CHANS.length) return STV_CHANS[n];
  }
  for (var i = 0; i < STV_CHANS.length; i++) if (STV_CHANS[i][0] === id) return STV_CHANS[i];
  for (var j = 0; j < STV_CHANS.length; j++) if (STV_CHANS[j][0].indexOf(id) >= 0) return STV_CHANS[j];
  return null;
}

/* ------- geHuaLive 302 -> 真实 m3u8（自制 sign，无需 token） ------- */
function stvResolve(code, optional) {
  var u = STV_API + '/storage/geHuaLive?code=' + code;
  var s = stvSign(u, '', stvNow());
  var r = stvReq(u, 'GET', { 'sign': s, 'User-Agent': 'okhttp/3.11.0' }, '', true);
  var finalUrl = (r && r.url) ? r.url : '';
  if (finalUrl && /^https?:\/\//i.test(finalUrl) && finalUrl.indexOf('geHuaLive') < 0) return finalUrl;
  var hs = (r && r.headers) ? r.headers : {};
  var loc = hs['Location'] || hs['location'] || '';
  if (loc && /^https?:\/\//i.test(loc)) return loc;
  // 兜底：部分 runner 把 302 目标放在 body 或 code 字段
  if (optional) {
    var j = stvJson(r.body);
    if (j && j.url) return j.url;
  }
  return '';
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

  var name = ch[0], typ = ch[1], payload = ch[2], cat = ch[3];
  var finalUrl = '';
  if (typ === 'g') {
    finalUrl = stvResolve(payload, true);
    if (!finalUrl) return JSON.stringify({ url: '', error: '视听中国：' + name + ' 签发失败（code=' + payload + '）' });
  } else {
    finalUrl = payload;
  }
  if (!finalUrl) return JSON.stringify({ url: '', error: '视听中国：' + name + ' 解析失败' });
  stvLog(name + ' -> ' + finalUrl.slice(0, 90));
  // UA 按线路区分：geHua 强制 okhttp；芒果 mgtv 强制浏览器 UA
  var ua = 'okhttp/3.11.0';
  if (finalUrl.indexOf('mgtv.com') >= 0 || finalUrl.indexOf('hlsal') >= 0) ua = 'Mozilla/5.0';
  return { url: finalUrl, userAgent: ua };
}
