/*
 * 广西广播电视台 JS 直播源 (gxtv.js)
 * 逆向自 https://tv.gxtv.cn/channel/channelivePlay_<id>.html 官网播放器（2026-12-01 实测 11/11 可播）
 *
 * 用法: javascript://.../gxtv.js?id=<频道ID>
 *   例: javascript://.../gxtv.js?id=9dfd8600075811e9ba67e41f13b60c62   (广西新闻)
 *       javascript://.../gxtv.js?id=xinwen                             (短名同样可用)
 *
 * 取流链路（比山东/四川简单得多）:
 *   官网播放页 -> POST https://api2019.gxtv.cn/memberApi/channel/channelList
 *   返回 rows[]，source==2 取 encodeM3u8，source==0 取 decodeM3u8
 *   m3u8 本身是 liangtv CDN 裸直链：不需要 token、不需要签名、不需要 Referer
 *
 * 所以本 JS 默认【零网络请求】，直接返回内置直链 —— 手机端/低配盒子最稳。
 * 若哪天 CDN 路径变了、直链失效，可在订阅地址后加 &dyn=1 让 JS 现场回源解析：
 *   javascript://.../gxtv.js?id=9dfd8600075811e9ba67e41f13b60c62&dyn=1
 * （dyn=1 需要宿主提供 mytv.request / ku9.request，老手机内核可能不支持，故默认关闭）
 */

// ---------- 频道表：key = 官网频道 ID，u = 直链 m3u8 ----------
var GX_CH = {
  // ==== 本次要转的 6 个 ====
  'f3335975f9fe11e88bcfe41f13b60c62': { n: '广西旅游',     id: 'f3335975f9fe11e88bcfe41f13b60c62', u: 'https://txlivecdn.liangtv.cn/live/de0f97348eb84f62aa6b7d8cf0430770/dd505d87880c478f901f38560ca4d4e6.m3u8' },
  'fdbaf085f9fe11e88bcfe41f13b60c62': { n: '广西都市',     id: 'fdbaf085f9fe11e88bcfe41f13b60c62', u: 'https://txlivecdn.liangtv.cn/live/b8f4e500a4024fd2bf189b46f490359f/b04d249044fb4d0887b88aa9c2cc8f6c.m3u8' },
  '5e923d82058e11e9ba67e41f13b60c62': { n: '广西影视',     id: '5e923d82058e11e9ba67e41f13b60c62', u: 'https://txlivecdn.liangtv.cn/live/a84182dabc5147afbd3d90ddbb5a9404/d097f6c24c53463e897de496b32c7d2b.m3u8' },
  '9dfd8600075811e9ba67e41f13b60c62': { n: '广西新闻',     id: '9dfd8600075811e9ba67e41f13b60c62', u: 'https://txlivecdn.liangtv.cn/live/a48635e37ac84afa82c0d0edc4bfabf9/dbc9a18971294257bad7c75b7f3f0c20.m3u8' },
  'bfa17b64157f11e999f0e41f13b60c62': { n: '广西国际',     id: 'bfa17b64157f11e999f0e41f13b60c62', u: 'https://txlivecdn.liangtv.cn/live/0234c48e0bc24fe1b41b9999a253e581/1075ee38e04f490690f6a36a16e09c79.m3u8' },
  '78dbfd44e6b74ab687204d2d8113cbf5': { n: '广西移动电视', id: '78dbfd44e6b74ab687204d2d8113cbf5', u: 'https://txlivecdn.liangtv.cn/live/b6cea70bfad24970aaa2256a3c340ad4/0a79a8e5f94641e583d1872ef7bed2bf.m3u8' },

  // ==== 额外附赠（同站可用，不想用可删）====
  'e7a7ab7df9fe11e88bcfe41f13b60c62': { n: '广西卫视',     id: 'e7a7ab7df9fe11e88bcfe41f13b60c62', u: 'https://hlscdn.liangtv.cn/live/0c4ef3a44b934cacb8b47121dfada66c/d7e04258157b480dae53883cc6f8123b.m3u8' },
  'ed58bc4a207811e999f0e41f13b60c62': { n: '广西乐思购',   id: 'ed58bc4a207811e999f0e41f13b60c62', u: 'https://txlivecdn.liangtv.cn/live/2cb851292fd14014a6558343872899e6/0820054f3fcc4ee5b4d17198bd7eddd6.m3u8' },
  'ffa6b6e1b32b4a16a73eb3ef66f8bfc7': { n: 'CETV-1',        id: 'ffa6b6e1b32b4a16a73eb3ef66f8bfc7', u: 'https://txlivecdn.liangtv.cn/live/ddb2ee1aa1134ac591230352a121aa22/bc359bd2e13b4cb9a3096effa77d1bc0.m3u8' },
  '80d0ffb42c114eaf9663708629ff0a3e': { n: 'CETV-2',        id: '80d0ffb42c114eaf9663708629ff0a3e', u: 'https://txlivecdn.liangtv.cn/live/3f29b81206fe4d229e1522d59aae8e75/15a4a13dbf624ab9ac7cca5df100e985.m3u8' },
  '67eace939278435bb4bca90800fb4225': { n: 'CETV-4',        id: '67eace939278435bb4bca90800fb4225', u: 'https://txlivecdn.liangtv.cn/live/63f3fd7d8cf44a3e9719eec310c86fa5/b96f8fd6d5424ad4862d054172f616e4.m3u8' }
};

