/**
 * 4GTV（四季線上，台湾）—— mytv 3.0 / 酷9 JS 版 v2
 * 对齐网友新版 4gtv.py（2026-12-31）的解析链，优先级完全一致：
 *   1) ofiii 同源接口（主路径，免登录免签名）：
 *      GET https://cdi.ofiii.com/ofiii_cdi/video/urls?device_type=msite
 *          &device_id=<uuid>&media_type=channel&asset_id=<asset>&project_num=OFWEB01
 *      只取 asset_urls 中 /ocean/video/playlist/.../master.m3u8 的正片，广告 ad_urls 永不混入。
 *   2) 回退 App 接口 POST https://api2.4gtv.tv/App/GetChannelUrl2
 *      4gtv_auth = base64(SHA512(UTC日期yyyyMMdd + secret))
 *   3) 回退旧接口 POST https://api2.4gtv.tv/Channel/GetChannelUrl3
 *      value = AES-256-CBC(JSON)，返回 Data 再 AES 解密取 flstURLs
 *   4) 兜底 YIWO（原 py 自带的历史同源映射，29 个 asset）
 *
 * 订阅行写法（mytv 只认 javascript://，不认 py:// / plive://）：
 *   中視,javascript://https://gh-proxy.com/https://raw.githubusercontent.com/yuhong126/iptv/refs/heads/main/4gtv.js?id=4&asset=4gtv-4gtv040&socks5://61.218.31.99:22080&https://149.129.64.167:5050
 * 参数：id = fnCHANNEL_ID；asset = fs4GTV_ID（主路径只需要 asset）。
 *
 * 代理：
 *   - mytv 3.0：JS 桥遵循「设置 → 网络与代理 → 代理规则」，需给 cdi\.ofiii\.com
 *     配台湾 socks5（如 socks5://61.218.31.99:22080）；订阅行尾部 &socks5://... mytv 不解析。
 *   - 本地 JCKS5 播放器（Node runner）：curl 只继承环境变量，故本脚本在 Node 下临时
 *     设置 HTTPS_PROXY（默认 socks5h://61.218.31.99:22080，订阅行带 socks5 则优先），
 *     请求结束立即恢复；mytv / 酷9 无 process 对象，不受影响。
 */

var API = 'https://api2.4gtv.tv';
var OFIII_API = 'https://cdi.ofiii.com/ofiii_cdi/video/urls';
var OFIII_UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36';
var OFIII_REFERER = 'https://www.ofiii.com/';
var DEFAULT_NODE_PROXY = 'socks5h://61.218.31.99:22080';

/* App 接口用的 UA / 播放用的 UA（与原 py 一致） */
var APP_UA = '%E5%9B%9B%E5%AD%A3%E7%B7%9A%E4%B8%8A/1 CFNetwork/1568.200.51 Darwin/24.1.0';
var PLAY_UA = 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36';

/* HEAD_KEY 用 KEY/IV 做 AES-256-CBC 解出的 secret */
var AUTH_SECRET = '7F3DD6981A72707B12A8C0CC80A3C96B75B9057AD55F1AE1';

/* 原 py 的 YIWO 兜底 asset 白名单（29 个），URL 全为同一模板 */
var YIWO_ASSETS = [
  '4gtv-4gtv009', '4gtv-4gtv040', '4gtv-4gtv041', '4gtv-4gtv052', '4gtv-4gtv074',
  '4gtv-4gtv076', '4gtv-4gtv084', '4gtv-4gtv085', '4gtv-4gtv102', '4gtv-4gtv103',
  '4gtv-4gtv104', '4gtv-4gtv156', '4gtv-4gtv158', 'daystar', 'iNEWS',
  'litv-ftv16', 'litv-ftv17', 'litv-longturn14', 'litv-xinchuang01', 'litv-xinchuang02',
  'litv-xinchuang03', 'litv-xinchuang11', 'litv-xinchuang12', 'litv-xinchuang18',
  'litv-xinchuang19', 'litv-xinchuang20', 'litv-xinchuang21', 'litv-xinchuang22',
  'nnews-zh'
];

