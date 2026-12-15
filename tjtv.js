/* ============================================================
 * 天津广电 · WiseTV（万视达 / 津云）直播源 · mytv / 酷9 原生 JS 源  v1.0
 * ------------------------------------------------------------
 * 协议：津云 App（cn.com.enorth.jinyun）内置的 WiseTV 取流接口
 *   API : https://jyapi2.wisetv.com.cn:8684/v3
 *   1) POST /fdl/crypt/getWise4PK   → RSA 公钥（1024 位，1 小时复用）
 *   2) 明文  cn.com.enorth.jinyun|<8位hex会话键>|<32位频道ID>
 *        按 64 字节分块 RSA-PKCS1v1.5 → base64
 *        → 3DES-ECB（App 内置 24 字节密钥）→ hex → 左移 4 个字符
 *        作为 wise4ParaBody
 *   3) POST /fdl/crypt/getWise4Url  → data.url
 *   4) data.url 右移 4 个字符 → 3DES-ECB 解密（内置密钥）→ 内层 hex
 *        → 3DES-ECB 解密（会话键 ×3 作 24 字节密钥）→ 直播地址
 *   每次签发由服务端在 live-tx（腾讯）/ live2（网宿）/ live-bd（百度）
 *   三家 CDN 间轮换；radio-tx / radio2 / radio-bd 为广播线路。
 *   地址带时效（网宿/百度约 10 分钟，腾讯较长），所以本脚本每次解析
 *   都实时签发，不写死任何静态地址。
 *
 * 全部加解密（RSA / 3DES / Base64）都在本文件内用纯 JS 实现，
 * 不依赖 CryptoJS / Node / 网络库，适配 mytv 的 QuickJS 与本地播放器。
 *
 * 用法（?id= 取频道，一行一个台）：
 *   天津卫视,javascript://<本文件在线地址>?id=tjws
 *   天津卫视4K,javascript://<本文件在线地址>?id=tjws4k
 *   ...（完整列表见同目录 订阅样例.txt；id 也可直接写频道名或频道号）
 * ============================================================ */

var WT_API = 'https://jyapi2.wisetv.com.cn:8684/v3';
var WT_UA = 'okhttp/4.9.3';
var WT_AK = 'HyQuy347BBv9En+0VZ8ToA==';
var WT_SK = 'CQNRW8hsdrKKwHr1ofFgdw==';
var WT_CK = '298826ae269c0ba92bc6b7fb';   /* App 内置 24 字节 3DES 密钥 */
var WT_BUNDLE = 'cn.com.enorth.jinyun';   /* 津云 App 包名 */
var WT_DEV = (function () {
  var h = '0123456789abcdef', s = '';
  for (var i = 0; i < 16; i++) s += h.charAt((Math.random() * 16) | 0);
  return s;
})();

/* ---------------- 频道表（id → 名称 + WiseTV 频道 ID） ---------------- */
var WT_CH = {
  'tjws':   { name: '天津卫视',     cid: '30001110000000000000000000000698' },
  'tjws4k': { name: '天津卫视4K',   cid: '30001110000000000000000000002842' },
  'tjxw':   { name: '天津新闻',     cid: '30001110000000000000000000000699' },
  'tjwy':   { name: '天津文艺',     cid: '30001110000000000000000000000700' },
  'tjys':   { name: '天津影视',     cid: '30001110000000000000000000000701' },
  'tjds':   { name: '天津都市',     cid: '30001110000000000000000000000702' },
  'tjty':   { name: '天津体育',     cid: '30001110000000000000000000000692' },
  'tjjy':   { name: '天津教育',     cid: '30001110000000000000000000000693' },
  'sjsg':   { name: '三佳购物',     cid: '30001110000000000000000000000697' },
  'yqjp':   { name: '羽球精品',     cid: '30001110000000000000000000001942' },
  'r_xiangsheng': { name: '相声广播',     cid: '30001110000000000000000000000691' },
  'r_xinwen':     { name: '新闻广播',     cid: '30001110000000000000000000000684' },
  'r_jiaotong':   { name: '交通广播',     cid: '30001110000000000000000000000686' },
  'r_jingji':     { name: '经济广播',     cid: '30001110000000000000000000000682' },
  'r_shenghuo':   { name: '生活广播',     cid: '30001110000000000000000000000685' },
  'r_yinyue':     { name: '音乐广播',     cid: '30001110000000000000000000000689' },
  'r_xiaoshuo':   { name: '小说广播',     cid: '30001110000000000000000000000687' },
  'r_sijiache':   { name: '私家车音乐',   cid: '30001110000000000000000000000688' },
  'r_wenyi':      { name: '文艺广播',     cid: '30001110000000000000000000000683' },
  'r_xianwang':   { name: '现网听新闻',   cid: '30001110000000000000000000000690' },
  'r_jingdian':   { name: '经典音乐',     cid: '30001110000000000000000000001083' }
};

