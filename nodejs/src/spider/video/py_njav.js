// NJAV (www.njav.com) -> CatPawOpen spider
// 站点形态（2026-11-16 亲自用 curl + iPhone UA 实测，全部 200）：内容在 /en/ 路径下
// （无 /en/ 的归档 404）。列表卡 box-item（xvideos/<slug>、javcdn 缩略图、detail 真标题
// ＋ duration 时长），上游每页 12 条、?page=N 翻页，站方称 53 万部。两个站方怪癖
// （2026-11-16 实测）：① 厂牌/题材页末尾斜杠即 404（/en/tags/SIRO 200，/en/tags/SIRO/
// 404），翻页直接 ?page=N；② 搜索区分大小写，大写番号回无关结果（q=MEYD-385 回 12 部
// 无关片，q=meyd-385 精确回 1 部），蜘蛛统一把关键词转小写再查。封面两档：
// resize/ 330px 与 images/ 800px，本蜘蛛用 images/ 大图（/resize/ 换 /images/）。
// 播放链：详情 /en/xvideos/<slug> → 点播页 /vv/<slug> 里 clink() 的 /jm/<base64>
// → 302 upload18.org 播放页 window.PLAYER_CONFIG 的 m3u8 字段＝helvid.com 签名 HLS
// （约 2 小时过期，蜘蛛现铸现用、内存钉存 100 分钟），alternate720 多数片为空。
// 取数头：iPhone UA；取 master 时不要 Referer；桌面 UA 一律 403；helvid 按签名里
// 的设备类别 d=apple 验 UA 类别，铸播必须同类别同出口。
// 分辨率（实测 4 部片，档位按片不同，绝不编造）：master 是多变体 master，1080p+720p+480p、
// 1080p+720p+480p+360p、720p 单档、720p 单档。变体行格式：
// #EXT-X-STREAM-INF:...RESOLUTION=1920x1080,NAME="1080p"，下一行即变体地址（原样用，
// 不要重拼）。变体播单 200、1,765 个分片、首分片 Range 206、首字节 TS 魔数 0x47（已验）。
// 详情时铸造并解析变体、一档一线（高到低）；play() 接到 njav:<slug>@@<档位> 时重新铸造
// （保证新鲜）、重新解析变体、按档位取变体地址。详情铸造失败时仍留一条 lazy“正片”线，
// play 时再铸一次（master 约 2 小时过期，点播时重铸才稳）；铸造两次都失败才回 parse:1
// 嗅探详情页（绝不回 parse:0 + 空 url，那是无限转圈）。
// 字幕：片名带番号才接芯（subExtractCode 能抠出号才登记＋预热），不带不接；只按登记标题
// 取番号，绝不从播放地址域名里抠番号；绝不调 playFinish（芯里未定义）。
import req from '../../util/req.js';
let NJ_DIAG='NJ0';
let NJ_FRAME_STAGE='';

const KEY = 'py_njav';
const NAME = 'NJAV';
const HOST = 'https://www.njav.com';
const EN = HOST + '/en';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const PLAY_HEADERS = { 'User-Agent': UA, 'Referer': 'https://upload18.org/' }; // 2026-12-18 helvid 改认 upload18 Referer（javmobile/supjav 同族配方），旧无 Referer 全线转圈

// 顶级分类 10 个：最新更新、新片发布、8 个栏目（/en/<cat>/ 下全部，实测 200）。
// 2026-12-08 重排：无码流出放新片发布后，大屁股/巨尻/巨乳随其后（站方 genre 归档，
// Big Butt/Huge Butt/Large Breasts 逐个实测出对应内容）；厂牌/题材独立顶级分类带筛选卡
const CLASSES = [
  { type_id: 'latest', type_name: '最新更新', path: '/recent-update/' },
  { type_id: 'release', type_name: '新片发布', path: '/new-release/' },
  { type_id: 'uncensored-leaked', type_name: '无码流出', path: '/uncensored-leaked/' },
  { type_id: 'big-butt', type_name: '大屁股', path: '/genre/Big Butt' },
  { type_id: 'huge-butt', type_name: '巨尻', path: '/genre/Huge Butt' },
  { type_id: 'large-breasts', type_name: '巨乳', path: '/genre/Large Breasts' },
  { type_id: 'censored', type_name: '有码', path: '/censored/' },
  { type_id: 'uncensored', type_name: '无码', path: '/uncensored/' },
  { type_id: 'amateur', type_name: '素人', path: '/amateur/' },
  { type_id: 'chinese-av', type_name: '国产AV', path: '/chinese-av/' },
  { type_id: 'chinese-live', type_name: '国产直播', path: '/chinese-live/' },
  { type_id: 'korean-live', type_name: '韩国直播', path: '/korean-live/' },
  { type_id: 'english-subtitle', type_name: '英文字幕', path: '/english-subtitle/' },
  { type_id: 'brands', type_name: '厂牌', path: '/tags/SIRO' },
  { type_id: 'genres', type_name: '题材', path: '/genre/Creampie' },
];

// 厂牌 18 个（首页导航实测，与 REX 模块一致；值即站内 tag 名，建 URL 时 encode）。
const TAGS = ['SIRO', 'LUXU', '200GANA', 'FC2', 'HEYZO', 'CARIBBEANCOM', '10MUSUME', 'PACOPACOMAMA', 'S-CUTE', 'PRESTIGE PREMIUM', 'ARA', 'ACZD', 'NNPJ', 'MRHP', 'DOCP', 'C0930', 'H0930', 'H4610'];
// 题材 23 个（REX 模块枚举，详情页 genre 链接实测在站；值即站内 genre 名，建 URL 时 encode）。
const GENRES = [
  { n: '中出', v: 'Creampie' }, { n: '美少女', v: 'Beautiful Girl' }, { n: '痴女', v: 'Slut' },
  { n: '口交', v: 'Blowjob' }, { n: '主观视角', v: 'POV' }, { n: '单体', v: 'Solowork' },
  { n: '人妻', v: 'Married Woman' }, { n: '主妇', v: 'Housewife' }, { n: 'NTR', v: 'Ntr' },
  { n: '剧情', v: 'Drama' }, { n: '不伦', v: 'Affair' }, { n: '出轨妻', v: 'Cheating Wife' },
  { n: '近亲', v: 'Incest' }, { n: '巨乳', v: 'Large Breasts' }, { n: '大屁股', v: 'Big Butt' }, { n: '巨尻', v: 'Huge Butt' }, { n: '贫乳', v: 'Small Breasts' },
  { n: '学生', v: 'School Girls' }, { n: '义姐妹', v: 'Step Sister' }, { n: '乳交', v: 'Tits Fuck' },
  { n: '自慰', v: 'Masturbation' }, { n: '野外', v: 'Public Sex' }, { n: '无码', v: 'Uncensored' },
  { n: '高清', v: 'Hi-Def' }, { n: '长片4H+', v: 'Over 4 Hours' },
];

const PAGE_SIZE = 12;

function t(v) {
  return String(v == null ? '' : v).trim();
}

function decodeHtml(s) {
  return t(s)
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (m, n) => { try { return String.fromCodePoint(parseInt(n, 10)); } catch (e) { return m; } })
    .replace(/&#x([0-9a-fA-F]+);/g, (m, n) => { try { return String.fromCodePoint(parseInt(n, 16)); } catch (e) { return m; } });
}

function bigCover(u) {
  return String(u || '');
}

// 2026-12-10：/resize/ 就是站方现用封面路径，不要再转 /images/（老路径；
// 新片双路径皆 404、老片双路径皆 200，转换于事无补）。封面以站方原 URL 为准。

