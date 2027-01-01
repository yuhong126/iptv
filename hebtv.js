/**
 * 河北广播电视台 直播源（hebtv.com 官方链路，纯 JS 完整实现）2026-12-01
 * ---------------------------------------------------------------
 * 命名说明：湖北台已经占用了 hbtv.js，本文件是河北台，名字带 e -> hebtv.js
 *
 * 取流链路（逆向 www.hebtv.com/19/19js/st/xdszb/index.shtml）：
 *   页面 POST https://api.cmc.hebrts.cn/cmsback/api/com/article/getArticleList?catalogId=32557&siteId=1
 *     → returnData.news[]                     ← 频道顺序就是 page 的 ?index= 参数（0 起）
 *     → item.liveVideo[0].formats[0].url      ← 明文 m3u8 基址
 *     → item.appCustomParams.movie.liveUri    ← 路径，如 /jishi/jingjishenghuo.m3u8
 *     → item.appCustomParams.movie.liveKey    ← 盐，全站统一
 *
 *   ★ 签名规则（页面里那段混淆的 linkToMd5）：
 *        t = floor(now / 1000) + 7200
 *        k = md5(liveUri + liveKey + t)
 *        url = https://tv.pull.hebtv.com + liveUri + '?t=' + t + '&k=' + k
 *
 *   ★ 实测校验规则（不是猜测，逐个偏移量打点确认的）：
 *        - 只校验 t 是不是"过期"：t 比服务器时间早 10 秒就 403，早 1 小时更 403
 *        - t 在未来无论多久都放行（+1 天 / +30 天 / +1 年 全部 200）
 *        - k 必须与 t 严格配套，改 t 不改 k 立刻 403
 *        - .ts 分片完全免签名、免 Referer、免 UA
 *
 *   所以本 JS 每次播放时用本地时间现算 t = now + 1 小时，签名永不过期。
 *   ★ 2027-01-01 更新：官方 liveKey 会轮换（k5m9p2x8r4b3 -> g35ckd0e3wkl），
 *   写死 key 会导致全站 403。现在默认每次播放前先回源官网同款接口取最新 liveKey（按 liveUri 匹配，
 *   匹配不到再按规范化频道名匹配）；接口失败时若 catalogId 变了会抓官网页面自动发现新 catalogId 重试；
 *   仍失败才回退内置兜底 key。&dyn=0 可跳过回源纯静态。
 *
 * 兼容 mytv（返回 JSON 字符串 + headers 多行）与酷9（返回对象）两种宿主。
 */

var HB_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 '
          + '(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
var HB_REFERER = 'https://www.hebtv.com/';
var HB_HOST = 'https://tv.pull.hebtv.com';
var HB_SKEW = 3600;          // 本地时间 + 1 小时（只需覆盖时钟偏差，不必超前一整年）
var HB_KEY_DEFAULT = 'g35ckd0e3wkl';   // 2027-01-01 接口返回的兜底 key（官方会轮换，默认回源取最新）

// id -> 频道。index 就是官网 ?index= 的下标
var HB_CH = {
  jjsh: { n: '河北经济生活', uri: '/jishi/jingjishenghuo.m3u8',  key: HB_KEY_DEFAULT, idx: 1 },
  hbds: { n: '河北都市',     uri: '/jishi/dushipindao.m3u8',     key: HB_KEY_DEFAULT, idx: 2 },
  hbwl: { n: '河北文旅体育', uri: '/zhibo/yingshijupindao.m3u8', key: HB_KEY_DEFAULT, idx: 3 },
  hbse: { n: '河北少儿科教', uri: '/jishi/shaoerkejiao.m3u8',    key: HB_KEY_DEFAULT, idx: 4 },
  hbnm: { n: '河北三农',     uri: '/jishi/nongminpindao.m3u8',   key: HB_KEY_DEFAULT, idx: 5 },
  hbws: { n: '河北卫视',     uri: '/jishi/weishipindao.m3u8',    key: HB_KEY_DEFAULT, idx: 0 },
  hbsj: { n: '三佳购物',     uri: '/zhibo/sanjiagouwu.m3u8',     key: HB_KEY_DEFAULT, idx: 6 }
};