var WT_ALIAS = {
  '天津卫视': 'tjws', '卫视': 'tjws', 'tjws': 'tjws', '11': 'tjws',
  '天津卫视4K': 'tjws4k', '天津卫视 4K': 'tjws4k', '4k': 'tjws4k', '980': 'tjws4k',
  '天津新闻': 'tjxw', 'tjxw': 'tjxw', '12': 'tjxw',
  '天津文艺': 'tjwy', 'tjwy': 'tjwy', '13': 'tjwy',
  '天津影视': 'tjys', 'tjys': 'tjys', '14': 'tjys',
  '天津都市': 'tjds', 'tjds': 'tjds', '15': 'tjds',
  '天津体育': 'tjty', 'tjty': 'tjty', '16': 'tjty',
  '天津教育': 'tjjy', 'tjjy': 'tjjy', '17': 'tjjy',
  '三佳购物': 'sjsg', 'sjsg': 'sjsg', '21': 'sjsg',
  '羽球精品': 'yqjp', '羽球精品赛事': 'yqjp', '劲爆赛场': 'yqjp', 'yqjp': 'yqjp', '704': 'yqjp',
  '相声广播': 'r_xiangsheng', '天津相声广播': 'r_xiangsheng', 'r_xiangsheng': 'r_xiangsheng', '1': 'r_xiangsheng',
  '新闻广播': 'r_xinwen', '天津新闻广播': 'r_xinwen', 'r_xinwen': 'r_xinwen', '2': 'r_xinwen',
  '交通广播': 'r_jiaotong', '天津交通广播': 'r_jiaotong', 'r_jiaotong': 'r_jiaotong', '3': 'r_jiaotong',
  '经济广播': 'r_jingji', '天津经济广播': 'r_jingji', 'r_jingji': 'r_jingji', '4': 'r_jingji',
  '生活广播': 'r_shenghuo', '天津生活广播': 'r_shenghuo', 'r_shenghuo': 'r_shenghuo', '5': 'r_shenghuo',
  '音乐广播': 'r_yinyue', '天津音乐广播': 'r_yinyue', 'r_yinyue': 'r_yinyue', '7': 'r_yinyue',
  '小说广播': 'r_xiaoshuo', '天津小说广播': 'r_xiaoshuo', 'r_xiaoshuo': 'r_xiaoshuo', '8': 'r_xiaoshuo',
  '私家车音乐': 'r_sijiache', '私家车音乐广播': 'r_sijiache', 'r_sijiache': 'r_sijiache', '9': 'r_sijiache',
  '文艺广播': 'r_wenyi', '天津文艺广播': 'r_wenyi', 'r_wenyi': 'r_wenyi', '960': 'r_wenyi',
  '现网听新闻': 'r_xianwang', '现网听新闻广播': 'r_xianwang', 'r_xianwang': 'r_xianwang', '962': 'r_xianwang',
  '经典音乐': 'r_jingdian', '经典音乐广播': 'r_jingdian', 'r_jingdian': 'r_jingdian', '961': 'r_jingdian'
};
/* 每个频道 id 自身与中文名自动可查 */
for (var _wk in WT_CH) {
  if (!WT_ALIAS[_wk]) WT_ALIAS[_wk] = _wk;
  if (!WT_ALIAS[WT_CH[_wk].name]) WT_ALIAS[WT_CH[_wk].name] = _wk;
}

/* ============================ 纯 JS 加密原语 ============================ */