/* ---------- 本地 Node runner 代理（仅 process 存在时生效） ---------- */
function _setupNodeProxy(item) {
  if (typeof process === 'undefined' || !process.env) return null;
  var raw = '', m;
  if (item && typeof item === 'object') raw = String(item.url || item.proxy || item.socks5 || '');
  else raw = String(item || '');
  m = /socks5h?:\/\/[A-Za-z0-9._:-]+/i.exec(raw);
  var proxy = m ? ('socks5h://' + m[0].replace(/^socks5h?:\/\//i, '')) : DEFAULT_NODE_PROXY;
  var old = {
    HTTPS_PROXY: process.env.HTTPS_PROXY,
    https_proxy: process.env.https_proxy,
    ALL_PROXY: process.env.ALL_PROXY,
    all_proxy: process.env.all_proxy
  };
  process.env.HTTPS_PROXY = proxy;
  process.env.https_proxy = proxy;
  delete process.env.ALL_PROXY;
  delete process.env.all_proxy;
  return old;
}
function _restoreNodeProxy(old) {
  if (!old || typeof process === 'undefined' || !process.env) return;
  ['HTTPS_PROXY', 'https_proxy', 'ALL_PROXY', 'all_proxy'].forEach(function (k) {
    if (old[k] === undefined) delete process.env[k];
    else process.env[k] = old[k];
  });
}

/* ---------- 基础工具 ---------- */
function getCryptoJS() {
  try {
    if (typeof CryptoJS !== 'undefined' && CryptoJS && CryptoJS.SHA512) return CryptoJS;
  } catch (e) {}
  try {
    var C = require('crypto');
    if (C && C.SHA512) return C;
  } catch (e) {}
  return null;
}

var B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function bytesToBase64(bytes) {
  var out = '', i;
  for (i = 0; i < bytes.length; i += 3) {
    var b0 = bytes[i] & 0xff;
    var has1 = i + 1 < bytes.length;
    var has2 = i + 2 < bytes.length;
    var b1 = has1 ? (bytes[i + 1] & 0xff) : 0;
    var b2 = has2 ? (bytes[i + 2] & 0xff) : 0;
    out += B64_CHARS.charAt(b0 >> 2);
    out += B64_CHARS.charAt(((b0 & 3) << 4) | (b1 >> 4));
    out += has1 ? B64_CHARS.charAt(((b1 & 15) << 2) | (b2 >> 6)) : '=';
    out += has2 ? B64_CHARS.charAt(b2 & 63) : '=';
  }
  return out;
}

function hexToBytes(hex) {
  var a = [];
  for (var i = 0; i + 1 < hex.length; i += 2) {
    a.push(parseInt(hex.substr(i, 2), 16));
  }
  return a;
}

/* base64( SHA512(text) ) */
function sha512Base64(text) {
  var C = getCryptoJS();
  if (C) {
    return C.SHA512(text).toString(C.enc.Base64);
  }
  if (typeof ku9 !== 'undefined' && ku9 && typeof ku9.sha512 === 'function') {
    return bytesToBase64(hexToBytes(ku9.sha512(text)));
  }
  if (typeof mytv !== 'undefined' && mytv && typeof mytv.sha512 === 'function') {
    return bytesToBase64(hexToBytes(mytv.sha512(text)));
  }
  throw new Error('当前环境没有可用的 SHA512');
}

/* UTC 日期 yyyyMMdd（与原 py 的 utcnow()+8h 取日期等价的 GMT 日期） */
function gmtDate() {
  var d = new Date();
  var y = d.getUTCFullYear();
  var m = d.getUTCMonth() + 1;
  var dd = d.getUTCDate();
  return '' + y + (m < 10 ? '0' : '') + m + (dd < 10 ? '0' : '') + dd;
}

function makeAuth() {
  return sha512Base64(gmtDate() + AUTH_SECRET);
}

function uuid4() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
    var r = Math.random() * 16 | 0;
    var v = c === 'x' ? r : ((r & 0x3) | 0x8);
    return v.toString(16);
  });
}

