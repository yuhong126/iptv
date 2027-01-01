/**
 * 中国视听（chinaaudiovisual）频道解析 —— 酷9 原生 JS 版  v1.10
 *
 * v1.10（2027-01-01 点击等待优化，链路逻辑与 v1.9 一致）：
 * 1) 最终播放地址缓存 URL_TTL=20 分钟：实测最终 m3u8 的 auth_key 有效期=签发+30 分钟，
 *    缓存 20 分钟留 10 分钟余量。重复点击同一频道 0 请求秒开；
 *    缓存的是带请求头的完整结果，&fresh=1 可跳过缓存强制刷新。
 * 2) 单台解析改走 APP 同款 mediaasset/load（实测 2027-01-01：
 *    id=10095/10330 均 success 且直接返回 geHuaLive 地址），
 *    1 个小请求代替拉 2 个大分类列表；mediaasset 失败自动回退老列表路径。
 * 3) tryGehua 重试等待 800ms -> 300ms（解锁已由 ensureUnlocked 负责，纯重试无需久等）。
 *
 * v1.9（2027-01-01 实测定位「开 APP 才能播」的真正原因并修复）：
 * 6) 403 的真相：不是 WAF 30 分钟窗口，而是【出口 IP 白名单】。
 *    名单外的 IP：geHuaLive 返回 403；column/mediaasset 等 API 返回「参数错误」。
 *    写名单的动作：APP 启动时调用的 version/getNewsVersion（带 App 同款 sign + token）。
 *    实测在「干净 403 身份」上只发这一条(getNewsVersion, token 用 FB0/FB1 均可)→ 立刻 302，
 *    而 getUnReadNum 等其它接口即使 success 也不会解锁。
 *    所以 v1.9 在取频道地址之前先调一次 ensureUnlocked()（= 发 getNewsVersion），
 *    等价于「先开一次 APP」的效果，mytv 自己就能解锁，不必再先开 APP。
 *    签名格式（App 同款，与旧 makeSign 不同）：
 *      {"time":"<毫秒字符串>","params":"<按 key 字典序排序、= → \\u003d 且 & → \\u0026 的 body>","url":"<url>"}
 *    main() 里若 resolveUrl 仍失败，会强制解锁一次再重试。
 *
 * v1.2（2026-12-28）：补全 卫视频道(36) / 央视频道(7) / 教育频道(2)，与原有 4K(14)+地方(150) 共 209 路官方 ID
 * 列表订阅：  js://zgst.js            （不带 id 也出列表）
 *            js://zgst.js?id=list
 *            js://zgst.js?fmt=m3u     （输出 m3u8 格式）
 * 单个频道：  js://zgst.js?id=91417
 *            js://zgst.js?id=btv4k    （别名）
 *
 * 【本次修复的三处问题（均已实测确认）】
 * 1) 列表不加载：列表改为内置静态表（零联网），且 id 为空也按列表处理；
 *    以前 id 为空/取不到时直接 return null，酷9 收到空结果就"不加载列表"。
 * 2) 换台失败主因：上游给的是【带 txTime 的时效地址】，4K 台约 20 分钟就过期（过期后 403）。
 *    旧脚本把频道列表缓存了 10 分钟、token 缓存 24 小时，且缓存不可靠，
 *    换台时拿到的是过期地址 → 黑屏。现在【每次播放都实时拉一次列表】，只用新鲜的 url。
 * 3) 游客接口 getVisitor 有 IP 频控：实测同一 IP 连续调用几次后固定返回 {"data":"错误"}。
 *    旧脚本一旦 token 失效就重新 getVisitor，几次换台后直接被限流 → 全部失败。
 *    现在改为 token 长缓存 + 用 column 接口验活，尽量不碰 getVisitor。
 *
 * v1.8（2026-12-30 模拟器 APP 播放态实测）：
 * 4) 去掉 v1.7 的 GEHUA_FALLBACK 换源兜底（用户明确要求不替换源）；
 *    geHuaLive 签发失败只重试 1 次（间隔 800ms）后返回真实错误。
 * 5) 实测确认（2026-12-30 19:26-19:50，模拟器 APP 播放态）：
 *    geHuaLive(302) -> yun.gehua(302) -> vsd.gehua m3u8(200) -> ts(200) 全链路通；
 *    vsd CDN 对浏览器 UA（Mozilla/Chrome）返回 403，okhttp UA 200；
 *    播放头维持 v1.6 验证过的 UA=okhttp/3.11.0 + Referer=api（实测 200）。
 *
 * 说明：酷9 原生 JS 无代理/转发能力，这里只返回上游真实 m3u8 地址 + 播放器请求头，
 *      由酷9 播放器直接拉流。
 */