// 别名 -> 上面的 id（订阅里写中文、写 index 数字都能认）
var HB_ALIAS = {
  '1': 'jjsh', '2': 'hbds', '3': 'hbwl', '4': 'hbse', '5': 'hbnm', '0': 'hbws', '6': 'hbsj',
  '经济': 'jjsh', '经济生活': 'jjsh', '河北经济': 'jjsh', '河北经济生活': 'jjsh', 'jjshpd': 'jjsh',
  '都市': 'hbds', '河北都市': 'hbds', 'dspd': 'hbds',
  '文旅': 'hbwl', '文旅体育': 'hbwl', '河北文旅': 'hbwl', '河北文旅体育': 'hbwl', '影视剧': 'hbwl',
  '少儿': 'hbse', '少儿科教': 'hbse', '河北少儿': 'hbse', '河北少儿科教': 'hbse',
  '农民': 'hbnm', '三农': 'hbnm', '河北农民': 'hbnm', '河北三农': 'hbnm', '三农频道': 'hbnm',
  '卫视': 'hbws', '河北卫视': 'hbws',
  '三佳': 'hbsj', '购物': 'hbsj', '三佳购物': 'hbsj'
};

var HB_IS_KU9 = (typeof ku9 !== 'undefined' && ku9 && typeof ku9.request === 'function');

// ---------- 取参数 ----------
function hbGetQuery(item, key) {
  var url = '';
  try {
    if (item && typeof item === 'object') url = item.url || '';
    else url = String(item || '');
  } catch (e) { url = ''; }
  var re = new RegExp('(?:^|[?&])' + key + '=([^&]*)');
  var m = re.exec(url);
  return m ? decodeURIComponent(m[1]) : '';
}

