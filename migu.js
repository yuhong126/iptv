/* ============================================================
 * 咪咕视频直播 (migu_lnss.php) → mytv / 本地播放器 通用 JS 源
 *
 * 移植自 migu_lnss.php（LNSS 261103 契约 v1 / develop202 算法）。
 * 两条链路：
 *   A. 免登录链路（旧版客户端 2600034600）→ rateType=3，高清 720P。
 *   B. 登录链路（新版 2600037000 + UserId/UserToken 头）→ rateType=4 蓝光 1080P，
 *      需钻石会员；非会员服务端返回 TIPS_NEED_MEMBER 且不下发地址，
 *      脚本自动降到 720P，再失败回退 A 链路，不会黑屏。
 *
 * 原理：时间戳双 md5 签名请求咪咕 playurl → 解析 puData → ddCalcu
 *       → curl 跟随 302 → 挑最高码率变体 → 分片直连咪咕 CDN。
 * 签名每次播放动态生成，无写死签名/无过期问题。
 *
 * 用法（订阅每行一条）：
 *   咪咕CCTV1,javascript://<本文件地址>?id=1
 *   咪咕辽宁卫视,javascript://<本文件地址>?id=31
 *   ...（id=1~84 见下方 MG_CH）
 * 也可给别名：?id=cctv1 / ?id=lnws 等（见 MG_ALIAS）。
 * ============================================================ */

/* ---- 登录凭证（两个都留空 '' 则只走免登录 720P）----
 * 取自浏览器已登录会话的 cookie `userInfo`：
 *   {"userId":"...","userToken":"...", ...}
 * 有效期几天到几周；过期后 1080P 会被服务端拒绝，脚本自动降 720P。
 * 重新获取：在本目录运行  python _edge_cdp_cookie.py
 */
var MG_USER_ID = '966845902';
var MG_USER_TOKEN = 'nlps8378FF2D138F612C5538';

/* 目标清晰度：4=蓝光1080P(需钻石会员)  3=高清720P */
var MG_RATE = 4;