var KEY         = '01234567890123450123456789012345';
var API_VISITOR = 'https://api.chinaaudiovisual.cn/web/user/getVisitor';
var API_COLUMN  = 'https://api.chinaaudiovisual.cn/column/getColumnList';
var API_NEWSVER = 'https://api.chinaaudiovisual.cn/version/getNewsVersion';
var API_MEDIA   = 'https://api.chinaaudiovisual.cn/mediaasset/load';
var REFERER     = 'https://api.chinaaudiovisual.cn/';
var UA_PLAY     = 'aliplayer';
var UA_API      = 'okhttp/3.11.0';

var TOKEN_TTL   = 6 * 60 * 60 * 1000;   /* token 缓存 6 小时：getVisitor 有 IP 频控，尽量少碰 */
var URL_TTL     = 20 * 60 * 1000;       /* 最终播放地址缓存 20 分钟（实测 auth_key 有效期=签发+30 分钟） */

/* 内置备用游客 token：getVisitor 被 IP 频控（返回 {"data":"错误"}）且本地缓存为空时兜底。
   游客 token 长期有效（实测 13 天仍可用），成功解析后会自动写入缓存。 */
var FALLBACK_TOKENS = [
    'XLqyQCXJU5Ul9Dnd+q6TDI8A31O/lcBGBg6pfqIIpM0=',
    '+QjgPPc9VyLlysZVmMjUElYl7nXEiExGECVRcJigGjE='
];

/* ---------------- 频道别名 ---------------- */
var channelAlias = {
    'btv4k': 91417, 'sh4k': 96050, 'js4k': 95925, 'zj4k': 96039,
    'sd4k': 95975, 'hn4k': 96038, 'gd4k': 93733, 'sc4k': 95965,
    'sz4k': 93735, 'tj4k': 109541, 'ln4k': 109427, 'jx4k': 109496,
    'cq4k': 109376, 'gz4k': 109444
};

/* ---------------- 内置频道表（实测抓取，2026-12-23） ---------------- */
var CH_4K = {
    91417: '北京卫视4K超高清',
    93733: '广东卫视4K超高清',
    93735: '深圳卫视4K超高清',
    95925: '江苏卫视4K超高清',
    95965: '四川卫视4K超高清',
    95975: '山东卫视4K超高清',
    96038: '湖南卫视4K超高清',
    96039: '浙江卫视4K超高清',
    96050: '东方卫视4K超高清',
    109376: '重庆卫视4K超高清',
    109427: '辽宁卫视4K超高清',
    109444: '贵州卫视4K超高清',
    109496: '江西卫视4K超高清',
    109541: '天津卫视4K超高清'
};

