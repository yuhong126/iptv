/**
 * 成都广播电视台（看度新闻网 cditv.cn）直播 —— 酷9 / mytv 原生 JS 版  v1.1
 * v1.1：加回蓉城先锋（592）。v1.0 误判停播是因为把官网路径 dangjiaohigh 拼成了 dangjiahigh（少了 o），
 *       2027-01-01 17:45 重测：换 key 成功 + 二级 m3u8 + 分片 200（679KB TS）全链路可播。
 *
 * 订阅行（gh 上传后把 raw 地址换成自己的仓库）：
 *   列表：  javascript://https://gh-proxy.com/https://raw.githubusercontent.com/<user>/<repo>/main/cdtv.js
 *   单台：  javascript://...cdtv.js?id=cdtv1        （也可用页面号 563/562/561/559/558/592）
 *   标清：  javascript://...cdtv.js?id=cdtv1&q=m    （默认高清 h，h 没有的台自动用 m）
 *   m3u 格式列表： ...cdtv.js?fmt=m3u
 *
 * 原理（2027-01-01 实测抓站，全链路 200 验证）：
 * 1) 官网频道页 https://www.cditv.cn/show/4845-563.html 内嵌 tvObj 配置，
 *    原始直播地址是网宿 CDN 的 m3u8（如 https://cdn1.cditv.cn/cdtv1high/CDTV1High.flv/playlist.m3u8）；
 *    注意：这些地址【直接访问一律 403】（换 UA / 带 Referer 都不行）。
 * 2) 官网播放器（show_tv.js）实际播放前先调换 key 接口：
 *      GET https://cstvweb.cdmp.candocloud.cn/live/getLiveUrl?url=<urlencode(原始地址)>
 *    请求头是一组固定常量（X-Key / X-Signature / X-Token / X-OS / X-Version / X-Client / X-ClientId），
 *    X-ClientId 为浏览器端随机生成的 UUID（随机值即可，实测不校验）。
 *    返回 {"result":1,"data":{"url":"原始地址?wsSecret=..&wsTime=.."}} 签名地址。
 * 3) 签名地址无需任何请求头直接 200（okhttp UA 与无头都实测 200），
 *    主 playlist 会 302 式指向 100ycdn 二级 playlist，播放器自动跟随。
 *    分片（.flv 的 HLS 流）实测 200。
 *
 * 说明：签名有效期未知（wsTime 为签发时刻），所以【每次播放都实时换一次 key】，
 *       只 1 个 GET（实测 <1s），不做缓存，保证永远拿到新鲜签名。
 */

var API_LIVE = 'https://cstvweb.cdmp.candocloud.cn/live/getLiveUrl';
var REFERER  = 'https://www.cditv.cn/';
var UA_API   = 'okhttp/3.11.0';

/* 官网 show_tv.js 里的固定常量（2027-01-01 抓取） */
var LIVE_HEADERS = [
    'User-Agent: ' + UA_API,
    'Referer: ' + REFERER,
    'X-Key: 2984VFRWCABVA1QDBFxeVQIADwZZAwUCXVcBBVJWbkJ7NH9XMBxqWCxVLVxTQTUTfg',
    'X-Signature: LbqcCM4s5BDjX1XBZlg0zvI6f0JajccT',
    'X-Token: 4fee6cd7674f6354d61d9fd738c4d642caf9eafc9fb69a052cf43357ea7eda421ce0d5f7cbe1e2a35c8036b22c5cf07901a7a6d6ce67ce17465459848c2ff519',
    'X-OS: MiniApp',
    'X-Version: 1.0.0',
    'X-Client: WAP'
];

/* ---------------- 频道表（实测抓取自官网各频道页 tvObj 配置，2027-01-01） ----------------
 * m = 标清（官网 liveUrl.m）  h = 高清（官网 liveUrl.h，官网默认先播这个）
 * 官网播放逻辑：高清存在就默认播高清，故这里同样 h 优先。 */