// 封面兜底：站方最新上传的封面生成滞后（static.javcdn 404，只影响最新更新/新片发布），
// 探活 404 时先按番号试 MissAV 封面（d.surrit.com/<番号>/cover-t.jpg，经 missav-cover
// Worker，dass-955/hmn-637/roe-303 等实测 200），再试 DMM；DMM 回 now_printing 占位图
// 时必须拒收（跟跳后见 200 会误判通过），最终无真图则保留原 URL（等站方生成），不换占位图。
function codeOfSlug(slug) {
  let s = String(slug || '').toLowerCase();
  s = s.replace(/-(sub|uncensored-leak|english-subbed|chinese-subbed|subbed|leaked)$/, '');
  s = s.replace(/-(sub|uncensored-leak|english-subbed|chinese-subbed|subbed|leaked)$/, '');
  return s.replace(/-/g, '');
}
function isJavCode(slug) {
  // 2026-12-11：MissAV/DMM 封面只认番号形 slug（字母 2–6 + 数字 2–5，如 dass-955）；
  // “Chinese–…”这类非番号 slug 永远没有 MissAV/DMM 封面，探了也白白烧一次慢请求。
  return /^[a-z]{2,6}-\d{2,5}$/i.test(String(slug || ''));
}
async function probeImg(u) {
  try {
    const r = await req.get(u, { headers: { 'User-Agent': UA, 'Range': 'bytes=0-1023' }, timeout: 3000, responseType: 'arraybuffer', validateStatus: () => true });
    return r && (r.status === 200 || r.status === 206);
  } catch (e) { return false; }
}
async function fixCovers(list, dropDead) {
  // 2026-12-10：逐条顺序探活——并行探 static.javcdn 时出口限流（VM 实测 9 并行
  // 全 5 秒超时、3 并行亦大面积超时，顺序探则 0.1–2.4 秒全通）；顺序最稳，
  // 多数原封面首探即过，列表不至于太慢。
  // 2026-12-11：探活超时 5 秒→3 秒（好图 0.1–2.4 秒即回）；非番号 slug 跳过
  // MissAV/DMM（无此封面）；dropDead=true 时最终无真图的条目直接去掉，不留白卡。
  const items = list || [];
  const kept = [];
  for (const it of items) {
    try {
      if (!it || !it.vod_pic) continue;
      const slug = String(it.vod_id || '').replace(/^njav:/, '');
      const baseSlug = slug.replace(/-(sub|uncensored-leak|english-subbed|chinese-subbed|subbed|leaked)$/i, '').replace(/-(sub|uncensored-leak|english-subbed|chinese-subbed|subbed|leaked)$/i, '').toLowerCase();
      const suffixed = baseSlug && baseSlug !== slug.toLowerCase();
      // 2026-12-11：后缀 slug（-sub/-leak）的原封面几乎必 404，先探去后缀
      // /resize/（常 206），省掉原图 3 秒超时；去后缀不通再探原图。
      if (suffixed) {
        const baseCover = 'https://static.javcdn.vip/resize/' + baseSlug + '/thumb_h.webp';
        if (await probeImg(baseCover)) { it.vod_pic = baseCover; kept.push(it); continue; }
      }
      if (await probeImg(it.vod_pic)) { kept.push(it); continue; }
      if (suffixed) {
        const baseCover = 'https://static.javcdn.vip/resize/' + baseSlug + '/thumb_h.webp';
        if (await probeImg(baseCover)) { it.vod_pic = baseCover; kept.push(it); continue; }
      }
      // MissAV 封面（番号保留横杠，如 dass-955-sub → dass-955），仅番号形 slug 才试
      const dashCode = slug.replace(/-(sub|uncensored-leak|english-subbed|chinese-subbed|subbed|leaked)$/i, '').replace(/-(sub|uncensored-leak|english-subbed|chinese-subbed|subbed|leaked)$/i, '').toLowerCase();
      if (dashCode && isJavCode(dashCode)) {
        const missav = 'https://missav-cover.li768435813.workers.dev/?u=' + encodeURIComponent('https://d.surrit.com/' + dashCode + '/cover-t.jpg');
        if (await probeImg(missav)) { it.vod_pic = missav; kept.push(it); continue; }
      }
      const code = codeOfSlug(slug);
      // 2026-12-11：列表不探 DMM——DMM 单次 2.8 秒且多为 now_printing 占位图，
      // 极少救回条目，拖慢整页；DMM 只留详情兜底。列表最终无真图即去掉。
      if (!dropDead && code && isJavCode(dashCode) && /^[a-z0-9]+$/.test(code)) {
        const dmm = 'https://pics.dmm.co.jp/digital/video/' + code + '/' + code + 'pl.jpg';
        if (await probeImgOk(dmm)) { it.vod_pic = dmm; kept.push(it); continue; }
      }
      // 2026-12-13：探活全灭不再丢条目（用户报最新/新作封面缺失）——
      // 番号条目换 MissAV 封面地址直接出（不探活，图床生成后自愈），
      // 非番号保留原图；条目一条不丢。
      if (dashCode && isJavCode(dashCode)) {
        it.vod_pic = 'https://missav-cover.li768435813.workers.dev/?u=' + encodeURIComponent('https://d.surrit.com/' + dashCode + '/cover-t.jpg');
      }
      kept.push(it);
    } catch (e) { if (!dropDead) kept.push(it); }
  }
  return kept;
}
// 探活且验最终地址：DMM 无图时 302 到 now_printing.jpg 占位图（跟跳后 200），
// 须拒收占位图，否则封面会被换成“正在印制”假图。
async function probeImgOk(u) {
  try {
    const r = await req.get(u, { headers: { 'User-Agent': UA, 'Range': 'bytes=0-1023' }, timeout: 3000, responseType: 'arraybuffer', validateStatus: () => true });
    if (!(r && (r.status === 200 || r.status === 206))) return false;
    const finalUrl = (r.request && r.request.res && r.request.res.responseUrl) || u;
    if (/now_printing/i.test(finalUrl)) return false;
    return true;
  } catch (e) { return false; }
}