var CH_LOCAL = {
    84927: '萍乡市广播电视台',
    84930: '鹰潭市广播电视台',
    84932: '抚州市广播电视台',
    85108: '黑龙江文体频道',
    85109: '黑龙江影视频道',
    85110: '黑龙江新闻法治频道',
    85111: '安徽公共频道',
    85112: '黑龙江都市频道',
    85113: '安徽国际频道',
    85114: '黑龙江农业・科教频道',
    85115: '安徽经济生活频道',
    85116: '安徽农业科教频道',
    85118: '安徽影视频道',
    85119: '安徽综艺体育频道',
    85121: '齐齐哈尔新闻综合频道',
    85125: '宣城综合',
    85128: '蚌埠新闻',
    85134: '淮北新闻综合',
    85136: '鹤岗新闻综合频道',
    85138: '七台河新闻综合频道',
    85140: '黑河新闻综合频道',
    85143: '宿州新闻综合',
    85144: '黄山新闻综合',
    85145: '吉安市广播电视台',
    85148: '芜湖新闻综合',
    85149: '大兴安岭新闻综合频道',
    85151: '亳州综合频道',
    85229: '九江市广播电视台',
    85321: '南昌市广播电视台',
    85322: '景德镇市广播电视台',
    85323: '新余市广播电视台',
    85324: '宜春市广播电视台',
    85325: '上饶市广播电视台',
    85489: '江西都市频道',
    85490: '江西经济·生活频道',
    85492: '江西公共·农业频道',
    85493: '江西少儿频道',
    85494: '江西新闻频道',
    88288: '内蒙古蒙古语卫视',
    88289: '内蒙古广播电视台新闻综合频道',
    88290: '内蒙古广播电视台少儿频道',
    88291: '内蒙古广播电视台蒙古语文化频道',
    88292: '内蒙古广播电视台文体娱乐频道',
    88293: '内蒙古广播电视台农牧频道',
    88294: '内蒙古广播电视台经济生活频道',
    88295: '呼和浩特台新闻综合',
    88296: '包头台新闻综合',
    88297: '呼伦贝尔台新闻综合',
    88298: '兴安盟台新闻综合',
    88299: '通辽台新闻综合',
    88300: '赤峰台新闻综合',
    88301: '锡林郭勒盟台新闻综合',
    88302: '乌兰察布台新闻综合',
    88303: '鄂尔多斯台新闻综合',
    88304: '巴彦淖尔台新闻综合',
    88305: '乌海台新闻综合',
    88306: '阿拉善盟台新闻综合',
    88691: '江苏城市频道',
    88692: '江苏综艺频道',
    88693: '江苏影视频道',
    88694: '江苏新闻频道',
    88696: '江苏体育休闲频道',
    88697: '江苏优漫卡通频道',
    88737: '常州新闻综合频道',
    88886: '潮州新闻综合',
    88887: '东莞新闻综合',
    88889: '广州综合',
    88890: '河源综合',
    88891: '惠州新闻综合',
    88892: '江门综合',
    88894: '茂名综合',
    88895: '梅州综合',
    88898: '汕尾新闻综合',
    88899: '韶关新闻综合',
    88901: '阳江综合',
    88903: '湛江新闻综合',
    88905: '中山综合',
    88906: '珠海新闻综合',
    92106: '吉林都市频道',
    92107: '吉林生活频道',
    92108: '吉林影视频道',
    92109: '吉林乡村频道',
    92110: '吉林综艺文化频道',
    92111: '长春综合频道',
    92112: '吉林新闻综合频道',
    92113: '延边卫视',
    92114: '四平新闻综合频道',
    92115: '辽源新闻综合频道',
    92117: '白城新闻综合频道',
    92118: '通化新闻综合频道',
    92119: '白山新闻综合频道',
    92121: '德宏新闻综合频道',
    92122: '文山综合频道',
    92123: '红河综合频道',
    92124: '临沧新闻综合频道',
    92125: '昭通综合频道',
    92127: '楚雄新闻频道',
    92128: '大理新闻综合频道',
    92130: '丽江新闻综合频道',
    92131: '玉溪新闻综合频道',
    92132: '迪庆新闻综合频道',
    92133: '怒江新闻综合频道',
    92134: '保山综合频道',
    92135: '曲靖综合频道',
    92137: '宁夏公共频道',
    92138: '宁夏经济频道',
    92139: '宁夏文旅频道',
    92140: '宁夏少儿频道',
    92145: '巴中综合频道',
    107555: '黄冈新闻综合',
    107556: '黄石新闻综合',
    107558: '荆门新闻综合',
    107565: '随州综合',
    107566: '随州农村',
    107570: '襄阳经济生活',
    107571: '孝感新闻综合',
    107572: '孝感生活',
    107573: '宜昌新闻综合',
    107574: '宜昌旅游生活',
    107579: '重庆新闻',
    107722: '钱江都市',
    107723: '经济生活',
    107724: '教科影视',
    107725: '公共新闻',
    107726: '民生休闲',
    107727: '浙江少儿',
    107728: '之江记录',
    107729: '浙江国际',
    107730: '杭州电视台综合频道',
    108030: '吕梁新闻综合',
    108031: '朔州新闻综合',
    108032: '晋中新闻综合',
    108120: '藏语卫视',
    108122: '拉萨汉语综合',
    108126: '日喀则汉语',
    108127: '日喀则藏语',
    108138: '朔州生活娱乐',
    108217: '温州新闻综合',
    108218: '衢州新闻综合',
    109226: '长沙新闻综合',
    109227: '长沙政法',
    109228: '长沙文旅',
    109229: '长沙移动电视',
    109230: '郴州新闻',
    109232: '常德新闻综合',
    109550: '经济生活',
    109551: '都市',
    109552: '文旅体育',
    109553: '少儿科教',
    109554: '三农'
};


/* 卫视频道（官方 mediaAsset.id，columnId=33，geHuaLive 签发） */
var CH_WS = {
    1523: '北京卫视',
    2221: '天津卫视',
    1535: '河北卫视',
    1532: '山西卫视',
    2193: '内蒙古卫视',
    1530: '辽宁卫视',
    3125: '吉林卫视',
    3247: '黑龙江卫视',
    2198: '东方卫视',
    2150: '江苏卫视',
    2157: '浙江卫视',
    2204: '安徽卫视',
    2203: '东南卫视',
    3248: '江西卫视',
    2159: '山东卫视',
    1536: '河南卫视',
    1525: '湖北卫视',
    1524: '湖南卫视',
    3250: '广东卫视',
    3249: '广西卫视',
    2187: '海南卫视',
    1533: '重庆卫视',
    1534: '四川卫视',
    1528: '贵州卫视',
    3253: '云南卫视',
    3254: '西藏卫视',
    1531: '陕西卫视',
    1527: '甘肃卫视',
    1529: '青海卫视',
    10091: '宁夏卫视',
    2177: '新疆卫视',
    3511: '兵团卫视',
    10084: '深圳卫视',
    10095: '厦门卫视',
    10097: '三沙卫视',
    10096: '金鹰卡通'
};

