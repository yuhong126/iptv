// asiasatv.js —— mytv / 酷9 JS 版（符合 mytv main(item) 规范）
// 源：亚洲卫视 www.asiasatv.com，走 vzan liveapi 取真实 m3u8。
// 等价于作者 Kudogxy 的 as.php（社区 https://idx.148668.xyz/）。
// 用法：
//   自动（默认）：javascript://<订阅地址>/asiasatv.js
//   手动指定流：  javascript://<订阅地址>/asiasatv.js?live=<liveId>&vid=<vid>
// 说明：页面可能有多个 liveId/vid，脚本会交叉尝试，取第一个有 playUrl 的组合。
//       无写死地址、无过期：每次播放动态解析，缓存交给 App 层。

var AS_PAGE  = 'https://www.asiasatv.com/zb';
var AS_API   = 'https://live-liveapi.vzan.com/api/v1/siteinfo/get_flow_livedetail';
var AS_DOM   = 'www.asiasatv.com';
var AS_UA    = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

// 统一网络请求：优先 mytv.request，兼容 ku9
function asReq(url, method, headers, body) {
  if (typeof mytv !== 'undefined' && mytv.request) {
    return mytv.request(url, method, headers, body);
  }
  if (typeof ku9 !== 'undefined') {
    if (method === 'POST') return { body: ku9.post(url, headers, body) };
    return { body: ku9.get(url, headers) };
  }
  throw new Error('无可用网络接口');
}

function asBody(res) {
  if (!res) return '';
  if (typeof res === 'string') return res;
  return res.body || res.content || '';
}

// 带 UA / Referer 的 GET
function asGet(url, ref) {
  var h = ['User-Agent: ' + AS_UA];
  if (ref) h.push('Referer: ' + ref);
  return asBody(asReq(url, 'GET', h, null));
}

// 用 liveId + vid 换取 playUrl；空串表示无效/未播
function asTryV(live, vid) {
  var u = AS_API + '?liveId=' + live + '&types=1001&source=sdk&vid=' + vid + '&domain=' + AS_DOM;
  var b = '';
  try { b = asGet(u, AS_PAGE); } catch (e) { return ''; }
  var j;
  try { j = JSON.parse(b); } catch (e) { return ''; }
  var d = j && j.dataObj;
  if (!d) return '';
  if (d.playUrl) return d.playUrl;
  // 兜底：playerSources 里的 hls 源
  if (d.playerSources && d.playerSources.length) {
    for (var i = 0; i < d.playerSources.length; i++) {
      if (d.playerSources[i] && d.playerSources[i].src) return d.playerSources[i].src;
    }
  }
  return '';
}

// 从订阅项读取参数
function asParam(item, key) {
  var s = '';
  if (typeof item === 'string') s = item;
  else if (item && typeof item === 'object') {
    if (item[key] !== undefined && item[key] !== null) return String(item[key]);
    if (item.url) s = String(item.url);
  }
  var re = new RegExp('(?:^|[?&])' + key + '=([^&#]+)');
  var m = re.exec(s);
  return m ? decodeURIComponent(m[1]) : '';
}

// 从页面提取 liveId / vid（去重、保序）
function asCollect(html) {
  var out = { live: [], vid: [] };
  var reL = /\bliveId\s*:\s*["']?(\d{5,})/g;
  var reV = /\bvid\s*:\s*["']?(\d{5,})/g;
  var m;
  while ((m = reL.exec(html)) !== null) if (out.live.indexOf(m[1]) < 0) out.live.push(m[1]);
  while ((m = reV.exec(html)) !== null) if (out.vid.indexOf(m[1]) < 0) out.vid.push(m[1]);
  return out;
}

function main(item) {
  var live = asParam(item, 'live');
  var vid  = asParam(item, 'vid');
  var play = '';

  if (live && vid) {
    // 手动模式：成对指定
    play = asTryV(live, vid);
    if (!play) return { url: '', error: '亚洲卫视：手动 ' + live + '/' + vid + ' 取流失败（可能没在播）' };
  } else {
    // 自动模式：抓页面提 liveId/vid，交叉尝试
    var html = '';
    try { html = asGet(AS_PAGE); } catch (e) { html = ''; }
    if (!html) return { url: '', error: '亚洲卫视：页面抓取失败' };
    var ids = asCollect(html);
    if (!ids.live.length || !ids.vid.length) {
      return { url: '', error: '亚洲卫视：页面未提取到 liveId/vid' };
    }
    for (var i = 0; i < ids.live.length && !play; i++) {
      for (var j = 0; j < ids.vid.length && !play; j++) {
        play = asTryV(ids.live[i], ids.vid[j]);
      }
    }
    if (!play) return { url: '', error: '亚洲卫视：当前无直播信号（所有 liveId/vid 组合 playUrl 为空，可能没在播）' };
  }

  return { url: play, userAgent: AS_UA };
}