var WT_B64C = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function wtAscii(str) {
  var out = [];
  for (var i = 0; i < str.length; i++) out.push(str.charCodeAt(i) & 0xff);
  return out;
}
function wtFromAscii(arr) {
  var s = '';
  for (var i = 0; i < arr.length; i++) s += String.fromCharCode(arr[i]);
  return s;
}
function wtHex(bytes) {
  var h = '0123456789abcdef', s = '';
  for (var i = 0; i < bytes.length; i++) s += h.charAt((bytes[i] >> 4) & 15) + h.charAt(bytes[i] & 15);
  return s;
}
function wtUnhex(hex) {
  var out = [];
  for (var i = 0; i + 1 < hex.length; i += 2) out.push(parseInt(hex.slice(i, i + 2), 16));
  return out;
}
function wtB64Encode(bytes) {
  var out = '';
  for (var i = 0; i < bytes.length; i += 3) {
    var b0 = bytes[i], b1 = i + 1 < bytes.length ? bytes[i + 1] : 0, b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    var n = (b0 << 16) | (b1 << 8) | b2;
    out += WT_B64C.charAt((n >> 18) & 63) + WT_B64C.charAt((n >> 12) & 63) +
           (i + 1 < bytes.length ? WT_B64C.charAt((n >> 6) & 63) : '=') +
           (i + 2 < bytes.length ? WT_B64C.charAt(n & 63) : '=');
  }
  return out;
}
function wtB64Decode(str) {
  var s = String(str).replace(/[^A-Za-z0-9+/=]/g, '');
  var out = [], buf = 0, bits = 0;
  for (var i = 0; i < s.length; i++) {
    var c = s.charAt(i);
    if (c === '=') break;
    var v = WT_B64C.indexOf(c);
    if (v < 0) continue;
    buf = (buf << 6) | v; bits += 6;
    if (bits >= 8) { bits -= 8; out.push((buf >> bits) & 0xff); }
  }
  return out;
}

/* ---------- BigInt 模幂（RSA） ---------- */
function wtBytesToBig(bytes) {
  var hex = '0x' + wtHex(bytes);
  return BigInt(hex);
}
function wtBigToBytes(x, len) {
  var hex = x.toString(16);
  while (hex.length < len * 2) hex = '0' + hex;
  if (hex.length > len * 2) hex = hex.slice(hex.length - len * 2);
  return wtUnhex(hex);
}
function wtModPow(base, exp, mod) {
  var ZERO = BigInt(0), ONE = BigInt(1), TWO = BigInt(2);
  var r = ONE, b = base % mod, e = exp;
  while (e > ZERO) {
    if (e % TWO === ONE) r = (r * b) % mod;
    e = e / TWO;
    b = (b * b) % mod;
  }
  return r;
}

/* ---------- 解析 PEM SPKI 公钥 → {n, e, k} ---------- */
function wtDerTlv(b, pos) {
  var tag = b[pos], p = pos + 1, len = b[p++];
  if (len & 0x80) {
    var n = len & 0x7f; len = 0;
    for (var i = 0; i < n; i++) len = (len << 8) | b[p++];
  }
  return { tag: tag, next: p + len, body: p, end: p + len };
}
function wtParsePk(pem) {
  var text = String(pem).replace(/-----[^-]+-----/g, '');
  var der = wtB64Decode(text);
  var top = wtDerTlv(der, 0);                 /* SEQUENCE */
  var alg = wtDerTlv(der, top.body);          /* SEQUENCE (AlgorithmIdentifier) */
  var bit = wtDerTlv(der, alg.next);          /* BIT STRING */
  var seq = wtDerTlv(der, bit.body + 1);      /* SEQUENCE (RSAPublicKey) */
  var nT = wtDerTlv(der, seq.body);           /* INTEGER n */
  var eT = wtDerTlv(der, nT.next);            /* INTEGER e */
  var nBytes = der.slice(nT.body, nT.end);
  while (nBytes.length > 1 && nBytes[0] === 0) nBytes.shift();
  var eBytes = der.slice(eT.body, eT.end);
  while (eBytes.length > 1 && eBytes[0] === 0) eBytes.shift();
  return { n: wtBytesToBig(nBytes), e: wtBytesToBig(eBytes), k: nBytes.length };
}
function wtRsaEncryptChunk(pk, chunk) {
  var k = pk.k, psLen = k - 3 - chunk.length;
  if (psLen < 8) throw new Error('RSA 分块过长');
  var em = [0, 2];
  for (var i = 0; i < psLen; i++) {
    var r = 0; while (r === 0) r = (Math.random() * 256) | 0;
    em.push(r);
  }
  em.push(0);
  for (var j = 0; j < chunk.length; j++) em.push(chunk[j]);
  return wtBigToBytes(wtModPow(wtBytesToBig(em), pk.e, pk.n), k);
}

