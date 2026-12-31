/**
 * 油管新闻直播（YouTube）—— mytv 3.0 / 酷9 JS 版
 * 忠实移植网友 youtube_news.py（龙直播 py 爬虫）的取流逻辑：
 *   1) 入参 handle（如 @TVBSNEWS01）时：GET https://www.youtube.com/<handle>/streams
 *      解析 ytInitialData，递归找 lockupViewModel / videoRenderer 中带 LIVE 标记的第一个 videoId
 *   2) 依次用 4 个 innertube 客户端 POST https://www.youtube.com/youtubei/v1/player
 *      （ANDROID_VR / IOS / TVHTML5 / ANDROID），取 streamingData.hlsManifestUrl
 *   3) _bestVariant：master 若无独立音频轨则选 <=1080p 最高码率变体，否则保留 master
 *
 * 订阅行写法（mytv 只认 javascript://，不认 py:// / plive://）：
 *   TVBS新闻,javascript://https://<托管地址>/youtube_news.js?handle=@TVBSNEWS01&socks5://203.69.104.17:15025&https://47.240.166.110:7772
 * 也可直接给视频 ID：?vid=dQw4w9WgXcQ
 *
 * 代理说明（重要）：
 *   - 油管取址与播放都必须走能访问 YouTube 的出口；大陆直连必失败。
 *   - mytv 3.0 需在「设置 → 网络与代理」配置可用代理规则；订阅行尾部 &socks5://... mytv 不解析。
 *   - 本地 JCKS5 播放器（Node runner）：curl 只继承环境变量，本脚本在 Node 下临时
 *     设置 HTTPS_PROXY（默认 socks5h://203.69.104.17:15025，订阅行带 socks5 则优先），
 *     请求结束立即恢复；mytv / 酷9 无 process 对象，不受影响。
 *   - 2026-12-31 实测：203.69.104.17:15025 出口（台湾 210.61.207.197）对 YouTube
 *     存在双重障碍：TLS 握手间歇失败（HTTP/1.1 可改善但仍抖动），且偶发连通时
 *     youtubei/v1/player 返回 LOGIN_REQUIRED「请登录，以便我们确认你不是聊天机器人」；
 *     47.240.166.110:7772 返回 Squid 407 需认证。该代理链当前不可用于油管，
 *     需换可用出口或补 Squid 账号密码后才能实际取流。
 */

var UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
var DEFAULT_NODE_PROXY = 'socks5h://203.69.104.17:15025';

var CLIENTS = [
  ['ANDROID_VR', '28', '1.60.19',
   'com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip',
   { deviceMake: 'Oculus', deviceModel: 'Quest 3', androidSdkVersion: 32, osName: 'Android', osVersion: '12L' }],
  ['IOS', '5', '20.10.4',
   'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)',
   { deviceMake: 'Apple', deviceModel: 'iPhone16,2', osName: 'iPhone', osVersion: '18.3.2.22D82' }],
  ['TVHTML5', '7', '7.20250312.16.00',
   'Mozilla/5.0 (ChromiumStylePlatform) Cobalt/Version', {}],
  ['ANDROID', '3', '20.10.38',
   'com.google.android.youtube/20.10.38 (Linux; U; Android 14) gzip',
   { androidSdkVersion: 34, osName: 'Android', osVersion: '14' }]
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

/* ---------- 参数解析 ---------- */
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
  if (m) {
    try { return decodeURIComponent(m[1].replace(/\+/g, ' ')); } catch (e) { return m[1]; }
  }
  return '';
}

/* ---------- HTTP ---------- */
function httpRequest(url, method, headers, body) {
  var r = null;
  if (typeof ku9 !== 'undefined' && ku9 && typeof ku9.request === 'function') {
    try { r = ku9.request(url, method || 'GET', headers || [], body || '', true); } catch (e) { r = null; }
  }
  if ((!r || r.body == null || r.body === '') && typeof mytv !== 'undefined' && mytv && typeof mytv.request === 'function') {
    try { r = mytv.request(url, method || 'GET', headers || [], body || '', true); } catch (e2) { r = null; }
  }
  return {
    code: (r && (r.code != null ? r.code : r.status)) || 0,
    body: (r && r.body != null) ? String(r.body) : ''
  };
}

