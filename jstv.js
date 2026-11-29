/*
 * jstv.js —— 江苏卫视直播播放脚本（酷9 JS 版，由 jstv.php 转换）
 *
 * 用法（酷9 频道地址栏）：js://jstv.js?id=2
 *   文件放在设备 酷9/js/ 根目录（播放脚本，非列表脚本，不放 channel/ 子目录）。
 *   id 取 1-10，对应频道见下方 channel_map。
 *
 * 与 PHP 版的差异（按酷9 脚本说明适配）：
 *   1) 酷9 JS 引擎是 main(item) 函数式调用，没有常驻 HTTP 服务，无法像 PHP 那样
 *      把分片改写回自身 jstv.php?proxy_url=... 做自代理。故改为：签名 → 拉清单 →
 *      （多码率则选最高码率变体）→ 直接返回签名后的播放地址 {url, headers}，
 *      由播放器自行按相对路径取分片。
 *   2) 官方防盗链只校验 .m3u8（分片带不带 txSecret 均可取，PHP 版已 curl 矩阵验证），
 *      所以分片无需签名、无需代理，直连 CDN 即可。
 *   3) 签名有效期由 PHP 的 300 秒延长为 SIGN_EXPIRE（24 小时）：PHP 靠代理每次重签，
 *      酷9 直连模式下播放器会复用同一 URL 刷新直播清单，需保证整个观看会话内有效。
 *   4) PHP 的 token 鉴权是 Web 入口防护，酷9 本地脚本仅由 App 调用，无公网入口，已移除。
 *   5) 网络请求 / MD5 / Base64 / URL 解析全部改用酷9 内置函数：
 *      ku9.request / ku9.md5 / ku9.decodeBase64 / ku9.uri / ku9.getQuery。
 *
 * 密钥轮换：去 live.jstv.com 首页 JS 搜 txSecret 旁的字符串字面量，更新 tencent_key_obf 一处即可。
 */

// 频道映射（与 PHP 版一致）
var channel_map = {
    '1':  { name: '江苏卫视4K超高清', en: 'jsws4k', path: '/4klive/' },
    '2':  { name: '江苏卫视',       en: 'jsws',   path: '/applive/' },
    '3':  { name: '江苏城市',       en: 'jscs',   path: '/applive/' },
    '4':  { name: '江苏综艺',       en: 'jszy',   path: '/applive/' },
    '5':  { name: '江苏影视',       en: 'jsys',   path: '/applive/' },
    '6':  { name: '江苏新闻',       en: 'jsxw',   path: '/applive/' },
    '7':  { name: '江苏教育',       en: 'jsjy',   path: '/applive/' },
    '8':  { name: '体育休闲',       en: 'jsxx',   path: '/applive/' },
    '9':  { name: '优漫卡通',       en: 'ymkt',   path: '/applive/' },
    '10': { name: '江苏国际',       en: 'jsgj',   path: '/applive/' }
};

// 腾讯云防盗链密钥（混淆串：slice(6,-3) 后 base64 解码 → 7cSrbhisZe2tF3N3ZGPN）
var tencent_key_obf = 'L3DC4PN2NTcmJoaXNaZTJ0RjNOM1pHUE4=NKW';
var tencent_key = ku9.decodeBase64(tencent_key_obf.substring(6, tencent_key_obf.length - 3));

var play_domain = 'https://litchi-play-encrypted-site.jstv.com';
var play_host   = 'litchi-play-encrypted-site.jstv.com';
var SIGN_EXPIRE = 86400; // 签名有效期（秒），见文件头说明③

var DEFAULT_HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Referer': 'https://live.jstv.com/'
};

// 腾讯云防盗链签名：txSecret = md5(key + 流ID + txTime)，txTime 为过期时间(16进制)
function signTencentUrl(baseUrl, key, expireSeconds) {
    if (expireSeconds === undefined) expireSeconds = SIGN_EXPIRE;
    var expire = Math.floor(Date.now() / 1000) + expireSeconds;
    var txTime = expire.toString(16);
    var uri = ku9.uri(baseUrl);
    var fullPath = uri.FullPath || '/';                 // 含名称与后缀的完整路径
    var filename = fullPath.substring(fullPath.lastIndexOf('/') + 1);
    var dot = filename.lastIndexOf('.');
    var streamId = dot >= 0 ? filename.substring(0, dot) : filename;
    var txSecret = ku9.md5(key + streamId + txTime);
    var sep = uri.Query ? '&' : '?';                    // 已有查询串用 &，否则用 ?
    return baseUrl + sep + 'txSecret=' + txSecret + '&txTime=' + txTime;
}

