/* ============================================================
 * 青海广播电视台 (qhbtv.com.cn) · mytv / 本地播放器 通用直播源  v2
 *
 * 原始 webview 页：
 *   青海经视 webview://https://h5.qhbtv.com.cn/front-cloudlive-manage-h5/index.html?id=786227316454875136&company_id=1075
 *   青海都市 webview://https://h5.qhbtv.com.cn/front-cloudlive-manage-h5/index.html?id=786227009616371712&company_id=1075
 *
 * 原理：页面是 uni-app SPA，播放地址来自后端接口：
 *   GET https://mapi.qhbtv.com.cn/cloudlive-manage-mapi/api/topic/detail
 *       ?preview=&id=<topic_id>&app_secret=<固定>&tenant_id=0&company_id=1075&lang_type=zh
 * 返回 JSON 里 topic_camera[].streams[].hls 即直播 m3u8（带 timestamp+encrypt 动态签名）。
 * 签名每次请求都会刷新，所以不能写死 —— 本脚本每次播放都重新请求 detail 拿当前地址。
 *
 * 用法（订阅每行一条）：
 *   青海经视,javascript://<本文件地址>?id=jj
 *   青海都市,javascript://<本文件地址>?id=ds
 * 也支持直接传 topic_id：?id=786227316454875136
 *
 * ---- v2 改动（2026-12-12 16:2x）----
 * 现象：手机/模拟器上两台都播成「青海经视」。
 * 原因：App 没把 ?id=ds 传给 JS，旧代码有 if(!tid) tid=经视 的兜底 → 静默播错台。
 * 现在：
 *   1) 彻底删掉默认兜底。识别不出来就 return null（宁可提示失败，也不播错台）。
 *   2) 多渠道取参：item.id / item.url / item.link / item.playUrl 里任何
 *      形如 ?id=xx 的值都认；item.name / title 里含「都市/经视」也认。
 *   3) 兼容 18 位 topic_id 直接传。
 * ============================================================ */

var QH_API    = 'https://mapi.qhbtv.com.cn/cloudlive-manage-mapi/api/topic/detail';
var QH_SECRET = '32a2c3b4f1b52c58119457d44acdcd49';  // company_id=1075 固定 app_secret
var QH_UA     = 'Mozilla/5.0 (Linux; Android 10) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';
var QH_HEADERS = ['User-Agent: ' + QH_UA, 'X-LANGUAGE: zh'];

/* 频道表：短 id -> topic_id（与 webview URL 的 id 一致） */
var QH_CH = {
  jj: { tid: '786227316454875136', name: '青海经视', kws: ['经视', '经济生活'] },
  ds: { tid: '786227009616371712', name: '青海都市', kws: ['都市'] }
};

/* ---- 从任意字符串里抠出 ?id= / &id= 的值 ---- */
function qhParamId(s) {
  if (!s) return '';
  s = String(s);
  var m = /[?&]id=([^&#\s]+)/i.exec(s);
  return m ? decodeURIComponent(m[1]) : '';
}

/* ---- 归一化：把各种候选值映射到 jj / ds / 18位tid ---- */
function qhNorm(v) {
  if (!v) return '';
  v = String(v).replace(/^\s+|\s+$/g, '');
  if (!v) return '';
  var low = v.toLowerCase();
  if (QH_CH[low]) return low;                       // 'jj' / 'ds'
  if (/^\d{15,20}$/.test(v)) return v;              // 18 位 topic_id
  var p = qhParamId(v);                             // 整条 URL
  if (p) {
    var pl = p.toLowerCase();
    if (QH_CH[pl]) return pl;
    if (/^\d{15,20}$/.test(p)) return p;
  }
  return '';
}

/* ---- 按频道名反查（名称里含关键字即可） ---- */
function qhByName(name) {
  if (!name) return '';
  name = String(name);
  for (var k in QH_CH) {
    var kws = QH_CH[k].kws || [];
    for (var i = 0; i < kws.length; i++) {
      if (name.indexOf(kws[i]) >= 0) return k;
    }
  }
  return '';
}

/* 把 item 里所有可能承载标识的字段收集起来，逐个尝试 */
function qhPick(item) {
  if (!item) return '';
  var keys = ['id', 'ID', 'url', 'URL', 'link', 'playUrl', 'source', 'path', 'channelId', 'tvgId'];
  var v = '';
  for (var i = 0; i < keys.length; i++) {
    v = qhNorm(item[keys[i]]);
    if (v) return v;
  }
  var nameKeys = ['name', 'title', 'channelName', 'tvgName', 'tvg-name', 'displayName'];
  for (var j = 0; j < nameKeys.length; j++) {
    v = qhByName(item[nameKeys[j]]);
    if (v) return v;
  }
  return '';
}

/* 从 detail JSON 里挑第一个可用 hls */
function qhPickHls(json) {
  if (!json) return '';
  var re = /"hls"\s*:\s*"([^"]+)"/g;
  var m;
  while ((m = re.exec(json)) !== null) {
    var u = m[1].replace(/\\\//g, '/');
    if (u && u.indexOf('http') === 0) return u;
  }
  return '';
}

function qhResolve(tid) {
  if (!tid) return null;
  var url = QH_API + '?preview=&id=' + tid + '&app_secret=' + QH_SECRET
          + '&tenant_id=0&company_id=1075&lang_type=zh';
  var body = '';
  try { body = mytv.get(url, QH_HEADERS) || ''; } catch (e) { body = ''; }
  if (!body) return null;
  /* 加随机参数重试一次，避开中间缓存拿到过期签名 */
  if (body.indexOf('"hls"') < 0) {
    try { body = mytv.get(url + '&_=' + Date.now(), QH_HEADERS) || ''; } catch (e2) {}
  }
  var hls = qhPickHls(body);
  if (!hls) return null;
  return hls;
}

function main(item) {
  try { console.log('qhbtv warmup'); } catch(e) {}
  var who = qhPick(item);
  if (!who) return null;                       // 识别不出就不播，绝不默认播经视
  var tid = QH_CH[who] ? QH_CH[who].tid : who; // who 是 18 位 tid 时直接用
  var url = qhResolve(tid);
  if (!url) return null;
  return url;
}