/* ---- 纯 JS MD5（本地播放器无 CryptoJS 时兜底）---- */
function mgMd5(str) {
  function add(x,y){var lsw=(x&0xffff)+(y&0xffff);var msw=(x>>16)+(y>>16)+(lsw>>16);return (msw<<16)|(lsw&0xffff);}
  function rotl(x,n){return (x<<n)|(x>>>(32-n));}
  function cmn(q,a,b,x,s,t){return add(rotl(add(add(a,q),add(x,t)),s),b);}
  function ff(a,b,c,d,x,s,t){return cmn((b&c)|((~b)&d),a,b,x,s,t);}
  function gg(a,b,c,d,x,s,t){return cmn((b&d)|(c&(~d)),a,b,x,s,t);}
  function hh(a,b,c,d,x,s,t){return cmn(b^c^d,a,b,x,s,t);}
  function ii(a,b,c,d,x,s,t){return cmn(c^(b|(~d)),a,b,x,s,t);}
  var x=[], len=str.length, i;
  for(i=0;i<len;i++) x[i>>2]|=((str.charCodeAt(i)&255)<<((i%4)*8));
  x[len>>2]|=0x80<<((len%4)*8);
  x[(((len+8)>>6)<<4)+14]=len*8;
  var a=1732584193,b=-271733879,c=-1732584194,d=271733878;
  for(i=0;i<x.length;i+=16){
    var oa=a,ob=b,oc=c,od=d;
    a=ff(a,b,c,d,x[i],7,-680876936); d=ff(d,a,b,c,x[i+1],12,-389564586);
    c=ff(c,d,a,b,x[i+2],17,606105819); b=ff(b,c,d,a,x[i+3],22,-1044525330);
    a=ff(a,b,c,d,x[i+4],7,-176418897); d=ff(d,a,b,c,x[i+5],12,1200080426);
    c=ff(c,d,a,b,x[i+6],17,-1473231341); b=ff(b,c,d,a,x[i+7],22,-45705983);
    a=ff(a,b,c,d,x[i+8],7,1770035416); d=ff(d,a,b,c,x[i+9],12,-1958414417);
    c=ff(c,d,a,b,x[i+10],17,-42063); b=ff(b,c,d,a,x[i+11],22,-1990404162);
    a=ff(a,b,c,d,x[i+12],7,1804603682); d=ff(d,a,b,c,x[i+13],12,-40341101);
    c=ff(c,d,a,b,x[i+14],17,-1502002290); b=ff(b,c,d,a,x[i+15],22,1236535329);
    a=gg(a,b,c,d,x[i+1],5,-165796510); d=gg(d,a,b,c,x[i+6],9,-1069501632);
    c=gg(c,d,a,b,x[i+11],14,643717713); b=gg(b,c,d,a,x[i],20,-373897302);
    a=gg(a,b,c,d,x[i+5],5,-701558691); d=gg(d,a,b,c,x[i+10],9,38016083);
    c=gg(c,d,a,b,x[i+15],14,-660478335); b=gg(b,c,d,a,x[i+4],20,-405537848);
    a=gg(a,b,c,d,x[i+9],5,568446438); d=gg(d,a,b,c,x[i+14],9,-1019803690);
    c=gg(c,d,a,b,x[i+3],14,-187363961); b=gg(b,c,d,a,x[i+8],20,1163531501);
    a=gg(a,b,c,d,x[i+13],5,-1444681467); d=gg(d,a,b,c,x[i+2],9,-51403784);
    c=gg(c,d,a,b,x[i+7],14,1735328473); b=gg(b,c,d,a,x[i+12],20,-1926607734);
    a=hh(a,b,c,d,x[i+5],4,-378558); d=hh(d,a,b,c,x[i+8],11,-2022574463);
    c=hh(c,d,a,b,x[i+11],16,1839030562); b=hh(b,c,d,a,x[i+14],23,-35309556);
    a=hh(a,b,c,d,x[i+1],4,-1530992060); d=hh(d,a,b,c,x[i+4],11,1272893353);
    c=hh(c,d,a,b,x[i+7],16,-155497632); b=hh(b,c,d,a,x[i+10],23,-1094730640);
    a=hh(a,b,c,d,x[i+13],4,681279174); d=hh(d,a,b,c,x[i],11,-358537222);
    c=hh(c,d,a,b,x[i+3],16,-722521979); b=hh(b,c,d,a,x[i+6],23,76029189);
    a=hh(a,b,c,d,x[i+9],4,-640364487); d=hh(d,a,b,c,x[i+12],11,-421815835);
    c=hh(c,d,a,b,x[i+15],16,530742520); b=hh(b,c,d,a,x[i+2],23,-995338651);
    a=ii(a,b,c,d,x[i],6,-198630844); d=ii(d,a,b,c,x[i+7],10,1126891415);
    c=ii(c,d,a,b,x[i+14],15,-1416354905); b=ii(b,c,d,a,x[i+5],21,-57434055);
    a=ii(a,b,c,d,x[i+12],6,1700485571); d=ii(d,a,b,c,x[i+3],10,-1894986606);
    c=ii(c,d,a,b,x[i+10],15,-1051523); b=ii(b,c,d,a,x[i+1],21,-2054922799);
    a=ii(a,b,c,d,x[i+8],6,1873313359); d=ii(d,a,b,c,x[i+15],10,-30611744);
    c=ii(c,d,a,b,x[i+6],15,-1560198380); b=ii(b,c,d,a,x[i+13],21,1309151649);
    a=ii(a,b,c,d,x[i+4],6,-145523070); d=ii(d,a,b,c,x[i+11],10,-1120210379);
    c=ii(c,d,a,b,x[i+2],15,718787259); b=ii(b,c,d,a,x[i+9],21,-343485551);
    a=add(a,oa); b=add(b,ob); c=add(c,oc); d=add(d,od);
  }
  var hex='0123456789abcdef', out='', arr=[a,b,c,d];
  for(var j=0;j<4;j++) for(var k=0;k<4;k++){
    var byte=(arr[j]>>>(k*8))&255;
    out+=hex.charAt((byte>>4)&15)+hex.charAt(byte&15);
  }
  return out;
}
function mgMD5(s){ return mgMd5(''+s); }

