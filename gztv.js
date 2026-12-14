/* ============================================================
 * 贵州广播电视台（动静新闻 APP「线路二」高清流）· mytv / 酷9 / 本地播放器
 *
 * ★ 为什么原来的静态 m3u8 播不了（2026-12-14 实测钉死）
 *   入口地址没变，还是：
 *     https://qnhi-hls.gzstv.com/livegztv-hi/CH02_hi.m3u8
 *   但服务端现在改成【纯 302 调度】了：
 *
 *     GET  https://qnhi-hls.gzstv.com/livegztv-hi/CH02_hi.m3u8
 *     302  https://240e978a05570.xionguamaqui.com:28646/
 *              livegztv-hi/CH02_hi.m3u8?domain=qnhi-hls.gzstv.com&connectId=xxx
 *
 *   三条关键事实：
 *   1) 每个频道被调度到【不同】边缘节点（CH02→240e978a05570:28646、
 *      CH05→240e978a05567:28162、CH06→240ec218…:28868、CH13→240e6440…:28781），
 *      节点之间不通用，猜不出来，只能读 302。
 *   2) 节点是 IPv6 单栈（主机名是 IPv6 的十六进制编码，只有 AAAA 记录），
 *      挂在高位端口上。
 *   3) 入口域名【只调度清单，不服务分片】：把 m3u8 里的
 *      /livegztv-hi/CH02_hi/<ts>.ts 拼回 qnhi-hls.gzstv.com 请求 → 404。
 *      分片必须落在 302 之后那个节点的 origin 上。
 *   4) 分片是 1 秒一切、只保留最近几个 —— 清单是"活"的，
 *      静态展开成绝对地址后几秒就全过期（ffmpeg 会报
 *      "expired from playlists" 然后卡住）。所以【不能】把清单写死。
 *
 *   ⇒ 结论：失效不是链接被换掉，而是「静态直链 → 302 动态调度 + IPv6 节点」。
 *     播放器要么不支持跟 302、要么跟了 302 却仍用原始域名拼相对路径 → 404 / 卡住。
 *
 * ★ 本脚本干的事
 *   在 JS 内部把 302 跟掉，直接返回【节点上的那个 m3u8 地址】。
 *   播放器拿到的是一个普通 m3u8（不再是 302），于是：
 *     · 不需要自己处理重定向
 *     · 分片相对路径自然落在节点 origin 上，不会 404
 *     · 清单由播放器自己按 live 方式持续刷新，不会过期
 *
 *   furl（最终地址）从哪来：
 *     mytv / 酷9 的 request(url,'GET',headers,'') 返回 {body, code, headers, furl}
 *     —— furl 就是跟完 302 的最终 URL（mytv App 反编译 cb6.p() 实证）。
 *     本地播放器 tv_player.py 的 JS runner 已按同一约定返回 furl。
 *
 * ★ 前提：播放设备必须能访问 IPv6
 *   节点是 IPv6 单栈，IPv4-only 的网络/盒子永远连不上，JS 也救不回来。
 *   验证方法：设备浏览器打开 https://test-ipv6.com 应显示已接入 IPv6。
 *
 * 用法（订阅里每行一条）：
 *   贵州公共,javascript://<本文件地址>?id=gzgg
 *   贵州影视,javascript://<本文件地址>?id=gzys
 *   贵州生活,javascript://<本文件地址>?id=gzsh
 *   贵州乡村,javascript://<本文件地址>?id=gzxc
 *   贵州科教,javascript://<本文件地址>?id=gzkj
 *   贵州7,javascript://<本文件地址>?id=gz7
 *   贵州移动,javascript://<本文件地址>?id=gzyd
 *
 *   注：贵州卫视（CH01）在线路二没有推流节点，本脚本不含它。
 *
 * 排障：地址后加 &debug=1 → 返回诊断 JSON（不播放）。
 * ============================================================ */

var GZ_IS_KU9 = (typeof ku9 !== 'undefined');
var GZ_DOMAIN = 'qnhi-hls.gzstv.com';
var GZ_HOST = 'https://' + GZ_DOMAIN;
var GZ_PATH = '/livegztv-hi/';
var GZ_UA = 'okhttp/3.12.0';
var GZ_HEADERS = ['User-Agent: ' + GZ_UA];

