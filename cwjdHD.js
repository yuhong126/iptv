// cwjdHD.js —— 酷9 JS 版本
// 对应 PHP 脚本：saleservice.5gtv.com.cn 签名取流

const CACHE_KEY = 'cwjdHD_url';
const CACHE_TTL = 600; // 10分钟，与PHP的600秒一致

function getCommonHeaders(deviceId) {
    return {
        'charset': 'UTF-8',
        'channelId': 'cbn',
        'deviceType': '2048',
        'releaseVersion': '2.0.4',
        'releaseVersionCode': '204',
        'uId': '',
        'os': 'Android',
        'deviceId': deviceId,
        'API-VERSION': '2',
        'orgCode': '',
        'token': '',
        'isGd': '',
        'User-Agent': 'okhttp/3.14.9',
        'Accept': '*/*',
        'Connection': 'keep-alive'
    };
}

// 生成签名（模拟 PHP 的 srand(time()) + rand() 逻辑）
function generateSign(input, flag) {
    const ts = Math.floor(Date.now() / 1000);
    // JS 的 Math.random() 无法像 PHP srand 那样种子化，
    // 但签名仅用于本次请求，随机字符串本身无状态要求，因此可直接使用。
    const charset = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
    let randLen = Math.floor(Math.random() * 8); // 0-7
    if (randLen < 4) randLen += 4;

    let randStr = '';
    for (let i = 0; i < randLen; i++) {
        randStr += charset[Math.floor(Math.random() * charset.length)];
    }

    const suffix = flag ? '01234ibcp9' : '0123456789';
    const s1 = `${input}-${ts}-${randStr}-${suffix}`;
    const hexMd5 = ku9.md5(s1); // 酷9内置 md5 函数

    return `${ts}-${randStr}-${hexMd5}`;
}

function main(item) {
    // 1. 检查缓存（酷9 JS 环境通常无持久化文件系统，这里用内存或忽略缓存）
    // 若酷9支持 global 对象，可尝试用全局变量做简单缓存；否则直接跳过，每次重新获取。
    // 为保持逻辑简洁，此处省略文件缓存，直接走请求流程。

    const deviceId = ku9.md5(String(Date.now())); // 近似 PHP 的 md5(time())

    // 2. 第一次请求：获取带有 t 和 v 参数的 url
    const firstSign = generateSign('/v1/resourceProductRightsAuth', true);
    const headers1 = Object.assign({}, getCommonHeaders(deviceId), {
        'sign': firstSign,
        'Host': 'saleservice.5gtv.com.cn',
        'Content-Type': 'application/json'
    });

    const payload1 = JSON.stringify({
        resId: '30167',
        resourceStreamId: '30167'
    });

    let res1;
    try {
        // 酷9 request 签名：ku9.request(url, method, headers, body, followRedirect)
        // 注意：不同版本酷9的 request 参数顺序可能略有差异，请根据实际环境调整。
        res1 = ku9.request(
            'https://saleservice.5gtv.com.cn/v1/resourceProductRightsAuth',
            'POST',
            headers1,
            payload1,
            true
        );
    } catch (e) {
        return { error: '第一次请求失败: ' + e.message };
    }

    if (res1.code !== 200) {
        return { error: '第一次请求状态异常: ' + res1.code };
    }

    let json1;
    try {
        json1 = JSON.parse(res1.body);
    } catch (e) {
        return { error: '第一次响应JSON解析失败' };
    }

    if (!json1.data || !json1.data.url) {
        return { error: '第一次响应缺少url字段' };
    }

    const firstUrl = json1.data.url + '&t=1&v=204';

    // 3. 提取 URI（path + query），用于第二次签名
    // PHP 的 parse_url 在 JS 中可用 URL 对象替代
    let uri;
    try {
        const u = new URL(firstUrl);
        uri = u.pathname + u.search;
    } catch (e) {
        return { error: '解析firstUrl失败' };
    }

    // 4. 第二次请求：获取最终播放地址
    const secondSign = generateSign(uri, true);
    const headers2 = Object.assign({}, getCommonHeaders(deviceId), {
        'sign': secondSign,
        'Host': 'live-dispatcher.5gtv.com.cn'
    });

    let res2;
    try {
        res2 = ku9.request(firstUrl, 'GET', headers2, null, true);
    } catch (e) {
        return { error: '第二次请求失败: ' + e.message };
    }

    if (res2.code !== 200) {
        return { error: '第二次请求状态异常: ' + res2.code };
    }

    let json2;
    try {
        json2 = JSON.parse(res2.body);
    } catch (e) {
        return { error: '第二次响应JSON解析失败' };
    }

    if (!json2.data || !json2.data.url) {
        return { error: '第二次响应缺少最终播放url' };
    }

    // 5. 返回最终播放地址（酷9 会自动跳转到该地址）
    return json2.data.url;
}