/* 央视频道（官方 mediaAsset.id，columnId=36，geHuaLive 签发） */
var CH_CCTV = {
    1455: 'CCTV-2财经',
    1457: 'CCTV-7国防军事',
    1458: 'CCTV-10科教',
    1521: 'CCTV-1综合',
    3123: 'CCTV-13新闻',
    3229: 'CCTV-17农业农村',
    3244: 'CGTN-中国国际电视台'
};

/* 教育频道（官方 mediaAsset.id，columnId=34，geHuaLive 签发） */
var CH_EDU = {
    10103: 'CETV-1',
    10330: '山东教育卫视'
};

var GROUPS = [
    ['4K超高清', CH_4K],
    ['卫视频道', CH_WS],
    ['央视频道', CH_CCTV],
    ['教育频道', CH_EDU],
    ['地方频道', CH_LOCAL]
];

var channelFlat = {};
(function () {
    for (var i = 0; i < GROUPS.length; i++) {
        var chans = GROUPS[i][1];
        for (var cid in chans) {
            if (chans.hasOwnProperty(cid)) channelFlat[cid] = chans[cid];
        }
    }
})();

/* 需要拉取的分类 columnId：350=4K  33=卫视  349=地方补充(含卫视)  36=央视  34=教育  35=地方 */
var COLUMNS = ['350', '33', '349', '36', '34', '35'];

/* 每个分组优先拉取的分类（命中即止，避免每次播放都拉 6 个分类） */
var GROUP_COLS = {
    '4K超高清': ['350'],
    '卫视频道': ['33', '349'],
    '央视频道': ['36'],
    '教育频道': ['34'],
    '地方频道': ['35', '349']
};

/* =========================================================
 * 工具
 * ========================================================= */

