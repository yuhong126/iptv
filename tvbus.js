// mytv TVBus 测试脚本
// 依赖：TVBus 测试包（已内置 libtvcore.so + mytv.tvbus() API）
// 订阅格式：频道名,javascript://你的raw地址/tvbus.js?id=<频道令牌>
// 例：CHC動作電影,javascript://raw.githubusercontent.com/<用户>/<仓库>/main/tvbus.js?id=3KVHFR14vQ4SmL1zfLx5UpH5vHgjjevNkiSRftdddPUGpRNJsR
//
// 注意：mytv.tvbus() 是同步调用，内部启动 Go 引擎并等待本机 HLS，首次可能耗时 3~15 秒。
// 引擎只在当前选台时启动，不会在列表加载时批量解析。

function main(item) {
  // 从 javascript://...?id=xxx 取频道令牌
  var id = '';
  try {
    var url = (item && item.url) || (typeof item === 'string' ? item : '') || '';
    url = String(url);
    var q = url.indexOf('?id=');
    if (q >= 0) {
      id = url.substring(q + 4);
      var amp = id.indexOf('&');
      if (amp >= 0) id = id.substring(0, amp);
    }
    if (!id && item && item.id) id = String(item.id);
  } catch (e) {}

  // 默认频道：CHC動作電影
  if (!id) id = '3KVHFR14vQ4SmL1zfLx5UpH5vHgjjevNkiSRftdddPUGpRNJsR';
  if (id.indexOf('tvbus://') === 0) id = id.substring(8);

  var hls = mytv.tvbus('tvbus://' + id);
  if (!hls || hls.indexOf('http') !== 0) {
    // 桥接失败时返回 ERR:<诊断>，把它显示出来定位根因
    var diag = (hls || '空返回').substring(0, 160);
    return JSON.stringify({
      error: 'TVBus 失败: ' + diag
    });
  }

  // 引擎返回的 hls 是 App 本机地址（127.0.0.1:<port>/...），mytv 直接可播
  return JSON.stringify({
    url: hls,
    headers: 'User-Agent: Mozilla/5.0\nX-Chunk-Size: 524288'
  });
}