/* ---- 频道表 id -> pid（2026-12-12 全量实测，95 条可播）----
 * 校验方法：对每个 pid 调 playurl(rateType=3)，确认服务端下发 url，
 * 再用 CDN 路径名（/migu/kailu/<代号>/）核对台名，纠正了原表 3 处错标。
 * 已剔除实测返回 400「节目已下线」的 15 个台（见文件末尾 MG_DEAD）。
 */
var MG_CH = {
  // ---- 央视 1-28 ----
  '1':['CCTV-1综合','608807420'],'2':['CCTV-2财经','631780532'],'3':['CCTV-3综艺','624878271'],
  '4':['CCTV-4中文国际','631780421'],'5':['CCTV-5体育','641886683'],'6':['CCTV-5+体育赛事','641886773'],
  '7':['CCTV-6电影','624878396'],'8':['CCTV-7国防军事','673168121'],'9':['CCTV-8电视剧','624878356'],
  '10':['CCTV-9纪录','673168140'],'11':['CCTV-10科教','624878405'],'12':['CCTV-11戏曲','667987558'],
  '13':['CCTV-12社会与法','673168185'],'14':['CCTV-13新闻','608807423'],'15':['CCTV-14少儿','624878440'],
  '16':['CCTV-15音乐','673168223'],'17':['CCTV-17农业农村','673168256'],
  '18':['CCTV-4欧洲','608807419'],'19':['CCTV-4美洲','608807416'],'20':['CGTN','609017205'],
  '21':['CGTN纪录','609006487'],'22':['CCTV发现之旅','624878970'],'23':['CCTV老故事','884121956'],
  '24':['CCTV西班牙语','609006450'],'25':['CCTV法语','609006476'],'26':['CCTV阿拉伯语','609154345'],
  '27':['CCTV俄语','609006446'],'28':['CHC影迷电影','952383261'],
  // ---- 卫视 29-45 ----
  '29':['东方卫视','651632648'],'30':['江苏卫视','623899368'],'31':['北京卫视','630287636'],
  '32':['辽宁卫视','630291707'],'33':['河北卫视','962042070'],'34':['江西卫视','783847495'],
  '35':['河南卫视','790187291'],'36':['陕西卫视','738910838'],'37':['大湾区卫视','608917627'],
  '38':['湖北卫视','947472496'],'39':['吉林卫视','947472500'],'40':['青海卫视','947472506'],
  '41':['海南卫视','947472502'],'42':['中国农林卫视','956904896'],'43':['兵团卫视','956923145'],
  '44':['宁夏卫视','738910535'],'45':['三沙卫视','961023778'],
  // ---- 上海 / 南京 46-51 ----
  '46':['上海新闻综合','651632657'],'47':['上海第一财经','608780988'],'48':['上视东方影视','617290047'],
  '49':['南京新闻综合','838109047'],'50':['南京教科频道','838153729'],'51':['南京十八频道','838151753'],
  // ---- 江苏省级 52-59 ----
  '52':['江苏城市频道','626064714'],'53':['江苏国际','626064674'],'54':['江苏教育','628008321'],
  '55':['江苏影视频道','626064697'],'56':['江苏综艺频道','626065193'],'57':['江苏公共新闻','626064693'],
  '58':['优漫卡通频道','626064703'],'59':['江苏体育休闲','626064707'],
  // ---- 江苏地市 60-70 ----
  '60':['盐城新闻综合','639731825'],'61':['淮安新闻综合','639731826'],'62':['泰州新闻综合','639731818'],
  '63':['连云港新闻综合','639731715'],'64':['宿迁新闻综合','639731832'],'65':['徐州新闻综合','639731747'],
  '66':['南通新闻综合','955227985'],'67':['宜兴新闻综合','955227996'],'68':['无锡新闻综合','639737327'],
  '69':['镇江新闻综合','639731783'],'70':['苏州新闻综合','639731952'],
  // ---- 陕西 71-75 ----
  '71':['陕西银龄频道','956909362'],'72':['陕西都市青春','956909358'],'73':['陕西体育休闲','956909356'],
  '74':['陕西秦腔频道','956909303'],'75':['陕西新闻资讯','956909289'],
  // ---- 其他省市 / 教育 76-80 ----
  '76':['财富天下','956923159'],'77':['南方影视','614961829'],'78':['嘉佳卡通','614952364'],
  '79':['山东教育','609154353'],'80':['CETV-1','923287154'],
  '81':['CETV-2','923287211'],'82':['CETV-4','923287339'],
  // ---- 咪咕自制轮播 / 影视 83-93 ----
  '83':['红色轮播台','713600957'],'84':['新片放映厅','619495952'],'85':['经典香港电影','625703337'],
  '86':['军事迷必看大片','617432318'],'87':['咪咕24小时体育台','654102378'],
  '88':['新动力量创一流','713589837'],'89':['赛事最经典','646596895'],'90':['高清大片','629943678'],
  '91':['最强综艺趴','629942228'],'92':['经典动画大集合','629942219'],'93':['智慧养老','713591450'],
  // ---- 熊猫 94-95 ----
  '94':['熊猫频道01高清','609158151'],'95':['熊猫频道2','608933640']
};