function uuidUpper() {
  return uuid4().toUpperCase();
}

/* ---------- 网络请求（兼容 ku9 / mytv 桥） ---------- */
function httpRequest(url, method, headers, body) {
  if (typeof ku9 !== 'undefined' && ku9 && typeof ku9.request === 'function') {
    var r = ku9.request(url, method || 'GET', headers || {}, body || '', true);
    return {
      code: (r && (r.code != null ? r.code : r.status)) || 0,
      body: (r && r.body != null) ? String(r.body) : ''
    };
  }
  if (typeof mytv !== 'undefined' && mytv && typeof mytv.request === 'function') {
    var r2 = mytv.request(url, method || 'GET', headers || {}, body || '', true);
    return {
      code: (r2 && (r2.code != null ? r2.code : r2.status)) || 0,
      body: (r2 && r2.body != null) ? String(r2.body) : ''
    };
  }
  throw new Error('当前环境没有可用的网络桥（ku9.request）');
}

function isMainStream(u) {
  if (!u) return false;
  u = String(u);
  if (u.indexOf('/ocean/video/playlist/') < 0) return false;
  var noq = u.split('?')[0].split('#')[0];
  if (!/\/master\.m3u8$/i.test(noq)) return false;
  var before = u.split('/ocean/')[0];
  var last = before.substring(before.lastIndexOf('/') + 1).toLowerCase();
  if (last.indexOf('ad') >= 0) return false;
  return true;
}

/* 主路径：ofiii 同源接口（与 ofiii.js 完全一致，已全量 84/84 实测） */
function ofiiiPlayUrl(asset) {
  var url = OFIII_API + '?device_type=msite&device_id=' + uuid4()
    + '&media_type=channel&asset_id=' + encodeURIComponent(asset)
    + '&project_num=OFWEB01';
  var headers = [
    'User-Agent: ' + OFIII_UA,
    'Referer: ' + OFIII_REFERER,
    'Accept: application/json, text/plain, */*'
  ];
  var r = httpRequest(url, 'GET', headers, '');
  if (!r.body) throw new Error('ofiii 接口无响应（需台湾出口）');
  if (r.code && r.code !== 200) throw new Error('ofiii HTTP ' + r.code);
  var d = null;
  try { d = JSON.parse(r.body); } catch (e) { d = null; }
  if (!d) throw new Error('ofiii 返回非 JSON');
  var arr = d.asset_urls || [];
  for (var i = 0; i < arr.length; i++) {
    if (isMainStream(arr[i])) return String(arr[i]);
  }
  throw new Error('ofiii 未返回正片地址');
}

/* ---------- 播放地址解析（回退链） ---------- */
function pickUrl(urls) {
  /* 与原 py 一致：优先非 cds.cdn.hinet.net 的那条 */
  for (var i = 0; i < urls.length; i++) {
    if (String(urls[i]).indexOf('cds.cdn.hinet.net') < 0) return String(urls[i]);
  }
  return String(urls[0]);
}

