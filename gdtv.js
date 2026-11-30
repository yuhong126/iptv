/*
 * 广东台（荔枝网 gdtv.cn）JS 直播源 —— mytv / 酷9 原生
 * 2026-11-30 实测：18 个频道，可播直链由「刷新签名.bat」抓取写入
 *
 * ★ 为什么需要刷新器：
 *   gdtv.cn 的播放 token 由 WASM 签名 + websocket node 生成，纯 JS 环境
 *   做不到。所以由「刷新签名.bat」用真实浏览器把 18 个频道的可播直链抓下来
 *   写进下面的 GD_STREAMS。token 实测有效 >30 分钟，掉线了重新跑一次刷新器。
 *
 * ★ 播放 m3u8 必须带 Referer: https://www.gdtv.cn/（本脚本已返回）
 *
 * 用法：javascript://.../gdtv.js?id=43     id 用频道 pk 或别名
 * 兼容：mytv 返回 JSON 字符串（url + headers）；酷9 返回 {url, referer, userAgent}
 */

// ---------- 可播直链（由 刷新签名.py 自动更新） ----------
var GD_STREAMS = {
  '15': {'name': '岭南戏曲', 'url': 'https://tcdn.itouchtv.cn/live/lnxq.m3u8?t_token=66c60f0bd6426d45af971f79733bb5f4-ZTV7gcZop9xEV7cZtq1tGw%2FX1y2tyZDXXNpcUOlW5Ulcd9nmg0OG9DsLisgD%2FabuXSwCVFQr0oNaqaK0HEmdDkZSiq6ynRfXDLZU9D7%2BQr979t%2Bdt6438wb0r2koha00fylFOsqAY0S9QEhkNdM%2BYThaERzK%2B%2Bu%2FOA7Yug%2FoSp96DC55GCQm5I%2F67ZIRAB6VKhuO1zEez7i7AAihniKxRc7lSZG%2ByAi39YHBu7PQFPv7wbnn0rQAQGZg9IekbyOZZU4NaSQ4Dv5wX1E4pStxKJ8YfTZW6qX7wOWGsXkyapVqcLUNkcagvrcte1JEz2oBsec%2F7hpx3vXoEQQEYHwfrANg%2FPSUtaqEKic%2B2v7c1rs4tcSYfnHQUSz2kcdOmHaZ%2BWSWvU713RcNvRBQ2T0AaQ%3D%3D'},
  '16': {'name': '4K超高清', 'url': 'https://tcdn.itouchtv.cn/live/gdzy.m3u8?t_token=2ab915cefa87dcbee67226f8e599a244-CEe%2FpN4KqVdeCKratjtsxYl4aWmCTVDhn77GA6zkRcTWa2jpCnX54XW8Ot4MNq1ov12YKKeNxpbiKdF8HpFfCCvpGPpB7%2FMlXlm3YmOeAGdWBKgUaI6t5Yo4XBG57Llm7S970GWyLq7Tru3OaQCdsxhw2XZ4FHRX8AYAUlgf7q%2B5iJ6rul76GtOaPoAumGP4%2BBmbqK43SDJcSDiS5VYUdNWBlbEzyl030ZQjVLyndiOol8GidJmmjCZUleJ1KN9xCXye%2F%2BOQOgK0jm5rYIq1vqaUbx6LV74LY9mMsOUYF7Py6oWp3ODg1tg7bBtCt7JnQBYekmuCRTbRK1WkZSWr%2FN8Qg9l3NulxkYO0V6Uxi7MqhYn7PZeuWcV3%2BlJHU88CIOwsqNz2CkV6YoY7NeDU%2FWYmJyrlkVlON%2BdrmgobYD4%3D'},
  '42': {'name': '南方购物', 'url': 'https://tcdn.itouchtv.cn/live/nfgw.m3u8?t_token=ac138daa8262f011967f4c2abbaacad2-AivcMiSdUjPBUpNi011cB6jRvg96ksdRiBklTcs%2ByACbAh6byARW2COG2HSeU6FlM5MI3seJOP0uVayfuwRmg0MWlEZb%2BV%2FCjSnou0DBFiRaPs7u0gcOLm2%2BVMswPXMgY1sGmXct9R4Der0Oym%2BBCD%2Bs6O4QPHw0Y6qOnQ00nfiTARKEFpBhIuEsGwqHl8hozJn9EuLGxR%2BfNYR9pdBP8WmZX0PF53d6Z%2B4xjMexjPot0inb9u%2B8OH8OLu04kdcGCQK76uGeUq5KapcclvaGuhlB%2B9AhNRWR5037DRHyJFCOa7OPIq3k6EhKsa%2BJi9T7AraCB0spufNsoxdzfk9ve9V9UIVkgXA%2FAfZ8ywQMO3P%2Fxt7FdjSOChm7TwO3b3jO2PJBvu9H2Chz0VuMYahVpw%3D%3D'},
  '43': {'name': '广东卫视', 'url': 'https://tcdn.itouchtv.cn/live/gdws.m3u8?t_token=629ff077c27acef76c19996243a542f6-cFD77KhcBbT0r2vgxT0yJAZYigLBgHQE0IhZLv5SyrWz6Yop%2BQdqufK%2FgQ9SW9SRAa%2F2qUes34LLJinD8OKISDR3U70nBXVArJhT3sWJX6fV7yHPPFs0FYsPVyEyTcTHB1GVQCzHeOzrxss4TrePucFES3FUjktHLfqER7oYrLAOzURKhXGl3fZSLd0G7yg412d9HWFiJGNVT2PXbyjYNxVwqwvwHrTQtdNr8CdqvK30OJbXByeFjJzKBSOzXg9X2K7X6YSSgXDpvTsdcjbZ20ve3gpqUe7LACmeZnhVB%2FnX6zgOb88%2FTaZvD5BhorNkFoPmUP9v8oO7HJ59UFUdWKGSs7brehnWq6mc%2BKFh83WQua98eOyS%2BAIxlu%2BHDuQc%2B7B%2BP%2B%2Fh%2FkLLxxUHEljwaJI964xg%2B44pQKDE3HlV4VU%3D'},
  '44': {'name': '广东珠江', 'url': 'https://tcdn.itouchtv.cn/live/gdzj.m3u8?t_token=030cb2587f5eb3a46acc05fb750b0fdd-DylE02ZFFUmSvcy2%2FzoWWQ12niB9Nr15Gm7pw6iTXCVOBWeeD1FUotsHPIax2YE8Wb2CsYebu%2Fxq3fJ2v%2Bnf2z1FcFYI4b73AhFrnrFTHWMCIk78IFdjQhJYL%2BSy7LLzKvQtW0hS54lSwPQe42rTOtGTiJRA%2B7b1P%2F3IhHH3Rj%2FvJoyfeV1jDgk4Wqa2LRChUhzKzc5V5wtDGdCU1dsdv6D4Pd3geXZoJI%2FnaqxO2t1yq96GiBY4TvlvlQMQcwbSzhGTiZkwxuj4AHW4L%2F1t0ipS%2FiBw3xGMLWtzJ%2BNYn2A88akI8ONtj6s4IT3NozHxyW%2FTNEpgJpWeAamrlsE9bNr%2Fj6WpJK4i76ZoiWPKYxFU%2FqI27f%2FaDSsQ%2F%2FY8qUcSZbKR0MLeS%2Bh%2BcHGkDbNVzc5xYbF%2FDu5Swh4tEtorQXA%3D'},
  '45': {'name': '广东新闻', 'url': 'https://tcdn.itouchtv.cn/live/xwpd.m3u8?t_token=28f6e5348f4e66d78b79cf424061cee3-3a9mJhBuf1qPfuiyXc951PbWZPqm93MFSDqEAcVAmgbHzHZxuJu2TWmFH%2FN44%2FJgrD6B%2FMaWIszvF1GXAPE4lEEsmPuG8S8Avo8EaKkWcbypIP9yG%2Bp1Mg5JeWbaifm7dauVNqHSRcOw0QjfmuW%2FuJU%2Bz%2B25pp5PhAsXdVJDvCSTumOZ9gBeH%2BNeVCUVpgNAb7a9JTlHMSlmwiRnj8yzmGMLzXjVM9EPo5PrF1CkV%2FyWAoP2x4mImOIMbSxg9yWHHP4YUq%2BXo7ADHMMOqd17hcNB1sR6LAZxQ%2Fb33HP6nN%2B3sWnxG6FP7Vf3CbAaIt9hX8A029L%2ByaxeLlw6q%2FJvJhRmV4DUT7HDWDa7eU2QAlafW6JPuxLhB852Zc4L3jmCB4JyAPD9GffxmuFlA5EYntZPTxI3kBbMbvs1fBmJTUE%3D'},
  '46': {'name': '大湾区卫视海外版', 'url': 'https://tcdn.itouchtv.cn/live/gdgj.m3u8?t_token=c6691ac7e6968670198d1d7879c0ebe8-wKEse7GKGqbfVKlPMrunvPtGYzEA%2BAI%2B%2BYGVlHXf9Js71eiCXTk0Hx729IXSrEGTsO4v2J1A7h8UzkcidIm98djQ1YnuS43BOnZF7CzkaZp62ZWoOQJNN7t38K71Nksr0Gp6xo7JYXFofSrW%2F6KPkIefn%2FAN5kTfKeO6a2CGw59R3FclVclWUrlqzQXFeQN1AtcaY4OZWIcaTIiYcfnIVE2IL2uqllKR7WxGqsCsyQPaG%2FWfc3lNt%2FrsSZA0cIbni3M6%2Fyog%2Bwtv8V4WsijybIRIi91ZCuKNWqO4nICvmUBb%2BkJnDrt8%2FpSe9V9I13wh37K%2FPJjN6vCg3IqnxGL11%2BI4C7UZqIUWYuR2AP9%2B79xXUKk25ZV2yZgOpq2OSsZ0RQIrHp2HVNaIAkrqBK7y0fXpp%2FX7BGB35NSq9M9Yp2U%3D'},
  '47': {'name': '广东体育', 'url': 'https://tcdn.itouchtv.cn/live/gdty.m3u8?t_token=e2c4d0e4b62e19472faa60e09b137f52-YbkeG%2FIljlLs4cm%2BNcXfvSo%2Fv9ifh%2Bt63aXY6nc9j5x4xEcsX3TcAHl%2FwajZjOuHc8QJEOZGHywwTUPc45j%2F4HckiU4zAXlzqlYETaDNkaeQCKtBDcAffeEiRWqSHPWfo4N4JRIAK1%2BtdHtor8K4VpPxvM5wKyxYkP7pXbYy2MNB%2BJtR7AC5IaTHooaOLS0BgmNQrREehdBvYLOb9x1DakB1r9thLmA%2B61RjEW9SJkD74CRwauqFBKYB5Gn8i6Y%2FjzqdBfl26qnvOCzmasENFXSNu6SVnI1cdbYJhw3nDSi6qHnngiBdHRbEh8JS6HS9WXwvPkZxWQYNFNys2vSgTluziahne0MWEs0mNKnelt2SQbSHdCN8l9sm9o65ooGdF59RrBVKbm2O%2FgQLCyugo3MxMkBUkhK%2BXnJomRQ0KDs%3D'},
  '48': {'name': '广东民生', 'url': 'https://tcdn.itouchtv.cn/live/gdgg.m3u8?t_token=b92b716e4684d6a24a5af37c214250da-UOLyRf1tPamDq5OO91q43e2KZTlpi4V1XDwZHcm7o0dLqGggCrjKryo6RXv%2Bjh6VVXdjZIgmHQJDAiafuNwXtWPkw3yW%2B8fCj4dSR4VaIT1ZzmQRimj9VysZHcIPa9yGqM1mAOUVkRFWLaZkBSYQHaBv4%2FTF2frXypekCmVF%2BLLU4levV7RkYYvVhVU9HMCmq3xzh6Kpfm%2F4v6UtSuqm52OfYX%2FszoANJe2ayq0q%2FHvsCLwk2BHjqrZY%2BFekhHvMuBPqk8vaWcRqKzSt3DZobSi4fMPCm%2Bb4EJPetFhX1g28EWRNTkqNIFEUdtOYkFnmu%2BTbPiY2kDHITXz%2BkMi88unuL0sKYQrV4UskZR3OgX3sIhQCLT6TWomv5BU%2B8p7NjTkHnHhBtKtZZCBeno9Hdjs0CqxblWJ3NWxiXB4DDuU%3D'},
  '51': {'name': '大湾区卫视', 'url': 'https://tcdn.itouchtv.cn/live/nfws.m3u8?t_token=5f199b19fcc69bada5d24a5a165cfe66-9xQBGiH8QdFHiB%2BCpVbRyhlL9HtRDPFHI5qE1kiPBlAFiIUc%2BWtRmvOXRw2mvY3KKhFWp2WHkZxIBwXbhiEmj8NFazgR%2BJII4f8H3F6sCmhBDIrcfh4jDJ44wKYZb%2FgZt6INN9JebBi4SfsbSPyfMTwPUdOtCEDqmccNWuSt6GAJIasHKPnujcmrSqBx%2F7A1RCiumcs%2BqDLnQadUjdR9KhD6CkQvXg%2Bh0aj2H1gdVwpqPh6SguF23mSkPE7YvatlkQ3YYoIP4B3%2BoNms5Lp2on31oSt48dbDe2SRHvUtu94w4b3imlkvWI9jBWD%2F2mEX7fpyEJiWV9LdMR3OhLxMX7idPf7roQLmKyZf8B%2Bm96ynSEgGIaX1%2F6Qa4sJRxr2G16lHcZXtRg6HuUc0EiUAq6u2yqb7zdd5y%2BNciYalD3w%3D'},
  '53': {'name': '广东影视', 'url': 'https://tcdn.itouchtv.cn/live/gdys.m3u8?t_token=771490e283188db10f40a6a3ff590d7c-IgRQq%2BrtA7G8MHVdJvbNWno0jjdt6dW3mYgcXvEqtQoeuHrGsBAKxPOmkV%2FrEvXCs6VTMkEDHgrZD0ENZwcYSicUb2ZG33fDLbTCO9SB5NfsWGKjCZi9%2Fne%2FiUDyJl04FuhXlp%2FoK3dCJoCNcoBHzA16MG%2F1PlhHkkvBF7Ixr6IFBWduRZK8bQCOMIC8rlZUrPAkMVIb%2BBfoszBRzYZ0BU5eqQv9bWKyz685h8IvaMIfSI6O3ZvkYNpqrykVTtTSPG5KlIOnThtqOzbtSj%2FkZ%2BGwhIWWBdn0%2B%2Bg4j18s2P9qf6FieJ5azh6fB%2BjDxmSnz1%2F15lTpBiU%2B3nZ2PMIDT8TWwpM1FcPiAHoYSpPSi88nUdupq9NUI35SYSlVGFuZrE5%2BHhLWb6qt3FkepDyYTWihKUUEtwmzpFHjBhDjg5s%3D'},
  '54': {'name': '广东少儿', 'url': 'https://tcdn.itouchtv.cn/live/gdse.m3u8?t_token=3bfc5c49b302f602d46d4a7bbfed3d26-jbaJVy4KNVhwpWh1EM8vTitovT2SOPSvFe6FNTQvf3atzyYU6GrpIKMCGhMRzgetGlWQGELK%2BG1PEmz41nl6wpm6M%2F9Mt1FziTp6qBCbGLPCshFXERSHCFRpPd6%2Fs9fAlpi%2FEz2GipQNgRo%2Bbw%2F9EpiP0nwYIqAtq6JMxa42CEtVOE2GdqXkSmlnpsgtLi%2B57yc67%2FixKacLmE%2F8TKdavpen6Om7j6%2BBJG3NJT7jj9HmjtW7nYWXloNVH%2F1cnGWTuZTg%2FZS1Avw2si5QIB1Y3bCR9o%2F5Oyf3jftt3hsS5yjzb3rq77m4h7qi0lxBKJKlDDdEtNPb1%2B4g4il0vSjsmw%2FLCnWZL%2BVAJxTPyDNKENDnpKyeln4yi1l%2FMOu04EupuZNZwWSskYLGQ8LT136raMcrIUkMEUw12L55g76Js6Q%3D'},
  '66': {'name': '嘉佳卡通', 'url': 'https://tcdn.itouchtv.cn/live/jjkt.m3u8?t_token=565f83d7ee4920ff77172f6299762c6a-h7jsciHmt9pn1KDTQ4VCEBOr33DvNbE0mm7SZUsGZxWc4S3j8n0WEl7p2mwULfxuFvCBw%2FJbmsJt3Y5CBJ%2BKT%2FAwaQnDfu8zMIEsQ18rM7bC584rMtdr6fvVGkm81t8jH8uB%2F66omdzAlzPzG8F97hGzsYy0ktnM4Wh8hIeNudfhKlVjjTz3JuvZra%2FnTQfjnTBtmiIKVe4s%2BiWZfVIOA4hs8uW1nOqZ8RNZgoDUKxN5G9PmIvnfhQYeiNNFMHyPJg39yrLPhEVHdjBhoqmv13DMSuU%2FornL1R7YKwof5SNO5Exjp9a9AJFPJ5f9ORmUSthncm5mKb9Q1Vkx4tV4oH4u80nWBz%2BCVkHhoHWJQOoL2%2FJXdu3Y1HC88ZKE0VXil9tDsDCKZPEkYBlQihccpW%2FccByh%2FjbtWSLYabLaD5I%3D'},
  '74': {'name': '广东移动', 'url': 'https://tcdn.itouchtv.cn/live/ydpd.m3u8?t_token=b2a006504545a6833330cd5461a620ec-pkDlmMQFrbuxXQljKsGOn9o4y9eE4jzMGO%2FcHG8V0kQp0Y%2B8UDXcugutkZ99jgCLDoJuEu8EYmTURM6TcvVywWwHrOBT1gWfHv%2Br4Vt3g52%2FFyqHPSnfttyvqjGW1uyhN0fiWwV8GdjqNwW45dpRLwlH9M%2FmzB9B9P3shzcBdlylKFkG3Ht1AfFRY5fllIguY2HzR7%2FRK5AIXMKzxR1euIdesVOq3AJ4%2FMjQD0Pi27tP6QE5CyGY5iYau5NJl27wwXJ02EGRp3HgfAi92%2BHdYjyFBksQz2erV3rH6aUq%2BCsTF3M9nl6Jh4gG%2FkCmmkWXBcOqXc53YPnWC8zp3RORwyJH3zx%2BBSEPFsgFyrakUfw2BsIGS0UrqSq10G4ahWDu74ec%2BqCSLOn%2Brd67udfCpg%3D%3D'},
  '94': {'name': '纪录片', 'url': 'https://lbplay.grtn.cn/live/jilupian.m3u8?auth_key=1796019873-0-0-fbc10008cf0be15092909a4e31bd38f3'},
  '99': {'name': '健康', 'url': 'https://tcdn.itouchtv.cn/live/health.m3u8?t_token=a7c7f711720b6dba33fce8403706b957-MMR%2B9V7o%2FfsEvihb8c6PB54OXAgSJsdxMVzfpCPRdJqIsYagmb5HBb8paqx7H1Lv58mU2eB%2BmJ9w3OG65%2BQ3TKFYXp5pQcCemOYSCWqz%2FiLPUHBRKFXxgg3Q%2BhsYrpx4dVf53rhDt3q7mGs8fGP0Tou2C15I0Az7vgGhgZ7NiBrMsGDCBXlOdDoRxK1ePQl9x5P3CcNlJZyxu7FrxsFt6tAfhzlcwdYJqQX0NQr95pThUHh2tkxmqS60VmuNWKydB%2FFtdfXOUpfcLb91MfZ%2BGRFay5A%2F7%2FxQwZA%2B9z6i%2FYEtfST69%2BKTda36wB9L5Kv%2BM%2Ff7Z9c2nMryoBOG501BfsjSj5OnIjHzXw06W%2BUH3D%2BCmC00V8BAhrhJUrsDfPSauCkAGSLWG7jK8GgXJOZlog%3D%3D'},
  '100': {'name': '广东台经典剧', 'url': 'https://tcdn.itouchtv.cn/live/lizhi.m3u8?t_token=5e4da652adf1197e2da0c37206dc99aa-bTZ1FAx53Atykh7hwOMIBVmPQSyWYKat3f335l8ZW5hlodNukcLOrL0le%2FQzFEDvsYF9lF%2FUnb9mZ%2FX%2FBBBnCEHmPV5V3RR%2F28jououOyU8%2FdaEhxWyc2VsMQLLqypCjwjMUXy4G2txxMBnK0TSaLv%2BYQP%2Flp4RMtnlpsYD6%2B5P8zHi9ZUXACD0mfireIJfQlc%2FvO2Lg0AfTiujDKl5Y0QtMblXPsZvbYdUJpNQfcPh2GT%2F5AMTLWCTry64xKKEqI%2FLcgOGmgJM9UU5ud2Pf%2FvxoBSH3dcrqT6JYXw%2FCHrCNSvtf7HliA8ACGlNbdpFsGNT0vUyW7K6sxJDIRze0iBV3q%2Bxop3IylTs1enzBDH%2BW3ZSwYQc2Bf9EvZBMBzztdnhlLHUPZVyMxq02IOgwyQ%3D%3D'},
  '102': {'name': 'GRTN生活', 'url': 'https://tcdn.itouchtv.cn/live/life.m3u8?t_token=6280ea8128013104a3b14657fc0b47c8-jNF5fpY%2BNMZxfLFPR138q%2FVxMIlBQDXaT3SjYTMcTU%2F89qruzie7sBnExLfTatf1sRYkqcEuzXM1%2FgX2BaTEhkzB8dQ%2BJ28QoFYe%2F2ZNg1bsKNlrzxlJFOm%2Fiu3evYv2ERbpVo54%2FpabgEDS3bkEtwd2WELuIylfH%2FbbvA%2Fv7pRGN0pYCLzBxFfC1LX7q8NNheiRReY6AIhRoSqdgc9i1OQ%2BATbj6sHUOJ4gC6AyStBO2d4IfKBAn2Ht8WiU7lfpKNtejSt2t409K2%2BNHyGwlm%2FMaP0EdjZ48QxLDxQ3K%2F6yV3sORtdim9JV3PNQPBT8C7KQZLrGbrJSQaVWDE3g3g7P2NeTyiVOkSscWIIOPhzuelWBMQXkwkC9%2FZiAJEnzVcSl2cMQa2bhrLiptsDVNQ%3D%3D'},
};
var GD_REFRESHED = '2026-11-30 13:53:49';

