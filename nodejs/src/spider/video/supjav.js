// SupJav (py_supjav) — 2026-12-06 重写：supjav.com 被 Cloudflare 硬拦（机房出口全灭、
// App 无浏览器过不了验证），改走官方镜像 supjav.xxx（supjav.fun 公告页同族，站内
// /<id>.html 详情 + data-link 播放页 → upload18/playrandom → helvid m3u8，
// 播放解析照 javmobile 已真机验证的 upload18 路子）。
import req from '../../util/req.js';

const KEY = 'py_supjav';
const NAME = 'SupJav';
// 2026-12-11 重修：supjav.xxx 手机上加载不出内容。改多镜像并取——
// supjav.xxx 与 supjav.com 两个 host 都试，先回内容者胜出；直连、
// fetch、site-fetch 三腿各试。supjav.com 曾被 CF 硬拦机房出口，但
// 手机是住宅 IP，未必被拦；supjav.xxx 若活着仍优先用它。
const SITES = ['https://supjav.xxx', 'https://supjav.com'];
const SITE = SITES[0];
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const CATS = [
  ['latest', '最新', '/new-releases'],
  ['popular', '热门', '/popular'],
  ['uncensored-leaked', '无码流出', '/category/uncensored-leaked'],
  ['big-ass', '大屁股', '/category/big-ass'],
  ['big-breasts', '巨乳', '/category/big-breasts'],
  ['english-subtitle', '英文字幕', '/category/english-subtitle'],
  ['chinese-av', '国产AV', '/category/chinese-av'],
  ['censored', '有码', '/category/censored'],
  ['hd', '高清', '/category/hd'],
  ['individual', '个人', '/category/individual'],
  ['creampie', '中出', '/category/creampie'],
  ['exclusive', '独占', '/category/exclusive'],
  ['uncensored', '无码', '/category/uncensored'],
  ['wife', '人妻', '/category/wife'],
  ['mature-woman', '熟女', '/category/mature-woman'],
  ['ordinary-person', '素人', '/category/ordinary-person'],
  ['pretty-girl', '美少女', '/category/pretty-girl'],
  ['uncensored-leak', '无码流出·Leak', '/category/uncensored-leak'],
  ['slut', '淫荡', '/category/slut'],
  ['beautiful-breasts', '美乳', '/category/beautiful-breasts'],
  ['amateur', '业余', '/category/amateur'],
  ['slim-pixelated', '薄码', '/category/slim-pixelated'],
  ['orgy', '群交', '/category/orgy'],
  ['squirting', '潮吹', '/category/squirting'],
  ['oral-sex', '口交', '/category/oral-sex'],
  ['slim', '纤细', '/category/slim'],
  ['ntr', 'NTR', '/category/ntr'],
  ['ride', '骑乘', '/category/ride'],
  ['high-school-girl', 'JK', '/category/high-school-girl'],
  ['tit-job', '乳交', '/category/tit-job'],
  ['selfie', '自拍', '/category/selfie'],
  ['uniform', '制服', '/category/uniform'],
  ['blowjob', '吹箫', '/category/blowjob'],
  ['bukkake', '颜射', '/category/bukkake'],
  ['planning', '企划', '/category/planning'],
];

function t(v) { return String(v == null ? '' : v).trim(); }
function clean(s) {
  return t(s).replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ');
}

async function getHtml(url, referer) {
  const headers = {
    'User-Agent': UA,
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'zh-TW,zh;q=0.9,en;q=0.7',
    'Referer': referer || SITE + '/',

  };
  // 多镜像：把 url 里的 host 换成另一镜像再试（路径不变）。
  const urls = [url];
  for (const s of SITES) {
    if (/^https:\/\/supjav\.(xxx|com)\//.test(url) && url.indexOf(s) !== 0) {
      const alt = url.replace(/^https:\/\/[^\/]+/, s);
      if (urls.indexOf(alt) < 0) urls.push(alt);
    }
  }
  for (const u of urls) {
    try {
      const r = await req.get(u, { headers, timeout: 12000 });
      const data = r && r.data != null ? (typeof r.data === 'string' ? r.data : String(r.data)) : '';
      if (data && data.length > 200) return data;
    } catch (e) { /* 换腿 */ }
    try {
      const r = await req.get(u, { headers, timeout: 12000 });
      const txt = r && r.data != null ? String(r.data) : '';
      if (txt && txt.length > 200 && txt.indexOf('Just a moment') < 0) return txt;
    } catch (e) { /* ignore */ }
    try {
      const sf = await req.get('https://site-fetch.li768435813.workers.dev/?u=' + encodeURIComponent(u), { headers, timeout: 12000 });
      const txt = sf && sf.data != null ? String(sf.data) : '';
      if (txt && txt.length > 200 && txt.indexOf('Just a moment') < 0) return txt;
    } catch (e) { /* ignore */ }
  }
  return '';
}

// 2026-12-09 封面错位根因：<img> 标签长 538 字符，旧正则内文限 400 字符永远匹配不到
// 图片锚点，落到标题锚点后取了下一张卡的 data-src，全列表封面错位一格。改为只匹配
// 锚点开标签（与 REX 同款、已验 24/24 对齐），不碰播放。
// 2026-12-17 二修：getHtml 串行三腿各 25 秒，嵌页被拦时 resolveUpload18
// 逐个主机串行等 site-fetch，详情/点播被慢腿拖爆时限=转圈。嵌页/帧页改
// 单次快取 8 秒、主机并行竞速；两腿先出真实行者胜，不等慢腿。
const DFETCH = 'https://f4-sess-acme-a76e1.vercel.app/api/dfetch?u=';
// 2026-12-17 三修：二修 fastGet 只剩手机直连一条腿、5 秒封顶，嵌页/签名帧
// 手机侧一慢一拦就全灭（详情只剩「正片」、点播转圈；旧版 getHtml 还有中转腿，
// VENX-389 的 VIP1 就是这么能播的）。改直连+dfetch 中转并行、按内容验收
// （须含 iframe/PLAYER_CONFIG/m3u8，拦截页不算）、8 秒封顶，先出内容者胜。
// dfetch 白名单已含 playrandom/upload18/playfree.cyou/sbs 且嵌页族用 iPhone UA
// + r 参数传上一跳 Referer（f4-sess dfetch.js isEmbed 分支）。
async function fastGet(url, referer, cookie) {
  const ref = referer || SITE + '/';
  // 2026-12-18 八修：帧页 200 但无 iframe/PLAYER_CONFIG/.m3u8 字面量时旧版
  // 一律判 NO_HTML（手机直取明明拿到页也扔）。改：200+非拦截页即收，
  // 有没有 m3u8 交 extractM3u8 判，诊断 NO_M3U8 与 NO_HTML 分得清。
  const accept = (data) => data && data.length > 200 && data.indexOf('Just a moment') < 0 &&
    data.indexOf('Attention Required') < 0 && data.indexOf('cf_chl') < 0;
  const one = async (u, withCookie) => {
    try {
      const hdrs = { 'User-Agent': UA, 'Referer': ref };
      if (withCookie && cookie) hdrs.Cookie = cookie;
      const r = await req.get(u, { headers: hdrs, timeout: 8000, responseType: 'text', transformResponse: [(x) => x], validateStatus: () => true });
      const data = r && typeof r.data === 'string' ? r.data : '';
      if (r && r.status >= 200 && r.status < 300 && accept(data)) return data;
    } catch (e) { /* 竞速落败 */ }
    return '';
  };
  const legs = [one(url, true), one(DFETCH + encodeURIComponent(url) + '&r=' + encodeURIComponent(ref), false)];
  return new Promise((resolve) => {
    let done = false, left = legs.length;
    for (const leg of legs) leg.then((data) => {
      if (done) return;
      if (data) { done = true; resolve(data); }
      else if (--left <= 0) { done = true; resolve(''); }
    }).catch(() => { if (!done && --left <= 0) { done = true; resolve(''); } });
  });
}
// 播放页取数：直连 xxx 与 dfetch 取 com 镜像并行，须含 iframe 才算。
async function fetchPlayPage(playUrl, durl) {
  const alt = playUrl.replace(/supjav\.xxx/, 'supjav.com');
  const legs = [fastGet(playUrl, durl)];
  if (alt !== playUrl) legs.push(fastGet(alt, String(durl || '').replace(/supjav\.xxx/, 'supjav.com')));
  const pages = await Promise.all(legs);
  return pages.find((x) => x && x.indexOf('<iframe') >= 0) || pages.find((x) => x) || '';
}
// 三修：二修 raceRows 先出者全胜，u18 登录腿先回死行就把直取腿的真实行
// 扔掉（注释写合并、代码是竞速）。改合并：首腿出行后再等另一腿最多 4 秒，
// 两腿候选合并去重交给探活排序；总封顶 deadlineMs。
function raceRows(legs, deadlineMs) {
  return new Promise((resolve) => {
    let done = false, left = legs.length;
    const all = [];
    const seen = {};
    const finish = () => { if (!done) { done = true; resolve(all); } };
    const timer = setTimeout(finish, deadlineMs);
    let grace = null;
    for (const leg of legs) {
      Promise.resolve(leg).then((rows) => {
        for (const r of rows || []) {
          if (r && r.url && !seen[r.url]) { seen[r.url] = 1; all.push(r); }
        }
        if (--left <= 0) { clearTimeout(timer); if (grace) clearTimeout(grace); finish(); }
        else if (all.length && !grace) grace = setTimeout(() => { clearTimeout(timer); finish(); }, 4000);
      }).catch(() => {
        if (--left <= 0) { clearTimeout(timer); if (grace) clearTimeout(grace); finish(); }
      });
    }
    if (!legs.length) { clearTimeout(timer); finish(); }
  });
}