var CH = {
    cdtv1: {
        n: 'CDTV-1 新闻综合频道', page: '563',
        m: 'https://cdn1.cditv.cn/cdtv1/CDTV1.flv/playlist.m3u8',
        h: 'https://cdn1.cditv.cn/cdtv1high/CDTV1High.flv/playlist.m3u8'
    },
    cdtv2: {
        n: 'CDTV-2 经济资讯频道', page: '562',
        m: 'https://cdn1.cditv.cn/cdtv2/CDTV2.flv/playlist.m3u8',
        h: 'https://cdn1.cditv.cn/cdtv2high/CDTV2High.flv/playlist.m3u8'
    },
    cdtv3: {
        n: 'CDTV-3 都市生活频道', page: '561',
        m: 'https://cdn1.cditv.cn/cdtv3/CDTV3.flv/playlist.m3u8',
        h: 'https://cdn1.cditv.cn/cdtv3high/CDTV3High.flv/playlist.m3u8'
    },
    cdtv5: {
        n: 'CDTV-5 文旅体育频道', page: '559',
        m: 'https://cdn1.cditv.cn/cdtv5/CDTV5.flv/playlist.m3u8',
        h: 'https://cdn1.cditv.cn/cdtv5high/CDTV5High.flv/playlist.m3u8'
    },
    cdtv6: {
        n: 'CDTV-6 少儿频道', page: '558',
        m: 'https://cdn1.cditv.cn/cdtv6/CDTV6.flv/playlist.m3u8',
        h: 'https://cdn1.cditv.cn/cdtv6high/CDTV6High.flv/playlist.m3u8'
    },
    rcxf: {
        n: '蓉城先锋', page: '592',
        m: 'https://cdn1.cditv.cn/dangjiaohigh/dangjiaoHigh.flv/playlist.m3u8',
        h: ''
    }
};

/* 页面号别名：563 -> cdtv1 ... */
var pageAlias = {};
(function () {
    for (var k in CH) {
        if (CH.hasOwnProperty(k) && CH[k].page) pageAlias[CH[k].page] = k;
    }
})();

/* =========================================================
 * 工具
 * ========================================================= */

/* 从 url 里取参数（兼容 js:// 协议） */
function pick(url, name) {
    var m = new RegExp('[?&]' + name + '=([^&#]*)').exec(url || '');
    if (m) return decodeURIComponent(m[1]);
    try {
        var v = ku9.getQuery(url, name);
        if (v) return v;
    } catch (e) {}
    return '';
}

/* 随机 UUID（模拟官网 getUUID，实测接口不校验具体值） */
function makeUUID() {
    var s = '0123456789abcdef', out = '';
    for (var i = 0; i < 36; i++) {
        if (i === 8 || i === 13 || i === 18 || i === 23) out += '-';
        else if (i === 14) out += '4';
        else out += s.charAt(Math.floor(Math.random() * 16));
    }
    return out;
}

/* ---------- cache：typeof 防护（本脚本目前不依赖缓存，留作扩展） ---------- */
function cacheGet(key) {
    try {
        if (typeof ku9 !== 'undefined' && typeof ku9.getCache === 'function') {
            var v = ku9.getCache(key);
            return (v === undefined) ? null : v;
        }
    } catch (e) {}
    return null;
}

function cacheSet(key, val, ttl) {
    try {
        if (typeof ku9 !== 'undefined' && typeof ku9.setCache === 'function') {
            ku9.setCache(key, val, ttl);
            return true;
        }
    } catch (e) {}
    return false;
}