function unescapeCfg(s) {
  return String(s || '')
    .replace(/\\u([0-9a-fA-F]{4})/g, (m, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\\//g, '/')
    .replace(/\\"/g, '"');
}

// 取页：responseType:'text' + transformResponse 恒等（rdd22 教训：JSON 回包会被 axios
// 解析成对象）；3 次重试；App 内无全局 fetch，fetch 分支只在有 fetch 的环境生效。
let LAST_FINAL_URL = '';
async function getHtml(url, referer) {
  const headers = {
    'User-Agent': UA,
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Referer': referer || HOST + '/',
  };
  // 2026-12-11 提速：axios 在 VM 侧常因 TLS 指纹被拦、每次挂 20 秒；
  // 原生 fetch 正常。改 fetch 优先（有 fetch 的环境先走它），axios
  // 超时 10 秒、只试 2 次；手机侧无全局 fetch，仍走 req.get。
  if (typeof fetch === 'function') {
    try {
      const r = await fetch(url, { headers });
      if (r && r.ok) { LAST_FINAL_URL = r.url || url; return await r.text(); }
    } catch (e) {}
  }
  for (let i = 0; i < 2; i++) {
    try {
      const r = await req.get(url, { headers, timeout: 10000, responseType: 'text', transformResponse: [(d) => d], validateStatus: () => true });
      if (r && r.status === 200 && r.data) { LAST_FINAL_URL = (r.request && r.request.res && r.request.res.responseUrl) || url; return String(r.data); }
    } catch (e) {}
    await new Promise((r) => setTimeout(r, 300));
  }
  try {
    const r = await req.get('https://site-fetch.li768435813.workers.dev/?u=' + encodeURIComponent(url), { headers, timeout: 10000, responseType: 'text', transformResponse: [(d) => d], validateStatus: () => true });
    if (r && r.status === 200 && r.data && String(r.data).length > 200) return String(r.data);
  } catch (e) {}
  return '';
}

// 手动跟跳取页（照 REX 1.0.10 真机证实形状：逐跳 UA+Referer、状态>=400 停、
// 最后 site-fetch 腿）。axios 自动跟跳在真机铸造链上失败时用这条。
async function getHtmlManual(url, referer) {
  let cur = url;
  for (let hop = 0; hop < 4; hop++) {
    let r = null;
    try {
      r = await req.get(cur, {
        headers: { 'User-Agent': UA, 'Referer': referer || HOST + '/' },
        timeout: 20000, responseType: 'text', transformResponse: [(d) => d],
        validateStatus: () => true, maxRedirects: 0,
      });
    } catch (e) { r = null; }
    if (!r) break;
    const data = r.data != null ? String(r.data) : '';
    const hh = r.headers || {};
    const loc = hh.location || hh.Location || '';
    if (loc && (r.status === 301 || r.status === 302 || r.status === 303 || r.status === 307 || r.status === 308 || data.length < 200)) {
      try { cur = new URL(loc, cur).toString(); } catch (e) { break; }
      continue;
    }
    if (r.status && r.status >= 400) break;
    if (data) { LAST_FINAL_URL = cur; return data; }
    break;
  }
  try {
    const r2 = await req.get('https://site-fetch.li768435813.workers.dev/?u=' + encodeURIComponent(cur), {
      headers: { 'User-Agent': UA, 'Referer': referer || HOST + '/' },
      timeout: 20000, responseType: 'text', transformResponse: [(d) => d], validateStatus: () => true,
    });
    if (r2 && r2.status === 200 && r2.data && String(r2.data).length > 200) return String(r2.data);
  } catch (e) {}
  return '';
}

// njav 中转兜底：helvid token 绑铸造出口 /24，中转单次调用内铸造+取播单+取分片
// 同出口完成（2026-12-03 实测 master/分片均通）。直连铸造失败时才走。
const NJAV_RELAY = 'https://f4-sess-acme-a76e1.vercel.app/api/njav';
async function relayTiers(slug) {
  try {
    const r = await req.get(NJAV_RELAY + '?slug=' + encodeURIComponent(slug), {
      headers: { 'User-Agent': UA }, timeout: 8000, responseType: 'text',
      transformResponse: [(d) => d], validateStatus: () => true,
    });
    if (!r || r.status !== 200 || !r.data) return [];
    const j = JSON.parse(String(r.data));
    const tiers = (j && j.tiers) || [];
    return tiers.map((v) => ({
      label: v.label,
      url: NJAV_RELAY + '?slug=' + encodeURIComponent(slug) + '&label=' + encodeURIComponent(v.label) + (v.alt ? '&alt=1' : ''),
      relay: true,
    }));
  } catch (e) { return []; }
}

// 取 master：只带 iPhone UA，不要 Referer（2026-11-16 实测：无 Referer 200；
// 桌面 UA 一律 403；helvid 按签名 d=apple 验 UA 类别）。
async function getMaster(url, referer) {
  const headers = { 'User-Agent': UA, 'Referer': 'https://upload18.org/' };
  for (let i = 0; i < 3; i++) {
    try {
      const r = await req.get(url, { headers, timeout: 20000, responseType: 'text', transformResponse: [(d) => d], validateStatus: () => true });
      if (r && r.status === 200 && r.data) return String(r.data);
    } catch (e) {}
    try {
      if (typeof fetch === 'function') {
        const r = await fetch(url, { headers });
        if (r && r.ok) return await r.text();
      }
    } catch (e) {}
    await new Promise((r) => setTimeout(r, 500));
  }
  return '';
}

// 列表解析：box-item 卡；href="xvideos/<slug>" 在缩略图与标题两处各出现一次，按 slug 去重。
function parseCards(html) {
  const items = [];
  if (!html) return items;
  const seen = new Set();
  const parts = String(html).split('box-item');
  for (let i = 1; i < parts.length; i++) {
    const chunk = parts[i].slice(0, 2500);
    const hrefM = /href="xvideos\/([a-z0-9][a-z0-9-]*)"/.exec(chunk);
    if (!hrefM) continue;
    const slug = hrefM[1];
    if (seen.has(slug)) continue;
    seen.add(slug);
    const imgM = /data-original="([^"]+)"/.exec(chunk) || /data-src="([^"]+)"/.exec(chunk) || /<img[^>]+src="(https:\/\/static\.javcdn[^"]+)"/.exec(chunk);
    // 2026-12-11 封面修：slug 带 -sub 后缀（字幕版）时，拼出的封面 URL
    // 404（实测 dass-955-sub/hmn-637-sub 皆 404，去后缀即 200）。
    // 封面一律用去后缀的番号拼，vod_id 仍保留原 slug。
    const coverSlug = slug.replace(/-sub$/i, '').replace(/-chinese-subtitle$/i, '');
    const cover = imgM ? bigCover(imgM[1]).replace(/-sub(?=\/thumb)/i, '') : ('https://static.javcdn.vip/resize/' + coverSlug + '/thumb_h.webp');
    const nameM = /<div class="detail">\s*<a[^>]*>([^<]+)<\/a>/.exec(chunk) || /<div class="name">([^<]+)<\/div>/.exec(chunk);
    const title = nameM ? decodeHtml(nameM[1]).trim() : slug.toUpperCase();
    const durM = /<div class="duration">([^<]+)<\/div>/.exec(chunk) || /<i class="ribbon">([^<]+)<\/i>/.exec(chunk);
    const dur = durM ? durM[1].trim() : '';
    items.push({
      vod_id: 'njav:' + slug,
      vod_name: title,
      vod_pic: cover,
      vod_remarks: dur,
    });
  }
  return items;
}

// 变体解析：NAME="1080p" 优先，缺失时按 RESOLUTION 就近映射标准档；高到低排序、按档去重。
function parseMaster(text, baseUrl) {
  const out = [];
  const seen = new Set();
  const STD = [240, 360, 480, 720, 1080, 1440, 2160];
  const lines = String(text || '').split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const inf = /#EXT-X-STREAM-INF:([^\n]*)/.exec(lines[i]);
    if (!inf) continue;
    let j = i + 1, uri = '';
    while (j < lines.length) {
      const s = t(lines[j]);
      if (s && s.charAt(0) !== '#') { uri = s; break; }
      j++;
    }
    if (!uri) continue;
    if (!/^https?:\/\//i.test(uri)) {
      const bp = String(baseUrl || '').split('?')[0];
      if (uri.indexOf('//') === 0) uri = 'https:' + uri;
      else if (uri.charAt(0) === '/') uri = bp.replace(/^(https?:\/\/[^/]+).*/, '$1') + uri;
      else uri = bp.slice(0, bp.lastIndexOf('/') + 1) + uri;
    }
    let label = '';
    const nm = /NAME="([^"]+)"/.exec(inf[1]);
    if (nm && /^\d+p$/i.test(nm[1])) label = nm[1].toLowerCase();
    if (!label) {
      const rm = /RESOLUTION=(\d+)x(\d+)/i.exec(inf[1]);
      if (rm) {
        const mn = Math.min(parseInt(rm[1], 10), parseInt(rm[2], 10));
        let best = STD[0], bd = 1e9;
        for (const s of STD) { const d = Math.abs(s - mn); if (d < bd) { bd = d; best = s; } }
        label = best + 'p';
      }
    }
    if (!label || seen.has(label)) continue;
    seen.add(label);
    out.push({ label, url: uri });
  }
  out.sort((a, b) => parseInt(b.label, 10) - parseInt(a.label, 10));
  return out;
}

// 铸造：/vv/<slug> → /jm/<token>（自动跟随 302 到 upload18 播放页）
// → PLAYER_CONFIG 的 m3u8（helvid 签名 HLS）＋ alternate720。钉存 100 分钟。
const mintCache = new Map();
async function mint(slug) {
  const cached = mintCache.get(slug);
  if (cached && cached.exp > Date.now() + 60000) return cached;
  const detailUrl = EN + '/xvideos/' + slug;
  const vv = await getHtml(HOST + '/vv/' + slug, detailUrl);
  const jmM = /"(\/jm\/[A-Za-z0-9+/=]+)"/.exec(vv);
  if (!jmM) return null;
  let play = await getHtmlManual(HOST + jmM[1], HOST + '/vv/' + slug);
  if (!play) play = await getHtml(HOST + jmM[1], HOST + '/vv/' + slug);
  const mRe = () => extractM3u8(play);
  let mM = mRe();
  if (!mM) {
    play = await getHtmlManual(HOST + jmM[1], HOST + '/vv/' + slug);
    mM = mRe();
  }
  let playPage = LAST_FINAL_URL || (HOST + jmM[1]);
  // 2026-12-05：托管站改成 iframe 包装（playrandom -> playfree 帧），
  // 包装页里没有 m3u8，必须跟进 iframe 帧页再抽。未登录浏览器实测可播，
  // 帧页从手机出口直取即可，不需要账号。
  for (let hop = 0; hop < 3 && !mM; hop++) {
    const im = /<iframe[^>]+(?:data-src|data-lazy-src|src)=["']([^"']+)["']/i.exec(play || '');
    if (!im) break;
    let frameUrl = unescapeCfg(im[1]);
    if (frameUrl.startsWith('//')) frameUrl = 'https:' + frameUrl;
    else if (frameUrl.startsWith('/')) {
      try { frameUrl = new URL(frameUrl, playPage).toString(); } catch (e) { break; }
    }
    const frame = await getHtml(frameUrl, playPage);
    if (!frame) break;
    play = frame;
    playPage = LAST_FINAL_URL || frameUrl;
    mM = mRe();
  }
  if (!mM) return null;
  const aM = /"alternate720"\s*:\s*"([^"]*)"/.exec(play);
  const res = {
    u: unescapeCfg(mM[1]),
    alt: aM ? unescapeCfg(aM[1]) : '',
    play: playPage,
    exp: Date.now() + 5 * 60 * 1000,
  };
  if (!res.u) return null;
  mintCache.set(slug, res);
  if (mintCache.size > 200) mintCache.delete(mintCache.keys().next().value);
  return res;
}