function parseCards(html) {
  const out = [];
  const seen = new Set();
  const re = /<a\s[^>]*href="(https?:\/\/supjav\.(?:xxx|com)\/(\d+)\.html)"[^>]*title="([^"]*)"[^>]*>/g;
  let m;
  while ((m = re.exec(html)) !== null) {
    const durl = m[1];
    if (seen.has(durl)) continue;
    seen.add(durl);
    const win = html.slice(m.index, m.index + 1600);
    const imgM = win.match(/data-src="([^"]+)"/);
    const dateM = win.match(/(\d{4}\/\d{2}\/\d{2})/);
    out.push({
      vod_id: durl,
      vod_name: clean(m[3]),
      vod_pic: imgM ? imgM[1] : '',
      vod_remarks: dateM ? dateM[1] : '',
    });
  }
  return out;
}

function parsePagecount(html, page, listLen) {
  let max = 0;
  const re = /[?&]page=(\d+)/g;
  const norm = String(html || '').replace(/&amp;/g, '&');
  let m;
  while ((m = re.exec(norm)) !== null) max = Math.max(max, parseInt(m[1], 10));
  if (max > 0) return max;
  return listLen >= 24 ? page + 1 : page;
}

async function buildList(url, page, sortByDate) {
  const html = await getHtml(url);
  if (!html) return { page, pagecount: page, list: [] };
  const list = parseCards(html);
  if (sortByDate) {
    // 最新按封面日期由新到旧（站方 /new-releases 本身即日期序，此处稳排兜底）
    list.sort((a, b) => String(b.vod_remarks || '').localeCompare(String(a.vod_remarks || '')));
  }
  return { page, pagecount: parsePagecount(html, page, list.length), list };
}

async function init() { return {}; }

async function home() {
  const cls = CATS.map(c => ({ type_id: c[0], type_name: c[1] }));
  let list = [];
  try {
    const html = await getHtml(SITE + '/new-releases');
    list = parseCards(html).slice(0, 30);
  } catch (e) { list = []; }
  return { class: cls, list };
}

async function homeVod() {
  const html = await getHtml(SITE + '/new-releases');
  return { list: parseCards(html).slice(0, 30) };
}

async function category(reqIn) {
  const body = reqIn?.body || {};
  const tid = t(body.tid || body.id) || 'latest';
  const page = Math.max(1, parseInt(body.page, 10) || 1);
  const cat = CATS.find(c => c[0] === tid) || CATS[0];
  const joiner = cat[2].includes('?') ? '&page=' : '?page=';
  const url = SITE + cat[2] + (page > 1 ? joiner + page : '');
  return buildList(url, page, tid === 'latest');
}

async function search(reqIn) {
  const body = reqIn?.body || {};
  const kw = t(body.wd || body.keyword || '');
  const page = Math.max(1, parseInt(body.page, 10) || 1);
  if (!kw) return { list: [] };
  const url = SITE + '/search?s=' + encodeURIComponent(kw) + (page > 1 ? '&page=' + page : '');
  return buildList(url, page);
}

function cleanTitle(raw) {
  let s = clean(raw).replace(/\s*-\s*SupJav$/i, '');
  // 站方标题尾部有紧凑番号重复段（如 IPZZ00977 ...），截掉
  const m = s.match(/[A-Z]{2,7}0{2,}\d{2,5}\b/);
  if (m && m.index > 8) s = s.slice(0, m.index).trim();
  return s;
}