/* ---------- HTTP GET：优先 ku9.request（数组头三宿主兼容），退 ku9.get ---------- */
function httpGet(url, headers) {
    var res = null;
    try {
        if (typeof ku9 !== 'undefined' && ku9 && typeof ku9.request === 'function') {
            res = ku9.request(url, 'GET', headers, '', true);
        }
    } catch (e) { res = null; }
    if (res && res.body != null && res.body !== '') {
        return String(res.body);
    }
    try {
        if (typeof ku9 !== 'undefined' && ku9 && typeof ku9.get === 'function') {
            var r2 = ku9.get(url, headers);
            if (r2 != null && r2 !== '') return String(r2);
        }
    } catch (e2) {}
    try {
        if (typeof mytv !== 'undefined' && mytv && typeof mytv.request === 'function') {
            var rm = mytv.request(url, 'GET', headers, '', true);
            if (rm && rm.body) return String(rm.body);
        }
    } catch (e3) {}
    return '';
}

/* =========================================================
 * 核心：换签名 key（官网同款接口）
 * ========================================================= */
function resolveLive(origUrl) {
    var api = API_LIVE + '?url=' + encodeURIComponent(origUrl);
    var hdrs = LIVE_HEADERS.slice();
    hdrs.push('X-ClientId: ' + makeUUID());

    var body = httpGet(api, hdrs);
    if (!body) return '';

    /* 正常返回 {"state":false,"code":0,"message":null,"data":{"url":"..."},"result":1} */
    var d = null;
    try { d = JSON.parse(body); } catch (e) { d = null; }
    if (d && d.data && d.data.url && /^https?:/i.test(String(d.data.url))) {
        return String(d.data.url);
    }
    /* JSON 坏掉时正则兜底捞 url 字段 */
    var m = /"url"\s*:\s*"(https?:[^"]+)"/.exec(body);
    if (m) return m[1];
    return '';
}

/* =========================================================
 * 列表
 * ========================================================= */
function buildTxt(base) {
    var out = ['成都电视台,#genre#'];
    var keys = ['cdtv1', 'cdtv2', 'cdtv3', 'cdtv5', 'cdtv6', 'rcxf'];
    for (var i = 0; i < keys.length; i++) {
        var c = CH[keys[i]];
        out.push(c.n + ',' + base + '?id=' + keys[i]);
    }
    return out.join('\n');
}

function buildM3u(base) {
    var out = ['#EXTM3U'];
    var keys = ['cdtv1', 'cdtv2', 'cdtv3', 'cdtv5', 'cdtv6', 'rcxf'];
    for (var i = 0; i < keys.length; i++) {
        var c = CH[keys[i]];
        out.push('#EXTINF:-1 group-title="成都电视台",' + c.n);
        out.push(base + '?id=' + keys[i]);
    }
    return out.join('\n');
}

/* =========================================================
 * 入口
 * ========================================================= */
function main(item) {
    item = item || {};
    var url = item.url || '';
    var base = url.split('?')[0];
    if (!base) base = 'js://cdtv.js';

    var id = (item.id === undefined || item.id === null) ? '' : String(item.id);
    if (!id) id = pick(url, 'id');
    id = id.trim().toLowerCase();

    var fmt = pick(url, 'fmt');
    var q = pick(url, 'q');   /* h=高清(默认) m=标清 */

    /* ---------- 列表 ---------- */
    if (!id || id === 'list' || id === '0') {
        return fmt === 'm3u' ? buildM3u(base) : buildTxt(base);
    }

    /* ---------- 解析频道 ---------- */
    var key = pageAlias[id] || id;
    var ch = CH[key];
    if (!ch) {
        return { url: '', msg: '频道不存在：' + id + '（可用：cdtv1/2/3/5/6/rcxf 或页面号）' };
    }

    /* 官网默认播高清（liveUrl.h），q=m 或 h 为空时用标清 */
    var orig = (q !== 'm' && ch.h) ? ch.h : ch.m;

    var playUrl = resolveLive(orig);
    if (!playUrl) {
        /* 不换源不猜地址：换 key 失败就如实报错 */
        return { url: '', msg: 'cditv 换 key 失败（getLiveUrl 无返回或被改版），请稍后重试' };
    }

    /* 签名地址实测无需任何请求头即可 200 */
    return { url: playUrl };
}