/* ---------- DES / 3DES-ECB（带 PKCS#7 填充） ---------- */
var WT_IP = [58,50,42,34,26,18,10,2,60,52,44,36,28,20,12,4,62,54,46,38,30,22,14,6,64,56,48,40,32,24,16,8,57,49,41,33,25,17,9,1,59,51,43,35,27,19,11,3,61,53,45,37,29,21,13,5,63,55,47,39,31,23,15,7];
var WT_FP = [40,8,48,16,56,24,64,32,39,7,47,15,55,23,63,31,38,6,46,14,54,22,62,30,37,5,45,13,53,21,61,29,36,4,44,12,52,20,60,28,35,3,43,11,51,19,59,27,34,2,42,10,50,18,58,26,33,1,41,9,49,17,57,25];
var WT_E  = [32,1,2,3,4,5,4,5,6,7,8,9,8,9,10,11,12,13,12,13,14,15,16,17,16,17,18,19,20,21,20,21,22,23,24,25,24,25,26,27,28,29,28,29,30,31,32,1];
var WT_P  = [16,7,20,21,29,12,28,17,1,15,23,26,5,18,31,10,2,8,24,14,32,27,3,9,19,13,30,6,22,11,4,25];
var WT_PC1 = [57,49,41,33,25,17,9,1,58,50,42,34,26,18,10,2,59,51,43,35,27,19,11,3,60,52,44,36,63,55,47,39,31,23,15,7,62,54,46,38,30,22,14,6,61,53,45,37,29,21,13,5,28,20,12,4];
var WT_PC2 = [14,17,11,24,1,5,3,28,15,6,21,10,23,19,12,4,26,8,16,7,27,20,13,2,41,52,31,37,47,55,30,40,51,45,33,48,44,49,39,56,34,53,46,42,50,36,29,32];
var WT_SHIFTS = [1,1,2,2,2,2,2,2,1,2,2,2,2,2,2,1];
var WT_S = [
 [14,4,13,1,2,15,11,8,3,10,6,12,5,9,0,7,0,15,7,4,14,2,13,1,10,6,12,11,9,5,3,8,4,1,14,8,13,6,2,11,15,12,9,7,3,10,5,0,15,12,8,2,4,9,1,7,5,11,3,14,10,0,6,13],
 [15,1,8,14,6,11,3,4,9,7,2,13,12,0,5,10,3,13,4,7,15,2,8,14,12,0,1,10,6,9,11,5,0,14,7,11,10,4,13,1,5,8,12,6,9,3,2,15,13,8,10,1,3,15,4,2,11,6,7,12,0,5,14,9],
 [10,0,9,14,6,3,15,5,1,13,12,7,11,4,2,8,13,7,0,9,3,4,6,10,2,8,5,14,12,11,15,1,13,6,4,9,8,15,3,0,11,1,2,12,5,10,14,7,1,10,13,0,6,9,8,7,4,15,14,3,11,5,2,12],
 [7,13,14,3,0,6,9,10,1,2,8,5,11,12,4,15,13,8,11,5,6,15,0,3,4,7,2,12,1,10,14,9,10,6,9,0,12,11,7,13,15,1,3,14,5,2,8,4,3,15,0,6,10,1,13,8,9,4,5,11,12,7,2,14],
 [2,12,4,1,7,10,11,6,8,5,3,15,13,0,14,9,14,11,2,12,4,7,13,1,5,0,15,10,3,9,8,6,4,2,1,11,10,13,7,8,15,9,12,5,6,3,0,14,11,8,12,7,1,14,2,13,6,15,0,9,10,4,5,3],
 [12,1,10,15,9,2,6,8,0,13,3,4,14,7,5,11,10,15,4,2,7,12,9,5,6,1,13,14,0,11,3,8,9,14,15,5,2,8,12,3,7,0,4,10,1,13,11,6,4,3,2,12,9,5,15,10,11,14,1,7,6,0,8,13],
 [4,11,2,14,15,0,8,13,3,12,9,7,5,10,6,1,13,0,11,7,4,9,1,10,14,3,5,12,2,15,8,6,1,4,11,13,12,3,7,14,10,15,6,8,0,5,9,2,6,11,13,8,1,4,10,7,9,5,0,15,14,2,3,12],
 [13,2,8,4,6,15,11,1,10,9,3,14,5,0,12,7,1,15,13,8,10,3,7,4,12,5,6,11,0,14,9,2,7,11,4,1,9,12,14,2,0,6,10,13,15,3,5,8,2,1,14,7,4,10,8,13,15,12,9,0,3,5,6,11]
];
function wtPermute(bits, table) {
  var out = new Array(table.length);
  for (var i = 0; i < table.length; i++) out[i] = bits[table[i] - 1];
  return out;
}
function wtDesSubkeys(keyBytes) {
  var kbits = [];
  for (var i = 0; i < 8; i++) for (var j = 7; j >= 0; j--) kbits.push((keyBytes[i] >> j) & 1);
  var kp = wtPermute(kbits, WT_PC1);
  var C = kp.slice(0, 28), D = kp.slice(28, 56), sub = [];
  for (var r = 0; r < 16; r++) {
    var s = WT_SHIFTS[r];
    C = C.slice(s).concat(C.slice(0, s));
    D = D.slice(s).concat(D.slice(0, s));
    sub.push(wtPermute(C.concat(D), WT_PC2));
  }
  return sub;
}
function wtFeistel(R, K) {
  var e = wtPermute(R, WT_E), x = new Array(48);
  for (var i = 0; i < 48; i++) x[i] = e[i] ^ K[i];
  var so = [];
  for (var b = 0; b < 8; b++) {
    var o = b * 6;
    var row = (x[o] << 1) | x[o + 5];
    var col = (x[o + 1] << 3) | (x[o + 2] << 2) | (x[o + 3] << 1) | x[o + 4];
    var v = WT_S[b][row * 16 + col];
    so.push((v >> 3) & 1, (v >> 2) & 1, (v >> 1) & 1, v & 1);
  }
  return wtPermute(so, WT_P);
}
function wtDesBlock(block, subkeys, decrypt) {
  var bits = [], i, j;
  for (i = 0; i < 8; i++) for (j = 7; j >= 0; j--) bits.push((block[i] >> j) & 1);
  var ip = wtPermute(bits, WT_IP);
  var L = ip.slice(0, 32), R = ip.slice(32, 64);
  for (var r = 0; r < 16; r++) {
    var K = subkeys[decrypt ? 15 - r : r];
    var f = wtFeistel(R, K);
    var nR = new Array(32);
    for (i = 0; i < 32; i++) nR[i] = L[i] ^ f[i];
    L = R; R = nR;
  }
  var pre = wtPermute(R.concat(L), WT_FP);
  var out = new Array(8);
  for (i = 0; i < 8; i++) {
    var v = 0;
    for (j = 0; j < 8; j++) v = (v << 1) | pre[i * 8 + j];
    out[i] = v;
  }
  return out;
}
function wtDes3Ecb(bytes, keyBytes, decrypt) {
  var k1 = keyBytes.slice(0, 8), k2 = keyBytes.slice(8, 16), k3 = keyBytes.slice(16, 24);
  var s1 = wtDesSubkeys(k1), s2 = wtDesSubkeys(k2), s3 = wtDesSubkeys(k3);
  if (!decrypt) {
    var padLen = 8 - (bytes.length % 8);
    var data = bytes.slice();
    for (var p = 0; p < padLen; p++) data.push(padLen);
    var out = [];
    for (var i = 0; i < data.length; i += 8) {
      var blk = data.slice(i, i + 8);
      blk = wtDesBlock(blk, s1, false);
      blk = wtDesBlock(blk, s2, true);
      blk = wtDesBlock(blk, s3, false);
      out = out.concat(blk);
    }
    return out;
  }
  var res = [];
  for (var j = 0; j < bytes.length; j += 8) {
    var b = bytes.slice(j, j + 8);
    b = wtDesBlock(b, s3, true);
    b = wtDesBlock(b, s2, false);
    b = wtDesBlock(b, s1, true);
    res = res.concat(b);
  }
  if (res.length === 0) return res;
  var pad = res[res.length - 1];
  if (pad >= 1 && pad <= 8 && pad <= res.length) res = res.slice(0, res.length - pad);
  return res;
}