// 2026-12-18 六修（用户令）：猫源 supjav 加详情诊断，像 SexTB 那样放标题头+
// 详情内容，截图一次定断点，不用来回测。只加诊断、不改播放链：btn=站方按钮数
// play=播放页 iframe 主机 u18=登录腿行数/http/ok/cookie dir=直取腿行数
// tiers=详情档位行数 probe=档位播单+首分片探活状态。确认后删。
let SJ_DIAG = {};
function sjResetDiag() {
  SJ_DIAG = { btn: -9, play: 'NO_CODE', u18: -9, u18http: -9, u18ok: '?', u18err: '-',
    u18frame: '-', u18cookie: '?', u18streams: -9, dir: -9, dirArr: [], frameArr: [],
    masterD: '-', masterF: '-', mcall: 0, tiers: -9, probe: '-', stage: 'START' };
}
sjResetDiag();
function sjHost(u) {
  const s = String(u || '');
  if (s.indexOf('upload18.org') >= 0) return 'u18';
  if (s.indexOf('playrandom.click') >= 0) return 'pr';
  if (s.indexOf('playfree.sbs') >= 0) return 'pfs';
  if (s.indexOf('playfree.cyou') >= 0) return 'pfc';
  if (s.indexOf('helvid.com') >= 0) return 'helvid';
  const m = s.match(/^https?:\/\/([^/]+)/);
  return m ? m[1] : '-';
}
function sjDiagShort() {
  return '[SJ6 btn:' + SJ_DIAG.btn + ' play:' + SJ_DIAG.play +
    ' u18:' + SJ_DIAG.u18 + '/' + SJ_DIAG.u18http + SJ_DIAG.u18ok + 'ck' + SJ_DIAG.u18cookie +
    ' dir:' + SJ_DIAG.dir + ' tiers:' + SJ_DIAG.tiers + ' probe:' + SJ_DIAG.probe + ']';
}
function sjDiagFull() {
  return '诊断SJ6 stage:' + SJ_DIAG.stage + ' btn:' + SJ_DIAG.btn + ' play:' + SJ_DIAG.play +
    ' u18行:' + SJ_DIAG.u18 + ' u18http:' + SJ_DIAG.u18http + ' u18ok:' + SJ_DIAG.u18ok +
    ' u18err:' + SJ_DIAG.u18err + ' u18frame:' + SJ_DIAG.u18frame + ' cookie:' + SJ_DIAG.u18cookie +
    ' u18streams:' + SJ_DIAG.u18streams +
    ' dir行:' + SJ_DIAG.dir + ' dirhosts:' + (SJ_DIAG.dirArr.join(',') || '-') +
    ' frame:' + (SJ_DIAG.frameArr.join(',') || '-') +
    ' master直:' + SJ_DIAG.masterD + ' master中转:' + SJ_DIAG.masterF + ' master次:' + SJ_DIAG.mcall +
    ' tiers:' + SJ_DIAG.tiers + ' probe:' + SJ_DIAG.probe;
}
async function detail(reqIn) {
  sjResetDiag();
  const body = reqIn?.body || {};
  const rawId = String(Array.isArray(body.id) ? body.id[0] : body.id || '');
  if (!rawId) return { list: [] };
  const durl = rawId.startsWith('http') ? rawId : SITE + rawId;
  const html = await getHtml(durl);
  if (!html) {
    SJ_DIAG.stage = 'NO_HTML'; SJ_DIAG.btn = 0; SJ_DIAG.tiers = 0; SJ_DIAG.probe = 'NO_HTML';
    return { list: [{ vod_id: durl, vod_name: 'SupJav', vod_pic: '',
      vod_remarks: '', vod_class: '', vod_actor: '',
      vod_content: '', vod_play_from: 'SupJav', vod_play_url: 'VIP1$' + durl }] };
  }
  SJ_DIAG.stage = 'HTML_OK';
  const ogT = html.match(/og:title" content="([^"]+)"/);
  const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
  const name = cleanTitle(ogT ? ogT[1] : (h1 ? h1[1] : ''));
  const ogI = html.match(/og:image" content="([^"]+)"/);
  const pic = ogI ? ogI[1] : '';
  // 播放按钮 data-link（可能多个服务器）
  const eps = [];
  const dlRe = /data-link="(https?:\/\/supjav\.(?:xxx|com)\/play\/[^"]+)"/g;
  let dm;
  let idx = 0;
  while ((dm = dlRe.exec(html)) !== null) {
    idx++;
    const win = html.slice(dm.index, dm.index + 300);
    const labM = win.match(/>([^<]{1,30})</);
    // 集名禁用 # 与 $（App 按 # 分集、按 $ 分集名与地址）：站方按钮名「VIP #1」
    // 含 # 会被 App 拆成「VIP」「1」两条假线路，第一条地址为空转圈。
    let label = labM && clean(labM[1]) ? clean(labM[1]).replace(/[#\$]/g, ' ').replace(/\s+/g, ' ').trim() : '';
    label = label.replace(/^VIP\s*(\d+)$/i, 'VIP$1'); if (!label) label = 'VIP' + idx;
    eps.push(label + '$' + dm[1]);
  }
  SJ_DIAG.btn = idx;
  if (!eps.length) eps.push('VIP1$' + durl);
  // 2026-12-13 用户令：详情出分辨率选择。并行解析各服务器按钮到
  // master 变体档位，档位行排前；解析不到档位时保留原服务器行，
  // 播放链不变、不弄坏。
  try {
    const serverEps = eps.slice();
    const tierRows = [];
    const seenTier = {};
    const resolved = await Promise.all(serverEps.map(async (ep) => {
      try {
        const playUrl = ep.slice(ep.indexOf('$') + 1);
        if (!/\/play\//.test(playUrl)) return [];
        const playPage = await fetchPlayPage(playUrl, durl);
        const im = playPage.match(/<iframe[^>]+src="([^"]+)"/i);
        if (!im) { if (SJ_DIAG.play === 'NO_CODE') SJ_DIAG.play = 'NO_IFRAME_len' + playPage.length; return []; }
        const embedUrl = im[1].startsWith('//') ? 'https:' + im[1] : im[1];
        if (SJ_DIAG.play === 'NO_CODE') SJ_DIAG.play = sjHost(embedUrl);
        // 2026-12-17: u18 登录腿与直取腿并行（旧版详情只直取，嵌页被拦的片
        // 详情只剩 VIP 行、点播再串行等 u18 60 秒转圈）。任一腿出档位即用。
        const rows = await raceRows([
          u18Rows(embedUrl).then((r) => { SJ_DIAG.u18 = r.length; return r; }).catch(() => { SJ_DIAG.u18 = -1; return []; }),
          resolveUpload18(embedUrl).then(async (m3u8) => { SJ_DIAG.dir = m3u8 ? 1 : 0; return m3u8 ? rowsOfMaster(m3u8, embedUrl) : []; }).catch(() => { SJ_DIAG.dir = -1; return []; }),
        ], 8000);
        return rows.map((r) => ({ name: r.name, url: playUrl + '@@' + r.name + '@@' + b64url(r.url) }));
      } catch (e) { return []; }
    }));
    for (const rows of resolved) {
      for (const r of rows) {
        const label = String(r.name || '').replace(/[#\$]/g, ' ').trim();
        if (!label || seenTier[label]) continue;
        seenTier[label] = 1;
        tierRows.push(label + '$' + r.url);
      }
    }
    SJ_DIAG.tiers = tierRows.length;
    if (tierRows.length >= 1) {
      eps.length = 0;
      for (const tr of tierRows) eps.push(tr);
    }
  } catch (e) { /* 保留原服务器行 */ }
  if (SJ_DIAG.tiers < 0) SJ_DIAG.tiers = 0;
  SJ_DIAG.stage = 'ROWS_DONE';
  // 诊断探活：详情档位行逐档探播单+首分片（并行、6 秒封顶），
  // probe 全 OK 而点播转圈 = 断点在点播/代理/播放器头，不在解析。
  try {
    const tierEps = eps.filter((e) => e.indexOf('@@') >= 0).slice(0, 3);
    if (!tierEps.length) SJ_DIAG.probe = 'NO_TIER';
    else {
      const parts = await Promise.all(tierEps.map(async (e) => {
        const label = e.slice(0, e.indexOf('$'));
        const b64 = e.split('@@')[2] || '';
        let u = '';
        try { u = Buffer.from(b64.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'); } catch (err) { u = ''; }
        if (!u) return label + ':NO_URL';
        const code = await Promise.race([
          probeDiag(u).catch(() => 'ERR'),
          new Promise((r) => setTimeout(() => r('TIMEOUT'), 6000)),
        ]);
        return label + ':' + code;
      }));
      SJ_DIAG.probe = parts.join(',');
    }
  } catch (e) { SJ_DIAG.probe = 'ERR'; }
  const catNames = [];
  const catRe = /href="https?:\/\/supjav\.(?:xxx|com)\/category\/([^"]+)"[^>]*>([^<]+)</g;
  let cm;
  while ((cm = catRe.exec(html)) !== null) {
    const c = CATS.find(x => x[2] === '/category/' + cm[1]);
    const nm = c ? c[1] : clean(cm[2]);
    if (nm && !catNames.includes(nm)) catNames.push(nm);
  }
  const actors = [];
  const acRe = /href="https?:\/\/supjav\.(?:xxx|com)\/actor\/([^"]+)"[^>]*>([^<]+)</g;
  let am;
  while ((am = acRe.exec(html)) !== null) {
    const nm = clean(am[2]);
    if (nm && !actors.includes(nm)) actors.push(nm);
  }
  const vod = {
    vod_id: durl,
    vod_name: name,
    vod_pic: pic,
    vod_remarks: '',
    vod_class: catNames.join(' / '),
    vod_actor: actors.join(' '),
    vod_content: name,
    vod_play_from: 'SupJav',
    vod_play_url: eps.join('#'),
  };
  subRegister([rawId, durl], vod);
  return { list: [vod] };
}

// ---- 播放解析（照 javmobile upload18 路子 + njav playfree 帧跟进）----
// 2026-12-06：upload18 改成 iframe 包装（upload18 页 → playfree.cyou 帧页），
// 包装页无 PLAYER_CONFIG，必须跟进 iframe 帧页再抽（njav 同款、真机已证）。
// helvid 配方照 njav 真机版：取 master 与播放头只带 iPhone UA、不带 Referer。
function extractM3u8(html) {
  const m = String(html || '').match(/window\.PLAYER_CONFIG\s*=\s*(\{.*?\});/s);
  if (m) {
    try {
      const cfg = JSON.parse(m[1]);
      const url = t(cfg.m3u8).replace(/\\\//g, '/');
      if (/^https?:\/\/[^/]*helvid\.com\/m\//.test(url)) return url;
      if (/^https?:\/\//.test(url) && url.includes('.m3u8')) return url;
    } catch (e) { /* ignore */ }
  }
  const gm = String(html || '').match(/"m3u8"\s*:\s*"([^"]+)"/) || String(html || '').match(/file\s*:\s*"([^"]+\.m3u8[^"]*)"/) || String(html || '').match(/(https?:\\?\/\\?\/[^\s"']+\.m3u8[^\s"']*)/);
  if (gm) {
    const gu = gm[1].replace(/\\\//g, '/').replace(/&amp;/g, '&');
    if (/^https?:\/\//.test(gu)) return gu;
  }
  return '';
}
let LAST_PLAY_PAGE = '';
// 2026-12-17 实测四部：嵌页主机按片固定，VENX-389/START-678 是
// playrandom.click 直嵌，CAWB-040/IPZZ-977 是 upload18.org 包装；
// 同一 slug 换 upload18.org 能拿到签名帧、换 playrandom 是直嵌。
// 一条被拦时换另一条，不再同地址重试两遍。
function embedVariants(embedUrl) {
  const out = [embedUrl];
  const m = String(embedUrl || '').match(/\/play\/index\/([^/?#]+)/);
  if (m) {
    for (const h of ['https://upload18.org', 'https://playrandom.click', 'https://playfree.sbs']) {
      const u = h + '/play/index/' + m[1];
      if (!out.includes(u)) out.push(u);
    }
  }
  return out;
}
async function resolveUpload18(embedUrl) {
  SJ_DIAG.dirArr = [];
  const one = async (variant) => {
    let pageUrl = variant;
    let html = await fastGet(pageUrl, SITE + '/');
    let found = extractM3u8(html);
    if (!html) SJ_DIAG.dirArr.push(sjHost(variant) + ':NO_HTML');
    for (let hop = 0; hop < 3 && !found; hop++) {
      const im = String(html || '').match(/<iframe[^>]+src=["']([^"']+)["']/i);
      if (!im) break;
      let frameUrl = im[1].replace(/&amp;/g, '&');
      if (frameUrl.startsWith('//')) frameUrl = 'https:' + frameUrl;
      else if (frameUrl.startsWith('/')) {
        try { frameUrl = new URL(frameUrl, pageUrl).toString(); } catch (e) { break; }
      }
      if (!/^https?:\/\//.test(frameUrl)) break;
      const frame = await fastGet(frameUrl, pageUrl);
      if (!frame) break;
      html = frame;
      pageUrl = frameUrl;
      found = extractM3u8(html);
    }
    if (found) { LAST_PLAY_PAGE = pageUrl; SJ_DIAG.dirArr.push(sjHost(variant) + ':M3U8@' + sjHost(found)); }
    else if (html) SJ_DIAG.dirArr.push(sjHost(variant) + ':NO_M3U8');
    return found || '';
  };
  // 三修：二修 Promise.all 等最慢主机（每主机逐跳 5 秒），改先出 m3u8 者胜。
  const legs = embedVariants(embedUrl).map((v) => one(v).catch(() => ''));
  return new Promise((resolve) => {
    let done = false, left = legs.length;
    for (const leg of legs) leg.then((x) => {
      if (done) return;
      if (x) { done = true; resolve(x); }
      else if (--left <= 0) { done = true; resolve(''); }
    }).catch(() => { if (!done && --left <= 0) { done = true; resolve(''); } });
  });
}
async function getMasterText(url) {
  // 四修：旧版直连失败落 getHtml，getHtml 见 >200 字节就回（403 拦截页也算），
  // 档位解析为空只剩一条假名行。改直连+dfetch 并行、须含 #EXTM3U 才算。
  SJ_DIAG.mcall++;
  const one = async (u, tag) => {
    try {
      const r = await req.get(u, { headers: { 'User-Agent': UA, 'Referer': 'https://upload18.org/' }, timeout: 8000, responseType: 'text', transformResponse: [(d) => d], validateStatus: () => true });
      const text = typeof r.data === 'string' ? r.data : '';
      SJ_DIAG[tag] = r.status + (text.includes('#EXTM3U') ? 'M3U8' : 'len' + text.length);
      if (r.status >= 200 && r.status < 300 && text.includes('#EXTM3U')) return text;
    } catch (e) { SJ_DIAG[tag] = 'ERR'; }
    return '';
  };
  const legs = [one(url, 'masterD'), one(DFETCH + encodeURIComponent(url), 'masterF')];
  return new Promise((resolve) => {
    let done = false, left = legs.length;
    for (const leg of legs) leg.then((x) => {
      if (done) return;
      if (x) { done = true; resolve(x); }
      else if (--left <= 0) { done = true; resolve(''); }
    }).catch(() => { if (!done && --left <= 0) { done = true; resolve(''); } });
  });
}

function variantsOfMaster(master, baseUrl) {
  const out = [];
  if (!master || master.indexOf('#EXT-X-STREAM-INF') < 0) return out;
  const lines = String(master).split('\n');
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].indexOf('#EXT-X-STREAM-INF') !== 0) continue;
    let h = 0;
    const rm = lines[i].match(/RESOLUTION=(\d+)x(\d+)/);
    if (rm) h = parseInt(rm[2], 10);
    const nm = lines[i].match(/NAME="([^"]+)"/);
    const name = nm ? nm[1] : (h ? h + 'p' : 'Upload18');
    let url = '';
    for (let j = i + 1; j < lines.length; j++) {
      const t2 = lines[j].replace(/^\s+|\s+$/g, '');
      if (t2) { url = t2; break; }
    }
    if (!url) continue;
    if (!/^https?:\/\//i.test(url)) {
      const bp = String(baseUrl || '').split('?')[0];
      if (url.indexOf('//') === 0) url = 'https:' + url;
      else if (url.charAt(0) === '/') url = bp.replace(/^(https?:\/\/[^/]+).*/, '$1') + url;
      else url = bp.slice(0, bp.lastIndexOf('/') + 1) + url;
    }
    out.push({ name, h, url });
  }
  out.sort((a, b) => b.h - a.h);
  return out;
}

async function rowsOfMaster(masterUrl, referer) {
  let master = '';
  try { master = await getMasterText(masterUrl); } catch (e) { master = ''; }
  const vars = variantsOfMaster(master, masterUrl);
  if (vars.length > 1) {
    const hi = vars.filter(v => v.h >= 720);
    const use = hi.length ? hi : vars;
    return use.map(v => ({ name: v.name, url: v.url }));
  }
  if (vars.length === 1) return [{ name: vars[0].name, url: vars[0].url }];
  return [{ name: 'Upload18', url: masterUrl }];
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
  // 五修照 javmobile 真机配方：helvid 只认 upload18 Referer（带站方 Referer 403、无 Referer 现也转圈）。
  const headers = { 'User-Agent': UA, 'Referer': 'https://upload18.org/' };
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
  if (!raw || !raw.includes('#EXTM3U')) {
    try {
      const r2 = await req.get(DFETCH + encodeURIComponent(m3u8Url) + '&r=' + encodeURIComponent('https://upload18.org/'), { headers, timeout: 15000, responseType: 'text', transformResponse: [(d) => d], validateStatus: () => true });
      const t2 = r2 && typeof r2.data === 'string' ? r2.data : '';
      if (t2.includes('#EXTM3U')) raw = t2;
    } catch (e) { /* ignore */ }
  }
  if (!raw || !raw.includes('#EXTM3U')) { reply.redirect(m3u8Url); return; }
  reply.header('Content-Type', 'application/vnd.apple.mpegurl');
  reply.header('Cache-Control', 'no-cache');
  reply.send(fixM3u8(raw, m3u8Url));
}

// u18 登录腿（site-fetch /u18）：限时 15 秒，旧版点播串行等它 60 秒，
// 登录失效/慢时整条播放转圈等死。回真实档位行 [{name,url}]。
async function u18Rows(embedUrl) {
  const variants = embedVariants(embedUrl);
  const target = variants.find((v) => v.indexOf('upload18.org') >= 0) || variants[0];
  try {
    const ur = await req.get('https://site-fetch.li768435813.workers.dev/u18?u=' + encodeURIComponent(target), { headers: { 'User-Agent': UA }, timeout: 10000, validateStatus: () => true });
    SJ_DIAG.u18http = ur && ur.status != null ? ur.status : -1;
    const uj = typeof ur.data === 'string' ? JSON.parse(ur.data) : ur.data;
    SJ_DIAG.u18ok = uj && uj.ok ? 'Y' : 'N';
    SJ_DIAG.u18cookie = uj && uj.cookie ? 'Y' : 'N';
    SJ_DIAG.u18frame = uj && uj.frame ? sjHost(uj.frame) : '-';
    if (uj && uj.error) SJ_DIAG.u18err = String(uj.error).replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 24) || '-';
    if (!uj || !uj.ok) return [];
    let st = uj.streams || [];
    SJ_DIAG.u18streams = st.length;
    if (!st.length && uj.frame) st = await streamsFromFrame(uj.frame, target, uj.cookie || '');
    SJ_DIAG.u18streams = st.length;
    if (st.length) return st.map((e) => ({ name: String(e.label || e.name || 'Upload18').toUpperCase(), url: e.url })).filter((e) => e.url);
  } catch (e) { SJ_DIAG.u18ok = 'ERR'; }
  return [];
}
// 候选探活三态：播单 + 首分片（Range，TS 同步字 0x47 或 ftyp）。
// ok=验通，dead=确诊死（4xx/5xx），unknown=超时等未知不误杀。
async function probeCandidate(url) {
  try {
    const r = await req.get(url, { headers: { 'User-Agent': UA, 'Referer': 'https://upload18.org/' }, timeout: 5000, responseType: 'text', transformResponse: [(d) => d], validateStatus: () => true });
    const text = typeof r.data === 'string' ? r.data : '';
    if (!text.includes('#EXTM3U')) return r.status >= 400 ? 'dead' : 'unknown';
    let seg = '';
    for (const line of text.split('\n')) {
      const t2 = line.trim();
      if (t2 && !t2.startsWith('#')) { seg = t2; break; }
    }
    if (!seg) return 'unknown';
    let segUrl = seg;
    try { segUrl = new URL(seg, url).toString(); } catch (e) { /* keep */ }
    if (/\.m3u8(\?|$)/i.test(segUrl)) return probeCandidate(segUrl);
    const sr = await req.get(segUrl, { headers: { 'User-Agent': UA, 'Referer': 'https://upload18.org/', Range: 'bytes=0-255' }, timeout: 5000, responseType: 'arraybuffer', validateStatus: () => true });
    const buf = sr && sr.data ? Buffer.from(sr.data) : Buffer.alloc(0);
    if ((sr.status === 200 || sr.status === 206) && buf.length >= 4 && (buf[0] === 0x47 || buf.slice(4, 8).toString() === 'ftyp')) return 'ok';
    if (sr.status >= 400) return 'dead';
    return 'unknown';
  } catch (e) { return 'unknown'; }
}
// 诊断探活（只读状态码）：播单状态 + 首分片状态/魔数，详情诊断用。
async function probeDiag(url, depth) {
  depth = depth || 0;
  try {
    const r = await req.get(url, { headers: { 'User-Agent': UA, 'Referer': 'https://upload18.org/' }, timeout: 5000, responseType: 'text', transformResponse: [(d) => d], validateStatus: () => true });
    const text = typeof r.data === 'string' ? r.data : '';
    if (!text.includes('#EXTM3U')) return 'PL' + r.status + 'len' + text.length;
    let seg = '';
    for (const line of text.split('\n')) {
      const t2 = line.trim();
      if (t2 && !t2.startsWith('#')) { seg = t2; break; }
    }
    if (!seg) return 'PL' + r.status + 'NOSEG';
    let segUrl = seg;
    try { segUrl = new URL(seg, url).toString(); } catch (e) { /* keep */ }
    if (/\.m3u8(\?|$)/i.test(segUrl) && depth < 2) return 'PL' + r.status + '>' + await probeDiag(segUrl, depth + 1);
    const sr = await req.get(segUrl, { headers: { 'User-Agent': UA, 'Referer': 'https://upload18.org/', Range: 'bytes=0-255' }, timeout: 5000, responseType: 'arraybuffer', validateStatus: () => true });
    const buf = sr && sr.data ? Buffer.from(sr.data) : Buffer.alloc(0);
    const magic = buf.length >= 4 && buf[0] === 0x47 ? 'TS' : (buf.length >= 8 && buf.slice(4, 8).toString() === 'ftyp' ? 'FTYP' : 'len' + buf.length);
    return 'PL' + r.status + 'SEG' + sr.status + magic;
  } catch (e) { return 'ERR'; }
}
// 候选排序：点中档位优先，其余高档在前；并行探活，验通第一，
// 全未验通回第一个未确诊死的（不回确诊死行堵死播放）。
async function pickCandidate(rows, wantLabel) {
  const seen = {};
  const cand = [];
  for (const r of rows || []) {
    if (!r || !r.url || seen[r.url]) continue;
    seen[r.url] = 1;
    cand.push(r);
  }
  if (!cand.length) return null;
  const hOf = (n) => { const m = String(n || '').match(/(\d{3,4})P/i); return m ? parseInt(m[1], 10) : 0; };
  cand.sort((a, b) => {
    const aw = wantLabel && String(a.name).toUpperCase() === String(wantLabel).toUpperCase() ? 1 : 0;
    const bw = wantLabel && String(b.name).toUpperCase() === String(wantLabel).toUpperCase() ? 1 : 0;
    if (aw !== bw) return bw - aw;
    return hOf(b.name) - hOf(a.name);
  });
  const states = await Promise.all(cand.slice(0, 6).map((r) => probeCandidate(r.url).catch(() => 'unknown')));
  for (let i = 0; i < states.length; i++) if (states[i] === 'ok') return cand[i];
  for (let i = 0; i < states.length; i++) if (states[i] !== 'dead') return cand[i];
  // 三修：全确诊死也回最高档真实行让播放器试（探活出口/UA 与播放器不同，
  // 旧版 VIP 行不探活直回、有的能播；回空/报错是必死）。不是假线路，是真 m3u8。
  return cand[0];
}
async function sniffM3u8(reqIn, pageUrl, timeoutMs) {
  try {
    const server = reqIn?.server;
    if (!server || typeof server.messageToDart !== 'function') return null;
    const res = await server.messageToDart({
      action: 'sniff',
      opt: { url: pageUrl, timeout: timeoutMs || 12000, rule: '(\\.m3u8|helvid\\.com/m/)' },
    });
    if (res && res.url && /^https?:\/\//.test(res.url)) return res;
  } catch (e) { /* ignore */ }
  return null;
}

async function crossPlay(reqIn, durl) {
  let title = (typeof subNameCache !== 'undefined' && subNameCache.get(durl)) || '';
  if (!/[A-Z]{2,10}-\d{2,8}/i.test(title)) { try { const dh = await getHtml(durl); const og = dh.match(/og:title" content="([^"]+)"/); if (og) title = og[1]; } catch (e) {} }
  const m = String(title).match(/[A-Z]{2,10}-\d{2,8}/i);
  if (!m) return null;
  const code = m[0].toLowerCase();
  const details = ['https://javct.net/v/' + code, 'https://javct.net/v/' + code + '-rm', 'https://javplayer.org/v/' + code, 'https://pubjav.com/play/' + code];
  const jobs = [];
  for (const du of details) for (const line of ['F4', 'FL', 'SW', 'DD', 'ST']) jobs.push([du, line]);
  const results = await Promise.all(jobs.map(async ([du, line]) => {
    try {
      const r = await req.get('https://f4-sess-acme-a76e1.vercel.app/api/sess?u=' + encodeURIComponent(du) + '&line=' + line, { headers: { 'User-Agent': UA, 'Accept': 'application/json' }, timeout: 8000, responseType: 'text', transformResponse: [(d) => d], validateStatus: () => true });
      const j = typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
      if (j && j.ok && j.embed) return j.embed;
    } catch (e) {}
    return '';
  }));
  const embeds = [...new Set(results.filter(Boolean))];
  if (!embeds.length) return null;
  // 2026-12-30 ADN-810：旧版 20 腿只取第一个嵌页手机嗅探，嗅不到就把
  // 嵌页 parse:1 丢给播放器转圈，其余嵌页全浪费。改：全部嵌页并行用
  // 站内已证的 resolveUpload18（直连+dfetch 并行取页、跟 iframe 抠
  // m3u8）解析，先出真 m3u8 者胜；全灭再逐个嗅探前 3 个嵌页（8 秒/个）；
  // 还不行才回第一个嵌页给播放器嗅探兜底。
  const extracted = await new Promise((resolve) => {
    let done = false, left = Math.min(embeds.length, 8);
    if (!left) { resolve(''); return; }
    for (const e of embeds.slice(0, 8)) {
      resolveUpload18(e).then((x) => {
        if (done) return;
        if (x) { done = true; resolve(x); }
        else if (--left <= 0) { done = true; resolve(''); }
      }).catch(() => { if (!done && --left <= 0) { done = true; resolve(''); } });
    }
  });
  if (extracted) return extracted;
  for (const e of embeds.slice(0, 3)) {
    const sn = await sniffM3u8(reqIn, e, 8000).catch(() => null);
    if (sn && sn.url) return sn.url;
  }
  return { embed: embeds[0] };
}
async function play(reqIn) {
  const body = reqIn?.body || {};
  let id = subNormKey(String(body.id || ''));
  const subsP = subSearchAll(id).catch(() => []);
  const headers = { 'User-Agent': UA, 'Referer': 'https://upload18.org/' };
  // 档位行 id: 播放页@@档位@@详情时铸的变体地址(b64)。点播现铸新地址
  // （详情铸的可能过期/绑出口），现铸全灭才用详情存的变体兜底。
  let wantLabel = '';
  let storedUrl = '';
  const atParts = id.split('@@');
  if (atParts.length >= 2 && /\/play\/\d+\//.test(atParts[0])) {
    id = atParts[0];
    wantLabel = atParts[1] || '';
    if (atParts[2]) {
      try { storedUrl = Buffer.from(atParts[2].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'); } catch (e) { storedUrl = ''; }
    }
  }
  const pm = id.match(/\/play\/(\d+)\//);
  const durl = pm ? SITE + '/' + pm[1] + '.html' : id;
  // 旧缓存的直链 m3u8 也走本地代理（fixM3u8 去 canary 行、补相对行），
  // 旧版直回变体地址、播放器直拉是 IPZZ-977 1080p 行转圈的嫌疑之一。
  if (/^https?:\/\//.test(id) && (id.indexOf('.m3u8') >= 0 || id.indexOf('/api/m3u8') >= 0 || id.indexOf('missav-hls') >= 0)) {
    const purl = proxyM3u8Url(reqIn, id, SITE + '/');
    return subAttach({ parse: 0, url: purl || id, header: headers }, subsP);
  }
  // 2026-12-29 用户批准 supjav 跨源：跨源优先，站内兜底
  try {
    const cx0 = await crossPlay(reqIn, durl).catch(() => null);
    if (cx0 && typeof cx0 === 'string') { const px = proxyM3u8Url(reqIn, cx0, SITE + '/'); return subAttach({ parse: 0, url: px || cx0, header: headers }, subsP); }
    if (cx0 && cx0.embed) return subAttach({ parse: 1, jx: 0, url: cx0.embed, header: { 'User-Agent': UA, 'Referer': 'https://javct.net/' } }, subsP);
  } catch (e) {}
  try {
    let embedUrl = '';
    if (/\/play\/\d+\//.test(id)) {
      const playPage = await fetchPlayPage(id, durl);
      const im = playPage.match(/<iframe[^>]+src="([^"]+)"/i);
      if (im) embedUrl = im[1].startsWith('//') ? 'https:' + im[1] : im[1];
    }
    if (!embedUrl) {
      const dh = await getHtml(durl);
      const dm = dh.match(/data-link="(https?:\/\/supjav\.(?:xxx|com)\/play\/[^"]+)"/);
      if (dm) {
        const playPage = await fetchPlayPage(dm[1], durl);
        const im = playPage.match(/<iframe[^>]+src="([^"]+)"/i);
        if (im) embedUrl = im[1].startsWith('//') ? 'https:' + im[1] : im[1];
      }
    }
    if (embedUrl) {
      // 2026-12-17: u18 登录腿与直取腿并行竞速（旧版串行先等 u18 60 秒、
      // 回行不探活直回 st[0]，登录失效就是整条转圈）。两腿候选合并探活，
      // 验通的走本地代理回；点中档位优先，死档自动落下一档。
      let rows = await raceRows([
        u18Rows(embedUrl).catch(() => []),
        resolveUpload18(embedUrl).then(async (m3u8) => m3u8 ? rowsOfMaster(m3u8, embedUrl) : []).catch(() => []),
      ], 20000);
      if (storedUrl) rows.push({ name: wantLabel || 'Upload18', url: storedUrl });
      let pick = await pickCandidate(rows, wantLabel);
      if (!pick) {
        // 2026-12-18 八修：签名帧页对机房出口全 403（诊断坐实：登录 200、
        // 帧三主机 NO_HTML、tiers:0），真浏览器中转又超时。改手机侧嗅探：
        // WebView 真浏览器打开嵌页过 CF，嗅到 helvid m3u8 再解析真实档位
        // 行回播放器——回的仍是真实线路，不是网页行。逐个嵌页主机试。
        for (const variant of embedVariants(embedUrl)) {
          const sn = await sniffM3u8(reqIn, variant).catch(() => null);
          if (!sn || !sn.url) continue;
          const srows = await rowsOfMaster(sn.url, variant).catch(() => []);
          pick = await pickCandidate(srows.length ? srows : [{ name: wantLabel || 'VIP1', url: sn.url }], wantLabel);
          if (pick) break;
        }
      }
      if (pick) {
        const purl = proxyM3u8Url(reqIn, pick.url, embedUrl);
        return subAttach({ parse: 0, url: purl || pick.url, header: headers }, subsP);
      }
      return { parse: 0, url: '', message: '未解析到真实线路' };
    }
    if (storedUrl) {
      const purl = proxyM3u8Url(reqIn, storedUrl, SITE + '/');
      return subAttach({ parse: 0, url: purl || storedUrl, header: headers }, subsP);
    }
  } catch (e) { /* fallthrough */ }
  return { parse: 0, url: '', message: '播放解析失败' };
}


// ---------------- 字幕聚合（沿用旧版 Layer A） ----------------
function subNormKey(k) {
  const s = String(k || '');
  const i = s.indexOf('$');
  if (i > 0) {
    const before = s.slice(0, i);
    if (before.length <= 30 && !/[{/]/.test(before) && !/http/i.test(before)) return s.slice(i + 1).trim();
  }
  return s.trim();
}

// detail 侧登记: 片名按 [detail 入参 id, vod_id, 每个 episode 的
// 播放 id] 多键写入 subNameCache, 并以首个 episode id 预热搜索。
function subRegister(detailIds, vod) {
  try {
    if (!vod || !vod.vod_name) return;
    const name = String(vod.vod_name);
    const keys = new Set();
    for (const i of (Array.isArray(detailIds) ? detailIds : [detailIds])) {
      if (i) keys.add(String(i));
    }
    if (vod.vod_id) keys.add(String(vod.vod_id));
    const eps = [];
    for (const grp of String(vod.vod_play_url || '').split('$$$')) {
      for (const seg of grp.split('#')) {
        const k = seg.indexOf('$');
        if (k >= 0) {
          const ep = seg.slice(k + 1);
          if (ep) { keys.add(ep); eps.push(ep); }
        }
      }
    }
    for (const k of keys) subCacheName(k, name);
    const warmKey = eps[0] || (vod.vod_id ? String(vod.vod_id) : '');
    if (warmKey) subWarm(warmKey);
  } catch (e) { /* 字幕登记失败不影响详情 */ }
}

// play 侧挂载: 仅当结果带非空 url 且字幕有命中时才加 subs 键。
async function subAttach(res, subsP) {
  try {
    const subs = await subsP;
    if (subs && subs.length && res && typeof res === 'object' && res.url) res.subs = subs;
  } catch (e) { /* 字幕挂载失败不影响播放结果 */ }
  return res;
}

// ---------------- 字幕聚合 (Layer A 重写, 2026-10-23) ----------------
// 按用户自有迅雷看看 REX 组件 (xunlei.subtitle) 的方法重写: 旧版把
// [番号, 全标题, 番号+标题] 多个键的召回合并成一池只排序不过滤,
// 全标题键的模糊召回灌进大量别片字幕 (实测 JUR-887 全标题键池
// 前排即 JUX-021 等别片), 且迅雷档位恒占满上限 10, SubtitleCat
// 永远挤不进来。新版三招 (与组件一致):
// (a) 键序逐个查、首个有结果的键即停 — 番号键命中的池小而准;
// (b) 命中后严过滤: 条目 name/langs/ext 须含番号 (宽松形亦可)
//     或片名全文, 不含的全扔, 无回退 (组件原法的回退宽松名单
//     在冷门番号上会把邻近番号的模糊池整池放行, 实测有害已删;
//     乱码单字键亦实测能召回无关字幕, 同样靠严过滤挡下);
// (c) 组件打分: cid_match 100000、含番号 +25000, 再加 oracle 自
//     带 score / fingerprintScore / 下载量, 按名+址去重取 top。
// 槽位 (用户钦定): 迅雷 (键序 [番号, 紧凑番号]) > 迅雷看看
// (组件完整键序 [番号, 紧凑番号, 番号+标题, 紧凑番号+标题,
// 全标题]) > SubtitleCat; 两迅雷槽同走同一 oracle 接口、不管
// 重不重复, 合并按 URL 去重、同条归高档位。合并序 = 档位 ->
// 语言 (简中>繁中>双语>英文>日文>其他, 沿用 subLangOf 口径)
// -> 分数; 全局上限 10、单槽软上限 8 (SubtitleCat 留位)。
// 全程 subHttp (框架 req 主栈), 迅雷系逐请求超时 3s、键序串行
// 首中即停; 总预算 6s、失败全静默; 无结果时 play 返回对象不带
// subs 键, 与未接入前逐字段一致。SubHD (下载被站方门控) 与
// 射手 (源站 522) 仍不接入。
const SUB_TTL = 10 * 60 * 1000;
const subNameCache = new Map();   // durl -> 片名 (detail 时 best-effort 写入)
const subResultCache = new Map(); // durl -> {ts, subs}
const SUB_UA = (typeof UA !== 'undefined' && UA) ? UA : 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/604.1.14 (KHTML, like Gecko)';

function subCleanText(s) {
  return String(s || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
}

// subHttp: 状态码不抛错、仅 2xx 给正文、文本恒等变换防自动 JSON 解析, 底层框架 req。
async function subHttp(url, headers, timeoutMs) {
  try {
    const r = await req.request({
      method: 'GET',
      url,
      headers: headers || {},
      timeout: timeoutMs || 10000,
      responseType: 'text',
      transformResponse: [(d) => d],
      validateStatus: () => true,
      maxRedirects: 5,
    });
    const text = typeof r.data === 'string' ? r.data : (r.data == null ? '' : String(r.data));
    const ok = r.status >= 200 && r.status < 300;
    return { status: r.status || 0, body: ok ? text : '' };
  } catch (e) {
    return { status: 0, body: '' };
  }
}

function subCacheName(durl, name) {
  if (!durl || !name) return;
  subNameCache.set(durl, String(name));
  if (subNameCache.size > 200) subNameCache.delete(subNameCache.keys().next().value);
}

function subSlugTitle(durl) {
  const slug = (String(durl || '').match(/\/video\/([^/]+)\//) || [])[1] || '';
  return slug ? subCleanText(slug.replace(/[-_]+/g, ' ')) : '';
}

// 番号抽取 (移植自迅雷看看 REX 组件 extractSearchCode 的核心档)
function subExtractCode(text) {
  const s = String(text || '').toUpperCase().replace(/[._]/g, ' ').replace(/\s+/g, ' ');
  const pats = [
    /\bFC2(?:[- ]?PPV)?[- ]?\d{5,8}\b/,
    /\bCARIBBEANCOM[- ]?\d{6}[- ]?\d{3}\b/,
    /\bCARIB(?:PR)?[- ]?\d{6,8}\b/,
    /\b1PONDO[- ]?\d{6,8}\b/,
    /\bHEYZO[- ]?\d{3,6}\b/,
    /\b[A-Z]{2,10}[- ]\d{2,8}[A-Z]?\b/,
    /\b[A-Z]{2,10}\d{2,8}[A-Z]?\b/,
  ];
  for (const re of pats) {
    const m = s.match(re);
    if (m) {
      let code = m[0].replace(/\s+/g, '-').replace(/-+/g, '-');
      // Caribbeancom 番号本体是日期码 (022009-991), 字幕源按日期码索引
      if (code.indexOf('CARIBBEANCOM-') === 0) code = code.slice('CARIBBEANCOM-'.length);
      return code;
    }
  }
  return '';
}

// 搜索上下文: 片名、番号、紧凑番号、标题部分 (去番号与噪声词)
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

// 迅雷槽键序: 只番号两键 (锚定)
function subKeysX(ctx) {
  const keys = [];
  if (ctx.code) {
    keys.push(ctx.code);
    if (ctx.compact && ctx.compact !== ctx.code) keys.push(ctx.compact);
  }
  return keys;
}

// 迅雷看看槽键序: 组件完整键序 (番号、紧凑番号、番号+标题、
// 紧凑番号+标题、全标题), 逐个查、首中即停。
function subKeysXL(ctx) {
  const keys = subKeysX(ctx);
  if (ctx.code && ctx.titlePart) {
    keys.push(ctx.code + ' ' + ctx.titlePart);
    keys.push(ctx.compact + ' ' + ctx.titlePart);
  }
  if (ctx.title && ctx.title !== ctx.code) keys.push(ctx.title);
  return [...new Set(keys)].filter((k) => k.length >= 2);
}

// 严过滤的匹配文本 (组件口径: 片名 + 上下文, 全小写与去分隔符两形)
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

// 语言判定: rank 越小越优先 (简中 > 繁中 > 双语 > 英文 > 其他)
function subLangOf(name, langs) {
  const s = (String(name || '') + ' ' + String(langs || '')).toLowerCase();
  // 尾码优先 (2026-11-07)：SubtitleCat 文件形如 "<标题>-<语码>.srt"，尾码才是文件实际语言；标题里的"简体中文"是原字幕名，不能覆盖尾码。
  const tail = String(name || '').match(/[-_.]([a-z]{2,3})\.(?:srt|vtt|ass|ssa)$/i);
  if (tail) {
    const c = tail[1].toLowerCase();
    if (c === 'zh' || c === 'chs' || c === 'cn' || c === 'hans') return { tag: '简中', rank: 0 };
    if (c === 'cht' || c === 'tw' || c === 'hant') return { tag: '繁中', rank: 1 };
    if (c === 'en' || c === 'eng') return { tag: '英文', rank: 3 };
    if (c === 'ja' || c === 'jpn' || c === 'jp') return { tag: '日文', rank: 4 };
    if (/^(fr|fre|de|ger|es|spa|it|ita|pt|por|ru|rus|nl|dut|sv|swe|da|dan|fi|fin|no|nor|pl|pol|cs|cze|sk|slo|hu|hun|ro|rum|bg|bul|uk|ukr|el|gre|tr|tur|ar|ara|he|heb|hi|hin|id|ind|ms|may|vi|vie|th|tha|km|khm|ko|kor|ak|af|afr|sq|alb|eu|baq|ca|cat|gl|glg|cy|wel|ga|gle|gd|gla|br|bre|co|cos|eo|epo|et|est|lv|lav|lt|lit|mt|mlt|sl|slv|mk|mac|sr|srp|hr|hrv|bs|bos|am|amh|so|som|sw|swa|yo|yor|ig|ibo|ha|hau|zu|zul|xh|xho|st|sot|sn|sna|ka|geo|hy|arm|az|aze|kk|kaz|uz|uzb|mn|mon|ky|kir|tg|tgk|tk|tuk|ti|tir|fa|per|ur|urd|bn|ben|ta|tam|te|tel|ml|mal|mr|mar|pa|pan|gu|guj|kn|kan|as|asm|or|ori|sa|san|ne|nep|si|sin|my|bur|lo|lao)$/.test(c)) return { tag: '', rank: 5 };
  }
  if (/简体|简中|chs|zh[-_. ]?cn|zh[-_. ]?hans/.test(s)) return { tag: '简中', rank: 0 };
  if (/繁体|繁中|cht|zh[-_. ]?tw|zh[-_. ]?hk|zh[-_. ]?hant/.test(s)) return { tag: '繁中', rank: 1 };
  if (/双语|中英|中日|bilingual/.test(s)) return { tag: '双语', rank: 2 };
  if (/英文|english|eng|(^|[-_. ])en([-_. ]|$)/.test(s)) return { tag: '英文', rank: 3 };
  if (/日文|日语|japanese|jpn|(^|[-_. ])ja([-_. ]|$)/.test(s)) return { tag: '日文', rank: 4 };
  return { tag: '', rank: 5 };
}

const SUB_TEXT_RE = /\.(srt|vtt|ass|ssa)(\?|#|$)/i;

// 文本字幕格式判定: 文件名扩展名 > 条目 ext 字段 > url 后缀;
// 压缩包一律剔除 (与组件 getExt 口径一致, 只认 srt/vtt/ass/ssa)。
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

// 裸哈希名不可读: 显示名换成番号字幕 (匹配/过滤仍用原名)
function subDispName(nm, code) {
  const base = String(nm || '').replace(/\.(srt|vtt|ass|ssa)$/i, '');
  if (/^[0-9a-f]{24,}$/i.test(base.trim())) return code ? code + ' 字幕' : '字幕';
  return nm;
}

// oracle 单键查询 (同趟搜索内按键缓存, 两槽共用, 不重复发请求)
async function subOracle(key, ocache) {
  if (ocache.has(key)) return ocache.get(key);
  const p = (async () => {
    const r = await subHttp('https://api-shoulei-ssl.xunlei.com/oracle/subtitle?name=' + encodeURIComponent(key),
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

// oracle 条目归一 (组件 normalizeResult 的字段口径)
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

// 严过滤 (组件口径): 条目 name/langs/ext 须含番号 (原形或宽松
// 形) 或片名全文, 否则扔掉。片名分支必须守非空: 个别蜘蛛的
// 播放 id 与 detail 登记键对不上时片名缓存会落空 (title=''),
// 空串是任何字符串的子串, 不守就会全池放行 (bigbuttshub 实测
// 教训: 假番号 EMPTY-24 搜出的 Sherlock 剧集字幕整页漏入)。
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

// 组件打分 (scoreItem 的电影路径): cid_match 100000、含番号
// +25000、oracle 自带 score/fingerprintScore、下载量、时长/大小。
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

// 迅雷系槽位 (迅雷 tier 0 / 迅雷看看 tier 1): 键序逐个查、首个
// 有结果的键即停; 命中池只过严过滤、无任何回退 — 组件原法的
// 「过滤到空回退宽松名单」在冷门番号上实测有害 (oracle 对无精
// 确字幕的番号返回邻近番号的模糊池, 回退等于整池垃圾放行:
// MOGK-006 挂上 MOGK-004/002、FC2-PPV-4991508 挂上他人番号),
// 与「宁缺毋滥」冲突, 故删除 (与 REX 版相关性闸门口径一致)。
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

// SubtitleCat 槽 (tier 2): 沿用旧芯搜索/解析 (按番号键搜、逐页
// 取按语言分的直链), 同样过严过滤 (无回退)。
async function subFromSubtitleCat(ctx, match, bag) {
  const key = ctx.code || ctx.title;
  if (!key) return;
  const r = await subHttp('https://subtitlecat.com/index.php?search=' + encodeURIComponent(key),
    { 'User-Agent': SUB_UA, Referer: 'https://subtitlecat.com/' }, 5000);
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
    const pr = await subHttp('https://subtitlecat.com/' + p, { 'User-Agent': SUB_UA, Referer: 'https://subtitlecat.com/' }, 4000);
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

// 合并: 档位 -> 语言 -> 分数; 按 URL 去重 (同条归先到高档位);
// 全局上限 10、单槽软上限 8 (给 SubtitleCat 留位)。
// 时长后缀（2026-11-02）：oracle 给毫秒（>100000 视为毫秒除 1000），
// 秒级原值直接用；无时长不显示、不编造。
// 去重键用秒（2026-11-02 名字+时长口径）：毫秒值 >100000 除 1000；
// 无时长记 nodur（沿用名字去重）；同名同时长才算重复。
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

const subInflight = new Map(); // durl -> Promise<subs> (detail 预热与 play 共用同一趟)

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
      // 总预算 6s: 到点先用已入 bag 的部分合并返回; 后台源跑完
      // 后若凑出结果再迟填缓存 (慢出口下 detail 预热靠此命中)。
      // 空结果不缓存 (无字幕的片每次点播重查, 由在途去重兜底)。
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

// detail 入口即预热 (不 await): 慢出口下单趟搜索可达数秒, 让它
// 与详情页的铸造链并行跑, 用户点播时 play 直接命中缓存/在途。
function subWarm(durl) {
  subSearchAll(durl).catch(() => {});
}

export default function createSpider() {
  return {
    meta: { key: KEY, name: NAME, type: 3 },
    api: async (fastify) => {
      fastify.post('/init', init);
      fastify.post('/home', home);
      fastify.post('/homeVod', homeVod);
      fastify.post('/category', category);
      fastify.post('/detail', detail);
      fastify.post('/play', play);
      fastify.post('/search', search);
      fastify.get('/proxy/m3u8', m3u8Proxy);
    },
  };
}
// 跨源 MissAV（参考已修好源）：按番号取 missav.fans 详情 packed 解档位，走 Vercel/Worker 中转
async function crossMissAV(code) {
  try {
    code = String(code || '').toLowerCase();
    if (!/^[a-z]{2,}-?\d/.test(code)) return [];
    let html = '';
    for (const u of ['https://missav.fans/cn/' + code, 'https://missav-fetch.li768435813.workers.dev/?u=' + encodeURIComponent('https://missav.fans/cn/' + code)]) {
      try { const r = await req.get(u, { headers: { 'User-Agent': UA }, timeout: 20000, responseType: 'text', transformResponse: [(d) => d], validateStatus: () => true }); const t = String(r.data || ''); if (t.length > 5000 && t.indexOf('Just a moment') < 0) { html = t; break; } } catch (e) {}
    }
    if (!html) return [];
    const m = html.match(/eval\s*\(\s*function\s*\(\s*p\s*,\s*a\s*,\s*c\s*,\s*k\s*,\s*e\s*,\s*d\s*\)[\s\S]+?\}\s*\(\s*'([\s\S]+?)'\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*'([\s\S]+?)'[\s\S]+?\)/);
    if (!m) return [];
    let p = m[1]; const a = parseInt(m[2], 10), c = parseInt(m[3], 10), k = m[4].split('|');
    const enc = (n) => (n < a ? '' : enc(Math.floor(n / a))) + ((n = n % a) > 35 ? String.fromCharCode(n + 29) : n.toString(36));
    for (let i = c - 1; i >= 0; i--) { const key = enc(i); if (k[i]) p = p.split(new RegExp('\\b' + key + '\\b', 'g')).join(k[i]); }
    const urls = p.match(/https?:\/\/[^\s'"<>]+\.m3u8/g) || [];
    const sizeMap = { '1920x1080': '1080p', '1280x720': '720p', '842x480': '480p', '640x360': '360p' };
    const seen = {}, out = [];
    for (const u of urls) {
      const mm = u.match(/\/(1080p|720p|480p|360p|1920x1080|1280x720|842x480|640x360)\/video\.m3u8$/);
      if (!mm) continue;
      const res = sizeMap[mm[1]] || mm[1];
      if (seen[res]) continue; seen[res] = true;
      let pu = u;
      if (/c\.surrit\.com/.test(u)) pu = 'https://missav-cover-vercel-acme-a76e1.vercel.app/api/m3u8?u=' + encodeURIComponent(u) + '&r=' + encodeURIComponent('https://missav.live/');
      else if (/c-surrit\.mrstcdn\.store/.test(u)) pu = 'https://missav-cover-vercel-acme-a76e1.vercel.app/api/m3u8?u=' + encodeURIComponent(u) + '&r=' + encodeURIComponent('https://missav.fans/');
      else pu = 'https://missav-hls.li768435813.workers.dev/m3u8?u=' + encodeURIComponent(u);
      out.push({ label: res.toUpperCase(), url: pu });
    }
    const order = { '1080P': 0, '720P': 1, '480P': 2, '360P': 3 };
    out.sort((x, y) => (order[x.label] || 9) - (order[y.label] || 9));
    return out.filter((e) => e.label === '1080P' || e.label === '720P').length ? out.filter((e) => e.label === '1080P' || e.label === '720P') : out;
  } catch (e) { return []; }
}
function codeOf(s) { const m = String(s || '').toLowerCase().match(/([a-z]{2,})-?(\d{3,})/); return m ? m[1] + '-' + m[2] : ''; }
async function streamsFromFrame(frameUrl, referer, cookie) {
  // 四修：旧版三主机串行各 12 秒，超过 raceRows 14 秒截止，u18 腿永远来不及出行。
  // 改三主机并行、先出档位者胜；每主机直连+dfetch 并行（fastGet 内容验收）。
  const hostVariants = [frameUrl, frameUrl.replace(/\.playfree\.(sbs|cyou)\//, '.playrandom.click/'), frameUrl.replace(/\.playrandom\.click\//, '.playfree.sbs/')];
  const legs = hostVariants.map((fv) => streamsFromFrameOne(fv, referer, cookie).catch(() => []));
  return new Promise((resolve) => {
    let done = false, left = legs.length;
    for (const leg of legs) leg.then((st) => {
      if (done) return;
      if (st && st.length) { done = true; resolve(st); }
      else if (--left <= 0) { done = true; resolve([]); }
    }).catch(() => { if (!done && --left <= 0) { done = true; resolve([]); } });
  });
}
async function streamsFromFrameOne(frameUrl, referer, cookie) {
  try {
    const html = await fastGet(frameUrl, referer || 'https://upload18.org/', cookie);
    const m = html.match(/"m3u8"\s*:\s*"([^"]+)"/) || html.match(/(https?:\\?\/\\?\/[^\s"'<>]+\.m3u8[^\s"'<>]*)/);
    if (!m) { SJ_DIAG.frameArr.push(sjHost(frameUrl) + ':' + (html ? 'NO_M3U8' : 'NO_HTML')); return []; }
    const master = m[1].replace(/\\\//g, '/').replace(/&amp;/g, '&');
    const mt = await getMasterText(master);
    const out = []; const lines = mt.split('\n');
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].indexOf('#EXT-X-STREAM-INF') !== 0) continue;
      const rm = lines[i].match(/RESOLUTION=(\d+)x(\d+)/); const nm = lines[i].match(/NAME="([^"]+)"/);
      let u = ''; for (let j = i + 1; j < lines.length; j++) { const t2 = lines[j].trim(); if (t2 && t2.charAt(0) !== '#') { u = t2; break; } }
      if (!u) continue; try { u = new URL(u, master).toString(); } catch (e) {}
      out.push({ label: nm ? nm[1].toUpperCase() : (rm ? rm[2] + 'P' : 'Upload18'), url: u });
    }
    SJ_DIAG.frameArr.push(sjHost(frameUrl) + ':M3U8tiers' + out.length);
    return out.length ? out : [{ label: 'Upload18', url: master }];
  } catch (e) { return []; }
}
