/*
 * 央视 / 央视频（YSP）JS 直播源 —— mytv / 酷9 同步内核版
 * 移植自 NanoTV 脚本 ysp-live v20261203（原脚本基于 YSP v9.5 Python 改写）
 * 原脚本作者：Gary's Club  https://t.me/garysclub
 * 移植日期：2026-12-06
 *
 * 用法: javascript://你的raw地址/ysp.js?id=cctv1
 *       id 支持频道 id（cctv1 / bjws …），大小写不敏感，也支持别名（beijingws → bjws）
 *
 * 取流链路（BK 协议，纯 JS 可复现，不依赖 native 加密）:
 *   1. 本地生成 cKey：body → TEA-CBC 加密 → XOR → base64url，附 flowid / guid / fntick
 *   2. GET https://bkliveinfo.ysp.cctv.cn/?<签名参数>
 *   3. 响应 JSON 里取 playurl + backurl_list
 *   4. 逐个候选拉 m3u8，探测首个分片（Range 2KB），取第一个真能出分片的
 *
 * 兼容 mytv（main 返回 JSON 字符串）与酷9（返回对象）。
 * 说明：原脚本的 Device 协议分支依赖宿主原生 crypto（AES-GCM / RSA / 定时器），
 *       同步内核无法等价复现，已弃用；BK 分支覆盖全部 64 个频道，实测 63/64 真出流。
 */

// ---------- 内核判定 ----------
var YSP_IS_KU9 = false;
try { YSP_IS_KU9 = (typeof ku9 !== 'undefined' && ku9 && typeof ku9.request === 'function'); } catch (e) {}

var YSP_API = 'https://bkliveinfo.ysp.cctv.cn/?';
var YSP_UA = 'qqlive';
var YSP_REFERER = 'https://live.cctv.cn/';

// ---------- BK 协议常量（与原脚本一致）----------
var YSP_PLATFORM = 4330403;
var YSP_APP_VERSION = 'V8.22.1035.3031';
var YSP_TEA_KEY = yspFromHex('59b2f7cf725ef43c34fdd7c123411ed3');
var YSP_GUARD_KEY = yspFromHex('110dbec10c23e7d2e56a1cad6914ef1b');
var YSP_KEY_XOR = [132, 46, 237, 8, 240, 102, 230, 234, 72, 180, 202, 169, 145, 237, 111, 243];
var YSP_GUARD_XOR = [179, 201, 83, 160, 105, 19, 173, 77];
var YSP_SPVCODE = 'SCgzMDoxMDgwLDYwOjEwODB8MzA6MTA4MCw2MDoxMDgwKQ=='; // base64("H(30:1080,60:1080|30:1080,60:1080)")