/* 模拟 PHP json_encode 的 "/" -> "\/" 转义，服务端签名依赖这个格式 */
function phpJson(obj) {
    return JSON.stringify(obj).replace(/\//g, '\\/');
}

/* 签名：AES-256-ECB(PKCS7) -> base64，去换行 */
function makeSign(url, params, timeMillis) {
    var payload = phpJson({ url: url, params: params, time: timeMillis });
    var enc = '';
    try {
        enc = ku9.opensslEncrypt(payload, 'AES-256-ECB', KEY, 0);
    } catch (e) {
        return '';
    }
    if (!enc) return '';
    return String(enc).replace(/[\r\n]/g, '');
}

/* ---------- APP 同款签名 ----------
 * 与 makeSign 的区别（实测抓包 + 逐字节复现得到）：
 *   1) 字段顺序是 time / params / url，且 time 是字符串；
 *   2) params 不是 body 原序，而是把 body 的 k=v 按 key 字典序排序后用 & 连接；
 *   3) JSON 里的 = 与 & 写成 \u003d 与 \u0026（Java org.json 的转义习惯）；
 *   4) url 里的 / 不转义。
 * 少任何一条 server 会回 {"code":405,"msg":"请求验证参数错误"}。 */
function makeAppSign(url, bodyPlain, timeMillis) {
    var parts = String(bodyPlain || '').split('&');
    var kv = [];
    for (var i = 0; i < parts.length; i++) if (parts[i]) kv.push(parts[i]);
    kv.sort(function (a, b) {
        var ka = a.split('=')[0], kb = b.split('=')[0];
        return ka < kb ? -1 : (ka > kb ? 1 : 0);
    });
    var ps = kv.join('&').replace(/=/g, '\\u003d').replace(/&/g, '\\u0026');
    var payload = '{"time":"' + timeMillis + '","params":"' + ps + '","url":"' + url + '"}';
    var enc = '';
    try {
        enc = ku9.opensslEncrypt(payload, 'AES-256-ECB', KEY, 0);
    } catch (e) {
        return '';
    }
    if (!enc) return '';
    return String(enc).replace(/[\r\n]/g, '');
}

/* =========================================================
 * IP 解锁（v1.9 新增）：等价于「先开一次 APP」
 * ---------------------------------------------------------
 * 实测（2027-01-01）：
 *   403 名单外 IP：geHuaLive=403，column/mediaasset=「参数错误」；
 *   APP 启动会调 version/getNewsVersion（sign=App 同款, body=type&version&token）；
 *   在干净 403 身份上只补发这一条 getNewsVersion → geHuaLive 立刻 302；
 *   而 getUnReadNum 等其它接口即使 success 也不能解锁（已对照）。
 * 这里用缓存 token + 内置备用 token 发这条请求，把本出口 IP 写进放行名单。
 * ========================================================= */
var UNLOCK_TTL = 30 * 60 * 1000;   /* 解锁成功后缓存 30 分钟，少发请求 */

function unlockGehua() {
    var cands = [];
    var seen = {};
    function add(t) { if (t && typeof t === 'string' && !seen[t]) { seen[t] = 1; cands.push(t); } }
    add(getToken(false));
    for (var i = 0; i < FALLBACK_TOKENS.length; i++) add(FALLBACK_TOKENS[i]);

    for (var k = 0; k < cands.length; k++) {
        var body = 'type=1&version=1.1.4&token=' + encodeURIComponent(cands[k]);
        var sign = makeAppSign(API_NEWSVER, body, Date.now());
        if (!sign) continue;
        var r = httpPost(API_NEWSVER, {
            'Content-Type': 'application/x-www-form-urlencoded',
            'User-Agent': UA_API,
            'sign': sign
        }, body);
        var d = null;
        try { d = JSON.parse(r.body); } catch (e) { d = null; }
        if (d && d.success) return true;
    }
    return false;
}

function ensureUnlocked(force) {
    if (!force) {
        var c = cacheGet('zgst_unlock_v1');
        if (c === '1' || c === 1) return true;
    }
    var ok = unlockGehua();
    if (ok) cacheSet('zgst_unlock_v1', '1', UNLOCK_TTL);
    return ok;
}

/* 从 url 里取参数：兼容 js:// 协议（ku9.getQuery 对 js:// 不一定可靠） */
function pick(url, name) {
    var m = new RegExp('[?&]' + name + '=([^&#]*)').exec(url || '');
    if (m) return decodeURIComponent(m[1]);
    try {
        var v = ku9.getQuery(url, name);
        if (v) return v;
    } catch (e) {}
    return '';
}

/* ---------- HTTP：优先 ku9.request，退 ku9.post / ku9.get ---------- */
function httpPost(url, headers, body) {
    var res = null;
    if (ku9 && typeof ku9.request === 'function') {
        try {
            res = ku9.request(url, 'POST', headers, body, true);
        } catch (e) { res = null; }
    }
    if (res && res.body != null && res.body !== '') {
        return { code: Number(res.code) || 0, body: String(res.body) };
    }
    if (ku9 && typeof ku9.post === 'function') {
        try {
            var r2 = ku9.post(url, headers, body);
            if (r2 != null && r2 !== '') return { code: 200, body: String(r2) };
        } catch (e2) {}
    }
    return { code: 0, body: '' };
}

/* ---------- cache：typeof 防护，坏结构不用 ---------- */
function cacheGet(key) {
    try {
        if (typeof ku9.getCache === 'function') {
            var v = ku9.getCache(key);
            return (v === undefined) ? null : v;
        }
    } catch (e) {}
    return null;
}

function cacheSet(key, val, ttl) {
    try {
        if (typeof ku9.setCache === 'function') {
            ku9.setCache(key, val, ttl);
            return true;
        }
    } catch (e) {}
    return false;
}

/* =========================================================
 * 接口
 * ========================================================= */

/* 获取游客 token：优先缓存，缓存失效才 request 一次 */
function getToken(force) {
    if (!force) {
        var t = cacheGet('zgst_token_v2');
        /* 只认字符串，避免缓存把对象转成 "[object Object]" 后又当 token 用 */
        if (t && typeof t === 'string' && t.length > 10) return t;
    }

    var t1 = Date.now();
    var sign1 = makeSign(API_VISITOR, '', t1);
    if (!sign1) return null;

    var r = httpPost(API_VISITOR, {
        'Content-Type': 'application/json',
        'headers': '1.1.4',
        'sign': sign1,
        'User-Agent': UA_API
    }, '');

    var data = null;
    try { data = JSON.parse(r.body); } catch (e) { return null; }
    if (!data || !data.success || !data.data || !data.data.token) {
        /* {"data":"错误"} = 游客接口被 IP 频控，把原因带回去 */
        return null;
    }
    var token = data.data.token;
    cacheSet('zgst_token_v2', token, TOKEN_TTL);
    return token;
}

/* 拉一次列表（不缓存！上游地址带 txTime，缓存就会拿到过期地址） */
function fetchChannels(token, cols) {
    var out = {};
    var list = (cols && cols.length) ? cols : COLUMNS;

    for (var i = 0; i < list.length; i++) {
        var col = list[i];
        /* 关键：token 里的 + / = 必须 URL 编码后再签名，签名和 body 必须是同一串 */
        var params = 'cityId=0&columnId=' + col + '&provinceId=0&token=' +
                     encodeURIComponent(token) + '&version=1.1.4';

        var t2 = Date.now();
        var sign2 = makeSign(API_COLUMN, params, t2);
        if (!sign2) continue;

        var r = httpPost(API_COLUMN, {
            'Content-Type': 'application/x-www-form-urlencoded',
            'User-Agent': UA_API,
            'sign': sign2
        }, params);

        var d = null;
        try { d = JSON.parse(r.body); } catch (e) { continue; }
        if (!d || !d.success || !d.data) continue;
        /* 不用 instanceof Array：跨 realm 会失效，按 length 判断更稳 */
        if (typeof d.data.length !== 'number') continue;

        for (var j = 0; j < d.data.length; j++) {
            var item = d.data[j];
            var ma = item && item.mediaAsset;
            if (!ma || !ma.id || !ma.url) continue;
            out[String(ma.id)] = ma.url;
        }
    }
    return out;
}

/* 每个分组优先拉取的分类（命中即止，避免每次播放都拉 6 个分类） */
function groupCols(targetId) {
    var key = String(targetId);
    for (var g = 0; g < GROUPS.length; g++) {
        if (GROUPS[g][1][key] !== undefined && GROUP_COLS[GROUPS[g][0]]) return GROUP_COLS[GROUPS[g][0]];
    }
    return COLUMNS;
}

/* 取某个频道的新鲜地址；token 失效会自动换 token 重试一次
   v1.10：快路径走 APP 同款 mediaasset/load（1 个小请求），
   失败再回退到拉分类列表的老路径（两个大请求）。 */
function mediaAssetUrl(token, id) {
    /* body 顺序 id&version&token（APP 原样）；sign 里的 params 按 key 字典序排序 */
    var body = 'id=' + id + '&version=1.1.4&token=' + encodeURIComponent(token);
    var sign = makeAppSign(API_MEDIA, body, Date.now());
    if (!sign) return '';
    var r = httpPost(API_MEDIA, {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': UA_API,
        'sign': sign
    }, body);
    var d = null;
    try { d = JSON.parse(r.body); } catch (e) { return ''; }
    if (!d || !d.success || !d.data || !d.data.url) return '';
    return String(d.data.url);
}

function resolveUrl(targetId) {
    var key = String(targetId);

    /* 候选 token：本地缓存 → 内置备用 token（跳过频控，直接可用） */
    var cands = [];
    var cached = getToken(false);
    if (cached) cands.push({ tok: cached, from: 'cache' });
    for (var i = 0; i < FALLBACK_TOKENS.length; i++) {
        var ft = FALLBACK_TOKENS[i];
        if (ft && ft !== cached) cands.push({ tok: ft, from: 'builtin' });
    }

    /* ---- 快路径：mediaasset/load 单台接口 ---- */
    var triedM = {};
    for (var c = 0; c < cands.length; c++) {
        var tk = cands[c].tok;
        if (!tk || triedM[tk]) continue;
        triedM[tk] = 1;
        var mu = mediaAssetUrl(tk, key);
        if (mu) {
            /* 内置 token 生效后写入缓存，后续走缓存更快 */
            if (cands[c].from === 'builtin') cacheSet('zgst_token_v2', tk, TOKEN_TTL);
            return { url: mu, token_ok: true, token_from: cands[c].from };
        }
    }

    /* ---- 慢路径兜底：拉分类列表（mediaasset 不可用时走这里） ---- */
    var cols = groupCols(targetId);
    for (var c2 = 0; c2 < cands.length; c2++) {
        var tk2 = cands[c2].tok;
        if (!tk2) continue;
        var m = fetchChannels(tk2, cols);
        if (m[key]) {
            if (cands[c2].from === 'builtin') cacheSet('zgst_token_v2', tk2, TOKEN_TTL);
            return { url: m[key], token_ok: true, token_from: cands[c2].from };
        }
    }

    /* 缓存与内置 token 都失效 → 再向官方游客接口要一次新鲜 token */
    var fresh = getToken(true);
    if (fresh && !triedM[fresh]) {
        var mu2 = mediaAssetUrl(fresh, key);
        if (mu2) {
            cacheSet('zgst_token_v2', fresh, TOKEN_TTL);
            return { url: mu2, token_ok: true, token_from: 'visitor' };
        }
        var m2 = fetchChannels(fresh, cols);
        if (m2[key]) {
            cacheSet('zgst_token_v2', fresh, TOKEN_TTL);
            return { url: m2[key], token_ok: true, token_from: 'visitor' };
        }
    }

    return { error: '游客接口不可用（同一 IP 调用过频，返回"错误"）且内置 token 已失效，请稍后重试' };
}

/* =========================================================
 * geHuaLive 签发（模拟 APP：带 sign 请求 302 -> 真实 m3u8）
 * 裸 geHuaLive?code=xxx 直连会被 WAF 403；
 * 带 sign（AES-256-ECB，所有 code 通用）+ UA okhttp/3.11.0 才返回 302；
 * 但 IP 不在放行名单时（v1.9 实测）即使带对 sign 也 403 —— 由 ensureUnlocked()
 * 先发 version/getNewsVersion 把本出口 IP 写进名单后再签发。
 * 第一跳 yun.gehua.net.cn:8088 -> 第二跳 audiovisual.vsd.gehua.net.cn
 * ========================================================= */
function pickLoc(hs) {
    if (!hs) return '';
    if (typeof hs === 'string') {
        var m = /(?:^|[\r\n])location:\s*(\S+)/i.exec(hs);
        return m ? m[1] : '';
    }
    return hs['Location'] || hs['location'] || hs['LOCATION'] || '';
}

function headersToArray(headers) {
    if (!headers) return [];
    if (Object.prototype.toString.call(headers) === '[object Array]') {
        var out = [];
        for (var i = 0; i < headers.length; i++) if (headers[i]) out.push(String(headers[i]));
        return out;
    }
    var arr = [];
    for (var k in headers) {
        if (Object.prototype.hasOwnProperty.call(headers, k)) arr.push(k + ': ' + headers[k]);
    }
    return arr;
}

function redirectOnce(url, headers) {
    /* 只取单跳 302 的 Location，不跟随。
       兼容三种宿主：
       1) ku9.location(url, headers) -> 直接返回 Location 字符串
       2) ku9.request(url,'GET',headersArray,'',false) -> 注入包装版/原始桥，返回 headers/furl/url
       3) mytv.request(...) -> mytv 3.0 原生桥，headers 传数组最稳
       优先 ku9（注入 JS 包装版会做 headersToArray 与 headersText 解析），mytv 仅兜底。 */
    var hArr = headersToArray(headers);
    try {
        if (typeof ku9 !== 'undefined' && ku9 && typeof ku9.location === 'function') {
            var l = ku9.location(url, headers || {});
            if (l && /^https?:\/\//i.test(String(l))) return String(l);
        }
    } catch (e) {}
    try {
        if (typeof ku9 !== 'undefined' && ku9 && typeof ku9.request === 'function') {
            var r = ku9.request(url, 'GET', hArr, '', false);
            if (r) {
                var loc = pickLoc(r.headers);
                if (loc && /^https?:\/\//i.test(loc)) return loc;
                var u = r.furl || r.url || '';
                if (u && u.indexOf('geHuaLive') < 0 && /^https?:\/\//i.test(u)) return u;
            }
        }
    } catch (e2) {}
    try {
        if (typeof mytv !== 'undefined' && mytv && typeof mytv.request === 'function') {
            var rm = mytv.request(url, 'GET', hArr, '', false);
            if (rm) {
                var lm = pickLoc(rm.headers);
                if (lm && /^https?:\/\//i.test(lm)) return lm;
                var um = rm.furl || rm.url || '';
                if (um && um.indexOf('geHuaLive') < 0 && /^https?:\/\//i.test(um)) return um;
            }
        }
    } catch (e1) {}
    return '';
}

function busyWait(ms) {
    var t0 = Date.now();
    while (Date.now() - t0 < ms) {}
}

function resolveGehua(url) {
    var got = tryGehua(url);
    if (got) return got;
    /* 仍失败（例如解锁状态刚过期）→ 再强制解锁一次后重试 */
    if (ensureUnlocked(true)) {
        busyWait(300);
        return tryGehua(url);
    }
    return '';
}

function tryGehua(url) {
    var s = makeSign(url, '', Date.now());
    if (!s) return '';
    /* 最多 2 次：首次失败等 300ms 再试一次（IP 未放行由 ensureUnlocked 解锁负责，纯重试无需久等） */
    for (var attempt = 0; attempt < 2; attempt++) {
        var u1 = redirectOnce(url, { 'User-Agent': UA_API, 'sign': s });
        if (u1) {
            var u2 = redirectOnce(u1, { 'User-Agent': UA_API });
            if (u2) return u2;
            if (attempt === 1) return u1;
        }
        if (attempt === 0) busyWait(300);
    }
    return '';
}

/* =========================================================
 * 列表
 * ========================================================= */
function buildTxt(base) {
    var out = [];
    for (var i = 0; i < GROUPS.length; i++) {
        var gname = GROUPS[i][0], chans = GROUPS[i][1];
        out.push(gname + ',#genre#');
        var ids = [];
        for (var cid in chans) { if (chans.hasOwnProperty(cid)) ids.push(cid); }
        ids.sort(function (a, b) { return parseInt(a, 10) - parseInt(b, 10); });
        for (var k = 0; k < ids.length; k++) {
            out.push(chans[ids[k]] + ',' + base + '?id=' + ids[k]);
        }
    }
    return out.join('\n');
}

function buildM3u(base) {
    var out = ['#EXTM3U'];
    for (var i = 0; i < GROUPS.length; i++) {
        var gname = GROUPS[i][0], chans = GROUPS[i][1];
        var ids = [];
        for (var cid in chans) { if (chans.hasOwnProperty(cid)) ids.push(cid); }
        ids.sort(function (a, b) { return parseInt(a, 10) - parseInt(b, 10); });
        for (var k = 0; k < ids.length; k++) {
            out.push('#EXTINF:-1 group-title="' + gname + '",' + chans[ids[k]]);
            out.push(base + '?id=' + ids[k]);
        }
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
    if (!base) base = 'js://zgst.js';

    /* id：item.id 优先，其次从 url 里抓（兼容 js://） */
    var id = (item.id === undefined || item.id === null) ? '' : String(item.id);
    if (!id) id = pick(url, 'id');
    id = id.trim();

    var fmt = pick(url, 'fmt');

    /* ---------- 列表：id 为空 / id=list，都出列表（静态表，零联网，必定成功） ---------- */
    if (!id || id === 'list' || id === '0') {
        return fmt === 'm3u' ? buildM3u(base) : buildTxt(base);
    }

    /* ---------- 解析频道 id ---------- */
    var targetId = null;
    if (channelAlias.hasOwnProperty(id)) targetId = channelAlias[id];
    else if (/^\d+$/.test(id)) targetId = parseInt(id, 10);

    if (targetId === null || channelFlat[String(targetId)] === undefined) {
        return { url: '', msg: '频道不存在：' + id };
    }

    /* ---------- 取地址 ----------
       v1.10 优化：
       1) 最终播放地址缓存 URL_TTL=20 分钟（实测 auth_key 有效期=签发+30 分钟，留 10 分钟余量），
          重复点击同一频道 0 请求秒开；订阅行加 &fresh=1 可跳过缓存强制刷新；
       2) 单台解析先走 APP 同款 mediaasset/load（1 个小请求），失败回退老列表路径；
       3) 解锁仍在取地址前做（名单外 IP 连 mediaasset 都回「参数错误」）。 */
    var urlCacheKey = 'zgst_url_v2_' + targetId;
    if (pick(url, 'fresh') !== '1') {
        var cachedUrl = cacheGet(urlCacheKey);
        if (cachedUrl && typeof cachedUrl === 'string' && cachedUrl.charAt(0) === '{') {
            try {
                var co = JSON.parse(cachedUrl);
                if (co && co.u && /^https?:/i.test(co.u)) {
                    return {
                        url: co.u,
                        headers: {
                            'User-Agent': co.g ? UA_API : UA_PLAY,
                            'Referer': REFERER
                        }
                    };
                }
            } catch (e) {}
        }
    }

    /* v1.9：先做一次 IP 解锁（等价「先开一次 APP」）——
       名单外的 IP 连 column/mediaasset 接口都会回 {"msg":"参数错误"}，不先解锁整条链都走不通 */
    ensureUnlocked(false);
    var r = resolveUrl(targetId);
    if (r.error) {
        /* 解锁窗口过期 / 换出口 IP：强制重新解锁一次再试 */
        if (ensureUnlocked(true)) r = resolveUrl(targetId);
    }
    if (r.error) return { url: '', msg: r.error };

    var playUrl = String(r.url);
    var isGehua = playUrl.indexOf('geHuaLive') >= 0;
    if (isGehua) {
        var realUrl = resolveGehua(playUrl);
        if (!realUrl) {
            /* 不换源：geHuaLive 403/未返回 302 时明确报错（已在 resolveGehua 内重试 1 次） */
            return { url: '', msg: 'geHuaLive 签发失败（403 或无 302，请稍后重试）' };
        }
        playUrl = realUrl;
    }

    var scheme = playUrl.split(':')[0].toLowerCase();
    if (scheme !== 'http' && scheme !== 'https') {
        return { url: playUrl };
    }

    /* 成功后缓存最终地址（含是否 geHua 标记，决定播放请求头） */
    cacheSet(urlCacheKey, JSON.stringify({ u: playUrl, g: isGehua ? 1 : 0 }), URL_TTL);

    return {
        url: playUrl,
        headers: {
            'User-Agent': isGehua ? UA_API : UA_PLAY,
            'Referer': REFERER
        }
    };
}