/* ============================ 协议调用 ============================ */

function wtHeaders() {
  return [
    'User-Agent: ' + WT_UA,
    'ak: ' + WT_AK,
    'sk: ' + WT_SK,
    'authorization: ',
    'imei: ' + WT_DEV,
    'x-appcode: 1',
    'x-appversion: 1.0',
    'x-bindarea: ',
    'x-bindcp: ',
    'x-bindid: ',
    'x-deviceid: ' + WT_DEV,
    'x-phoneno: ',
    'x-phonever: sdk_gphone_arm64',
    'x-platform: Android',
    'x-sysver: 11',
    'x-userid: ',
    'Content-Type: application/x-www-form-urlencoded'
  ];
}
function wtHeadersObj() {
  return {
    'User-Agent': WT_UA, 'ak': WT_AK, 'sk': WT_SK, 'authorization': '', 'imei': WT_DEV,
    'x-appcode': '1', 'x-appversion': '1.0', 'x-bindarea': '', 'x-bindcp': '', 'x-bindid': '',
    'x-deviceid': WT_DEV, 'x-phoneno': '', 'x-phonever': 'sdk_gphone_arm64',
    'x-platform': 'Android', 'x-sysver': '11', 'x-userid': '',
    'Content-Type': 'application/x-www-form-urlencoded'
  };
}
function wtPost(path, body) {
  var url = WT_API + path, text = '';
  if (typeof mytv !== 'undefined' && mytv && typeof mytv.request === 'function') {
    try {
      var r = mytv.request(url, 'POST', wtHeaders(), body ? body : '');
      if (typeof r === 'string') text = r;
      else if (r && typeof r.body === 'string') text = r.body;
    } catch (e) { text = ''; }
  }
  if (!text && typeof ku9 !== 'undefined' && ku9) {
    try {
      var r2 = null;
      if (typeof ku9.request === 'function') r2 = ku9.request(url, 'POST', wtHeadersObj(), body ? body : '');
      else if (typeof ku9.post === 'function') r2 = ku9.post(url, body ? body : '', wtHeadersObj());
      if (typeof r2 === 'string') text = r2;
      else if (r2 && typeof r2.body === 'string') text = r2.body;
    } catch (e2) { text = ''; }
  }
  return text;
}
function wtParseJson(text) {
  try { return JSON.parse(text); } catch (e) { return null; }
}
function wtCacheGet(k) {
  try { if (typeof ku9 !== 'undefined' && ku9 && typeof ku9.getCache === 'function') return ku9.getCache(k) || ''; } catch (e) { }
  return '';
}
function wtCacheSet(k, v, ttl) {
  try { if (typeof ku9 !== 'undefined' && ku9 && typeof ku9.setCache === 'function') ku9.setCache(k, v, ttl); } catch (e) { }
}
function wtRotate(text, forward) {
  text = String(text);
  if (text.length < 4) return text;
  return forward ? text.slice(4) + text.slice(0, 4) : text.slice(-4) + text.slice(0, -4);
}