// ---------- 字节工具 ----------
function yspFromHex(hex) {
  var out = [];
  for (var i = 0; i < hex.length; i += 2) out.push(parseInt(hex.slice(i, i + 2), 16));
  return out;
}
function yspToHex(bytes) {
  var s = '';
  for (var i = 0; i < bytes.length; i++) s += (bytes[i] < 16 ? '0' : '') + bytes[i].toString(16);
  return s;
}
function yspUtf8(value) {
  var enc = encodeURIComponent(String(value));
  var out = [];
  for (var i = 0; i < enc.length; i++) {
    if (enc.charAt(i) === '%') { out.push(parseInt(enc.slice(i + 1, i + 3), 16)); i += 2; }
    else out.push(enc.charCodeAt(i) & 255);
  }
  return out;
}
function yspU32(v) { return v >>> 0; }
function yspUint32(bytes, off) {
  return yspU32((bytes[off] << 24) | (bytes[off + 1] << 16) | (bytes[off + 2] << 8) | bytes[off + 3]);
}
function yspBe32(value) {
  value = yspU32(value);
  return [value >>> 24, (value >>> 16) & 255, (value >>> 8) & 255, value & 255];
}
function yspLp(value) {
  var bytes = typeof value === 'string' ? yspUtf8(value) : value;
  return [bytes.length >>> 8, bytes.length & 255].concat(bytes);
}
function yspChecksum(bytes) {
  var v = 0;
  for (var i = 0; i < bytes.length; i++) v = (131 * v + bytes[i]) & 0x7fffffff;
  return v;
}
function yspTeaBlock(block, key) {
  var y = yspUint32(block, 0), z = yspUint32(block, 4), sum = 0;
  var k = [yspUint32(key, 0), yspUint32(key, 4), yspUint32(key, 8), yspUint32(key, 12)];
  for (var round = 0; round < 16; round++) {
    sum = yspU32(sum + 0x9e3779b9);
    y = yspU32(y + yspU32(yspU32(yspU32(z << 4) + k[0]) ^ yspU32(z + sum) ^ yspU32((z >>> 5) + k[1])));
    z = yspU32(z + yspU32(yspU32(yspU32(y << 4) + k[2]) ^ yspU32(y + sum) ^ yspU32((y >>> 5) + k[3])));
  }
  return yspBe32(y).concat(yspBe32(z));
}
function yspXor(a, b) {
  var out = [];
  for (var i = 0; i < a.length; i++) out.push(a[i] ^ b[i]);
  return out;
}
function yspTeaPacket(data, key, rnd) {
  var pad = (8 - ((data.length + 10) % 8)) % 8;
  var plain = [(rnd(1)[0] & 248) | pad].concat(rnd(pad), rnd(2), data, [0, 0, 0, 0, 0, 0, 0]);
  var out = [], prevPlain = [0, 0, 0, 0, 0, 0, 0, 0], prevCipher = prevPlain.slice();
  for (var off = 0; off < plain.length; off += 8) {
    var mixed = yspXor(plain.slice(off, off + 8), prevCipher);
    var cipher = yspXor(yspTeaBlock(mixed, key), prevPlain);
    out = out.concat(cipher);
    prevPlain = mixed;
    prevCipher = cipher;
  }
  return out;
}
function yspBase64(bytes) {
  var A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  var out = '';
  for (var i = 0; i < bytes.length; i += 3) {
    var a = bytes[i], b = bytes[i + 1], c = bytes[i + 2];
    out += A.charAt(a >>> 2);
    out += A.charAt(((a & 3) << 4) | (b === undefined ? 0 : b >>> 4));
    out += b === undefined ? '=' : A.charAt(((b & 15) << 2) | (c === undefined ? 0 : c >>> 6));
    out += c === undefined ? '=' : A.charAt(c & 63);
  }
  return out;
}

// ---------- 随机数（mytv 无 crypto，用 Math.random 足够：只用于 padding/uuid）----------
function yspRandomHex(count) {
  var s = '';
  for (var i = 0; i < count * 2; i++) s += Math.floor(Math.random() * 16).toString(16);
  return s;
}