// 现铸现解档位：{ tiers: [{label, url}], alt }；取不到 master 时 tiers 为空。
async function resolveTiers(slug) {
  const minted = await mint(slug);
  if (minted) {
    const masterText = await getMaster(minted.u, minted.play || '');
    const tiers = parseMaster(masterText, minted.u);
    if (tiers.length || minted.alt) return { tiers, alt: minted.alt || '', play: minted.play || '' };
    // master 是单流媒体播单（无变体）：主链本身即正片线（照 REX _linesFromMint）。
    if (masterText && masterText.indexOf('#EXTINF') >= 0) {
      return { tiers: [{ label: '正片', url: minted.u }], alt: minted.alt || '', play: minted.play || '' };
    }
  }
  const rt = await relayTiers(slug);
  if (rt.length) return { tiers: rt, alt: '', play: '' };
  return { tiers: [], alt: '' };
}

function parseSlug(raw) {
  const s = t(raw);
  if (!s) return '';
  const m = /^njav:([a-z0-9][a-z0-9-]*)/.exec(s);
  if (m) return m[1];
  const u = /\/xvideos\/([a-z0-9][a-z0-9-]*)/.exec(s);
  if (u) return u[1];
  if (/^[a-z0-9][a-z0-9-]*$/.test(s)) return s;
  return '';
}

function listUrlFor(id, page, flt) {
  const tag = t(flt.tag || (flt.tag && flt.tag.value) || '');
  const genre = t(flt.genre || (flt.genre && flt.genre.value) || '');
  let base;
  let noSlash = false;
  // 厂牌/题材为独立顶级分类：选卡走对应归档，未选走默认卡（SIRO / 中出）
  if (id === 'brands') { base = EN + '/tags/' + encodeURIComponent(tag || 'SIRO'); noSlash = true; }
  else if (id === 'genres') { base = EN + '/genre/' + encodeURIComponent(genre || 'Creampie'); noSlash = true; }
  else {
    const c = CLASSES.find((x) => x.type_id === id) || CLASSES[0];
    if (c.path.indexOf('/genre/') === 0) { base = EN + '/genre/' + encodeURIComponent(c.path.slice('/genre/'.length)); noSlash = true; }
    else base = EN + c.path.replace(/\/$/, '');
  }
  const p = Math.max(1, parseInt(page, 10) || 1);
  // 厂牌/题材页：末尾斜杠即 404（2026-11-16 实测：/en/tags/SIRO 200，/en/tags/SIRO/ 404）；
  // 翻页直接 ?page=N。栏目页带斜杠正常。
  if (noSlash) return p <= 1 ? base : base + '?page=' + p;
  return p <= 1 ? base + '/' : base + '/?page=' + p;
}

async function init() {
  return {};
}

async function home() {
  const cls = CLASSES.map((c) => ({ type_id: c.type_id, type_name: c.type_name }));
  // 筛选卡只挂在厂牌/题材两个顶级分类下，其余分类不挂卡（2026-12-08 用户令：不要硬加）
  const filters = {
    brands: [{ key: 'tag', name: '厂牌', value: TAGS.map((x) => ({ n: x, v: x })) }],
    genres: [{ key: 'genre', name: '题材', value: GENRES.map((g) => ({ n: g.n, v: g.v })) }],
  };
  return { class: cls, filters };
}

async function category(reqIn) {
  const body = (reqIn && reqIn.body) || {};
  const id = String(body.id || body.tid || 'latest');
  const page = Math.max(1, parseInt(body.page, 10) || 1);
  const flt = body.filters || body.extend || {};
  // 2026-12-11：用户令回滚——并页（虚拟页取两源页）+ 逐条封面探活太慢，
  // 回到分类「最新更新」没动过的那版：单源页直取、封面直接用解析结果、
  // 不逐条探活、不并页。速度优先。
  const html = await getHtml(listUrlFor(id, page, flt));
  const list = parseCards(html);
  const pagecount = list.length >= PAGE_SIZE ? page + 1 : page;
  return { page, pagecount, limit: PAGE_SIZE, total: list.length, list };
}

async function search(reqIn) {
  const body = (reqIn && reqIn.body) || {};
  const wd = t(body.wd || '').trim();
  const page = Math.max(1, parseInt(body.page, 10) || 1);
  if (!wd) return { page, pagecount: 1, limit: PAGE_SIZE, total: 0, list: [] };
  // 搜索区分大小写：大写番号返回无关结果（2026-11-16 实测：q=MEYD-385 回 12 部无关片，
  // q=meyd-385 精确回 1 部）；统一转小写再查。
  let url = EN + '/search?q=' + encodeURIComponent(wd.toLowerCase());
  if (page > 1) url += '&page=' + page;
  const html = await getHtml(url);
  const list = await fixCovers(parseCards(html));
  const pagecount = list.length >= PAGE_SIZE ? page + 1 : page;
  return { page, pagecount, limit: PAGE_SIZE, total: list.length, list };
}

async function detail(reqIn) {
  const body = (reqIn && reqIn.body) || {};
  const raw = Array.isArray(body.id) ? body.id[0] : body.id;
  const slug = parseSlug(raw);
  if (!slug) return { list: [] };
  const durl = EN + '/xvideos/' + slug;
  const html = await getHtml(durl);
  if (!html) return { list: [] };
  const h1M = /<h1>([^<]+)<\/h1>/.exec(html);
  const title = h1M ? decodeHtml(h1M[1]).trim() : slug.toUpperCase();
  const postM = /data-poster="([^"]+)"/.exec(html);
  const origCover = postM ? bigCover(postM[1]) : ('https://static.javcdn.vip/resize/' + slug + '/thumb_h.webp');
  // 2026-12-11 详情提速：封面逐个探活（probeImg 串行）是详情慢的主因之
  // 一。详情封面不再探活，直接用去 -sub 后的 URL（与列表同款修法），
  // 播不了才由播放侧处理；App 加载失败只显示占位，不堵详情。
  let cover = origCover.replace(/-sub(?=\/thumb)/i, '');
  if (!postM) {
    const coverSlug = String(slug || '').replace(/-sub$/i, '').replace(/-chinese-subtitle$/i, '');
    cover = 'https://static.javcdn.vip/resize/' + coverSlug + '/thumb_h.webp';
  }
  const lenM = /data-len="([^"]+)"/.exec(html);
  const dur = lenM ? lenM[1] : '';
  const dateM = /"uploadDate"\s*:\s*"(\d{4}-\d{2}-\d{2})/.exec(html);
  const genres = [];
  const gRe = /href="genre\/([^"]+)"/g;
  let gm;
  while ((gm = gRe.exec(html)) !== null) {
    const gn = decodeHtml(gm[1]);
    if (gn && genres.indexOf(gn) < 0) genres.push(gn);
  }
  const content = [dur, dateM ? dateM[1] : '', genres.length ? genres.join(' / ') : ''].filter(Boolean).join(' · ');
  // 播放线：现铸现解变体，一档一线（高到低）；单档片只有一段；alternate720 只在
  // 主 master 无变体时作 720P 备用线；铸造失败留 lazy“正片”线，play 时再铸一次。
  // 2026-12-11 详情 50 秒修：resolveTiers（mint 多级取页）常超时，详情
  // 堵死导致点不开。改 10 秒硬超时，超时即回 lazy“正片”线，play 时再铸。
  const eps = [];
  let tiers = [];
  NJ_DIAG = 'NJ0';
  try {
    const ur = await req.get('https://site-fetch.li768435813.workers.dev/njav?slug=' + encodeURIComponent(slug), { headers: { 'User-Agent': UA }, timeout: 12000, validateStatus: () => true });
    const uj = typeof ur.data === 'string' ? JSON.parse(ur.data) : ur.data;
    if (uj && uj.ok) { NJ_DIAG = 'NJ frame:' + (uj.frame ? uj.frame.split('/')[2].split('.').slice(-2).join('.') : 'none') + ' st:' + ((uj.streams||[]).length); let st = uj.streams || []; if (!st.length && uj.frame) st = await streamsFromFrame(uj.frame, uj.cookie); if (!st.length && uj.frame) { try { const server = reqIn && reqIn.server; if (server && typeof server.messageToDart === 'function') { const sn = await server.messageToDart({ action: 'sniff', opt: { url: uj.frame, timeout: 12000, rule: '(\\.m3u8|helvid\\.com/m/)' } }); if (sn && sn.url) st = await streamsFromFrame(sn.url).catch(() => []), st = st.length ? st : [{ label: '1080P', url: sn.url }]; } } catch (e) {} } for (const e of st) eps.push(e.label.toUpperCase() + '$njav:' + slug + '@@' + e.label.toUpperCase()); }
  } catch (e) {}
  try {
    const r = eps.length ? null : await Promise.race([
      resolveTiers(slug),
      new Promise((res) => setTimeout(() => res(null), 25000)),
    ]);
    if (r) {
      tiers = r.tiers || [];
      if (tiers.length) {
        for (const v of tiers) eps.push(v.label + '$njav:' + slug + '@@' + v.label);
      } else if (r.alt) {
        eps.push('720P$njav:' + slug + '@@ALT');
      }
    }
  } catch (e) {}
  if (!eps.length) { try { const ur = await req.get('https://site-fetch.li768435813.workers.dev/njav?slug=' + encodeURIComponent(slug), { headers: { 'User-Agent': UA }, timeout: 12000, validateStatus: () => true }); const uj = typeof ur.data === 'string' ? JSON.parse(ur.data) : ur.data; if (uj && uj.ok) { let st = uj.streams || []; if (!st.length && uj.frame) st = await streamsFromFrame(uj.frame, uj.cookie); for (const e of st) eps.push(e.label.toUpperCase() + '$njav:' + slug + '@@' + e.label.toUpperCase()); } } catch (e) {} }
  if (!eps.length) { eps.push('正片$njav:' + slug + '@@BEST'); }
  // 字幕：片名带番号才接（subExtractCode 能抠出号才登记＋预热），不带不接。
  if (subExtractCode(title)) {
    for (const e of eps) {
      const u = e.split('$').pop();
      if (u) subCacheName(u, title);
    }
    subCacheName(durl, title);
    subWarm(eps[0].split('$').pop());
  }
  return {
    list: [{
      vod_id: 'njav:' + slug,
      vod_name: '[' + NJ_DIAG + ' eps:' + eps.length + '] ' + title,
      vod_pic: cover,
      vod_content: '[' + NJ_DIAG + (NJ_FRAME_STAGE ? ' fs:' + NJ_FRAME_STAGE : '') + ' eps:' + eps.length + '] ' + content,
      vod_play_from: NAME,
      vod_play_url: eps.join('#'),
    }],
  };
}