function getHtml(url, extraHeaders) {
  var hd = ['User-Agent: ' + UA,
            'Accept-Language: zh-CN,zh;q=0.9,en;q=0.8',
            'Cookie: CONSENT=YES+1; SOCS=CAI'];
  if (extraHeaders) {
    for (var i = 0; i < extraHeaders.length; i++) hd.push(extraHeaders[i]);
  }
  return httpRequest(url, 'GET', hd, '').body;
}

/* ---------- ytInitialData 解析 ---------- */
function initialData(html) {
  var m = /var ytInitialData\s*=\s*(\{[\s\S]*?\});\s*<\/script>/.exec(String(html || ''));
  if (!m) return {};
  try { return JSON.parse(m[1]); } catch (e) { return {}; }
}

function walk(obj, key, out) {
  if (obj && typeof obj === 'object') {
    if (Object.prototype.toString.call(obj) === '[object Array]') {
      for (var i = 0; i < obj.length; i++) walk(obj[i], key, out);
    } else {
      if (obj[key] !== undefined && obj[key] !== null) {
        if (Object.prototype.toString.call(obj[key]) === '[object Array]') {
          for (var a = 0; a < obj[key].length; a++) out.push(obj[key][a]);
        } else {
          out.push(obj[key]);
        }
      }
      for (var k in obj) {
        if (Object.prototype.hasOwnProperty.call(obj, k)) walk(obj[k], key, out);
      }
    }
  }
  return out;
}

function isLive(node) {
  var s = '';
  try { s = JSON.stringify(node || {}); } catch (e) { return false; }
  return s.indexOf('BADGE_STYLE_LIVE') >= 0
      || s.indexOf('BADGE_STYLE_TYPE_LIVE_NOW') >= 0
      || s.indexOf('"style": "LIVE"') >= 0
      || s.indexOf('"style":"LIVE"') >= 0;
}

function parseItems(data) {
  var vods = [], seen = {}, i, o, vid;
  var lvs = walk(data, 'lockupViewModel', []);
  for (i = 0; i < lvs.length; i++) {
    o = lvs[i];
    vid = o && o.contentId ? String(o.contentId) : '';
    if (!vid || seen[vid] || vid.length !== 11) continue;
    if (!isLive(o.contentImage || {})) continue;
    seen[vid] = 1;
    vods.push(vid);
  }
  var vrs = walk(data, 'videoRenderer', []);
  for (i = 0; i < vrs.length; i++) {
    o = vrs[i];
    vid = o && o.videoId ? String(o.videoId) : '';
    if (!vid || seen[vid]) continue;
    if (!isLive(o)) continue;
    seen[vid] = 1;
    vods.push(vid);
  }
  return vods;
}