/* 频道表。实测 2026-12-14（抽帧核对台标）：
 *   CH02=贵州-2 公共  CH03=贵州-3 影视  CH04=贵州-4 生活  CH05=贵州-5 乡村
 *   CH06=贵州-6 科教  CH09=贵州-7     CH13=贵州-13 移动
 * 全部 1280x720 / 25fps / H.264+AAC，右上角带「动静」APP 水印。
 * 不可用：CH01（贵州卫视）→ 节点回 500 "Not found push node"，线路二没给卫视推流；
 *         CH07/CH08/CH10/CH11/CH12 → 同样没有推流节点。 */
var GZ_CH = {
  gzgg: { code: 'CH02', name: '贵州公共' },
  gzys: { code: 'CH03', name: '贵州影视' },
  gzsh: { code: 'CH04', name: '贵州生活' },
  gzxc: { code: 'CH05', name: '贵州乡村' },
  gzkj: { code: 'CH06', name: '贵州科教' },
  gz7:  { code: 'CH09', name: '贵州7' },
  gzyd: { code: 'CH13', name: '贵州移动' }
};

var GZ_ALIAS = {
  '公共': 'gzgg', '贵州公共': 'gzgg', 'ch02': 'gzgg',
  '影视': 'gzys', '贵州影视': 'gzys', '影视文艺': 'gzys', 'ch03': 'gzys',
  '生活': 'gzsh', '贵州生活': 'gzsh', '大众生活': 'gzsh', 'ch04': 'gzsh',
  '乡村': 'gzxc', '贵州乡村': 'gzxc', '生态乡村': 'gzxc', 'ch05': 'gzxc',
  '科教': 'gzkj', '贵州科教': 'gzkj', '科教健康': 'gzkj', 'ch06': 'gzkj',
  '7': 'gz7', '贵州7': 'gz7', '贵州-7': 'gz7', '贵州七': 'gz7', 'ch09': 'gz7',
  '移动': 'gzyd', '贵州移动': 'gzyd', 'ch13': 'gzyd'
};

function gzQuery(s, key) {
  try { if (GZ_IS_KU9 && typeof ku9.getQuery === 'function') { var v = ku9.getQuery(s, key); if (v) return v; } } catch (e) {}
  try {
    var m = new RegExp('(?:^|[?&,])' + key + '=([^&,\\s]*)').exec(s || '');
    return m ? decodeURIComponent(m[1]) : '';
  } catch (e2) {}
  return '';
}

/* 纯文本取内容（兜底用） */
function gzGet(url) {
  try { if (typeof mytv !== 'undefined' && typeof mytv.get === 'function') return String(mytv.get(url, GZ_HEADERS) || ''); } catch (e) {}
  try { if (GZ_IS_KU9 && typeof ku9.get === 'function') return String(ku9.get(url, GZ_HEADERS) || ''); } catch (e2) {}
  return '';
}

/* 取内容 + 最终地址。返回 {body, furl, code} */
function gzRequest(url) {
  var res = { body: '', furl: '', code: 0 };
  try {
    if (typeof mytv !== 'undefined' && typeof mytv.request === 'function') {
      var r = mytv.request(url, 'GET', GZ_HEADERS, '');
      if (r && typeof r === 'object') {
        res.body = String(r.body || '');
        res.furl = String(r.furl || '');
        res.code = parseInt(r.code, 10) || 0;
        if (res.body || res.furl) return res;
      } else if (typeof r === 'string' && r) { res.body = String(r); return res; }
    }
  } catch (e) {}
  try {
    if (GZ_IS_KU9 && typeof ku9.request === 'function') {
      var r2 = ku9.request(url, 'GET', GZ_HEADERS, '');
      if (r2 && typeof r2 === 'object') {
        res.body = String(r2.body || '');
        res.furl = String(r2.furl || '');
        res.code = parseInt(r2.code, 10) || 0;
        if (res.body || res.furl) return res;
      }
    }
  } catch (e2) {}
  res.body = gzGet(url);
  return res;
}