async function play(reqIn) {
  const body = (reqIn && reqIn.body) || {};
  const raw = Array.isArray(body.id) ? body.id[0] : body.id;
  const id = t(raw);
  if (!id) return { parse: 0, url: '' };
  // 防御：若 id 本身就是 helvid 地址，直接交播放器（不经过铸造）。
  if (/^https?:\/\//i.test(id) && (id.indexOf('.m3u8') >= 0 || id.indexOf('/api/m3u8') >= 0 || id.indexOf('missav-hls') >= 0)) return { parse: 0, url: id, header: PLAY_HEADERS };
  if (/^https?:\/\/helvid\.com\//i.test(id)) {
    return { parse: 0, url: id, header: PLAY_HEADERS };
  }
  const m = /^njav:([a-z0-9][a-z0-9-]*)(?:@@(.+))?$/.exec(id);
  if (!m) return { parse: 0, url: '' };
  const slug = m[1];
  const want = (m[2] || 'BEST').toUpperCase();
  const durl = EN + '/xvideos/' + slug;
  // 铸造失败先重试一次（清缓存重铸），仍失败回 parse:1 嗅探详情页。
  let frameFallback = '';
  try {
    const ur = await req.get('https://site-fetch.li768435813.workers.dev/njav?slug=' + encodeURIComponent(slug), { headers: { 'User-Agent': UA }, timeout: 12000, validateStatus: () => true });
    const uj = typeof ur.data === 'string' ? JSON.parse(ur.data) : ur.data;
    if (uj && uj.ok) {
      frameFallback = uj.frame || '';
      let st = uj.streams || [];
      if (!st.length && uj.frame) st = await streamsFromFrame(uj.frame, uj.cookie);
      if (!st.length && uj.frame) { const server = reqIn && reqIn.server; if (server && typeof server.messageToDart === 'function') { const sn = await server.messageToDart({ action: 'sniff', opt: { url: uj.frame, timeout: 12000, rule: '(\.m3u8|helvid\.com/m/)' } }); if (sn && sn.url) { const st2 = await streamsFromFrame(sn.url); const hit2 = st2.find((e) => e.label.toUpperCase() === want) || st2[0]; const pu = proxyM3u8Url(reqIn, hit2 ? hit2.url : sn.url, ''); return { parse: 0, url: pu || (hit2 ? hit2.url : sn.url), header: PLAY_HEADERS }; } } }
      if (st.length) { const hit = st.find((e) => e.label.toUpperCase() === want) || st[0]; const pu = proxyM3u8Url(reqIn, hit.url, ''); return { parse: 0, url: pu || hit.url, header: PLAY_HEADERS }; }
      // 帧页有但出不了流时不许在这里堵死：继续走手机直铸 mint + 中转，
      // 全灭才回帧页嗅探（旧版直接 return parse:1，直铸路根本跑不到）。
    }
  } catch (e) {}
  let resolved = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      if (attempt > 0) mintCache.delete(slug);
      resolved = await resolveTiers(slug);
      if (resolved && (resolved.tiers.length || resolved.alt)) break;
    } catch (e) {}
    resolved = null;
  }
  if (!resolved || (!resolved.tiers.length && !resolved.alt)) {
    if (frameFallback) return { parse: 1, jx: 0, url: frameFallback, header: { 'User-Agent': UA, 'Referer': 'https://www.njav.com/' } };
    return { parse: 1, url: durl };
  }
  let url = '';
  const relayHit = resolved.tiers.find((v) => v.relay && v.label.toUpperCase() === want) || resolved.tiers.find((v) => v.relay);
  if (relayHit) return { parse: 0, url: relayHit.url, header: PLAY_HEADERS };
  if (want === 'ALT') {
    url = resolved.alt || (resolved.tiers.length ? resolved.tiers[0].url : '');
  } else if (want === 'BEST') {
    url = resolved.tiers.length ? resolved.tiers[0].url : resolved.alt;
  } else {
    const hit = resolved.tiers.find((v) => v.label.toUpperCase() === want);
    url = hit ? hit.url : (resolved.tiers.length ? resolved.tiers[0].url : resolved.alt);
  }
  if (!url) return { parse: 1, url: durl };
  url = proxyM3u8Url(reqIn, url, '') || url;
  // 字幕：只在 detail 登记过（即片名带番号）的地址上查；无登记不带 subs 键。
  const subs = subNameCache.has(id) ? await subSearchAll(id).catch(() => []) : [];
  const playHdrs = PLAY_HEADERS;
  const result = { parse: 0, url, header: playHdrs };
  if (subs && subs.length) result.subs = subs;
  return result;
}


// ---------- 字幕聚合 companion helpers（core 本身不含） ----------
// reqRaw：框架 req，2xx 才回 body，永不抛错；clean：去标签/空白（core 的 subSlugTitle 用到）。
function clean(s) {
  return t(s).replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
}

async function reqRaw(url, headers, timeoutMs) {
  try {
    const r = await req.get(url, { headers: headers || {}, timeout: timeoutMs || 10000, responseType: 'text', transformResponse: [(d) => d] });
    const text = typeof r.data === 'string' ? r.data : (r.data === null || r.data === undefined ? '' : JSON.stringify(r.data));
    const ok = r.status >= 200 && r.status < 300;
    return { status: r.status || 0, body: ok ? text : '' };
  } catch (e) {
    return { status: 0, body: '' };
  }
}