// ---------- 统一请求（仅 dyn 回源时用，返回 body 字符串）----------
function hbHeaderList(hsObj) {
  var arr = [];
  for (var k in (hsObj || {})) {
    if (Object.prototype.hasOwnProperty.call(hsObj, k)) arr.push(k + ': ' + hsObj[k]);
  }
  return arr;
}
function hbRequest(url, method, headers, body) {
  var hsObj = headers || {};
  if (HB_IS_KU9) {
    try {
      // mytv3 注入层 / 酷9 / 本地 runner 都支持数组头；对象头在酷9 原生桥可能不认
      var r = ku9.request(url, method || 'GET', hbHeaderList(hsObj), body || '');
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
  try {
    if (typeof mytv !== 'undefined' && mytv && typeof mytv.get === 'function') {
      var hs2 = [];
      for (var k2 in hsObj) hs2.push(k2 + ': ' + hsObj[k2]);
      var g = mytv.get(url, hs2);
      if (g != null) return String(g);
    }
  } catch (e) {}
  return '';
}

// ---------- 内嵌 MD5（纯 ES5，不依赖宿主是否提供 md5）----------
var HB_K = [
  0xd76aa478, 0xe8c7b756, 0x242070db, 0xc1bdceee, 0xf57c0faf, 0x4787c62a, 0xa8304613, 0xfd469501,
  0x698098d8, 0x8b44f7af, 0xffff5bb1, 0x895cd7be, 0x6b901122, 0xfd987193, 0xa679438e, 0x49b40821,
  0xf61e2562, 0xc040b340, 0x265e5a51, 0xe9b6c7aa, 0xd62f105d, 0x02441453, 0xd8a1e681, 0xe7d3fbc8,
  0x21e1cde6, 0xc33707d6, 0xf4d50d87, 0x455a14ed, 0xa9e3e905, 0xfcefa3f8, 0x676f02d9, 0x8d2a4c8a,
  0xfffa3942, 0x8771f681, 0x6d9d6122, 0xfde5380c, 0xa4beea44, 0x4bdecfa9, 0xf6bb4b60, 0xbebfbc70,
  0x289b7ec6, 0xeaa127fa, 0xd4ef3085, 0x04881d05, 0xd9d4d039, 0xe6db99e5, 0x1fa27cf8, 0xc4ac5665,
  0xf4292244, 0x432aff97, 0xab9423a7, 0xfc93a039, 0x655b59c3, 0x8f0ccc92, 0xffeff47d, 0x85845dd1,
  0x6fa87e4f, 0xfe2ce6e0, 0xa3014314, 0x4e0811a1, 0xf7537e82, 0xbd3af235, 0x2ad7d2bb, 0xeb86d391
];
var HB_S = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21
];

function hbUtf8(s) {
  var o = '', i, c, c2, u;
  s = String(s);
  for (i = 0; i < s.length; i++) {
    c = s.charCodeAt(i);
    if (c < 0x80) {
      o += String.fromCharCode(c);
    } else if (c < 0x800) {
      o += String.fromCharCode(0xc0 | (c >> 6), 0x80 | (c & 63));
    } else if (c < 0xd800 || c >= 0xe000) {
      o += String.fromCharCode(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    } else {
      i++;
      c2 = s.charCodeAt(i);
      u = 0x10000 + ((c & 0x3ff) << 10) + (c2 & 0x3ff);
      o += String.fromCharCode(
        0xf0 | (u >> 18), 0x80 | ((u >> 12) & 63),
        0x80 | ((u >> 6) & 63), 0x80 | (u & 63)
      );
    }
  }
  return o;
}

function hbHexLE(n) {
  var s = '', i, b;
  for (i = 0; i < 4; i++) {
    b = (n >>> (i * 8)) & 0xff;
    s += (b < 16 ? '0' : '') + b.toString(16);
  }
  return s;
}

function hbMd5(text) {
  var s = hbUtf8(text);
  var n = s.length, i, blk;
  var blocks = Math.ceil((n + 9) / 64);
  var total = blocks * 16;
  var w = [];
  for (i = 0; i < total; i++) w[i] = 0;
  for (i = 0; i < n; i++) w[i >> 2] |= s.charCodeAt(i) << ((i % 4) * 8);
  w[n >> 2] |= 0x80 << ((n % 4) * 8);
  var bitLen = n * 8;
  w[total - 2] = bitLen & 0xffffffff;
  w[total - 1] = Math.floor(bitLen / 4294967296);

  var a0 = 1732584193, b0 = -271733879, c0 = -1732584194, d0 = 271733878;
  var a, b, c, d, f, g, tmp, sum, k, t;

  for (k = 0; k < total; k += 16) {
    a = a0; b = b0; c = c0; d = d0;
    for (i = 0; i < 64; i++) {
      if (i < 16) {
        f = (b & c) | (~b & d); g = i;
      } else if (i < 32) {
        f = (d & b) | (~d & c); g = (5 * i + 1) % 16;
      } else if (i < 48) {
        f = b ^ c ^ d; g = (3 * i + 5) % 16;
      } else {
        f = c ^ (b | ~d); g = (7 * i) % 16;
      }
      tmp = d;
      d = c;
      c = b;
      sum = (a + f + HB_K[i] + w[k + g]) | 0;
      t = HB_S[i];
      b = (b + ((sum << t) | (sum >>> (32 - t)))) | 0;
      a = tmp;
    }
    a0 = (a0 + a) | 0;
    b0 = (b0 + b) | 0;
    c0 = (c0 + c) | 0;
    d0 = (d0 + d) | 0;
  }
  return hbHexLE(a0) + hbHexLE(b0) + hbHexLE(c0) + hbHexLE(d0);
}

// ---------- 签名：本地现算，不联网 ----------
function hbSign(uri, key) {
  var t = Math.floor(new Date().getTime() / 1000) + HB_SKEW;
  var k = hbMd5(uri + (key || HB_KEY_DEFAULT) + t);
  return HB_HOST + uri + '?t=' + t + '&k=' + k;
}

// ---------- 回源：动态读取网站最新的 liveKey / liveUri（默认开启，无需再手动改 key）----------
// 官网页面 https://www.hebrts.cn/19/19js/st/xdszb/index.shtml 自己也是调下面这个接口拿 liveKey 的
// （页面 JS 里 linkToMd5 用的 liveKey 就来自 getArticleList 返回的 appCustomParams.movie），
// 所以只要接口不改版，官方怎么轮换 liveKey 都自动跟上。
var HB_CATALOG = '32557';
var HB_SITE = '1';
var HB_PAGE = 'https://www.hebrts.cn/19/19js/st/xdszb/index.shtml?index=0';

function hbApiUrl(cat) {
  return 'https://api.cmc.hebrts.cn/cmsback/api/com/article/getArticleList?catalogId='
       + (cat || HB_CATALOG) + '&siteId=' + HB_SITE;
}

function hbMapHasKey(map) {
  for (var k in map) {
    if (Object.prototype.hasOwnProperty.call(map, k) && map[k] && map[k].key) return true;
  }
  return false;
}

// 解析接口返回：主用 JSON；万一站点改了包裹格式导致 JSON.parse 失败，用正则兜底捞 liveUri + liveKey
function hbParseMap(raw) {
  var map = {}, i, arr, m;
  if (!raw) return map;
  try {
    var j = JSON.parse(raw);
    if (j && j.returnCode === '0000' && j.returnData && j.returnData.news) {
      arr = j.returnData.news;
      for (i = 0; i < arr.length; i++) {
        m = arr[i].appCustomParams && arr[i].appCustomParams.movie;
        if (!m || !m.liveUri) continue;
        // 按 liveUri 索引：接口 title（如“经济生活”）与本地频道名（“河北经济生活”）不一致，
        // 不能只按 title 匹配；liveUri 才是稳定标识（2027-01-01 核对 7 台全部一致）。
        map[m.liveUri] = { uri: m.liveUri, key: m.liveKey || HB_KEY_DEFAULT, title: arr[i].title || '' };
      }
    }
  } catch (e) {}
  if (!hbMapHasKey(map)) {
    var re = /"liveUri"\s*:\s*"([^"]+)"[\s\S]{0,800}?"liveKey"\s*:\s*"([^"]+)"/g;
    while ((m = re.exec(raw))) {
      if (!map[m[1]]) map[m[1]] = { uri: m[1], key: m[2], title: '' };
    }
  }
  return map;
}

function hbFetchMap(cat) {
  var raw = hbRequest(hbApiUrl(cat), 'POST', {
    'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
    'User-Agent': HB_UA,
    'Referer': HB_REFERER
  }, '');
  return hbParseMap(raw);
}

function hbDynMap() {
  var map = hbFetchMap(HB_CATALOG);
  if (hbMapHasKey(map)) return map;
  // 接口没给数据：可能是 catalogId 换了 —— 抓官网页面，从页面 JS 里找出新的 getArticleList?catalogId=xxxx 再试一次
  try {
    var html = hbRequest(HB_PAGE, 'GET', { 'User-Agent': HB_UA, 'Referer': HB_REFERER }, '');
    var m = /getArticleList\?catalogId=(\d+)/.exec(html || '');
    if (m && m[1] && m[1] !== HB_CATALOG) {
      var map2 = hbFetchMap(m[1]);
      if (hbMapHasKey(map2)) return map2;
    }
  } catch (e) {}
  return map;
}

// liveUri 对不上时的第二重匹配：去掉“河北 / 频道 / 台”后比对频道名（“三农频道” ↔ “河北三农”）
function hbNormName(s) {
  s = String(s || '').replace(/\s+/g, '');
  s = s.replace(/^河北/, '').replace(/(频道|台)$/, '');
  return s;
}
function hbFindByTitle(map, name) {
  var want = hbNormName(name);
  if (!want) return null;
  for (var k in map) {
    if (!Object.prototype.hasOwnProperty.call(map, k)) continue;
    var it = map[k];
    if (it && it.title && hbNormName(it.title) === want) return it;
  }
  return null;
}

// ---------- 主入口 ----------
function main(item) {
  var id = hbGetQuery(item, 'id');
  var dyn = hbGetQuery(item, 'dyn');

  if (!id) {
    return HB_IS_KU9
      ? { url: '', referer: HB_REFERER, userAgent: HB_UA, error: '缺少频道 id（例：?id=jjsh）' }
      : JSON.stringify({ url: '', error: '缺少频道 id（例：?id=jjsh）' });
  }

  var cid = HB_ALIAS[id] || id;
  var ch = HB_CH[cid];
  if (!ch) {
    return HB_IS_KU9
      ? { url: '', referer: HB_REFERER, userAgent: HB_UA, error: '未知频道 id: ' + id }
      : JSON.stringify({ url: '', error: '未知频道 id: ' + id });
  }

  var uri = ch.uri, key = ch.key;

  // 默认回源刷新 liveUri / liveKey：官方 liveKey 会轮换（2026-12 => 2027-01 已换过一次），
  // 写死在静态表里会在轮换后全站 403。现在每次播放前都先问官网接口要最新 key，
  // 接口失败/超时才回退静态兜底 key。dyn=0 可强制跳过回源（离线/极速场景）。
  if (dyn !== '0' && dyn !== 'false') {
    var m = hbDynMap();
    var hit = m[ch.uri] || hbFindByTitle(m, ch.n);
    if (hit && hit.key) { uri = hit.uri || ch.uri; key = hit.key; }
  }

  var url = hbSign(uri, key);

  if (HB_IS_KU9) {
    return { url: url, referer: HB_REFERER, userAgent: HB_UA };
  }
  return JSON.stringify({
    url: url,
    headers: 'Referer: ' + HB_REFERER + '\nUser-Agent: ' + HB_UA
  });
}
