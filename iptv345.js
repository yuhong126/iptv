/**
 * iptv345.com —— mytv 3.0 原生 JS 版  v1.1（修复节点 SSL 握手超时）
 * 2026-12-30 实测生成，仅收录 FLV 实测出流的 64 个频道。
 * v1.1: 302 会随机落到 t1/t2 等超时节点，实测 t1/t2 三轮 0/3 握手超时；
 *       同签名可跨节点复用，故强制改写 host 到实测 3/3 稳定的节点池。
 *
 * 订阅行:  js://iptv345.js?tid=ws&id=1
 * 列表示例: js://iptv345.js            （不带 tid/id 出全部有效频道列表）
 *          js://iptv345.js?fmt=m3u
 *
 * 解析链（与 iptv345.py 1:1）：
 *   播放页 ?act=play&tid=&id=  ->  <option value="混淆串">
 *   反转 -> base64 -> 逐字异或(key+后缀) -> base64
 *   替换 token=旧值 -> 新值，删掉 key
 *   -> https://p.iptv200.com/play.php?token=..&p=N&type=.flv
 *   -> 302 到 https://t*.iptv200.com:8443/live/<id>.flv?sign=<时间戳>-<md5>
 * 签名有效期仅约 1 分钟，故每次播放必须实时解析、不可缓存。
 * 注意：线路7/8 的 m3u8 播放列表虽 200，但 .js 分片 404，脚本只取 FLV 线路。
 */

var HOST    = 'https://iptv345.com';
var REFERER = 'https://iptv345.com/';
var UA      = 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36';

/* 实测 FLV 出流频道：[tid, id, 台名, 分类] */
var CHANNELS = [
    ['ws', '1', '湖南卫视', '卫视'],
    ['ty', '3', '广东体育', '体育'],
    ['tv', '43', 'HOY TV', '综合'],
    ['tv', '41', 'HOY国际财经台', '综合'],
    ['tv', '42', 'HOY资讯台', '综合'],
    ['tv', '36', 'NOW新闻台', '综合'],
    ['tv', '37', 'NOW财经台', '综合'],
    ['tv', '26', 'TVB Plus', '综合'],
    ['tv', '65', 'TVBS HD', '综合'],
    ['tv', '25', 'TVB无线新闻台', '综合'],
    ['tv', '27', 'TVB明珠台', '综合'],
    ['tv', '24', 'TVB翡翠台', '综合'],
    ['tv', '38', 'ViuTV', '综合'],
    ['tv', '39', 'ViuTV6', '综合'],
    ['tv', '54', '三立新闻台', '综合'],
    ['tv', '50', '东森新闻台', '综合'],
    ['tv', '51', '东森财经新闻台', '综合'],
    ['tv', '49', '中天新闻台', '综合'],
    ['tv', '52', '中视新闻台', '综合'],
    ['tv', '20', '凤凰卫视中文台', '综合'],
    ['tv', '21', '凤凰卫视资讯台', '综合'],
    ['tv', '28', '华丽翡翠台', '综合'],
    ['tv', '57', '华视新闻台', '综合'],
    ['tv', '53', '台视新闻台', '综合'],
    ['tv', '59', '寰宇新闻台', '综合'],
    ['tv', '60', '寰宇新闻台湾台', '综合'],
    ['tv', '11', '广东体育', '综合'],
    ['tv', '9', '广东珠江频道', '综合'],
    ['tv', '56', '民视新闻台', '综合'],
    ['tv', '45', '港台电视31', '综合'],
    ['tv', '46', '港台电视32', '综合'],
    ['tv', '17', '湖南卫视', '综合'],
    ['tv', '58', '镜电视新闻台', '综合'],
    ['tv', '30', '香港有线18台', '综合'],
    ['tv', '31', '香港有线18台(备)', '综合'],
    ['tv', '29', '香港有线新闻台', '综合'],
    ['gt', '24', 'HOY TV', '港澳台'],
    ['gt', '23', 'HOY资讯台', '港澳台'],
    ['gt', '17', 'NOW新闻台', '港澳台'],
    ['gt', '18', 'NOW财经台', '港澳台'],
    ['gt', '8', 'TVB Plus', '港澳台'],
    ['gt', '56', 'TVBS HD', '港澳台'],
    ['gt', '6', 'TVB无线新闻台', '港澳台'],
    ['gt', '9', 'TVB明珠台', '港澳台'],
    ['gt', '5', 'TVB翡翠台', '港澳台'],
    ['gt', '19', 'ViuTV', '港澳台'],
    ['gt', '20', 'ViuTV6', '港澳台'],
    ['gt', '48', '三立新闻台', '港澳台'],
    ['gt', '44', '东森新闻台', '港澳台'],
    ['gt', '43', '中天新闻台', '港澳台'],
    ['gt', '46', '中视新闻台', '港澳台'],
    ['gt', '1', '凤凰卫视中文台', '港澳台'],
    ['gt', '2', '凤凰卫视资讯台', '港澳台'],
    ['gt', '51', '华视新闻台', '港澳台'],
    ['gt', '47', '台视新闻台', '港澳台'],
    ['gt', '53', '寰宇新闻台', '港澳台'],
    ['gt', '54', '寰宇新闻台湾台', '港澳台'],
    ['gt', '50', '民视新闻台', '港澳台'],
    ['gt', '26', '港台电视31', '港澳台'],
    ['gt', '27', '港台电视32', '港澳台'],
    ['gt', '52', '镜电视新闻台', '港澳台'],
    ['gt', '12', '香港有线18台', '港澳台'],
    ['gt', '13', '香港有线18台(备)', '港澳台'],
    ['gt', '11', '香港有线新闻台', '港澳台'],
];