/* 实测不可播的台（服务端 400「节目已下线」/ 403「节目播出调整」），
 * 咪咕侧无流，写进订阅只会黑屏，故不占 id。若日后恢复，把 pid 搬回 MG_CH 即可。
 *   湖南卫视 635491149     山东卫视 738910366   内蒙古卫视 738911430
 *   甘肃卫视 738910997     新疆卫视 738910476   西藏卫视 738910461
 *   广西卫视 783844132     云南卫视 783846580   贵州卫视 783845222
 *   广东卫视 608831231(403) 东南卫视 849116810(403) 海峡卫视 849119120(403)
 *   CCTV中学生 708869532   CCTV-16奥林匹克(pid 待查)
 *   CHC动作电影 644368714   CHC家庭影院 644368373  （412 仅钻石会员）
 */
var MG_ALIAS = {
  cctv1:'1',cctv2:'2',cctv5:'5',cctv13:'14',news:'14',cctv4:'4',
  dfws:'29',jsws:'30',bjws:'31',lnws:'32',ln:'32',jxws:'34',hbws:'33',
  hb:'38',hainan:'41',lvyou:'41',nlws:'42',btws:'43',nxws:'44',ssws:'45',
  cctv1hd:'1'
};

/* 免登录链路参数 */
var MG_V = '2600034600';
var MG_SALT_KEY = '2cac4f2c6c3346a5b34e085725ef7e33migu';
/* 登录链路参数（新版客户端） */
var MG_V_LOGIN = '2600037000';
var MG_SALT_KEY_LOGIN = '3ce941cc3cbc40528bfd1c64f9fdf6c0migu0123';
var MG_SALT_LOGIN = '1230024';

/* 北京时间 YYYYMMDD（ddCalcu 按日插字，必须与服务端同日） */
function mgDateYmd(){
  var d = new Date(Date.now() + 8*3600*1000);
  return ''+d.getUTCFullYear()+p2(d.getUTCMonth()+1)+p2(d.getUTCDate());
}
function p2(n){ return n<10 ? '0'+n : ''+n; }

/* puData → ddCalcu（免登录：固定 v/a，日期取第3位） */
function mgDdCalcu(puData, pid){
  var keys='cdabyzwxkl', dd='', n=puData.length, ymd=mgDateYmd();
  for(var i=0;i<n/2;i++){
    dd += puData.charAt(n-i-1) + puData.charAt(i);
    if(i===1) dd+='v';
    if(i===2) dd+=keys.charAt(parseInt(ymd.charAt(2),10));
    if(i===3) dd+=keys.charAt(parseInt(pid.charAt(6),10));
    if(i===4) dd+='a';
  }
  return dd;
}

/* puData → ddCalcu（登录链路：首位插字随 userId 第8位变化，日期取第1位） */
function mgDdCalcuLogin(puData, pid, uid, rate){
  var keys='cdabyzwxkl', words=['v','a'], dd='', n=puData.length, ymd=mgDateYmd();
  if(uid) words[0]=keys.charAt(parseInt(uid.charAt(7),10));
  if(rate===2) words[0]='v';
  if(uid.length>3 && uid.length<=8) words[0]='e';
  for(var i=0;i<n/2;i++){
    dd += puData.charAt(n-i-1) + puData.charAt(i);
    if(i===1) dd+=words[0];
    if(i===2) dd+=keys.charAt(parseInt(ymd.charAt(0),10));
    if(i===3) dd+=keys.charAt(parseInt(pid.charAt(6),10));
    if(i===4) dd+=words[1];
  }
  return dd;
}