/* 本地播放器专用：单读 Location（不跟随） */
function gzLocation(url) {
  var fn = null;
  try { if (typeof mytv !== 'undefined' && typeof mytv.location === 'function') fn = mytv.location; } catch (e) {}
  if (!fn) { try { if (GZ_IS_KU9 && typeof ku9.location === 'function') fn = ku9.location; } catch (e2) {} }
  if (!fn) return '';
  try {
    var loc = String(fn(url, GZ_HEADERS) || '').replace(/^\s+|\s+$/g, '');
    if (/^https?:\/\//i.test(loc)) return loc;
  } catch (e3) {}
  return '';
}

function gzIsList(b) {
  b = String(b || '');
  return b.indexOf('#EXTM3U') >= 0 && b.indexOf('#EXTINF') >= 0;
}
function gzNoPush(b) {
  return /Not found push node|"code"\s*:\s*"?10\d\d/i.test(String(b || ''));
}

/* 解析出可直接播放的节点地址；返回 {url, via} 或 null */
function gzResolve(code, trace) {
  var orig = GZ_HOST + GZ_PATH + code + '_hi.m3u8';

  /* A. 首选：request() 一次拿 body + furl */
  var r = gzRequest(orig);
  if (trace) {
    trace.a = 'code=' + r.code + ',len=' + r.body.length + ',furl=' + (r.furl || '(none)');
    if (gzNoPush(r.body)) trace.aNoPush = true;
  }
  if (r.furl && /^https?:\/\//i.test(r.furl) && gzIsList(r.body)) {
    return { url: r.furl, via: 'furl' };
  }
  if (gzNoPush(r.body)) return { nopush: true, via: 'furl' };

  /* B. 本地播放器：单读 Location 再取 */
  var loc = gzLocation(orig);
  if (trace) trace.b = loc || '(none)';
  if (loc) {
    var raw = gzGet(loc);
    if (trace) trace.bLen = raw.length;
    if (gzIsList(raw)) return { url: loc, via: 'location' };
    if (gzNoPush(raw)) return { nopush: true, via: 'location' };
  }

  /* C. 只能拿到内容、拿不到节点地址：退回入口，让播放器自己跟 302 */
  var raw2 = gzGet(orig);
  if (trace) trace.cLen = raw2.length;
  if (gzIsList(raw2)) return { url: orig, via: 'origin-fallback' };
  if (gzNoPush(raw2)) return { nopush: true, via: 'origin-fallback' };

  return null;
}

function main(item) {
  var raw = '';
  if (typeof item === 'string') raw = item;
  else if (item && typeof item === 'object') {
    if (item.url) raw = String(item.url);
    else if (item.id !== undefined && item.id !== null) raw = 'id=' + item.id;
  }

  var id = gzQuery(raw, 'id');
  if (!id) id = String(raw || '').replace(/^\s+|\s+$/g, '').replace(/^id=/, '');
  if (!id) id = 'gzgg';
  if (!GZ_CH[id]) id = GZ_ALIAS[id] || GZ_ALIAS[String(id).toLowerCase()] || 'gzgg';

  var ch = GZ_CH[id];
  var isDebug = !!gzQuery(raw, 'debug');
  var trace = { id: id, code: ch.code, name: ch.name };

  var r = null;
  try { r = gzResolve(ch.code, trace); }
  catch (e) { trace.error = String(e && e.message ? e.message : e); }

  if (isDebug) return { debug: true, trace: trace, result: r };

  if (r && r.nopush) {
    return { error: '贵州' + ch.name.replace('贵州', '') + '：线路二没有推流节点（该频道在此线路不可用），请换其它源' };
  }
  if (!r || !r.url) {
    return { error: '贵州' + ch.name.replace('贵州', '') + '：302调度与节点均不可达，请确认设备能访问 IPv6（test-ipv6.com 自测）' };
  }

  var out = { url: r.url, userAgent: GZ_UA, headers: GZ_HEADERS };
  if (r.via === 'origin-fallback') out.warning = '未取到节点地址，回退入口（需播放器支持 302 + IPv6）';
  return out;
}