/* ---------------- 通用小工具 ---------------- */
function pickParam(url, name) {
    var m = new RegExp('[?&]' + name + '=([^&#]*)').exec(url || '');
    if (m) return decodeURIComponent(m[1]);
    try { if (typeof ku9 !== 'undefined' && ku9 && ku9.getQuery) {
        var v = ku9.getQuery(url, name); if (v) return v;
    } } catch (e) {}
    return '';
}

function headersToArray(headers) {
    if (!headers) return [];
    if (Object.prototype.toString.call(headers) === '[object Array]') {
        var out = [];
        for (var i = 0; i < headers.length; i++) if (headers[i]) out.push(String(headers[i]));
        return out;
    }
    var arr = [];
    for (var k in headers) if (Object.prototype.hasOwnProperty.call(headers, k))
        arr.push(k + ': ' + headers[k]);
    return arr;
}

function pickLoc(hs) {
    if (!hs) return '';
    if (typeof hs === 'string') {
        var m = /(?:^|[\r\n])location:\s*(\S+)/i.exec(hs);
        return m ? m[1] : '';
    }
    return hs['Location'] || hs['location'] || hs['LOCATION'] || '';
}

function httpGet(url, headers) {
    var hArr = headersToArray(headers);
    var r = null;
    if (typeof ku9 !== 'undefined' && ku9 && typeof ku9.request === 'function') {
        try { r = ku9.request(url, 'GET', hArr, '', true); } catch (e) {}
        if (r && r.body) return String(r.body);
        if (typeof r === 'string') return r;
    }
    if (typeof mytv !== 'undefined' && mytv && typeof mytv.request === 'function') {
        try { r = mytv.request(url, 'GET', hArr, '', true); } catch (e2) {}
        if (r && r.body) return String(r.body);
        if (typeof r === 'string') return r;
    }
    return '';
}