function absUrl(base, rel) {
  if (/^https?:\/\//i.test(rel)) return rel;
  var m = /^(https?:\/\/[^\/]+)/i.exec(base);
  if (!m) return rel;
  if (rel.charAt(0) === '/') return m[1] + rel;
  return base.replace(/[?#].*$/, '').replace(/[^\/]*$/, '') + rel;
}

/* 若返回的是 master m3u8，挑 1080p 变体；不是或取不到就原样返回 */
function resolveBest(url) {
  try {
    var r = httpRequest(url, 'GET', { 'User-Agent': PLAY_UA, 'Referer': 'https://www.4gtv.tv/' }, '');
    var txt = r.body || '';
    if (txt.indexOf('#EXT-X-STREAM-INF') < 0) return url;
    var lines = txt.split(/\r?\n/);
    var curRes = '', curUrl = '', bestUrl = '', bestScore = -1;
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].replace(/^\s+|\s+$/g, '');
      if (!line) continue;
      if (line.indexOf('#EXT-X-STREAM-INF') === 0) {
        var mm = /RESOLUTION=(\d+)x(\d+)/i.exec(line);
        curRes = mm ? parseInt(mm[1], 10) : 0;
        curUrl = '';
      } else if (line.charAt(0) !== '#' && curUrl === '') {
        curUrl = line;
        if (curRes > bestScore) {
          bestScore = curRes;
          bestUrl = absUrl(url, curUrl);
        }
      }
    }
    if (bestUrl) return bestUrl;
  } catch (e) {}
  return url;
}

/* 回退 1：App/GetChannelUrl2（JSON + 4GTV_AUTH） */
function appPlayUrl(id, asset) {
  var ek = uuidUpper();
  var payload = {
    fnCHANNEL_ID: String(id),
    clsAPP_IDENTITY_VALIDATE_ARUS: { fsVALUE: '', fsENC_KEY: ek },
    fsASSET_ID: asset,
    fsDEVICE_TYPE: 'mobile'
  };
  var headers = {
    'content-type': 'application/json',
    'fsenc_key': ek,
    'accept': '*/*',
    'fsdevice': 'iOS',
    'fsvalue': '',
    'fsversion': '3.2.1',
    '4GTV_AUTH': makeAuth(),
    'Referer': 'https://m.4gtv.tv/',
    'Origin': 'https://m.4gtv.tv',
    'User-Agent': APP_UA
  };
  var r = httpRequest(API + '/App/GetChannelUrl2', 'POST', headers, JSON.stringify(payload));
  var j = null;
  try { j = JSON.parse(r.body); } catch (e) {}
  if (j && j.Data && j.Data.flstURLs && j.Data.flstURLs.length) {
    return pickUrl(j.Data.flstURLs);
  }
  var em = (j && (j.ErrMessage || j.Message)) || ('HTTP ' + r.code);
  throw new Error('App接口: ' + em);
}

/* 回退 2：Channel/GetChannelUrl3（AES-256-CBC value） */
function oldPlayUrl(id, asset) {
  var C = getCryptoJS();
  if (!C || !C.AES) throw new Error('无 AES 能力');
  var reqJson = JSON.stringify({
    fnCHANNEL_ID: Number(id),
    fsASSET_ID: asset,
    fsDEVICE_TYPE: 'mobile',
    clsIDENTITY_VALIDATE_ARUS: { fsVALUE: '' }
  });
  var key = C.enc.Utf8.parse('ilyB29ZdruuQjC45JhBBR7o2Z8WJ26Vg');
  var iv = C.enc.Utf8.parse('JUMxvVMmszqUTeKn');
  var enc = C.AES.encrypt(C.enc.Utf8.parse(reqJson), key, {
    iv: iv, mode: C.mode.CBC, padding: C.pad.Pkcs7
  }).toString();
  var r = httpRequest(API + '/Channel/GetChannelUrl3', 'POST', {
    'User-Agent': PLAY_UA,
    'Content-Type': 'application/x-www-form-urlencoded',
    'Origin': 'https://m.4gtv.tv',
    'Referer': 'https://m.4gtv.tv/'
  }, 'value=' + encodeURIComponent(enc));
  var j = null;
  try { j = JSON.parse(r.body); } catch (e) {}
  if (j && j.Data) {
    var raw = C.AES.decrypt(String(j.Data), key, {
      iv: iv, mode: C.mode.CBC, padding: C.pad.Pkcs7
    }).toString(C.enc.Utf8);
    var d = JSON.parse(raw);
    if (d && d.flstURLs && d.flstURLs.length) return pickUrl(d.flstURLs);
  }
  throw new Error('旧接口: HTTP ' + r.code);
}

function yiwoUrl(asset) {
  for (var i = 0; i < YIWO_ASSETS.length; i++) {
    if (YIWO_ASSETS[i] === asset) {
      return 'http://live.yiwo.uk:50002/index.m3u8?pid=' + asset
        + '&sd=1080&proxy=false&token=yiwo';
    }
  }
  return '';
}

/* ---------- 参数解析 ---------- */
function parseQuery(q) {
  var out = {};
  var s = String(q || '');
  var idx = s.indexOf('?');
  if (idx >= 0) s = s.slice(idx + 1);
  s = s.split('#')[0];
  if (!s) return out;
  var parts = s.split('&');
  for (var i = 0; i < parts.length; i++) {
    if (!parts[i]) continue;
    var eq = parts[i].indexOf('=');
    var k = eq >= 0 ? parts[i].slice(0, eq) : parts[i];
    var v = eq >= 0 ? parts[i].slice(eq + 1) : '';
    try { k = decodeURIComponent(k.replace(/\+/g, ' ')); } catch (e) {}
    try { v = decodeURIComponent(v.replace(/\+/g, ' ')); } catch (e) {}
    if (k && !(k in out)) out[k] = v;
  }
  return out;
}

function pickParams(item) {
  var p = {};
  if (item && typeof item === 'object') {
    p = item.params || item.Params || {};
    if (!p.id && !p.asset) {
      var raw = item.url || item.raw || item.data || '';
      p = parseQuery(raw);
      if (!p.id && item.id != null) p.id = String(item.id);
      if (!p.asset && item.asset != null) p.asset = String(item.asset);
    }
  } else {
    p = parseQuery(item);
  }
  if ((!p.id && !p.asset) && typeof item === 'undefined') {
    try { p = parseQuery(typeof data !== 'undefined' ? data : ''); } catch (e) {}
  }
  return p;
}

/* ---------- 入口 ---------- */
function main(item) {
  var _oldProxy = _setupNodeProxy(item);
  try {
    var p = pickParams(item);
    var id = p.id != null ? String(p.id) : '';
    var asset = p.asset != null ? String(p.asset) : '';
    if (!asset) {
      var msg = '缺少 asset 参数（例：?id=4&asset=4gtv-4gtv040）';
      return { url: '', msg: msg, error: msg };
    }

    /* 1) 主路径：ofiii 同源接口（无登录无签名，台湾出口） */
    var errOfiii = '';
    try {
      var u0 = ofiiiPlayUrl(asset);
      if (u0) {
        return {
          url: u0,
          headers: { 'User-Agent': OFIII_UA, 'Referer': OFIII_REFERER }
        };
      }
    } catch (e0) {
      errOfiii = (e0 && e0.message) ? e0.message : String(e0);
    }

    /* 2) 回退 api2 App 接口 */
    var err1 = '';
    if (id) {
      try {
        var u1 = resolveBest(appPlayUrl(id, asset));
        if (u1) {
          return {
            url: u1,
            headers: { 'User-Agent': PLAY_UA, 'Referer': 'https://www.4gtv.tv/' }
          };
        }
      } catch (e1) {
        err1 = (e1 && e1.message) ? e1.message : String(e1);
      }
      /* 3) 回退 api2 旧接口 */
      try {
        var u2 = resolveBest(oldPlayUrl(id, asset));
        if (u2) {
          return {
            url: u2,
            headers: { 'User-Agent': PLAY_UA, 'Referer': 'https://www.4gtv.tv/' }
          };
        }
      } catch (e2) {
        err1 += ' | 旧接口: ' + ((e2 && e2.message) ? e2.message : String(e2));
      }
    }

    /* 4) 兜底 YIWO（原 py 自带） */
    var u3 = yiwoUrl(asset);
    if (u3) {
      return {
        url: u3,
        headers: { 'User-Agent': PLAY_UA, 'Referer': 'https://www.4gtv.tv/' }
      };
    }

    var msg2 = '4GTV 解析失败 | ofiii: ' + errOfiii + (id ? (' | ' + err1) : '');
    return { url: '', msg: msg2, error: msg2 };
  } catch (e) {
    return { url: '', msg: '异常: ' + (e && e.message ? e.message : e), error: String(e) };
  } finally {
    _restoreNodeProxy(_oldProxy);
  }
}
