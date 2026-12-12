/* ============================================================
 * 青海广播电视台 (qhbtv.com.cn) · mytv / 本地播放器 通用直播源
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
 * ============================================================ */

var QH_API   = 'https://mapi.qhbtv.com.cn/cloudlive-manage-mapi/api/topic/detail';
var QH_SECRET = '32a2c3b4f1b52c58119457d44acdcd49';  // company_id=1075 固定 app_secret
var QH_UA    = 'Mozilla/5.0 (Linux; Android 10) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';
var QH_HEADERS = ['User-Agent: ' + QH_UA, 'X-LANGUAGE: zh'];

/* 频道表：短 id -> topic_id（与 webview URL 的 id 一致） */
var QH_CH = {
  jj: { tid: '786227316454875136', name: '青海经视' },
  ds: { tid: '786227009616371712', name: '青海都市' }
};

/* 极简 JSON 字符串取值：找 "key": 后面的字符串（只取流地址够用） */
function qhJsonStr(json, key) {
  var re = new RegExp('"' + key + '"\\s*:\\s*"([^"\\\\]*(?:\\\\.[^"\\\\]*)*)"');
  var m = re.exec(json);
  if (!m) return '';
  try { return JSON.parse('"' + m[1] + '"'); } catch (e) { return m[1]; }
}

/* 从 detail JSON 里挑第一个可用 hls（可指定 stream_name 关键字） */
function qhPickHls(json) {
  if (!json) return '';
  /* streams 里 hls 字段，取第一个非空 */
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
  var id = (item && (item.id || item.ID)) ? (item.id || item.ID) : '';
  id = String(id || '').replace(/^javascript:.*?[?&]id=/i, '');
  var tid = QH_CH[id] ? QH_CH[id].tid : (/^\d+$/.test(id) ? id : '');
  if (!tid) tid = QH_CH.jj.tid;  // 默认经视
  var url = qhResolve(tid);
  if (!url) return null;
  return url;
}
