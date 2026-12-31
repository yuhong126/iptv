/**
 * ofiii 歐飛直播 JS 源（mytv 3.0 / 酷9）—— 改写自 py: ofiii.py
 *
 * 原理（不登录）：
 *   GET https://cdi.ofiii.com/ofiii_cdi/video/urls?device_type=msite
 *       &device_id=<uuid>&media_type=channel&asset_id=<cdnCode>&project_num=OFWEB01
 *   -> {"asset_urls":["https://cdi.ofiii.com/ocean/video/playlist/<session>/master.m3u8"], ...}
 *   正片特征：/ocean/video/playlist/ 且以 /master.m3u8 结尾；广告 m3u8 走另一个接口
 *   （ad_urls），这里只取 asset_urls 并做正片过滤，广告混不进来。
 *   正片 master 有 360/480/720/1080 四档，分片在 hinet CDN live/pool/<cdnCode>/。
 *
 * 出口要求：接口与分片都要台湾出口。大陆直连 cdi.ofiii.com 被 DNS 污染 + TCP 重置，
 *           hinet CDN 直连也被重置；香港出口会被拦（451/403）。
 *
 * 用法（mytv 订阅行）：
 *   中视,javascript://https://<托管地址>/ofiii.js?channel=4gtv-4gtv040
 *   （后面再带 &socks5://...&https://... 也没关系，脚本只取 channel）
 * 可用 id：channel / code / asset_id 三种参数名都认；缺参时明确报错。
 *
 * 本地 Node runner 兼容（JCKS5 本地电视台播放器）：
 *   该播放器的 mytv_js_runner.js 用 curl 执行 ku9.request，curl 只继承进程环境变量，
 *   且播放器会把订阅行尾部的 &socks5://... 从 item.url 里剥掉、不传给 JS。
 *   因此本脚本在 Node 环境下给 curl 指定台湾出口代理（见 OFIII_NODE_PROXY），
 *   请求完即恢复原环境变量；mytv 3.0 / 酷9 无 process 对象，不受影响。
 *   代理失效时只需改 OFIII_NODE_PROXY 一行。
 */
var UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36';
var REFERER = 'https://www.ofiii.com/';
var API = 'https://cdi.ofiii.com/ofiii_cdi/video/urls';
/* 本地 Node runner 兜底台湾出口；订阅行若把 socks5 传进 item，则优先用订阅行的 */
var OFIII_NODE_PROXY = 'socks5h://203.69.104.17:15025';

function _setupNodeProxy(item) {
  if (typeof process === 'undefined' || !process.env) return null;
  var raw = '', m;
  if (item && typeof item === 'object') raw = String(item.url || item.proxy || item.socks5 || '');
  else raw = String(item || '');
  m = /socks5h?:\/\/[A-Za-z0-9._:-]+/i.exec(raw);
  var proxy = m ? ('socks5h://' + m[0].replace(/^socks5h?:\/\//i, '')) : OFIII_NODE_PROXY;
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

/* ---------- 参数：兼容 字符串 query / 完整 URL / 酷9 item 对象 ---------- */
function pickParam(item, name) {
  var raw = item, m;
  if (item && typeof item === 'object') {
    if (item.params && item.params[name] !== undefined && item.params[name] !== null && item.params[name] !== '') {
      return String(item.params[name]);
    }
    if (item[name] !== undefined && item[name] !== null && typeof item[name] !== 'object' && item[name] !== '') {
      return String(item[name]);
    }
    raw = item.url || item.raw || item.data || '';
  }
  raw = String(raw || '');
  if (!raw) return '';
  m = new RegExp('[?&]' + name + '=([^&#\\s]*)').exec(raw);
  if (m) { try { return decodeURIComponent(m[1]); } catch (e) { return m[1]; } }
  m = new RegExp('(?:^|[?&])\\s*' + name + '\\s*=\\s*([^&#\\s]*)').exec(raw);
  if (m) { try { return decodeURIComponent(m[1]); } catch (e2) { return m[1]; } }
  try {
    if (typeof ku9 !== 'undefined' && ku9 && typeof ku9.getQuery === 'function') {
      var v = ku9.getQuery(raw, name);
      if (v) return String(v);
    }
  } catch (e3) {}
  return '';
}

function uuid4() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
    var r = Math.random() * 16 | 0;
    var v = c === 'x' ? r : ((r & 0x3) | 0x8);
    return v.toString(16);
  });
}

/* 正片过滤：/ocean/video/playlist/ + /master.m3u8，且路径前段不含 ad */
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

/* ---------- HTTP：优先 ku9.request（mytv 3.0 桥），退 ku9.get ---------- */
function httpGet(url, headers) {
  var res = null;
  if (typeof ku9 !== 'undefined' && ku9 && typeof ku9.request === 'function') {
    try { res = ku9.request(url, 'GET', headers, '', true); } catch (e) { res = null; }
  }
  if (res && res.body != null && res.body !== '') {
    return { code: Number(res.code) || 0, body: String(res.body) };
  }
  if (typeof ku9 !== 'undefined' && ku9 && typeof ku9.get === 'function') {
    try {
      var t = ku9.get(url, headers);
      if (t != null && t !== '') return { code: 200, body: String(t) };
    } catch (e2) {}
  }
  return { code: 0, body: '' };
}

/* ---------- 主逻辑 ---------- */
function main(item) {
  var _oldProxy = _setupNodeProxy(item);
  try {
    var code = pickParam(item, 'channel') || pickParam(item, 'code') || pickParam(item, 'asset_id');
    if (!code && item && typeof item === 'object' && item.id !== undefined && item.id !== null) {
      code = String(item.id);
    }
    if (!code) {
      return { url: '', msg: '缺少频道参数：请在链接后加 ?channel=4gtv-4gtv040' };
    }
    var url = API + '?device_type=msite&device_id=' + uuid4()
      + '&media_type=channel&asset_id=' + encodeURIComponent(code)
      + '&project_num=OFWEB01';
    var headers = [
      'User-Agent: ' + UA,
      'Referer: ' + REFERER,
      'Accept: application/json, text/plain, */*'
    ];
    var r = httpGet(url, headers);
    if (!r.body) {
      return { url: '', msg: 'ofiii 接口无响应（需台湾出口：直连被 DNS 污染/TCP 重置）' };
    }
    if (r.code && r.code !== 200) {
      return { url: '', msg: 'ofiii 接口 HTTP ' + r.code };
    }
    var d = null;
    try { d = JSON.parse(r.body); } catch (e) { d = null; }
    if (!d) {
      return { url: '', msg: 'ofiii 接口返回非 JSON：' + String(r.body).slice(0, 100) };
    }
    var arr = d.asset_urls || [];
    var mainUrl = '';
    for (var i = 0; i < arr.length; i++) {
      if (isMainStream(arr[i])) { mainUrl = arr[i]; break; }
    }
    if (!mainUrl) {
      return { url: '', msg: 'ofiii 未返回正片地址：' + String(r.body).slice(0, 120) };
    }
    return {
      url: mainUrl,
      headers: {
        'User-Agent': UA,
        'Referer': REFERER
      }
    };
  } catch (e) {
    return { url: '', msg: '异常: ' + (e && e.message ? e.message : e) };
  } finally {
    _restoreNodeProxy(_oldProxy);
  }
}