// ---------- cKey 签名 ----------
function yspGuard(timestamp, guid, rnd) {
  function tail(v) { return v.length >= 5 ? v.slice(-5) : ''; }
  var body = yspBe32(timestamp).concat(yspLp(tail(guid)), yspLp(tail('null')), yspLp(tail('null')), yspLp('-1'));
  var plain = yspLp(body);
  var encrypted = yspTeaPacket(plain, YSP_GUARD_KEY, rnd).concat(yspBe32(yspChecksum(plain)));
  var xored = [];
  for (var i = 0; i < encrypted.length; i++) xored.push(encrypted[i] ^ YSP_GUARD_XOR[i & 7]);
  return yspToHex(xored).toUpperCase();
}
function yspCreateCKey(channelID, timestamp) {
  var rnd = function (n) { return yspFromHex(yspRandomHex(n || 1)); };
  var guid = yspToHex(yspFromHex(yspRandomHex(16)));
  var signatureGuard = yspGuard(timestamp, guid, rnd);
  var uid = yspToHex(rnd(4)).toUpperCase();
  var body = yspFromHex('0000004200000004000004d2').concat(
    yspBe32(YSP_PLATFORM), yspBe32(0), yspBe32(timestamp),
    yspLp('dcgh'),
    yspLp('_zj1A5Gh6QYcxWjIUGos2w=='),
    yspLp(YSP_APP_VERSION),
    yspLp(String(channelID)),
    yspLp(guid),
    yspBe32(1), yspBe32(1),
    yspLp(uid),
    yspLp('nil'),
    yspLp('57eab0c4-2c58-44c6-8ae9-dd2757525dc5'),
    yspLp('nil'),
    yspLp('v0.1.000'),
    yspLp('com.cctv.yangshipin.app.iphone'),
    yspLp(String(YSP_PLATFORM)),
    yspLp('ex_json_bus'),
    yspLp('ex_json_vs'),
    yspLp(signatureGuard)
  );
  var packet = yspLp(body);
  var pcks = yspBe32(yspChecksum(packet));
  for (var i = 0; i < 4; i++) packet[18 + i] = pcks[i];
  var encrypted = yspTeaPacket(packet, YSP_TEA_KEY, rnd).concat(yspBe32(yspChecksum(packet)));
  var xored = [];
  for (var j = 0; j < encrypted.length; j++) xored.push(encrypted[j] ^ YSP_KEY_XOR[j & 15]);
  var uuid = rnd(16);
  uuid[6] = (uuid[6] & 15) | 64;
  uuid[8] = (uuid[8] & 63) | 128;
  return {
    cKey: '--01' + yspBase64(xored).replace(/\+/g, '_').replace(/\//g, '-').replace(/=+$/, ''),
    guid: guid,
    ts: timestamp,
    flowId: yspToHex(uuid).toUpperCase() + '_' + YSP_PLATFORM
  };
}

// ---------- 表单编码 ----------
function yspFormEncode(v) {
  return encodeURIComponent(String(v))
    .replace(/[!'()*]/g, function (c) { return '%' + c.charCodeAt(0).toString(16).toUpperCase(); })
    .replace(/%20/g, '+');
}
function yspQueryString(values) {
  var parts = [];
  for (var k in values) if (Object.prototype.hasOwnProperty.call(values, k)) {
    parts.push(yspFormEncode(k) + '=' + yspFormEncode(values[k]));
  }
  return parts.join('&');
}

// ---------- 上游请求参数 ----------
function yspUpstreamURL(ch, playbackTime) {
  var key = yspCreateCKey(ch.cid, Math.floor(Date.now() / 1000));
  var pt = parseInt(playbackTime, 10) || 0;
  if (pt < 0) pt = 0;
  var q = {
    atime: '120', livepid: ch.pid, cnlid: ch.cid,
    appVer: YSP_APP_VERSION, app_version: '300090',
    caplv: '1', cmd: '2', defn: ch.d || 'fhd',
    device: 'iPhone', encryptVer: '4.2', getpreviewinfo: '0',
    hevclv: '0', lang: 'zh-Hans_CN', livequeue: '0', logintype: '1',
    nettype: '1', newnettype: '1',
    newplatform: String(YSP_PLATFORM), platform: String(YSP_PLATFORM),
    sdtfrom: 'v3021', spacode: '23', spaudio: '1', spdemuxer: '6', spdrm: '2',
    spdynamicrange: '1', spflv: '1', spflvaudio: '1', sphdrfps: '60',
    sphttps: '1', spvcode: YSP_SPVCODE, spvideo: '4', stream: '1',
    system: '1', sysver: 'ios18.2.1', uhd_flag: '0',
    cKey: key.cKey, guid: key.guid, fntick: String(key.ts),
    flowid: key.flowId, playbacktime: String(pt)
  };
  return YSP_API + yspQueryString(q);
}

// ---------- 统一请求（返回 body 字符串）----------
function yspRequest(url, method, headers, body, timeout) {
  var hsObj = headers || {};
  // 酷9
  if (YSP_IS_KU9) {
    try {
      var r = ku9.request(url, method || 'GET', hsObj, body || '');
      if (r) {
        if (typeof r === 'string') return r;
        if (r.body != null) return String(r.body);
        if (r.data != null) return String(r.data);
      }
    } catch (e) {}
  }
  // mytv
  try {
    if (typeof mytv !== 'undefined' && mytv && typeof mytv.request === 'function') {
      var hs = [];
      for (var k in hsObj) hs.push(k + ': ' + hsObj[k]);
      var mr = mytv.request(url, method || 'GET', hs, body || '');
      if (mr) {
        if (typeof mr === 'string') return mr;
        if (mr.body != null) return String(mr.body);
        if (mr.data != null) return String(mr.data);
      }
    }
  } catch (e) {}
  // 兜底 GET
  try {
    if (typeof mytv !== 'undefined' && mytv && typeof mytv.get === 'function') {
      var hs2 = [];
      for (var k2 in hsObj) hs2.push(k2 + ': ' + hsObj[k2]);
      var g = mytv.get(url, hs2);
      if (g != null) return String(g);
    }
  } catch (e) {}
  return '';
}

// ---------- 频道表（64 个，与原脚本一致）----------
var YSP_CH = {
  /* 央视 */
  'cctv1':     { n: 'CCTV-1 综合', g: '央视', cid: '2024078201', pid: '600001859', d: 'fhd' },
  'cctv2':     { n: 'CCTV-2 财经', g: '央视', cid: '2024075401', pid: '600001800', d: 'fhd' },
  'cctv3':     { n: 'CCTV-3 综艺', g: '央视', cid: '2024068501', pid: '600001801', d: 'fhd' },
  'cctv4':     { n: 'CCTV-4 中文国际', g: '央视', cid: '2029797101', pid: '600001814', d: 'fhd' },
  'cctv5':     { n: 'CCTV-5 体育', g: '央视', cid: '2024078401', pid: '600001818', d: 'fhd' },
  'cctv5p':    { n: 'CCTV-5+ 体育赛事', g: '央视', cid: '2024078001', pid: '600001817', d: 'fhd' },
  'cctv6':     { n: 'CCTV-6 电影', g: '央视', cid: '2013693901', pid: '600108442', d: 'fhd' },
  'cctv7':     { n: 'CCTV-7 国防军事', g: '央视', cid: '2024072001', pid: '600004092', d: 'fhd' },
  'cctv8':     { n: 'CCTV-8 电视剧', g: '央视', cid: '2029793001', pid: '600001803', d: 'fhd' },
  'cctv9':     { n: 'CCTV-9 纪录', g: '央视', cid: '2024078601', pid: '600004078', d: 'fhd' },
  'cctv10':    { n: 'CCTV-10 科教', g: '央视', cid: '2024078701', pid: '600001805', d: 'fhd' },
  'cctv11':    { n: 'CCTV-11 戏曲', g: '央视', cid: '2027248701', pid: '600001806', d: 'fhd' },
  'cctv12':    { n: 'CCTV-12 社会与法', g: '央视', cid: '2027248801', pid: '600001807', d: 'fhd' },
  'cctv13':    { n: 'CCTV-13 新闻', g: '央视', cid: '2029797201', pid: '600001811', d: 'fhd' },
  'cctv14':    { n: 'CCTV-14 少儿', g: '央视', cid: '2027248901', pid: '600001809', d: 'fhd' },
  'cctv15':    { n: 'CCTV-15 音乐', g: '央视', cid: '2027249001', pid: '600001815', d: 'fhd' },
  'cctv16':    { n: 'CCTV-16 奥林匹克', g: '央视', cid: '2027249101', pid: '600098637', d: 'fhd' },
  'cctv164k':  { n: 'CCTV-16 4K', g: '央视', cid: '2027249301', pid: '600099502', d: 'fhd' },
  'cctv17':    { n: 'CCTV-17 农业农村', g: '央视', cid: '2027249401', pid: '600001810', d: 'fhd' },
  'cctv4k':    { n: 'CCTV-4K 超高清', g: '央视', cid: '2029810301', pid: '600002264', d: 'fhd' },
  'cctv8k':    { n: 'CCTV-8K 超高清', g: '央视', cid: '2026774101', pid: '600156816', d: 'fhd' },
  'cgtn':      { n: 'CGTN', g: '央视', cid: '2024181701', pid: '600014550', d: 'fhd' },
  'cgtnfr':    { n: 'CGTN 法语', g: '央视', cid: '2024181801', pid: '600084704', d: 'fhd' },
  'cgtnru':    { n: 'CGTN 俄语', g: '央视', cid: '2024181901', pid: '600084758', d: 'fhd' },
  'cgtnar':    { n: 'CGTN 阿拉伯语', g: '央视', cid: '2024182001', pid: '600084782', d: 'fhd' },
  'cgtnes':    { n: 'CGTN 西班牙语', g: '央视', cid: '2024182101', pid: '600084744', d: 'fhd' },
  'cgtndoc':   { n: 'CGTN 纪录', g: '央视', cid: '2024182301', pid: '600084781', d: 'fhd' },
  'cctvfyjc':  { n: 'CCTV 风云剧场', g: '央视', cid: '2025637102', pid: '600099658', d: 'shd' },
  'cctvdyjc':  { n: 'CCTV 第一剧场', g: '央视', cid: '2026874202', pid: '600099655', d: 'shd' },
  'cctvhjjc':  { n: 'CCTV 怀旧剧场', g: '央视', cid: '2026874302', pid: '600099620', d: 'shd' },
  /* 卫视 */
  'bjws':      { n: '北京卫视', g: '卫视', cid: '2024052703', pid: '600002309', d: 'fhd' },
  'jsws':      { n: '江苏卫视', g: '卫视', cid: '2024171103', pid: '600002521', d: 'fhd' },
  'dfws':      { n: '东方卫视', g: '卫视', cid: '2024054503', pid: '600002483', d: 'fhd' },
  'zjws':      { n: '浙江卫视', g: '卫视', cid: '2024054703', pid: '600002520', d: 'fhd' },
  'hnws':      { n: '湖南卫视', g: '卫视', cid: '2024054803', pid: '600002475', d: 'fhd' },
  'hbws':      { n: '湖北卫视', g: '卫视', cid: '2024171203', pid: '600002508', d: 'fhd' },
  'gdws':      { n: '广东卫视', g: '卫视', cid: '2024060903', pid: '600002485', d: 'fhd' },
  'gxws':      { n: '广西卫视', g: '卫视', cid: '2024060703', pid: '600002509', d: 'fhd' },
  'hljws':     { n: '黑龙江卫视', g: '卫视', cid: '2029797003', pid: '600002498', d: 'fhd' },
  'hainanws':  { n: '海南卫视', g: '卫视', cid: '2024055603', pid: '600002506', d: 'fhd' },
  'cqws':      { n: '重庆卫视', g: '卫视', cid: '2024061103', pid: '600002531', d: 'fhd' },
  'szws':      { n: '深圳卫视', g: '卫视', cid: '2024061303', pid: '600002481', d: 'fhd' },
  'scws':      { n: '四川卫视', g: '卫视', cid: '2024061403', pid: '600002516', d: 'fhd' },
  'henanws':   { n: '河南卫视', g: '卫视', cid: '2029797303', pid: '600002525', d: 'fhd' },
  'dnws':      { n: '东南卫视', g: '卫视', cid: '2024061503', pid: '600002484', d: 'fhd' },
  'gzws':      { n: '贵州卫视', g: '卫视', cid: '2024061603', pid: '600002490', d: 'fhd' },
  'jxws':      { n: '江西卫视', g: '卫视', cid: '2024061703', pid: '600002503', d: 'fhd' },
  'lnws':      { n: '辽宁卫视', g: '卫视', cid: '2024171303', pid: '600002505', d: 'fhd' },
  'ahws':      { n: '安徽卫视', g: '卫视', cid: '2024171403', pid: '600002532', d: 'fhd' },
  'hebws':     { n: '河北卫视', g: '卫视', cid: '2024171503', pid: '600002493', d: 'fhd' },
  'sdws':      { n: '山东卫视', g: '卫视', cid: '2029787903', pid: '600002513', d: 'fhd' },
  'tjws':      { n: '天津卫视', g: '卫视', cid: '2019927003', pid: '600152137', d: 'fhd' },
  'jlws':      { n: '吉林卫视', g: '卫视', cid: '2025561503', pid: '600190405', d: 'fhd' },
  'saxws':     { n: '陕西卫视', g: '卫视', cid: '2029795103', pid: '600190400', d: 'fhd' },
  'nxws':      { n: '宁夏卫视', g: '卫视', cid: '2025608503', pid: '600190737', d: 'fhd' },
  'nmgws':     { n: '内蒙古卫视', g: '卫视', cid: '2025561203', pid: '600190401', d: 'fhd' },
  'ynws':      { n: '云南卫视', g: '卫视', cid: '2025561303', pid: '600190402', d: 'fhd' },
  'shanxiws':  { n: '山西卫视', g: '卫视', cid: '2025560803', pid: '600190407', d: 'fhd' },
  'gsws':      { n: '甘肃卫视', g: '卫视', cid: '2025561703', pid: '600190408', d: 'fhd' },
  'qhws':      { n: '青海卫视', g: '卫视', cid: '2025559103', pid: '600190406', d: 'fhd' },
  'xizangws':  { n: '西藏卫视', g: '卫视', cid: '2025558003', pid: '600190403', d: 'fhd' },
  'xjws':      { n: '新疆卫视', g: '卫视', cid: '2050898603', pid: '600152138', d: 'fhd' },
  'cetv1':     { n: 'CETV-1', g: '卫视', cid: '2022823801', pid: '600171827', d: 'fhd' },
  'guoxue':    { n: '国学频道', g: '卫视', cid: '2029360403', pid: '600213139', d: 'fhd' }
};;

// ---------- 频道别名 ----------
var YSP_ALIAS = {
  anhuiws: 'ahws', beijingws: 'bjws', cctv16hd: 'cctv16', cctv5plus: 'cctv5p',
  cctvdiyijuchang: 'cctvdyjc', cctvfengyunjuchang: 'cctvfyjc', cctvhuaijiujuchang: 'cctvhjjc',
  cgtnalaboyu: 'cgtnar', cgtneyu: 'cgtnru', cgtnfayu: 'cgtnfr', cgtnwaiyujilu: 'cgtndoc',
  cgtnxibanyayu: 'cgtnes', chongqingws: 'cqws', dongfangws: 'dfws', fujiandongnanws: 'dnws',
  guangdongws: 'gdws', guangxiws: 'gxws', guizhouws: 'gzws', hebeiws: 'hebws',
  heilongjiangws: 'hljws', hubeiws: 'hbws', hunanws: 'hnws', jiangsuws: 'jsws',
  jiangxiws: 'jxws', jilinws: 'jlws', liaoningws: 'lnws', neimengguws: 'nmgws',
  ningxiaws: 'nxws', qinghaiws: 'qhws', shandongws: 'sdws', shannxiws: 'saxws',
  shenzhenws: 'szws', sichuanws: 'scws', tianjinws: 'tjws', xinjiangws: 'xjws',
  yunnanws: 'ynws', zhejiangws: 'zjws'
};

// ---------- URL 参数 ----------
function yspGetQuery(url, key) {
  var re = new RegExp('(?:^|[?&])' + key + '=([^&]*)');
  var m = re.exec(String(url || ''));
  return m ? decodeURIComponent(m[1]) : '';
}

// ---------- 候选地址筛选（只接受央视域名）----------
function yspAllowed(url) {
  var m = /^https?:\/\/([^\/?#]+)/i.exec(String(url || ''));
  if (!m) return false;
  var host = m[1].toLowerCase();
  var ok = ['.cctv.cn', '.cctv.com', '.cctv.com.cn', '.cctvpic.com', '.citvc.com',
    '.yangshipin.cn', '.cntv.cn', '.cntv.com', '.cgtn.com', '.qqlive.com', '.myqcloud.com',
    '.gtimg.cn', '.smtcdns.net', '.smtcdns.com', '.tcdnlive.com', '.txlivecdn.com',
    '.tcdnos.com', '.tcdnos.net', '.dnsv1.com', '.apdcdn.com', '.ovscdns.net', '.ovscdns.com',
    '.dayugslb.com', '.cdntips.com', '.cdntips.net', '.qcloudcdn.com', '.alicdn.com',
    '.alikunlun.com', '.alikunlun.net', '.wscdns.com', '.wsdvs.com', '.wsglb0.com',
    '.lxdns.com', '.chinanetcenter.com', '.bdydns.com', '.bcelive.com', '.ksyungslb.com',
    '.ks-cdn.com', '.ksyuncdn.com', '.myhwcdn.com', '.hwcdn.net', '.hc-cdn.com', '.hc-cdn.cn',
    '.volccdn.com', '.bytefcdn.com', '.volcvideo.com', '.jdgslb.com', '.ctyuncdn.cn',
    '.ctdns.cn', '.cdnhwc1.com', '.cdnhwc2.com', '.cdnhwc3.com', '.kunluncan.com',
    '.kunlunaq.com', '.kunlunar.com', '.ourdvs.com', '.chinacache.net', '.wangsu.com',
    '.tlivecloud.com', '.myalicdn.com'];
  for (var i = 0; i < ok.length; i++) {
    var suffix = ok[i];
    if (host.slice(-suffix.length) === suffix) return true;
    if (host === suffix.slice(1)) return true;
  }
  return false;
}
function yspCandidates(payload) {
  var all = [];
  if (typeof payload.playurl === 'string') all.push(payload.playurl);
  var backup = payload.backurl_list || payload.backurlList || payload.backurl;
  if (backup && backup.length && typeof backup !== 'string') {
    for (var i = 0; i < backup.length; i++) {
      var it = backup[i];
      if (typeof it === 'string') all.push(it);
      else if (it && typeof it === 'object') all.push(it.url || it.playurl || '');
    }
  } else if (typeof backup === 'string') {
    all = all.concat(backup.split(/[;,]\s*(?=https?:\/\/)/i));
  }
  var out = [];
  for (var j = 0; j < all.length; j++) {
    var c = all[j];
    if (c && yspAllowed(c) && out.indexOf(c) < 0) out.push(c);
  }
  return out;
}

// ---------- 取候选（BK 接口）----------
function yspFetchCandidates(ch, pt) {
  var body = '';
  for (var attempt = 0; attempt < 2; attempt++) {
    body = yspRequest(yspUpstreamURL(ch, pt), 'GET',
      { 'User-Agent': YSP_UA, 'Accept': 'application/json', 'Referer': YSP_REFERER }, '', 15);
    try {
      var payload = JSON.parse(body);
      if (payload && Number(payload.iretcode) === 0) {
        var c = yspCandidates(payload);
        if (c.length) return { list: c, body: body };
      }
      if (payload && String(payload.errinfo || '').indexOf('版权') >= 0) break;
    } catch (e) { /* 非 JSON，重试一次 */ }
  }
  return { list: [], body: body };
}

// ---------- 探测一个候选：拉 m3u8 + 验首个分片 ----------
function yspProbeCandidate(cand) {
  var playHeaders = { 'User-Agent': YSP_UA, 'Referer': YSP_REFERER };
  var m3u8 = yspRequest(cand, 'GET', playHeaders, '', 10);
  if (!m3u8 || m3u8.indexOf('#EXTM3U') < 0) return '';

  var lines = m3u8.split('\n'), seg = '';
  for (var li = 0; li < lines.length; li++) {
    var t = lines[li].replace(/^\s+|\s+$/g, '');
    if (t && t.charAt(0) !== '#') { seg = t; break; }
  }
  if (!seg) return '';

  var segURL = seg;
  if (!/^https?:\/\//i.test(seg)) {
    var base = /^https?:\/\/[^\/]+/.exec(cand);
    var dir = cand.slice(0, cand.lastIndexOf('/') + 1);
    segURL = seg.charAt(0) === '/' ? (base ? base[0] : '') + seg : dir + seg;
  }

  var probe = yspRequest(segURL, 'GET',
    { 'User-Agent': YSP_UA, 'Referer': YSP_REFERER, 'Range': 'bytes=0-2047' }, '', 10);
  if (!probe || probe.length < 200) return '';
  if (/<!DOCTYPE|<html/i.test(probe.slice(0, 300))) return '';
  return cand;
}

// ---------- 主入口 ----------
function main(item) {
  var urlArg = (item && item.url) || (typeof item === 'string' ? item : '') || '';
  var raw = yspGetQuery(urlArg, 'id');
  var id = String(raw || 'cctv1').toLowerCase();
  id = YSP_ALIAS[id] || id;
  var ch = YSP_CH[id];
  if (!ch) {
    return JSON.stringify({ error: '未知频道: ' + id });
  }
  var reqPt = parseInt(yspGetQuery(urlArg, 'pt') || yspGetQuery(urlArg, 'playbacktime') || '0', 10) || 0;
  var hdrLines = 'User-Agent: ' + YSP_UA + '\nReferer: ' + YSP_REFERER;
  var nowSec = Math.floor(Date.now() / 1000);

  // 轮次策略（对应原脚本 useNearLive 兜底）：
  //   第 1 轮 pt=0 直播；失败 → 第 2 轮退 20 秒前的回看窗口。
  //   央视直播 CDN 对同一 IP 有收敛限制时，直播地址常 403，回看窗口反而稳定。
  //   只跑两轮、每轮最多 2 个候选，避免同步内核里请求过多导致播放器等待过久。
  var pts = reqPt > 0 ? [reqPt] : [0, nowSec - 20];

  var firstCand = '';
  for (var ri = 0; ri < pts.length; ri++) {
    var got = yspFetchCandidates(ch, pts[ri]);
    if (!got.list.length) {
      if (ri === pts.length - 1) {
        return JSON.stringify({
          error: 'BK 接口未返回地址',
          diagnostic: String(got.body || '').replace(/https?:\/\/[^\s"'<>]+/gi, '[url]').slice(0, 200)
        });
      }
      continue;
    }
    if (!firstCand) firstCand = got.list[0];

    // 逐个候选探测，命中即返回（每轮最多 2 个）
    for (var ci = 0; ci < got.list.length && ci < 2; ci++) {
      var ok = yspProbeCandidate(got.list[ci]);
      if (ok) return JSON.stringify({ url: ok, headers: hdrLines });
    }
  }

  // 全部探测失败：返回首个候选，交给播放器自身重试
  return JSON.stringify({ url: firstCand, headers: hdrLines });
}