function redirectOnce(url, headers) {
    var hArr = headersToArray(headers);
    try {
        if (typeof ku9 !== 'undefined' && ku9 && typeof ku9.location === 'function') {
            var l = ku9.location(url, headers || {});
            if (l && /^https?:\/\//i.test(String(l))) return String(l);
        }
    } catch (e) {}
    if (typeof ku9 !== 'undefined' && ku9 && typeof ku9.request === 'function') {
        try {
            var r = ku9.request(url, 'GET', hArr, '', false);
            if (r) {
                var loc = pickLoc(r.headers);
                if (loc && /^https?:\/\//i.test(loc)) return loc;
                var u = r.furl || r.url || '';
                if (u && /^https?:\/\//i.test(u) && u !== url) return u;
            }
        } catch (e2) {}
    }
    if (typeof mytv !== 'undefined' && mytv && typeof mytv.request === 'function') {
        try {
            var rm = mytv.request(url, 'GET', hArr, '', false);
            if (rm) {
                var lm = pickLoc(rm.headers);
                if (lm && /^https?:\/\//i.test(lm)) return lm;
                var um = rm.furl || rm.url || '';
                if (um && /^https?:\/\//i.test(um) && um !== url) return um;
            }
        } catch (e3) {}
    }
    return '';
}

/* ---------------- 页面混淆串解码（纯 JS，无 atob 依赖） ---------------- */
var B64CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function b64decode(s) {
    var c = String(s).replace(/[^A-Za-z0-9+/=]/g, ''), out = [], i = 0;
    while (i < c.length) {
        var a = B64CHARS.indexOf(c.charAt(i++));
        var b = B64CHARS.indexOf(c.charAt(i++));
        var d = c.charAt(i++), e = c.charAt(i++);
        var n = (a << 18) | (b << 12) |
                ((d === '=' ? 0 : B64CHARS.indexOf(d)) << 6) |
                (e === '=' ? 0 : B64CHARS.indexOf(e));
        out.push(String.fromCharCode((n >> 16) & 255));
        if (d !== '=') out.push(String.fromCharCode((n >> 8) & 255));
        if (e !== '=') out.push(String.fromCharCode(n & 255));
    }
    return out.join('');
}

function evalConcat(expr) {
    var re = /"([^"]*)"(\.split\(""\)\.reverse\(\)\.join\(""\))?/g, m, out = '';
    while ((m = re.exec(expr || '')) !== null)
        out += m[2] ? m[1].split('').reverse().join('') : m[1];
    return out;
}

function decodeOptions(html) {
    var m = /var\s+(\w+)\s*=\s*"";\s*var\s+\w+\s*=\s*([^;]+);\s*var\s+(\w+)\s*=\s*"";\s*var\s+\w+\s*=\s*([^;]+);\s*\1\s*=\s*\w+;\s*\w+\s*=\s*"([0-9a-f]+)";\s*\3\s*=\s*\w+;/.exec(html || '');
    if (!m) return [];
    var key = evalConcat(m[2]);
    var tokenNew = evalConcat(m[4]);
    var tokenOld = m[5];
    var sm = /key\s*=\s*key\s*\+\s*"([^"]+)"/.exec(html);
    var xorKey = key + (sm ? sm[1] : '');

    function decode(enc) {
        var raw = b64decode(enc.split('').reverse().join(''));
        var code = '';
        for (var i = 0; i < raw.length; i++)
            code += String.fromCharCode(raw.charCodeAt(i) ^ xorKey.charCodeAt(i % xorKey.length));
        var url = b64decode(code);
        url = url.split('token=' + tokenOld).join('token=' + tokenNew);
        url = url.split(key).join('');
        return url;
    }

    var reOpt = /<option[^>]*value="([^"]+)"[^>]*>([^<]*)/g, om, out = [];
    while ((om = reOpt.exec(html)) !== null) {
        try {
            var u = decode(om[1]);
            if (/^https?:\/\//i.test(u)) out.push({ label: om[2].replace(/^\s+|\s+$/g, ''), url: u });
        } catch (e) {}
    }
    /* FLV 线路优先（线路1-6），m3u8 放后 */
    out.sort(function (x, y) {
        var fx = x.url.indexOf('type=.flv') >= 0 ? 0 : 1;
        var fy = y.url.indexOf('type=.flv') >= 0 ? 0 : 1;
        return fx - fy;
    });
    return out;
}