function absUrl(base, rel) {
  if (/^https?:\/\//i.test(rel)) return rel;
  var m = /^(https?:\/\/[^\/]+)/i.exec(base);
  if (!m) return rel;
  if (rel.charAt(0) === '/') return m[1] + rel;
  return base.replace(/[?#].*$/, '').replace(/[^\/]*$/, '') + rel;
}

/* 解析 master playlist 选最高码率档（封顶 1080p）；有独立音频轨则回 master */
function bestVariant(master) {
  var txt = getHtml(master, ['User-Agent: ' + UA]);
  if (txt.indexOf('#EXT-X-STREAM-INF') < 0) return master;
  if (/#EXT-X-MEDIA:[^\n]*TYPE=AUDIO/i.test(txt) || txt.indexOf('AUDIO="') >= 0) return master;
  var lines = txt.split(/\r?\n/), cands = [], i, j;
  for (i = 0; i < lines.length; i++) {
    var ln = lines[i].replace(/^\s+|\s+$/g, '');
    if (ln.indexOf('#EXT-X-STREAM-INF') !== 0) continue;
    var bm = /BANDWIDTH=(\d+)/.exec(ln);
    var bw = bm ? parseInt(bm[1], 10) : 0;
    var rm = /RESOLUTION=(\d+)x(\d+)/i.exec(ln);
    var w = rm ? parseInt(rm[1], 10) : 0;
    var h = rm ? parseInt(rm[2], 10) : 0;
    for (j = i + 1; j < lines.length; j++) {
      var nxt = lines[j].replace(/^\s+|\s+$/g, '');
      if (nxt && nxt.charAt(0) !== '#') {
        cands.push({ bw: bw, wh: w * h, h: h, url: absUrl(master, nxt) });
        break;
      }
    }
  }
  if (!cands.length) return master;
  var under = [], zero = [], k;
  for (k = 0; k < cands.length; k++) {
    if (cands[k].h > 0 && cands[k].h <= 1080) under.push(cands[k]);
    else if (cands[k].h === 0) zero.push(cands[k]);
  }
  var pool = under.length ? under : zero;
  if (pool.length) {
    var best = pool[0];
    for (k = 1; k < pool.length; k++) {
      var c = pool[k];
      if (c.bw > best.bw || (c.bw === best.bw && c.wh > best.wh)) best = c;
    }
    return best.url;
  }
  var least = cands[0];
  for (k = 1; k < cands.length; k++) {
    var c2 = cands[k];
    if (c2.h < least.h || (c2.h === least.h && c2.bw > least.bw)) least = c2;
  }
  return least.url;
}

function getHls(vid) {
  var reasons = [], i;
  for (i = 0; i < CLIENTS.length; i++) {
    var c = CLIENTS[i];
    var client = { clientName: c[0], clientVersion: c[2], hl: 'zh-CN', gl: 'US' };
    var ek;
    for (ek in c[4]) {
      if (Object.prototype.hasOwnProperty.call(c[4], ek)) client[ek] = c[4][ek];
    }
    var body = JSON.stringify({ videoId: vid, context: { client: client } });
    var hd = [
      'User-Agent: ' + c[3],
      'Content-Type: application/json',
      'X-YouTube-Client-Name: ' + c[1],
      'X-YouTube-Client-Version: ' + c[2],
      'Origin: https://www.youtube.com',
      'Accept: application/json'
    ];
    var r = httpRequest('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', 'POST', hd, body);
    var j = null;
    try { j = JSON.parse(r.body); } catch (e) { j = null; }
    if (j && j.streamingData && j.streamingData.hlsManifestUrl) {
      return { url: bestVariant(j.streamingData.hlsManifestUrl), msg: '' };
    }
    var ps = (j && j.playabilityStatus) || {};
    reasons.push(c[0] + ':' + (ps.status || '') + ' ' + (ps.reason || '').replace(/[|]/g, ' '));
  }
  /* 最后再试网页 */
  var html = getHtml('https://www.youtube.com/watch?v=' + encodeURIComponent(vid));
  var m = /"hlsManifestUrl":"(.*?)"/.exec(html);
  if (m) {
    var u = m[1].replace(/\\u0026/g, '&').replace(/\\\//g, '/');
    return { url: bestVariant(u), msg: '' };
  }
  return { url: '', msg: '取流失败 ' + reasons.join(' | ') + ' | WEB:无m3u8' };
}

/* ---------- 入口 ---------- */
function main(item) {
  var _oldProxy = _setupNodeProxy(item);
  try {
    var handle = pickParam(item, 'handle');
    var vid = pickParam(item, 'vid');
    if (!vid && !handle) {
      return { url: '', msg: '缺少 handle 或 vid 参数（例：?handle=@TVBSNEWS01）' };
    }
    if (!vid) {
      var h = handle.charAt(0) === '@' ? handle : ('@' + handle);
      var page = 'https://www.youtube.com/' + encodeURIComponent(h).replace(/%2F/gi, '/') + '/streams';
      var html = getHtml(page);
      if (!html) {
        return { url: '', msg: '无法访问 YouTube 频道页（需要可用 YouTube 出口代理）' };
      }
      var vods = parseItems(initialData(html));
      if (!vods.length) {
        return { url: '', msg: handle + ' 当前无直播' };
      }
      vid = vods[0];
    }
    var res = getHls(vid);
    if (!res.url) {
      return { url: '', msg: res.msg };
    }
    return { url: res.url, headers: { 'User-Agent': UA } };
  } catch (e) {
    return { url: '', msg: '异常: ' + (e && e.message ? e.message : e) };
  } finally {
    _restoreNodeProxy(_oldProxy);
  }
}