/* 免登录 playurl 签名 URL + 请求头 */
function mgApiUrl(pid){
  var t = ''+Date.now();
  var cid = mgMD5(''+Date.now());
  var v = MG_V;
  var salt = ('000000'+Math.floor(Math.random()*1000000)).slice(-6) + '25';
  var sign = mgMD5(mgMD5(t+pid+v.slice(0,8)) + MG_SALT_KEY + salt.slice(0,4));
  var url = 'https://play.miguvideo.com/playurl/v1/play/playurl?sign='+sign
    +'&rateType=3&contId='+pid+'&timestamp='+t+'&salt='+salt
    +'&flvEnable=true&super4k=true&h265N=true&4kvivid=true&2Kvivid=true&vivid=2';
  var headers = ['AppVersion: '+v, 'TerminalId: android',
    'X-UP-CLIENT-CHANNEL-ID: '+v+'-99000-201600010010028', 'ClientId: '+cid,
    'User-Agent: okhttp/3.12.0'];
  if(pid!=='641886683' && pid!=='641886773') headers.push('appCode: miguvideo_default_android');
  return [url, headers];
}

/* 登录版 playurl 签名 URL + 请求头（身份走 UserId / UserToken 头） */
function mgApiUrlLogin(pid, rate){
  var t = ''+Date.now();
  var v = MG_V_LOGIN;
  var sign = mgMD5(mgMD5(t+pid+v.slice(0,8)) + MG_SALT_KEY_LOGIN);
  var url = 'https://play.miguvideo.com/playurl/v1/play/playurl?sign='+sign
    +'&rateType='+rate+'&contId='+pid+'&timestamp='+t+'&salt='+MG_SALT_LOGIN
    +'&flvEnable=true&super4k=true&h265N=true&4kvivid=true&2Kvivid=true&vivid=2';
  var headers = ['AppVersion: '+v, 'TerminalId: android',
    'X-UP-CLIENT-CHANNEL-ID: '+v+'-99000-200300220100002',
    'User-Agent: okhttp/3.12.0',
    'UserId: '+MG_USER_ID, 'UserToken: '+MG_USER_TOKEN];
  if(pid!=='641886683' && pid!=='641886773') headers.push('appCode: miguvideo_default_android');
  return [url, headers];
}