// ---------------- 字幕聚合 (与 32 个带芯猫源同一套 Layer A，2026-11-02 定版) ----------------
// 槽位：迅雷（键序 [番号, 紧凑番号]）> 迅雷看看（完整键序）> SubtitleCat；
// 键序逐个查、首中即停；命中后严过滤（须含番号或片名全文，无回退）；
// 合并序 = 档位 -> 语言（简中>繁中>双语>英文>日文>其他）-> 分数；
// 全局上限 10、单槽软上限 8；总预算 6s、失败全静默；无结果时 play 不带 subs 键。
// 时长后缀：oracle 给毫秒（>100000 除 1000），无时长不显示、不编造；
// 去重键 = 语言 + 小写名（去扩展名）+ 秒（无时长记 nodur），同名同时长才算重复。
const SUB_TTL = 10 * 60 * 1000;
const subNameCache = new Map();
const subResultCache = new Map();

function subCacheName(durl, name) {
  if (!durl || !name) return;
  subNameCache.set(durl, String(name));
  if (subNameCache.size > 200) subNameCache.delete(subNameCache.keys().next().value);
}

function subSlugTitle(durl) {
  const slug = (String(durl || '').match(/\/video\/([^/]+)\//) || [])[1] || '';
  return slug ? clean(slug.replace(/[-_]+/g, ' ')) : '';
}

function subExtractCode(text) {
  const s = String(text || '').toUpperCase().replace(/[._]/g, ' ').replace(/\s+/g, ' ');
  const pats = [
    /\bFC2(?:[- ]?PPV)?[- ]?\d{5,8}\b/,
    /\bCARIB(?:PR)?[- ]?\d{6,8}\b/,
    /\b1PONDO[- ]?\d{6,8}\b/,
    /\bHEYZO[- ]?\d{3,6}\b/,
    /\b[A-Z]{2,10}[- ]\d{2,8}[A-Z]?\b/,
    /\b[A-Z]{2,10}\d{2,8}[A-Z]?\b/,
  ];
  for (const re of pats) {
    const m = s.match(re);
    if (m) return m[0].replace(/\s+/g, '-').replace(/-+/g, '-');
  }
  return '';
}

function subCtx(durl) {
  const title = (subNameCache.get(durl) || subSlugTitle(durl) || '').trim();
  const code = subExtractCode(title) || subExtractCode(String(durl || ''));
  const compact = code ? code.replace(/[-_ ]/g, '') : '';
  let titlePart = '';
  if (code && title) {
    titlePart = title
      .replace(new RegExp(code.replace(/[-_]/g, '[-_ ]?'), 'i'), ' ')
      .replace(/\b(UNCENSORED|LEAK|OTHER|COMPLETE|FULL|HDR|WEB|BLURAY|BDRIP|WEBDL|REMUX|X264|X265|10BIT|8BIT|HEVC|AVC)\b/gi, ' ')
      .replace(/\b(?:EP|E|S|SEASON)\s*\d{1,3}\b/gi, ' ')
      .replace(/^[\s\-_:]+|[\s\-_:]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (titlePart === code || titlePart === compact) titlePart = '';
  }
  return { title, code, compact, titlePart };
}

function subKeysX(ctx) {
  const keys = [];
  if (ctx.code) {
    keys.push(ctx.code);
    if (ctx.compact && ctx.compact !== ctx.code) keys.push(ctx.compact);
  }
  return keys;
}

function subKeysXL(ctx) {
  const keys = subKeysX(ctx);
  if (ctx.code && ctx.titlePart) {
    keys.push(ctx.code + ' ' + ctx.titlePart);
    keys.push(ctx.compact + ' ' + ctx.titlePart);
  }
  if (ctx.title && ctx.title !== ctx.code) keys.push(ctx.title);
  return [...new Set(keys)].filter((k) => k.length >= 2);
}

function subMatchOf(durl, ctx) {
  const text = ((ctx.title || '') + ' ' + String(durl || '')).trim().toLowerCase();
  const title = (ctx.title || '').toLowerCase();
  return {
    text,
    loose: text.replace(/[-_\s.]/g, ''),
    title,
    titleLoose: title.replace(/[-_\s.]/g, ''),
  };
}

function subLangOf(name, langs) {
  // 尾码优先：文件名尾码（如 -en.srt / .zh-cn.ass）才是真语言，文件名里的“简体中文”
  // 常只是原字幕名（SubtitleCat 语言误标真 bug，2026-11-07 修成尾码优先）。
  // 尾码无匹配时再看名称/语言字段关键词。
  const tail = String(name || '').match(/[-_.]([a-z]{2,3})\.(?:srt|vtt|ass|ssa)$/i);
  if (tail) {
    const c = tail[1].toLowerCase();
    if (c === 'zh' || c === 'chs' || c === 'cn' || c === 'hans' || c === 'sc') return { tag: '简中', rank: 0 };
    if (c === 'cht' || c === 'tw' || c === 'hk' || c === 'hant' || c === 'tc') return { tag: '繁中', rank: 1 };
    if (c === 'en' || c === 'eng') return { tag: '英文', rank: 3 };
    if (c === 'ja' || c === 'jpn' || c === 'jp') return { tag: '日文', rank: 4 };
    if (c === 'ko' || c === 'kor') return { tag: '韩文', rank: 5 };
  }
  const s = (String(name || '') + ' ' + String(langs || '')).toLowerCase();
  if (/简体|简中|chs|zh[-_. ]?cn|zh[-_. ]?hans/.test(s)) return { tag: '简中', rank: 0 };
  if (/繁体|繁中|cht|zh[-_. ]?tw|zh[-_. ]?hk|zh[-_. ]?hant/.test(s)) return { tag: '繁中', rank: 1 };
  if (/双语|中英|中日|bilingual/.test(s)) return { tag: '双语', rank: 2 };
  if (/英文|english|eng|(^|[-_. ])en([-_. ]|$)/.test(s)) return { tag: '英文', rank: 3 };
  if (/日文|日语|japanese|jpn|(^|[-_. ])ja([-_. ]|$)/.test(s)) return { tag: '日文', rank: 4 };
  return { tag: '', rank: 5 };
}

const SUB_TEXT_RE = /\.(srt|vtt|ass|ssa)(\?|#|$)/i;

function subFmtOf(name, ext, url) {
  const hay = (String(name || '') + ' ' + String(url || '')).toLowerCase();
  if (/\.(zip|rar|7z)(\?|#|$)/.test(hay)) return '';
  const fromName = String(name || '').toLowerCase().match(/\.(srt|vtt|ass|ssa)$/);
  if (fromName) return fromName[1];
  const e = String(ext || '').toLowerCase().replace(/^\./, '');
  if (/^(srt|vtt|ass|ssa)$/.test(e)) return e;
  const fromUrl = String(url || '').match(SUB_TEXT_RE);
  if (fromUrl) return fromUrl[1].toLowerCase();
  return '';
}

function subDispName(nm, code) {
  const base = String(nm || '').replace(/\.(srt|vtt|ass|ssa)$/i, '');
  if (/^[0-9a-f]{24,}$/i.test(base.trim())) return code ? code + ' 字幕' : '字幕';
  return nm;
}

async function subOracle(key, ocache) {
  if (ocache.has(key)) return ocache.get(key);
  const p = (async () => {
    const r = await reqRaw('https://api-shoulei-ssl.xunlei.com/oracle/subtitle?name=' + encodeURIComponent(key),
      { 'User-Agent': 'ForwardWidgets/1.0.2', Accept: '*/*' }, 3000);
    if (r.status !== 200 || !r.body) return [];
    let j;
    try { j = JSON.parse(r.body); } catch (e) { return []; }
    if (!j || Number(j.code) !== 0 || !Array.isArray(j.data)) return [];
    return j.data;
  })();
  ocache.set(key, p);
  return p;
}

function subNormItem(it) {
  const name = String(it.name || it.Name || it.title || it.Title || it.filename || it.FileName || '字幕');
  const langs = Array.isArray(it.languages) ? it.languages.join(',')
    : (Array.isArray(it.Languages) ? it.Languages.join(',') : String(it.langs || it.Langs || it.language || ''));
  return {
    name,
    langs,
    ext: String(it.ext || it.Ext || it.format || it.Format || ''),
    url: String(it.url || it.Url || ''),
    cid: Boolean(it.cid_match ?? it.CidMatch),
    down: Number(it.down_count || it.DownCount || it.downloads || it.Downloads || 0) || 0,
    score: Number(it.score || it.Score || 0) || 0,
    fp: Number(it.fingerprintf_score || it.fingerprint_score || it.FingerprintScore || it.fingerprintfScore || 0) || 0,
    duration: Number(it.duration || it.Duration || 0) || 0,
    size: Number(it.file_size || it.FileSize || it.size || it.Size || 0) || 0,
  };
}

function subRelevant(it, ctx, match) {
  const text = (it.name + ' ' + it.langs + ' ' + it.ext).toLowerCase();
  const loose = text.replace(/[-_\s.]/g, '');
  if (ctx.code) {
    if (text.includes(ctx.code.toLowerCase())) return true;
    if (ctx.compact && loose.includes(ctx.compact.toLowerCase())) return true;
  }
  if (!match.text) return false;
  return text.includes(match.text) || loose.includes(match.loose)
    || (match.title ? (text.includes(match.title) || loose.includes(match.titleLoose)) : false)
    || match.text.includes(text);
}

function subScoreItem(it, ctx, match) {
  const text = (it.name + ' ' + it.langs + ' ' + it.ext).toLowerCase();
  const loose = text.replace(/[-_\s.]/g, '');
  let s = (it.cid ? 100000 : 0) + it.down / 10000;
  if (ctx.code && (text.includes(ctx.code.toLowerCase()) || (ctx.compact && loose.includes(ctx.compact.toLowerCase())))) s += 25000;
  s += Math.max(0, it.score) + Math.max(0, it.fp);
  if (it.duration > 0) s += 50;
  if (it.size > 0) s += Math.min(it.size / 1024 / 1024, 20);
  if (match.title && (text.includes(match.title) || loose.includes(match.titleLoose))) s += 1000;
  if (ctx.code) s += 500;
  if (text.includes('sub') || text.includes('subtitle') || text.includes('字幕')) s += 300;
  return s;
}

async function subSlotOracle(keys, src, tier, ctx, match, ocache, bag) {
  let pool = null;
  for (const k of keys) {
    const list = await subOracle(k, ocache);
    if (list && list.length) { pool = list; break; }
  }
  if (!pool) return;
  const items = [];
  for (const raw of pool) {
    if (!raw) continue;
    const it = subNormItem(raw);
    if (!it.url) continue;
    const fmt = subFmtOf(it.name, it.ext, it.url);
    if (!fmt) continue;
    items.push({ name: it.name, langs: it.langs, ext: it.ext, url: it.url, fmt, norm: it });
  }
  if (!items.length) return;
  const finalItems = items.filter((it) => subRelevant(it, ctx, match));
  for (const it of finalItems) {
    const lang = subLangOf(it.name, it.langs);
    bag.push({ src, tier, name: subDispName(it.name, ctx.code), url: it.url, fmt: it.fmt, lang: lang.tag, langRank: lang.rank, score: subScoreItem(it.norm, ctx, match), dur: it.norm.duration });
  }
}

async function subFromSubtitleCat(ctx, match, bag) {
  const key = ctx.code || ctx.title;
  if (!key) return;
  const r = await reqRaw('https://subtitlecat.com/index.php?search=' + encodeURIComponent(key),
    { 'User-Agent': UA, Referer: 'https://subtitlecat.com/' }, 5000);
  if (r.status !== 200 || !r.body) return;
  const pages = [];
  const seen = new Set();
  for (const m of r.body.matchAll(/href="(subs\/\d+\/[^"]+\.html)"/g)) {
    if (seen.has(m[1])) continue;
    seen.add(m[1]);
    pages.push(m[1]);
    if (pages.length >= 3) break;
  }
  await Promise.all(pages.map(async (p) => {
    const pr = await reqRaw('https://subtitlecat.com/' + p, { 'User-Agent': UA, Referer: 'https://subtitlecat.com/' }, 4000);
    if (pr.status !== 200 || !pr.body) return;
    for (const m of pr.body.matchAll(/href="(\/subs\/\d+\/[^"]+\.(?:srt|vtt|ass))"/gi)) {
      let nm = m[1].split('/').pop() || '字幕';
      try { nm = decodeURIComponent(nm); } catch (e) { /* 保持原样 */ }
      if (!subRelevant({ name: nm, langs: '', ext: '' }, ctx, match)) continue;
      const lang = subLangOf(nm, '');
      const fmt = (nm.match(/\.(srt|vtt|ass)$/i) || [])[1].toLowerCase();
      bag.push({ src: 'SubtitleCat', tier: 2, name: nm, url: 'https://subtitlecat.com' + m[1], fmt, lang: lang.tag, langRank: lang.rank, score: 0 });
    }
  }));
}

function subDurSec(v) {
  let s = Number(v) || 0;
  if (s > 100000) s = Math.floor(s / 1000);
  return s > 0 ? s : 0;
}
function subDurStr(v) {
  let s = Number(v) || 0;
  if (s > 100000) s = Math.floor(s / 1000);
  if (s <= 0) return '';
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m);
  const ss = String(sec).padStart(2, '0');
  return h > 0 ? h + ':' + mm + ':' + ss : mm + ':' + ss;
}
function subMerge(items) {
  const sorted = items.slice().sort((a, b) =>
    (a.tier - b.tier) || (a.langRank - b.langRank) || (b.score - a.score) || String(a.name).localeCompare(String(b.name)));
  const seenUrl = new Set();
  const seenName = new Set();
  const perTier = {};
  const out = [];
  for (const it of sorted) {
    if (out.length >= 10) break;
    if (seenUrl.has(it.url)) continue;
    const nameKey = (it.lang || '') + '|' + it.name.toLowerCase().replace(/\.(srt|vtt|ass|ssa)$/i, '') + '|' + (subDurSec(it.dur) || 'nodur');
    if (seenName.has(nameKey)) continue;
    if ((perTier[it.tier] || 0) >= 8) continue;
    seenUrl.add(it.url);
    seenName.add(nameKey);
    perTier[it.tier] = (perTier[it.tier] || 0) + 1;
    const cleanName = it.name.replace(/\.(srt|vtt|ass|ssa)$/i, '').slice(0, 60);
    const dur = subDurStr(it.dur);
    out.push({ name: it.src + '·' + (it.lang ? it.lang + '·' : '') + cleanName + (dur ? '·' + dur : ''), url: it.url, format: it.fmt });
  }
  return out;
}

const subInflight = new Map();

async function subSearchAll(durl) {
  const hit = subResultCache.get(durl);
  if (hit && Date.now() - hit.ts < SUB_TTL) return hit.subs;
  if (subInflight.has(durl)) return subInflight.get(durl);
  const p = (async () => {
    const ctx = subCtx(durl);
    let subs = [];
    if (ctx.code || ctx.title) {
      const match = subMatchOf(durl, ctx);
      const bag = [];
      const ocache = new Map();
      const jobs = [
        subSlotOracle(subKeysX(ctx), '迅雷', 0, ctx, match, ocache, bag),
        subSlotOracle(subKeysXL(ctx), '迅雷看看', 1, ctx, match, ocache, bag),
        subFromSubtitleCat(ctx, match, bag),
      ].map((jp) => Promise.resolve(jp).catch(() => {}));
      const all = Promise.allSettled(jobs);
      await Promise.race([all, new Promise((r) => setTimeout(r, 6000))]);
      subs = subMerge(bag);
      if (subs.length) {
        subResultCache.set(durl, { ts: Date.now(), subs });
        if (subResultCache.size > 200) subResultCache.delete(subResultCache.keys().next().value);
      } else {
        all.then(() => {
          const late = subMerge(bag);
          if (late.length) {
            subResultCache.set(durl, { ts: Date.now(), subs: late });
            if (subResultCache.size > 200) subResultCache.delete(subResultCache.keys().next().value);
          }
        }).catch(() => {});
      }
    }
    return subs;
  })();
  subInflight.set(durl, p);
  try { return await p; } finally { subInflight.delete(durl); }
}

function subWarm(durl) {
  subSearchAll(durl).catch(() => {});
}

export default function spider() {
  return {
    meta: { key: KEY, name: NAME, type: 3 },
    api: async (fastify) => {
      fastify.post('/init', init);
      fastify.post('/home', home);
      fastify.post('/category', category);
      fastify.post('/detail', detail);
      fastify.post('/play', play);
      fastify.post('/search', search);
      fastify.get('/proxy/m3u8', m3u8Proxy);
    },
  };
}
function codeOf(s) { const m = String(s || '').toLowerCase().match(/([a-z]{2,})-?(\d{3,})/); return m ? m[1] + '-' + m[2] : ''; }
// 从页面文本抠 m3u8：PLAYER_CONFIG/file/src/sources、单双引号、转义斜杠都认。
function extractM3u8(text) {
  const t2 = String(text || '');
  const pats = [
    /"m3u8"\s*:\s*"([^"]+)"/,
    /'m3u8'\s*:\s*'([^']+)'/,
    /\bfile\s*:\s*"([^"]+\.m3u8[^"]*)"/,
    /\bfile\s*:\s*'([^']+\.m3u8[^']*)'/,
    /\bsrc\s*:\s*"([^"]+\.m3u8[^"]*)"/,
    /\bsrc\s*:\s*'([^']+\.m3u8[^']*)'/,
    /(https?:\\?\/\\?\/[^\s"'<>]+\.m3u8[^\s"'<>]*)/,
  ];
  for (const re of pats) { const m = re.exec(t2); if (m && m[1]) return [m[0], m[1]]; }
  return null;
}
// eval packer 解包（帧页把播放地址藏打包脚本时用），解不出回空串。
function unpackEval(html) {
  try {
    const m = String(html || '').match(/eval\s*\(\s*function\s*\(\s*p\s*,\s*a\s*,\s*c\s*,\s*k\s*,\s*e\s*,\s*d\s*\)[\s\S]+?\}\s*\(\s*'([\s\S]+?)'\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*'([\s\S]+?)'[\s\S]+?\)/);
    if (!m) return '';
    let p = m[1]; const a = parseInt(m[2], 10), c = parseInt(m[3], 10), k = m[4].split('|');
    const enc = (n) => (n < a ? '' : enc(Math.floor(n / a))) + ((n = n % a) > 35 ? String.fromCharCode(n + 29) : n.toString(36));
    for (let i = c - 1; i >= 0; i--) { const key = enc(i); if (k[i]) p = p.split(new RegExp('\\b' + key + '\\b', 'g')).join(k[i]); }
    return p;
  } catch (e) { return ''; }
}
async function streamsFromFrame(frameUrl, cookie) {
  const variants = [...new Set([frameUrl,
    frameUrl.replace(/\.playfree\.(sbs|cyou)\//, '.playrandom.click/'),
    frameUrl.replace(/\.playrandom\.click\//, '.playfree.sbs/'),
    frameUrl.replace(/\.playfree\.cyou\//, '.playfree.sbs/')])];
  const all = await Promise.all(variants.map((fv) => streamsFromFrameOne(fv, cookie).catch(() => [])));
  for (const st of all) if (st.length) return st;
  return [];
}
async function streamsFromFrameOne(frameUrl, cookie) {
  try {
    // 嗅探直接回 m3u8 时：取播单解析变体，不当页面抠。
    if (/\.m3u8($|\?)/i.test(frameUrl)) {
      const mt = await getMaster(frameUrl, '');
      const tiers = parseMaster(mt, frameUrl);
      if (tiers.length) { NJ_FRAME_STAGE = 'master' + tiers.length; return tiers.map((v) => ({ label: v.label.toUpperCase(), url: v.url })); }
      NJ_FRAME_STAGE = mt && mt.indexOf('#EXTM3U') >= 0 ? 'single' : 'masterdead';
      return [{ label: '正片', url: frameUrl }];
    }
    let cur = frameUrl, referer = 'https://upload18.org/';
    const seen = new Set();
    for (let hop = 0; hop < 3; hop++) {
      if (!cur || seen.has(cur)) break;
      seen.add(cur);
      let html = '';
      for (const ref of [referer, 'https://www.njav.com/']) {
        try {
          const r = await req.get(cur, { headers: Object.assign({ 'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'Accept-Language': 'en-US,en;q=0.9', 'Referer': ref }, cookie ? { Cookie: cookie } : {}), timeout: 8000, responseType: 'text', transformResponse: [(d) => d], validateStatus: () => true });
          const body = String((r && r.data) || '');
          if (r && r.status === 200 && body.length > 200 && body.indexOf('Just a moment') < 0) { html = body; break; }
          if (!html && body) html = body;
        } catch (e) {}
      }
      if (!html) { NJ_FRAME_STAGE = 'nohtml'; return []; }
      if (html.indexOf('Just a moment') >= 0 || html.indexOf('Attention Required') >= 0) { NJ_FRAME_STAGE = 'cf' + html.length; return []; }
      let m = extractM3u8(html);
      if (!m) { const un = unpackEval(html); if (un) m = extractM3u8(un); }
      if (m) {
        const master = m[1].replace(/\\\//g, '/').replace(/&amp;/g, '&').replace(/\\u0026/g, '&');
        const mt = await getMaster(master, cur);
        const tiers = parseMaster(mt, master);
        NJ_FRAME_STAGE = tiers.length ? 'tiers' + tiers.length : (mt && mt.indexOf('#EXTM3U') >= 0 ? 'single' : 'masterdead');
        return tiers.length ? tiers.map((v) => ({ label: v.label.toUpperCase(), url: v.url })) : [{ label: '正片', url: master }];
      }
      // 没抠到流：跟进嵌套 iframe（data-src/单引号/协议相对都认）再抠。
      const im = /<iframe[^>]+(?:data-src|data-lazy-src|src)=["']([^"']+)["']/i.exec(html);
      if (!im) { NJ_FRAME_STAGE = 'nom3u8/' + html.length; return []; }
      let next = unescapeCfg(im[1]);
      if (next.startsWith('//')) next = 'https:' + next;
      else if (next.startsWith('/')) { try { next = new URL(next, cur).toString(); } catch (e) { NJ_FRAME_STAGE = 'badiframe'; return []; } }
      referer = cur; cur = next;
    }
    NJ_FRAME_STAGE = 'hopout';
    return [];
  } catch (e) { NJ_FRAME_STAGE = 'err'; return []; }
}
function b64url(s) {
  try {
    return Buffer.from(String(s), 'utf8').toString('base64')
      .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  } catch (e) { return ''; }
}

function proxyM3u8Url(reqIn, m3u8Url, referer) {
  try {
    const server = reqIn?.server;
    const dynamic = server?.address?.()?.dynamic || 'js2p://_WEB_';
    const prefix = server?.prefix || ('/spider/' + KEY + '/3');
    return `${dynamic}${prefix}/proxy/m3u8?u=${b64url(m3u8Url)}&r=${b64url(referer || '')}`;
  } catch (e) { return ''; }
}

async function m3u8Proxy(reqIn, reply) {
  const q = reqIn?.query || {};
  const dec = (s) => { try { return Buffer.from(String(s || '').replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'); } catch (e) { return ''; } };
  const m3u8Url = dec(q.u);
  const referer = dec(q.r);
  if (!m3u8Url) { reply.code(400).send('bad'); return; }
  const headers = PLAY_HEADERS;
  let raw = '';
  try {
    const r = await req.get(m3u8Url, { headers, timeout: 20000, responseType: 'text', transformResponse: [(d) => d], validateStatus: () => true });
    if (r && r.status >= 200 && r.status < 300 && r.data) raw = typeof r.data === 'string' ? r.data : String(r.data);
  } catch (e) { /* 换通道2 */ }
  if (!raw) {
    try {
      const resp = await fetch(m3u8Url, { headers });
      if (resp && resp.ok) raw = await resp.text();
    } catch (e) { /* ignore */ }
  }
  if (!raw || !raw.includes('#EXTM3U')) { reply.redirect(m3u8Url); return; }
  reply.header('Content-Type', 'application/vnd.apple.mpegurl');
  reply.header('Cache-Control', 'no-cache');
  reply.send(fixM3u8(raw, m3u8Url));
}

function fixM3u8(txt, baseUrl) {
  let out = String(txt || '');
  out = out.replace(/^#U18-CANARY:.*$/gm, '');
  out = out.replace(/^#EXT-X-ALLOW-CACHE:.*$/gm, '');
  out = out.replace(/^#EXT-X-MEDIA-SEQUENCE:\s*\d+\s*$/gm, '#EXT-X-MEDIA-SEQUENCE:0');
  // 相对行补全为绝对地址：播单经本地代理下发，相对行会被播放器按代理地址解析而 400。
  const abs = (u) => {
    try { return new URL(u, baseUrl).toString(); } catch (e) { return u; }
  };
  out = out.split('\n').map((line) => {
    const s = line.trim();
    if (!s) return line;
    if (s.startsWith('#')) {
      if (s.includes('URI="')) return line.replace(/URI="([^"]+)"/g, (a, uri) => 'URI="' + abs(uri) + '"');
      return line;
    }
    return abs(s);
  }).join('\n');
  out = out.replace(/\n{3,}/g, '\n\n');
  return out;
}