function wtSign(cid) {
  /* 1. 取公钥（1 小时缓存） */
  var pkem = wtCacheGet('wisetv_pk_v1');
  if (!pkem || pkem.indexOf('BEGIN PUBLIC KEY') < 0) {
    var pkr = wtPost('/fdl/crypt/getWise4PK', '');
    var pj = wtParseJson(pkr);
    if (!pj || Number(pj.code) !== 200 || typeof pj.data !== 'string' || pj.data.indexOf('BEGIN PUBLIC KEY') < 0) {
      throw new Error('取公钥失败：' + String(pkr).slice(0, 80));
    }
    pkem = pj.data;
    wtCacheSet('wisetv_pk_v1', pkem, 60 * 60 * 1000);
  }
  var pk = wtParsePk(pkem);

  /* 2. 生成会话键并构造 wise4ParaBody */
  var rand = [];
  for (var i = 0; i < 8; i++) rand.push((Math.random() * 256) | 0);
  var sessionKey = wtHex(rand).slice(0, 8);
  var pt = wtAscii(WT_BUNDLE + '|' + sessionKey + '|' + cid);
  var chunks = [];
  for (var off = 0; off < pt.length; off += 64) {
    chunks = chunks.concat(wtRsaEncryptChunk(pk, pt.slice(off, Math.min(off + 64, pt.length))));
  }
  var rsaB64 = wtB64Encode(chunks);
  var inner = wtHex(wtDes3Ecb(wtAscii(rsaB64), wtAscii(WT_CK), false));
  var para = wtRotate(inner, true);

  /* 3. 签发 */
  var sr = wtPost('/fdl/crypt/getWise4Url', 'wise4ParaBody=' + para);
  var sj = wtParseJson(sr);
  if (!sj || Number(sj.code) !== 200 || !sj.data || typeof sj.data.url !== 'string') {
    throw new Error('签发接口失败：' + String(sr).slice(0, 120));
  }

  /* 4. 解密 url */
  var urlHex = wtRotate(sj.data.url, false);
  var mid = wtFromAscii(wtDes3Ecb(wtUnhex(urlHex), wtAscii(WT_CK), true));
  var sessKey = wtAscii(sessionKey + sessionKey + sessionKey);
  var url = wtFromAscii(wtDes3Ecb(wtUnhex(mid), sessKey, true));
  if (!/^https?:\/\//i.test(url)) throw new Error('解出的地址无效');
  return url;
}

function wtFail(msg) {
  var isKu9 = (typeof ku9 !== 'undefined') && ku9 && (typeof ku9.request === 'function' || typeof ku9.get === 'function');
  return isKu9 ? { url: msg } : JSON.stringify({ url: '', error: msg });
}

function main(item) {
  var raw = '';
  if (typeof item === 'string') raw = item;
  else if (item && typeof item === 'object') {
    if (item.url !== undefined && item.url !== null) raw = String(item.url);
    else if (item.id !== undefined && item.id !== null) raw = 'id=' + item.id;
    else { try { raw = JSON.stringify(item); } catch (e) { raw = ''; } }
  }
  var id = '';
  var m = /(?:^|[?&])id=([^&#]+)/.exec(raw);
  if (m && m[1]) { try { id = decodeURIComponent(m[1]); } catch (e) { id = m[1]; } }
  if (!id && raw) {
    var pure = String(raw).replace(/^\s+|\s+$/g, '');
    if (pure && pure.indexOf('://') < 0 && !/[?&=\/{}\[\]]/.test(pure)) id = pure;
  }
  id = String(id || '');
  if (!id) id = 'tjws';
  var key = WT_ALIAS[id] || WT_ALIAS[id.toLowerCase()] || WT_ALIAS[id.replace(/\s+/g, '')];
  if (!key) {
    /* 允许直接写 32 位频道 ID */
    if (/^\d{32}$/.test(id)) {
      for (var k in WT_CH) { if (WT_CH[k].cid === id) { key = k; break; } }
    }
  }
  if (!key) return wtFail('天津台：未知频道 id=' + id);
  var ch = WT_CH[key];

  var url = '', err = '';
  try { url = wtSign(ch.cid); }
  catch (e1) {
    try { url = wtSign(ch.cid); }
    catch (e2) { err = String(e2 && e2.message ? e2.message : e2); }
  }
  if (!url) return wtFail('天津台·' + ch.name + '：' + (err || '签发失败'));

  var isKu9 = (typeof ku9 !== 'undefined') && ku9 && (typeof ku9.request === 'function' || typeof ku9.get === 'function');
  if (isKu9) return { url: url };
  return JSON.stringify({ url: url });
}
