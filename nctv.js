/* ============================================================
 * 南昌广播电视台 (nctv.net.cn) · mytv / 本地播放器 通用直播源
 *
 * 官网直播页：https://www.nctv.net.cn/live?channel=1
 * 频道列表里下发的是腾讯云直播签名地址：
 *   https://live.nctv.net.cn/live/nctv1.m3u8?txSecret=xxxx&txTime=6B19EB45
 * txTime 是十六进制到期时间（约 10 小时），txSecret 由服务端密钥算出，
 * 前端拿不到密钥，所以不能自己算签名 —— 只能每次播放时抓官网页面取当前签名。
 * 本脚本就是这么做的：抓页面 -> 提取当前有效的 txSecret 地址 -> 交给播放器。
 *
 * 用法（订阅里每行一条）：
 *   南昌新闻综合,javascript://<本文件地址>?id=ncnews
 *   南昌文旅(都市),javascript://<本文件地址>?id=nccity
 *   南昌新闻广播,javascript://<本文件地址>?id=ncradio1
 *   南昌交通广播,javascript://<本文件地址>?id=ncradio2
 *
 * 别名：南昌一套/新闻综合 -> ncnews；南昌二套/都市/文旅 -> nccity
 * 说明：官网只有两个电视频道，nctv1=新闻综合(一套)，nctv2=文旅(原都市/二套)。
 * ============================================================ */

var NCTV_HOST = 'https://www.nctv.net.cn';
var NCTV_PAGE = NCTV_HOST + '/live?channel=1';
var NCTV_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
var NCTV_HEADERS = ['User-Agent: ' + NCTV_UA, 'Referer: ' + NCTV_HOST + '/'];

/* 频道表：id -> 官网流名 / 显示名 / 是否纯音频 */
var NCTV_CH = {
  ncnews:   { stream: 'nctv1', name: '南昌新闻综合', audio: false },
  nccity:   { stream: 'nctv2', name: '南昌文旅(都市)', audio: false },
  ncradio1: { stream: 'fm917', name: '南昌新闻广播', audio: true },
  ncradio2: { stream: 'fm951', name: '南昌交通广播', audio: true }
};

/* 抓官网直播页，返回页面 HTML（失败给空串） */
function nctvPageHtml() {
  var html = '';
  try { html = mytv.get(NCTV_PAGE, NCTV_HEADERS) || ''; } catch (e) { html = ''; }
  if (!html || html.indexOf('nctv') < 0) {
    /* 加随机参数再试一次，避开可能的中间缓存 */
    try { html = mytv.get(NCTV_PAGE + '&_=' + Date.now(), NCTV_HEADERS) || ''; } catch (e2) { html = ''; }
  }
  return html;
}

/* 从页面里提取指定流名的签名地址；顺带把 HTML 实体还原 */
function nctvPickUrl(html, stream) {
  if (!html) return '';
  var re = new RegExp('https://live\\.nctv\\.net\\.cn/live/' + stream + '\\.m3u8\\?[^"\'<>\\s\\\\]+', 'i');
  var m = re.exec(html);
  if (!m) return '';
  return String(m[0])
    .replace(/&amp;/g, '&')
    .replace(/&#38;/g, '&')
    .replace(/\\u0026/g, '&');
}

/* 取 txTime（十六进制秒）判断签名是否过期 */
function nctvExpired(url) {
  var m = /[?&]txTime=([0-9A-Fa-f]+)/.exec(url);
  if (!m) return false;
  var t = parseInt(m[1], 16);
  if (!t || isNaN(t)) return false;
  return t * 1000 < Date.now();
}

/* 地址是否真能播（拉一次 playlist，看是否是 HLS 头） */
function nctvAlive(url) {
  var body = '';
  try { body = mytv.get(url, NCTV_HEADERS) || ''; } catch (e) { return false; }
  return body.indexOf('#EXTM3U') >= 0;
}

/* 主解析：抓页面 -> 提取 -> 校验，最多两轮 */
function nctvResolve(stream) {
  for (var round = 0; round < 2; round++) {
    var html = nctvPageHtml();
    var url = nctvPickUrl(html, stream);
    if (!url) continue;
    if (nctvExpired(url)) continue;   /* 页面签名过期，重抓一次 */
    if (nctvAlive(url)) return { url: url };
    /* 拉不到就再试一次（偶发超时 / 分片切换） */
    if (round === 1 && url) return { url: url, warning: '未校验通过，按原地址返回' };
  }
  /* 最后兜底：把页面里能拿到的地址原样返回，交给播放器自己判断 */
  var html2 = nctvPageHtml();
  var u2 = nctvPickUrl(html2, stream);
  if (u2 && !nctvExpired(u2)) return { url: u2, warning: '校验失败，按原地址返回' };
  if (u2) return { error: '官网签名已过期，稍后再试（官网页面未刷新签名）' };
  return { error: '未取到播放地址（官网页面结构可能已变）' };
}

function main(item) {
  var raw = '';
  if (typeof item === 'string') raw = item;
  else if (item && typeof item === 'object') {
    if (item.url) raw = String(item.url);
    else if (item.id !== undefined && item.id !== null) raw = 'id=' + item.id;
  }

  var id = '';
  var m = /(?:^|[?&,])id=([a-zA-Z0-9_]+)/.exec(raw);
  if (m && m[1]) id = m[1];
  if (!id && raw) id = raw.replace(/^\s+|\s+$/g, '');

  var alias = {
    '新闻': 'ncnews', '南昌新闻': 'ncnews', '新闻综合': 'ncnews', '南昌一套': 'ncnews', 'nctv1': 'ncnews',
    '都市': 'nccity', '南昌都市': 'nccity', '文旅': 'nccity', '南昌二套': 'nccity', 'nctv2': 'nccity',
    '新闻广播': 'ncradio1', 'fm917': 'ncradio1',
    '交通广播': 'ncradio2', 'fm951': 'ncradio2'
  };
  if (!id) id = 'ncnews';
  if (alias[id]) id = alias[id];

  var ch = NCTV_CH[id];
  if (!ch) {
    return JSON.stringify({ error: '未知频道 id=' + id + '（可用：ncnews / nccity / ncradio1 / ncradio2）' });
  }

  var r;
  try {
    r = nctvResolve(ch.stream);
  } catch (e) {
    r = { error: '解析异常:' + (e && e.message ? e.message : e) };
  }

  if (r.error) return JSON.stringify({ error: r.error });

  var out = { url: r.url, referer: NCTV_HOST + '/', userAgent: NCTV_UA };
  if (r.warning) out.warning = r.warning;
  return JSON.stringify(out);
}