var GD_IS_KU9 = (typeof ku9 !== 'undefined');
var GD_REFERER = 'https://www.gdtv.cn/';
var GD_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36';

// 别名 -> pk
var GD_ALIAS = {
  'ws':'43','gdws':'43','guangdongweishi':'43','广东卫视':'43',
  'zj':'44','gdzj':'44','广东珠江':'44',
  'xw':'45','xwpd':'45','广东新闻':'45',
  'ty':'47','gdty':'47','广东体育':'47',
  'ms':'48','gdgg':'48','广东民生':'48',
  'dwq':'51','nfws':'51','大湾区卫视':'51',
  'dwqhw':'46','gdgj':'46','大湾区卫视海外版':'46',
  'ys':'53','gdys':'53','广东影视':'53',
  '4k':'16','gdzy':'16','4K超高清':'16',
  'se':'54','gdse':'54','广东少儿':'54',
  'jjkt':'66','嘉佳卡通':'66',
  'nfgw':'42','南方购物':'42',
  'lnxq':'15','岭南戏曲':'15',
  'ydpd':'74','广东移动':'74',
  'lizhi':'100','广东台经典剧':'100',
  'jilupian':'94','纪录片':'94',
  'health':'99','健康':'99',
  'life':'102','GRTN生活':'102'
};

