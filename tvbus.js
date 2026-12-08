// mytv TVBus 测试脚本 v3
// 依赖：TVBus 测试包（已内置 libtvcore.so + mytv.tvbus() API）
// 订阅格式：频道名,javascript://你的raw地址/tvbus.js?id=<频道令牌>
// 例：CHC動作電影,javascript://raw.githubusercontent.com/<用户>/<仓库>/main/tvbus.js?id=3KVHFR14vQ4SmL1zfLx5UpH5vHgjjevNkiSRftdddPUGpRNJsR
//
// v3 关键修复：普通 http/https/rtsp 源（含 &socks5:// 内联代理）直接透传，
// 不再误调 TVBus 引擎，也不再套用默认 CHC 频道。避免台湾台等普通源被当 JS 源报错。

function main(item) {
  var raw = '';
  try {
    raw = String((item && item.url) || (typeof item === 'string' ? item : '') || '');
  } catch (e) {}

  // 1) 普通源直接透传：http/https/rtsp/rtmp/udp 开头，含 &socks5:// 内联代理
  //    交给 mytv 原生播放器 + 内联代理版处理，不碰 TVBus
  if (/^(http|https|rtsp|rtmp|udp):\/\//i.test(raw)) {
    return raw;
  }

  // 2) 从 javascript://...?id=xxx 取频道令牌
  var id = '';
  var q = raw.indexOf('?id=');
  if (q >= 0) {
    id = raw.substring(q + 4);
    var amp = id.indexOf('&');
    if (amp >= 0) id = id.substring(0, amp);
  }
  if (!id && item && item.id) id = String(item.id);
  if (id.indexOf('tvbus://') === 0) id = id.substring(8);

  // 3) 没有合法令牌 → 不再默认 CHC，原样透传（交回 mytv 处理）
  if (!id || id.length < 16) {
    return raw;
  }

  // 4) 只有 tvbus:// 令牌才启动引擎
  var hls = mytv.tvbus('tvbus://' + id);
  if (!hls || hls.indexOf('http') !== 0) {
    var diag = (hls || '空返回').substring(0, 160);
    return JSON.stringify({
      error: 'TVBus 失败: ' + diag
    });
  }

  return JSON.stringify({
    url: hls,
    headers: 'User-Agent: Mozilla/5.0\nX-Chunk-Size: 524288'
  });
}