// ---------- 短名 -> 频道 ID ----------
var GX_ALIAS = {
  'lvyou':   'f3335975f9fe11e88bcfe41f13b60c62',
  'dushi':   'fdbaf085f9fe11e88bcfe41f13b60c62',
  'yingshi': '5e923d82058e11e9ba67e41f13b60c62',
  'xinwen':  '9dfd8600075811e9ba67e41f13b60c62',
  'guoji':   'bfa17b64157f11e999f0e41f13b60c62',
  'yidong':  '78dbfd44e6b74ab687204d2d8113cbf5',
  'weishi':  'e7a7ab7df9fe11e88bcfe41f13b60c62',
  'lesigou': 'ed58bc4a207811e999f0e41f13b60c62',
  'cetv1':   'ffa6b6e1b32b4a16a73eb3ef66f8bfc7',
  'cetv2':   '80d0ffb42c114eaf9663708629ff0a3e',
  'cetv4':   '67eace939278435bb4bca90800fb4225'
};

var GX_API = 'https://api2019.gxtv.cn/memberApi/channel/channelList';
var GX_UA = 'Mozilla/5.0 (Linux; Android 12) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';
var GX_REFERER = 'https://tv.gxtv.cn/';

var GX_IS_KU9 = false;
try { GX_IS_KU9 = (typeof ku9 !== 'undefined' && ku9 && typeof ku9.request === 'function'); } catch (e) {}

// ---------- 取查询参数（mytv 传字符串，酷9 传对象）----------
function gxGetQuery(item, key) {
  var url = '';
  try {
    if (item && typeof item === 'object') url = item.url || '';
    else url = String(item || '');
  } catch (e) { url = ''; }
  var re = new RegExp('(?:^|[?&])' + key + '=([^&]*)');
  var m = re.exec(url);
  return m ? decodeURIComponent(m[1]) : '';
}

// ---------- 统一请求（仅在 dyn=1 时用到）----------
function gxRequest(url, method, headers, body) {
  var hsObj = headers || {};
  if (GX_IS_KU9) {
    try {
      var r = ku9.request(url, method || 'GET', hsObj, body || '');
      if (r) {
        if (typeof r === 'string') return r;
        if (r.body != null) return String(r.body);
      }
    } catch (e) {}
  }
  try {
    if (typeof mytv !== 'undefined' && mytv && typeof mytv.request === 'function') {
      var hs = [];
      for (var k in hsObj) hs.push(k + ': ' + hsObj[k]);
      var mr = mytv.request(url, method || 'GET', hs, body || '');
      if (mr) {
        if (typeof mr === 'string') return mr;
        if (mr.body != null) return String(mr.body);
        if (mr.data != null) return String(mr.data);
      }
    }
  } catch (e) {}
  return '';
}

// ---------- 回源解析：从官网 channelList 现场取最新直链 ----------
function gxDyn(chId, name) {
  try {
    var body = 'loadFlag=false&pageNo=1&pageSize=1000&liveMethod=0';
    var raw = gxRequest(GX_API, 'POST', {
      'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
      'User-Agent': GX_UA,
      'Referer': GX_REFERER,
      'Origin': 'https://tv.gxtv.cn'
    }, body);
    if (!raw) return '';
    var j = JSON.parse(raw);
    if (!j || !j.data || !j.data.rows) return '';
    var rows = j.data.rows, i, r;
    for (i = 0; i < rows.length; i++) {
      r = rows[i];
      if (!r) continue;
      if (chId && r.id === chId) {
        if (r.source == 2) return String(r.encodeM3u8 || '');
        return String(r.decodeM3u8 || '');
      }
      if (!chId && name && r.name === name) {
        if (r.source == 2) return String(r.encodeM3u8 || '');
        return String(r.decodeM3u8 || '');
      }
    }
  } catch (e) {}
  return '';
}

// ---------- 主入口 ----------
function main(item) {
  var key = gxGetQuery(item, 'id') || 'lvyou';
  var ch = GX_CH[key];
  if (!ch && GX_ALIAS[key]) ch = GX_CH[GX_ALIAS[key]];

  if (!ch) {
    return GX_IS_KU9
      ? { url: '', referer: GX_REFERER, userAgent: GX_UA, error: '未知频道 id: ' + key }
      : JSON.stringify({ url: '', error: '未知频道 id: ' + key });
  }

  var url = ch.u;

  // 只有显式 dyn=1 才回源（默认零请求，最稳）
  if (gxGetQuery(item, 'dyn') === '1') {
    var u2 = gxDyn(ch.id, '');
    if (u2 && u2.indexOf('http') === 0) url = u2;
  }

  if (GX_IS_KU9) {
    return { url: url, referer: GX_REFERER, userAgent: GX_UA };
  }
  return JSON.stringify({
    url: url,
    headers: 'Referer: ' + GX_REFERER + '\nUser-Agent: ' + GX_UA
  });
}