function gdGetQuery(url, key) {
  try { if (GD_IS_KU9 && typeof ku9.getQuery === 'function') return ku9.getQuery(url, key); } catch (e) {}
  try {
    var m = new RegExp('(?:^|[?&])' + key + '=([^&]*)').exec(url || '');
    return m ? decodeURIComponent(m[1]) : '';
  } catch (e) {}
  return '';
}

function main(item) {
  var urlArg = (item && item.url) || '';
  var id = gdGetQuery(urlArg, 'id') || '43';
  var pk = GD_ALIAS[id] || id;
  if (!GD_STREAMS[pk] && /^\d+$/.test(id) === false) pk = '43';

  var ch = GD_STREAMS[pk];
  var m3u8 = ch ? ch.url : '';
  var stale = !m3u8 || m3u8.indexOf('PLACEHOLDER') >= 0;

  if (GD_IS_KU9) {
    if (stale) return { url: '', referer: '', userAgent: '' };
    return { url: m3u8, referer: GD_REFERER, userAgent: GD_UA };
  }
  if (stale) {
    return JSON.stringify({ error: '未刷新或 token 已失效，请运行「刷新签名.bat」', refreshed: GD_REFRESHED });
  }
  return JSON.stringify({ url: m3u8, headers: 'Referer: ' + GD_REFERER + '\nUser-Agent: ' + GD_UA });
}