// 相对地址 → 绝对地址（与 PHP resolveUrl 等价，含 /./ 与 /../ 折叠）
function resolveUrl(base, relative) {
    if (/^https?:\/\//.test(relative)) return relative;
    var bp = ku9.uri(base);
    var basePath = bp.FullPath || '/';
    var baseDir = basePath.replace(/\/[^/]*$/, '/');
    if (relative.indexOf('/') === 0) {
        return bp.Scheme + '://' + bp.Host + relative;
    }
    var path = baseDir + relative;
    path = path.replace(/\/(\.\/)+/g, '/');             // 折叠 /./ 段，避免双斜杠
    while (path.indexOf('/../') !== -1) {
        path = path.replace(/\/[^/]+\/\.\.\//, '/');    // 逐个折叠 /../
    }
    return bp.Scheme + '://' + bp.Host + path;
}

// 网络请求（GET，跟随重定向），返回 {code, body, headers, furl}
function fetchUrl(url, headers) {
    var merged = {};
    for (var k in DEFAULT_HEADERS) { merged[k] = DEFAULT_HEADERS[k]; }
    if (headers) { for (var k2 in headers) { merged[k2] = headers[k2]; } }
    var res = ku9.request(url, 'GET', merged, '', true);
    res = res || {};
    return { code: res.code, body: res.body, headers: res.headers || {}, furl: res.furl };
}

// 校验响应体确为 m3u8：是则返回去 BOM/前导空白后的正文，否则 null（容忍挑战页/错误 JSON）
function m3u8Body(body) {
    if (typeof body !== 'string' || body === '') return null;
    var t = body.replace(/^[\uFEFF\s]+/, '');
    return t.substring(0, 7).toUpperCase() === '#EXTM3U' ? t : null;
}

// 主函数：item 携带 url / id 及查询参数
function main(item) {
    item = item || {};
    var url = item.url || '';
    var id = item.id || ku9.getQuery(url, 'id') || '';

    var ch = channel_map[id];
    if (!ch) {
        console.log('jstv: 频道不存在，可用 id 1-10，收到 id=' + id);
        return { url: '' };
    }

    var streamPath = ch.path || '/applive/';
    var channelUrl = signTencentUrl(play_domain + streamPath + ch.en + 'pro.m3u8', tencent_key, SIGN_EXPIRE);

    var res = fetchUrl(channelUrl);
    var m3u8 = m3u8Body(res.body);
    if (m3u8 === null) {
        console.log('jstv: 上游返回非 m3u8 或不可达，code=' + res.code);
        return { url: '' };
    }

    // 多清晰度 master：挑最高码率变体再取一层；单层媒体清单直接用（当前各频道均单层）
    var playlistUrl = channelUrl;
    if (/#EXT-X-STREAM-INF/i.test(m3u8)) {
        var bestUrl = '', bestBw = 0, curBw = 0;
        var lines = m3u8.split('\n');
        for (var i = 0; i < lines.length; i++) {
            var line = lines[i].trim();
            var m = /BANDWIDTH=(\d+)/.exec(line);
            if (m) {
                curBw = parseInt(m[1], 10);
            } else if (line !== '' && line.indexOf('#') !== 0) {
                if (curBw >= bestBw) {
                    bestBw = curBw;
                    bestUrl = resolveUrl(channelUrl, line);
                }
                curBw = 0;
            }
        }
        if (bestUrl) {
            playlistUrl = signTencentUrl(bestUrl, tencent_key, SIGN_EXPIRE);
            res = fetchUrl(playlistUrl);
            m3u8 = m3u8Body(res.body);
            if (m3u8 === null) {
                console.log('jstv: 变体清单返回非 m3u8，code=' + res.code);
                return { url: '' };
            }
        }
    }

    // 直接返回签名后的媒体清单地址：播放器按相对路径取分片（分片免签），
    // 直播刷新复用本 URL（24h 内有效）。headers 随播放请求一并发送。
    return {
        url: playlistUrl,
        headers: DEFAULT_HEADERS
    };
}
