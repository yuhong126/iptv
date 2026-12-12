/* ============================================================
 * 咪咕视频直播 (migu_lnss.php) → mytv / 本地播放器 通用 JS 源
 *
 * 移植自 migu_lnss.php（LNSS 261103 契约 v1 / develop202 算法）。
 * 原理：时间戳双 md5 签名请求咪咕 playurl → 解析 puData → ddCalcu
 *       → curl 跟随 302（mytv.get 底层带 -L）→ master 挑最高码率变体
 *       → 分片/KEY/MAP 绝对化，分片直连咪咕 CDN（免 UA 免 Referer）。
 * 签名每次播放动态生成，无写死签名/无过期问题。
 *
 * 用法（订阅每行一条）：
 *   咪咕CCTV1,javascript://<本文件地址>?id=1
 *   咪咕辽宁卫视,javascript://<本文件地址>?id=31
 *   ...（id=1~84 见下方 MIGU_CH）
 * 也可给标题但用别名：?id=cctv1 / ?id=lnws 等（见 MIGU_ALIAS）。
 * ============================================================ */

/* ---- 纯 JS MD5（复用新疆源实现，本地播放器无 CryptoJS 时兜底）---- */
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

/* ---- 频道表 id -> pid（与 migu_lnss.php 一致）---- */
var MG_CH = {
  '1':['CCTV-1综合','608807420'],'2':['CCTV-2财经','631780532'],'3':['CCTV-3综艺','624878271'],
  '4':['CCTV-4中文国际','631780421'],'5':['CCTV-5体育','641886683'],'6':['CCTV-5+体育赛事','641886773'],
  '7':['CCTV-6电影','624878396'],'8':['CCTV-7国防军事','673168121'],'9':['CCTV-8电视剧','624878356'],
  '10':['CCTV-9纪录','673168140'],'11':['CCTV-10科教','624878405'],'12':['CCTV-11戏曲','667987558'],
  '13':['CCTV-12社会与法','673168185'],'14':['CCTV-13新闻','608807423'],'15':['CCTV-14少儿','624878440'],
  '16':['CCTV-15音乐','673168223'],'17':['CCTV-17农业农村','673168256'],'18':['CCTV发现之旅','624878970'],
  '19':['CCTV老故事','884121956'],'20':['CCTV中学生','708869532'],'21':['CGTN纪录','609006487'],
  '22':['CCTV西班牙语','609006450'],'23':['CCTV法语','609006476'],'24':['CCTV阿拉伯语','609154345'],
  '25':['CCTV俄语','609006446'],'26':['CHC影迷电影','952383261'],
  '27':['东方卫视','651632648'],'28':['江苏卫视','623899368'],'29':['广东卫视','608831231'],
  '30':['北京卫视','630287636'],'31':['辽宁卫视','630291707'],'32':['河北卫视','962042070'],
  '33':['江西卫视','783847495'],'34':['河南卫视','790187291'],'35':['陕西卫视','738910838'],
  '36':['大湾区卫视','608917627'],'37':['湖北卫视','947472496'],'38':['吉林卫视','947472500'],
  '39':['青海卫视','947472506'],'40':['东南卫视','849116810'],'41':['海南卫视','947472502'],
  '42':['海峡卫视','849119120'],'43':['中国农林卫视','956904896'],'44':['兵团卫视','956923145'],
  '45':['宁夏卫视','738910535'],'46':['三沙卫视','961023778'],'47':['黑龙江卫视','738906901'],
  '48':['上海新闻综合','651632657'],'49':['上海第一财经','608780988'],'50':['南京新闻综合频道','838109047'],
  '51':['南京教科频道','838153729'],'52':['南京十八频道','838151753'],'53':['江苏城市频道','626064714'],
  '54':['江苏国际','626064674'],'55':['江苏教育','628008321'],'56':['江苏影视频道','626064697'],
  '57':['江苏综艺频道','626065193'],'58':['公共新闻频道','626064693'],'59':['优漫卡通频道','626064703'],
  '60':['盐城新闻综合','639731825'],'61':['淮安新闻综合','639731826'],'62':['泰州新闻综合','639731818'],
  '63':['连云港新闻综合','639731715'],'64':['宿迁新闻综合','639731832'],'65':['徐州新闻综合','639731747'],
  '66':['南通新闻综合','955227985'],'67':['宜兴新闻综合','955227996'],'68':['溧水新闻综合','639737327'],
  '69':['镇江新闻综合','639731783'],'70':['陕西银龄频道','956909362'],'71':['陕西都市青春频道','956909358'],
  '72':['陕西体育休闲频道','956909356'],'73':['陕西秦腔频道','956909303'],'74':['陕西新闻资讯频道','956909289'],
  '75':['财富天下','956923159'],'76':['广东珠江','639731952'],'77':['广东影视','614961829'],
  '78':['嘉佳卡通','614952364'],'79':['红色轮播台','713600957'],'80':['新片放映厅','619495952'],
  '81':['经典香港电影','625703337'],'82':['军事迷必看大片','617432318'],'83':['咪咕24小时体育台','654102378'],
  '84':['新动力量创一流','713589837']
};
var MG_ALIAS = {
  cctv1:'1',cctv5:'5',cctv13:'14',news:'14',lnws:'31',ln:'31',gdws:'29',gd:'29',
  jxws:'33',cctv1hd:'1'
};