/* 相对路径绝对化 */
function mgResolveUrl(base, rel){
  if(/^https?:\/\//i.test(rel)) return rel;
  var m=/^([a-z]+:\/\/[^\/]+)(\/[^?#]*)?/i.exec(base);
  var root=m?m[1]:'', bpath=m&&m[2]?m[2]:'/';
  if(rel.charAt(0)==='/') return root+rel;
  var dir=bpath.replace(/[^/]*$/,'');
  return root+dir+rel;
}

/* 把 master 的变体/分片/KEY/MAP 行换成绝对地址（备用） */
function mgAbsolutize(body, base){
  var out=[];
  var lines=(''+body).split(/\r?\n/);
  for(var i=0;i<lines.length;i++){
    var line=lines[i];
    if(!line) continue;
    if(line.charAt(0)==='#'){
      var km=/URI="([^"]+)"/.exec(line);
      if(km) line=line.replace(km[1], mgResolveUrl(base,km[1]));
      out.push(line);
    } else {
      out.push(mgResolveUrl(base,line.trim()));
    }
  }
  return out.join('\n');
}

/* 从已签名的入口 URL 拿到可播 m3u8 URL：
 * 跟随 302 → 多码率则挑最高带宽变体 → gslb 节点换 hlsz 兜底 → 确认能取到 m3u8 */
function mgPickStream(entry){
  // mytv.get 底层 curl -L 自动跟随 302；此步不带自定义头（gslb/hlsz 节点带 UA/Referer 会 403）
  var master='';
  try { master=mytv.get(entry)||''; } catch(e){ master=''; }
  if(!/^#EXTM3U/.test(master.replace(/^\uFEFF/,''))) return null;
  // 单层 master：入口 URL 本身即播放地址
  if(!/#EXT-X-STREAM-INF/i.test(master)) return entry;
  var lines=master.split(/\r?\n/), best='', bestBw=-1, curBw=0;
  for(var i=0;i<lines.length;i++){
    var l=lines[i].trim();
    var bm=/BANDWIDTH=(\d+)/i.exec(l);
    if(bm){ curBw=parseInt(bm[1],10); continue; }
    if(l && l.charAt(0)!=='#'){
      if(curBw>=bestBw){ bestBw=curBw; best=mgResolveUrl(entry,l); }
      curBw=0;
    }
  }
  if(!best) return null;
  // gslb 负载均衡节点的变体常返回空；先换成稳定 hlsz 节点
  if(/gslb[a-z]*\.miguvideo\.com/i.test(best)){
    var alt=best.replace(/gslb[a-z]*\.miguvideo\.com(?::\d+)?/i,'hlsztemgsplive.miguvideo.com:8080');
    var probe='';
    try { probe=mytv.get(alt)||''; } catch(e){}
    if(/^#EXTM3U/.test(probe.replace(/^\uFEFF/,''))) best=alt;
  }
  // 确认这个 URL 能拿到真 m3u8（带 ts 分片）；失败补 UA 再试
  var variant='';
  try { variant=mytv.get(best)||''; } catch(e){ variant=''; }
  if(!/^#EXTM3U/.test(variant.replace(/^\uFEFF/,''))){
    try { variant=mytv.get(best,['User-Agent: Mozilla/5.0'])||''; } catch(e){}
  }
  if(!/^#EXTM3U/.test(variant.replace(/^\uFEFF/,''))) return null;
  return best;
}

/* 登录链路：先要 1080P，服务端不给就降 720P；全失败返回 null 交给免登录链路 */
function mgResolveLogin(pid){
  var rates = [];
  if(MG_RATE>=4) rates.push(MG_RATE);
  rates.push(3);
  for(var i=0;i<rates.length;i++){
    var rate=rates[i];
    var api=mgApiUrlLogin(pid, rate);
    var resp='';
    try { resp=mytv.get(api[0], api[1])||''; } catch(e){ resp=''; }
    if(!resp) continue;
    var j=null;
    try { j=JSON.parse(resp); } catch(e){ continue; }
    var info=(j&&j.body&&j.body.urlInfo)||{};
    var url=info.url;
    if(!url) continue;                                          // 412 未开通会员 / 节目调整
    if(rate>3 && parseInt(info.rateType,10)!==rate) continue;   // 服务端降档，不冒充高清
    var pm=/&puData=([^&]+)/.exec(url);
    if(!pm) continue;
    url += '&ddCalcu='+mgDdCalcuLogin(pm[1], pid, MG_USER_ID, rate)+'&sv=10004&ct=android';
    var pl=mgPickStream(url);
    if(pl) return pl;
  }
  return null;
}

/* 免登录链路：rateType=3 高清 720P */
function mgResolveFree(pid){
  var api=mgApiUrl(pid);
  var resp='';
  try { resp=mytv.get(api[0], api[1])||''; } catch(e){ resp=''; }
  if(!resp) return null;
  var j=null;
  try { j=JSON.parse(resp); } catch(e){ return null; }
  var url = j && j.body && j.body.urlInfo && j.body.urlInfo.url;
  if(!url) return null;
  var pm=/&puData=([^&]+)/.exec(url);
  if(!pm) return null;
  url += '&ddCalcu='+mgDdCalcu(pm[1],pid)+'&sv=10004&ct=android';
  return mgPickStream(url);
}

function mgResolve(pid){
  if(MG_USER_ID && MG_USER_TOKEN){
    var pl=mgResolveLogin(pid);
    if(pl) return pl;
  }
  return mgResolveFree(pid);
}

function main(item){
  var id = item && item.id ? String(item.id) : '';
  if(MG_ALIAS[id]) id=MG_ALIAS[id];
  if(MG_CH[id]) return mgResolve(MG_CH[id][1]);
  if(/^\d{9}$/.test(id)) return mgResolve(id);   // 也可直接传 9 位 pid 试台
  return null;
}