/* ---------------- 列表输出 ---------------- */
function buildTxt(base) {
    var out = [];
    for (var i = 0; i < CHANNELS.length; i++) {
        var c = CHANNELS[i];
        out.push(c[2] + ',' + base + '?tid=' + c[0] + '&id=' + c[1]);
    }
    return out.join('\n');
}

function buildM3u(base) {
    var out = ['#EXTM3U'];
    for (var i = 0; i < CHANNELS.length; i++) {
        var c = CHANNELS[i];
        out.push('#EXTINF:-1 group-title="' + c[3] + '",' + c[2]);
        out.push(base + '?tid=' + c[0] + '&id=' + c[1]);
    }
    return out.join('\n');
}

/* ---------------- 入口 ---------------- */
function main(item) {
    item = item || {};
    var url = item.url || '';
    var base = url.split('?')[0];
    if (!base) base = 'js://iptv345.js';

    var tid = pickParam(url, 'tid');
    var cid = pickParam(url, 'id');
    var fmt = pickParam(url, 'fmt');

    if (!tid || !cid || cid === 'list' || cid === '0')
        return fmt === 'm3u' ? buildM3u(base) : buildTxt(base);

    var pageUrl = HOST + '/?act=play&tid=' + encodeURIComponent(tid) + '&id=' + encodeURIComponent(cid);
    var html = httpGet(pageUrl, { 'User-Agent': UA, 'Referer': REFERER });
    if (!html || html.indexOf('<option') < 0)
        return { url: '', msg: 'iptv345 播放页获取失败或已改版' };

    var opts = decodeOptions(html);
    if (!opts.length) return { url: '', msg: 'iptv345 线路解码失败' };

    var cands = [];
    for (var i = 0; i < opts.length; i++) {
        if (opts[i].url.indexOf('type=.flv') < 0) continue;
        var finalUrl = redirectOnce(opts[i].url, { 'User-Agent': UA, 'Referer': REFERER });
        if (finalUrl && /\.flv(\?|$)/i.test(finalUrl)) cands.push(finalUrl);
    }
    if (!cands.length) return { url: '', msg: 'iptv345 FLV 签名失败（线路可能全失效）' };

    /* 取最新签名（sign 前缀为签发时间戳），与 host 无关，可安全换节点 */
    var best = cands[0], bestTs = -1;
    for (var j = 0; j < cands.length; j++) {
        var sm = /[?&]sign=(\d+)-/.exec(cands[j]);
        var ts = sm ? parseInt(sm[1], 10) : 0;
        if (ts > bestTs) { bestTs = ts; best = cands[j]; }
    }
    var good = forceGoodNode(best);
    return { url: good, headers: { 'User-Agent': UA, 'Referer': REFERER } };
}

/* 实测节点池（2026-12-30 三轮 TLS 握手 + FLV 出流）：
 * t1/t2 稳定握手超时(0/3)，302 落到它们必然失败；
 * t3/t6/t10/t11/t14 三轮 3/3 稳定出 FLV；t30/t39/t41/t45 偶尔 0 字节；
 * 同 sign 可跨节点复用，因此强制把 host 改为稳定池，按分钟轮转分散负载。 */
var GOOD_NODES = ['t3', 't6', 't10', 't11', 't14', 't30', 't39', 't41', 't45'];

function forceGoodNode(url) {
    var m = /^(https?:\/\/)([^/]+)(\/.*)$/.exec(url || '');
    if (!m) return url;
    var host = m[2];
    if (/^t\d+\.iptv200\.com:8443$/i.test(host) && host.indexOf('t1.') !== 0 && host.indexOf('t2.') !== 0)
        return url;  /* 原本已是稳定节点，不改动 */
    var slot = Math.floor(Date.now() / 60000) % 5;  /* 只用前 5 个 3/3 稳定节点 */
    return m[1] + GOOD_NODES[slot] + '.iptv200.com:8443' + m[3];
}