var MG_V = '2600034600';
var MG_SALT_KEY = '2cac4f2c6c3346a5b34e085725ef7e33migu';

/* 北京时间 YYYYMMDD（ddCalcu 按日插字，必须与服务端同日） */
function mgDateYmd(){
  var d = new Date(Date.now() + 8*3600*1000);
  return ''+d.getUTCFullYear()+p2(d.getUTCMonth()+1)+p2(d.getUTCDate());
}
function p2(n){ return n<10 ? '0'+n : ''+n; }

/* puData → ddCalcu（develop202：逐字符交叉拼接，按日/按频道插字） */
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

/* playurl 签名 URL + 请求头 */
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

/* 相对路径绝对化 */
function mgResolveUrl(base, rel){
  if(/^https?:\/\//i.test(rel)) return rel;
  var m=/^([a-z]+:\/\/[^\/]+)(\/[^?#]*)?/i.exec(base);
  var root=m?m[1]:'', bpath=m&&m[2]?m[2]:'/';
  if(rel.charAt(0)==='/') return root+rel;
  var dir=bpath.replace(/[^/]*$/,'');
  return root+dir+rel;
}

/* 把 master 的变体/分片/KEY/MAP 行换成绝对地址 */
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

/* 解析到最终可直接 GET 的 m3u8 URL（播放器契约：main() 必须返回 URL，不是 m3u8 文本） */
function mgResolve(pid){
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
  // mytv.get 底层 curl -L 自动跟随 302，直接拿最终 master
  // 注意：此步必须不带任何自定义头（gslb/hlsz 节点带 UA/Referer 会 403）
  var master='';
  try { master=mytv.get(url)||''; } catch(e){ master=''; }
  if(!/^#EXTM3U/.test(master.replace(/^\uFEFF/,''))) return null;
  // 基底 = 被请求 url（跟随 302 后相对路径仍指向同一目录）
  var base=url;
  // master 含多码率：挑 BANDWIDTH 最高的变体再取一层
  if(/#EXT-X-STREAM-INF/i.test(master)){
    var lines=master.split(/\r?\n/), best='', bestBw=-1, curBw=0;
    for(var i=0;i<lines.length;i++){
      var l=lines[i].trim();
      var bm=/BANDWIDTH=(\d+)/i.exec(l);
      if(bm){ curBw=parseInt(bm[1],10); continue; }
      if(l && l.charAt(0)!=='#'){
        if(curBw>=bestBw){ bestBw=curBw; best=mgResolveUrl(base,l); }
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
    // 确认这个 URL 能拿到真 m3u8（带 ts 分片）；失败则回退原 best
    var variant='';
    try { variant=mytv.get(best)||''; } catch(e){ variant=''; }
    if(!/^#EXTM3U/.test(variant.replace(/^\uFEFF/,''))){
      try { variant=mytv.get(best,['User-Agent: Mozilla/5.0'])||''; } catch(e){}
    }
    if(!/^#EXTM3U/.test(variant.replace(/^\uFEFF/,''))) return null;
    // 播放器契约：返回可直接 GET 的 m3u8 URL（不是文本本身）
    return best;
  }
  // 单层 master：直接返回其 URL（跟随 302 后的最终地址用 base 兜底）
  return base;
}

function main(item){
  var id = item && item.id ? String(item.id) : '';
  if(MG_ALIAS[id]) id=MG_ALIAS[id];
  if(!MG_CH[id]){
    return null;
  }
  var name=MG_CH[id][0], pid=MG_CH[id][1];
  var pl=mgResolve(pid);
  if(!pl) return null;
  return pl;
}
