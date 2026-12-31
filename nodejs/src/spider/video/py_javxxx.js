// JavXXX — javxxx.me（WordPress + spacex 主题）
// 播放链（2026-11-28 逆向 cast.js 坐实）：
//   详情页 #player-wrapper 的 data-ts-live 是 RC4 密文（base64）。
//   密钥 = reverse(btoa(data-ts-id + "_0x48107a"))；RC4 解密后是 base64，
//   再 atob 一次得到 sources token（两样本实测验证，见下方 fme）。
//   POST https://{domain}/api2/play/ {sources: token, ver: '2'}（form 编码），
//   响应 {"status": true, "data": "<密文>"}；data 再用后缀 "WMWQo"
//   同法 RC4 解密（第二解密）得到 //video.{domain} 的 iframe 地址，
//   取 iframe 页抽 m3u8 直链。
//   密钥/后缀由 cast.js 混淆字符串表解出（旋转量 r=98，原版解码器验证）。
// 注意：API 与 iframe 两步在 VM 侧被站方 CF 拦（403），无法在 VM 验证；
//   蜘蛛跑在用户手机（住宅 IP）上，站方不对住宅 IP 设限，链路按浏览器实测复现。
// 分类：v 号会变（Censored v30→v38），type_id 只用 slug，v 号每次从首页
//   动态解析（带缓存 + 失败重解析一次），硬编码默认值仅作回落。
// 子分类做筛选卡片（不平铺）：Censored 下英/中/印尼字幕，Uncensored 下
//   FC2 PPV / Decensored（LTX）/ Uncensored Leaked（LTX）。
// 详情给真 videoUrl（不懒解析）；有番号的片接字幕芯。
import req from '../../util/req.js';
import * as cheerio from 'cheerio';

const KEY = 'py_javxxx';
const NAME = 'JavXXX';
const HOST = 'https://www.javxxx.me';
const JINA = 'https://r.jina.ai/';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

// 顶级分类（type_id = slug，不含 v 号）
const CLASSES = [
  { type_id: 'uncensored-leaked', type_name: '无码流出' },
  { type_id: 'decensored', type_name: 'LTX' },
  { type_id: 'tag-huge-butt', type_name: '巨尻' },
  { type_id: 'tag-nice-butt', type_name: '巨臀' },
  { type_id: 'tag-big-ass', type_name: '大屁股' },
  { type_id: 'tag-big-tits', type_name: '巨乳' },
  { type_id: 'censored', type_name: 'Censored' },
  { type_id: 'uncensored', type_name: 'Uncensored' },
  { type_id: 'amateur', type_name: 'Amateur' },
  { type_id: 'tags', type_name: '标签' },
  { type_id: 'studios', type_name: '片商' },
  { type_id: 'actress', type_name: '演员' },
];

// 子分类筛选卡片（value = 子分类 slug；LTX：Decensored、Uncensored Leaked）
const FILTERS = {
  censored: [
    { key: 'sub', name: '子分类', value: [
      { n: 'English Subtitle', v: 'english-subtitle' },
      { n: 'Chinese Subtitle', v: 'chinese-subtitle' },
      { n: 'Subtitle Indonesia', v: 'subtitle-indonesia' },
    ] },
  ],
  uncensored: [
    { key: 'sub', name: '子分类', value: [
      { n: 'FC2 PPV', v: 'fc2-ppv' },
      { n: 'Decensored', v: 'decensored' },
      { n: 'Uncensored Leaked', v: 'uncensored-leaked' },
    ] },
  ],
};

// v 号默认值（首页解析失败时回落；2026-11-28 jina 首页实测）
const V_DEFAULT = {
  'censored': 'v38',
  'uncensored': 'v9',
  'amateur': 'v34',
  'english-subtitle': 'v18',
  'chinese-subtitle': 'v23',
  'subtitle-indonesia': 'v9',
  'fc2-ppv': 'v36',
  'decensored': 'v19',
  'uncensored-leaked': 'v12',
};

let vMapCache = null; // slug -> v 号

function cleanText(s) {
  return String(s || '').replace(/\s+/g, ' ').trim();
}

function absUrl(u, base) {
  u = String(u || '').trim();
  if (!u) return '';
  if (/^https?:\/\//i.test(u)) return u;
  if (u.startsWith('//')) return 'https:' + u;
  const b = base || HOST;
  return b + (u.startsWith('/') ? u : '/' + u);
}

function isRealHtml(t) {
  if (!t || typeof t !== 'string') return false;
  if (t.includes('Just a moment...')) return false;
  if (t.includes('Attention Required')) return false;
  if (t.length < 1000) return false;
  return true;
}

function isCfBlock(t) {
  return /Just a moment|Attention Required|challenges\.cloudflare/i.test(t || '');
}

// 取页：直连优先，失败/被 CF 拦则走 jina 兜底（直连被拦时设备上 5G 移动 IP 也常被拦）。
// 直连回 HTML，jina 回 Markdown；列表解析两种都认，详情仍需直连 HTML 才有 data-ts-live。
async function getText(url, referer) {
  // ⓪ Worker 服务端直取（2026-12-05：手机直连被拦、jina 缓存旧页致列表不最新；
  //    Worker 直连站方实测拿到与首页一致的最新列表）
  for (let wi = 0; wi < 1; wi++) {
  try {
    const wurl = 'https://javxxx-fetch.li768435813.workers.dev/fetch?u=' + encodeURIComponent(url);
    let t = '';
    try {
      const r = await req.get(wurl, { headers: { 'User-Agent': UA }, timeout: 20000 });
      t = typeof r.data === 'string' ? r.data : '';
    } catch (e) {}
    if (!isRealHtml(t) && typeof fetch === 'function') {
      const r2 = await fetch(wurl, { headers: { 'User-Agent': UA } });
      if (r2.ok) t = await r2.text();
    }
    if (isRealHtml(t)) return t;
  } catch (e) {}
  }
  try {
    const uo = new URL(url);
    const rr = await req.post('https://avdb-relay-acme-a76e1.vercel.app/api/javdb-login', JSON.stringify({ mode: 'fetch', host: uo.hostname, path: uo.pathname + uo.search }), { headers: { 'User-Agent': UA, 'Content-Type': 'application/json' }, timeout: 20000, responseType: 'text', transformResponse: [(d) => d], validateStatus: () => true });
    const jj = typeof rr.data === 'string' ? JSON.parse(rr.data) : rr.data;
    if (jj && jj.html && isRealHtml(jj.html)) return jj.html;
  } catch (e) {}
  // ①② 直连与 jina HTML 并行竞速，先到先用（串行等直连超时太慢）
  const legDirect = (async () => {
    try {
      const r = await req.get(url, {
        headers: {
          'User-Agent': UA,
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
          'Referer': referer || HOST + '/',
        },
        timeout: 15000,
      });
      const t = typeof r.data === 'string' ? r.data : '';
      return isRealHtml(t) ? t : '';
    } catch (e) { return ''; }
  })();
  const legJina = (async () => {
    try {
      const r = await req.get(JINA + url, {
        headers: { 'User-Agent': UA, 'x-respond-with': 'html', 'x-no-cache': 'true' },
        timeout: 30000,
      });
      const t = typeof r.data === 'string' ? r.data : '';
      return (t && t.length > 1000 && !isCfBlock(t) && /thumb-block|player-wrapper|video-img/.test(t)) ? t : '';
    } catch (e) { return ''; }
  })();
  const raced = await new Promise((resolve) => {
    let done = false;
    let pending = 2;
    const fin = (v) => { if (!done) { done = true; resolve(v); } };
    [legDirect, legJina].forEach((p) => p.then((v) => { if (v) fin(v); else if (--pending === 0) fin(''); }).catch(() => { if (--pending === 0) fin(''); }));
  });
  if (raced) return raced;
  // ③ jina Markdown 兜底
  try {
    const r = await req.get(JINA + url, {
      headers: { 'User-Agent': UA, Accept: 'text/plain', 'x-no-cache': 'true' },
      timeout: 30000,
    });
    const t = typeof r.data === 'string' ? r.data : '';
    // jina 成功回 Markdown（含 'Markdown Content:'）；429 限流回 JSON，必须排除
    if (t && t.includes('Markdown Content:') && !isCfBlock(t)) return t;
  } catch (e) { /* 失败 */ }
  return '';
}

// ---------- base64 / RC4（cast.js _0xfme 的纯 JS 复现） ----------
// b64 解码：atob（猫源沙箱可用，见 7mmtv.js）；失败回落 Buffer。
function b64ToBytes(b64) {
  const clean = String(b64 || '').replace(/[^A-Za-z0-9+/=]/g, '');
  if (!clean) return new Uint8Array(0);
  try {
    const bin = atob(clean);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch (e) {}
  try {
    if (typeof Buffer !== 'undefined') {
      const b = Buffer.from(clean, 'base64');
      return new Uint8Array(b.buffer, b.byteOffset, b.byteLength);
    }
  } catch (e2) {}
  return new Uint8Array(0);
}
// b64 编码：Buffer（猫源沙箱有，见 javass.js）；无 Buffer 时纯 JS（ASCII 输入）。
function bytesToB64(bytes) {
  try {
    if (typeof Buffer !== 'undefined') return Buffer.from(bytes).toString('base64');
  } catch (e) {}
  const alpha = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i], b1 = i + 1 < bytes.length ? bytes[i + 1] : 0, b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out += alpha[b0 >> 2] + alpha[((b0 & 3) << 4) | (b1 >> 4)]
      + (i + 1 < bytes.length ? alpha[((b1 & 15) << 2) | (b2 >> 6)] : '=')
      + (i + 2 < bytes.length ? alpha[b2 & 63] : '=');
  }
  return out;
}
function strToBytes(s) {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 0xff;
  return out;
}
function bytesToStr(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i++) out += String.fromCharCode(bytes[i]);
  return out;
}
function rc4(keyBytes, dataBytes) {
  const S = new Uint8Array(256);
  for (let i = 0; i < 256; i++) S[i] = i;
  let j = 0;
  for (let i = 0; i < 256; i++) {
    j = (j + S[i] + keyBytes[i % keyBytes.length]) & 0xff;
    const t = S[i]; S[i] = S[j]; S[j] = t;
  }
  const out = new Uint8Array(dataBytes.length);
  let i = 0; j = 0;
  for (let n = 0; n < dataBytes.length; n++) {
    i = (i + 1) & 0xff;
    j = (j + S[i]) & 0xff;
    const t = S[i]; S[i] = S[j]; S[j] = t;
    out[n] = dataBytes[n] ^ S[(S[i] + S[j]) & 0xff];
  }
  return out;
}
// _0xfme 复现：
//   isFirst=true（取 sources token）：后缀 '_0x48107a'；
//   isFirst=false（解响应 data 得 iframe 地址）：后缀为字面量 'undefined'
//   （cast.js 2.3.1 实测，旧版 WMWQo 已失效）。
// 密钥 = reverse(btoa(tsId + 后缀))；密文 = atob(输入)；
// RC4 解密后是 base64 串，再 atob 一次得明文。
function fme(tsId, encB64, isFirst) {
  const suffix = isFirst ? '_0x48107a' : 'undefined';
  const keyB64 = bytesToB64(strToBytes(String(tsId) + suffix));
  const keyStr = keyB64.split('').reverse().join('');
  const keyBytes = strToBytes(keyStr);
  const cipher = b64ToBytes(encB64);
  if (!cipher.length || !keyBytes.length) return '';
  const mid = rc4(keyBytes, cipher);
  const midStr = bytesToStr(mid);
  const plain = b64ToBytes(midStr);
  if (!plain.length) return '';
  return bytesToStr(plain);
}

// ---------- 分类 v 号动态解析 ----------
function parseVMap(html) {
  const m = {};
  if (!html) return m;
  const re = /\/((?:v\d+))\/category\/([a-z0-9\-]+)\//gi;
  let mm;
  while ((mm = re.exec(html)) !== null) {
    const v = mm[1], slug = mm[2].toLowerCase();
    if (!m[slug]) m[slug] = v;
  }
  return m;
}

async function getVMap(force) {
  if (vMapCache && !force) return vMapCache;
  const html = await getText(HOST + '/', HOST + '/');
  const m = parseVMap(html);
  vMapCache = m;
  return m;
}

function vFor(slug, vmap) {
  const s = String(slug || '').toLowerCase();
  if (vmap && vmap[s]) return vmap[s];
  return V_DEFAULT[s] || '';
}

// ---------- 列表解析 ----------
// 卡片：div.item.thumb-block > div.video-img > a[href="/video/{code}/"]
//   封面在 img 的 data-wpsrc（wp.com 代理）/ data-lazy-src / data-src，
//   src 是占位 svg；标题在 a[title] 或 h3 a 文本；时长在 .video-duration。
// jina Markdown 列表解析（直连被 CF 拦、走 jina 兜底时用）。
// jina 渲染不稳定，两种卡形都认：
// ① 图片链 [![Image N: 标题](封面)...](视频地址 "标题")——封面是真地址时用；
// ② ### [标题](视频地址 "标题")——图片链封面是 blob:（jina 渲染坏了）时用，
//    只有标题+地址、无封面，但至少能出列表、可点播。
// 实测一页 18~24 张（直连 HTML 更多，jina 只是兜底）。
function parseCardsMd(text, host) {
  const cards = [];
  if (!text) return cards;
  const seen = new Set();
  // ① 图片链（封面须是真 http 地址，blob: 的不要）
  const re = /\[!\[Image \d+: ([^\]]*)\]\((https?:\/\/[^)]+)\)[^\]]*\]\((https?:\/\/[^)\s]+\/video\/[^)\s]+)/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    const title = cleanText(m[1]);
    const cover = m[2];
    let href = m[3].split('"')[0].trim();
    if (!href || !title || seen.has(href)) continue;
    seen.add(href);
    cards.push({ vod_id: absUrl(href, host), vod_name: title, vod_pic: absUrl(cover, host), vod_remarks: '' });
  }
  // ② ### 标题链（补图片链漏掉的卡，封面留空但可点播）
  if (true) {
    const re2 = /### \[([^\]]+)\]\((https?:\/\/[^)\s]+\/video\/[^)\s]+)/g;
    while ((m = re2.exec(text)) !== null) {
      const title = cleanText(m[1]);
      let href = m[2].split('"')[0].trim();
      if (!href || !title || seen.has(href)) continue;
      seen.add(href);
      cards.push({ vod_id: absUrl(href, host), vod_name: title, vod_pic: '', vod_remarks: '' });
    }
  }
  return cards;
}

function parseCards(html, host) {
  const cards = [];
  if (!html || html.includes('Just a moment...')) return cards;
  // jina Markdown（直连被拦时 getText 回的是 Markdown，不是 HTML）
  if (!/<[a-z][\s\S]*>/i.test(html.slice(0, 2000)) || html.includes('Markdown Content:')) {
    return parseCardsMd(html, host);
  }
  const $ = cheerio.load(html);
  $('.item.thumb-block').each((_, e) => {
    const el = $(e);
    const a = el.find('.video-img a[href*="/video/"]').first();
    let href = a.attr('href') || '';
    if (!href) {
      const a2 = el.find('a[href*="/video/"]').first();
      href = a2.attr('href') || '';
    }
    if (!href || !/\/video\/[^/]+\//i.test(href)) return;
    const title = cleanText(a.attr('title')) || cleanText(el.find('h3 a').first().text()) || cleanText(el.find('a[href*="/video/"]').first().text());
    if (!title) return;
    const img = el.find('img').first();
    // 封面取数：站方 src 是 pics.pornfhd.com 小缩略图（约 16KB），data-wpsrc 是
    // i*.wp.com 原图（约 300KB）。2026-12-05 用户报巨臀封面大面积灰：实测一页
    // 24-37 张原图共 7-11MB，手机经 VPN 并发拉取必超时、封面全灰、还拖断 VPN。
    // 改 src（小图）优先，卡片 570x320 足够；src 是占位（data:/svg/404）时再回落
    // data-wpsrc。isRealImg 只认真图地址，不认占位。
    const isRealImg = (u) => {
      u = String(u || '').trim();
      if (!u || u.startsWith('data:')) return false;
      if (/\/404\.png$/i.test(u)) return false;
      if (/\.svg(\?|#|$)/i.test(u)) return false;
      return /^https?:\/\//i.test(u) || u.startsWith('//');
    };
    let cover = '';
    const srcAttr = img.attr('src') || '';
    if (isRealImg(srcAttr)) cover = srcAttr;
    if (!cover) cover = img.attr('data-wpsrc') || img.attr('data-lazy-src') || img.attr('data-src') || '';
    if (!isRealImg(cover)) cover = '';
    if (!cover) {
      const ss = img.attr('srcset') || img.attr('data-srcset') || '';
      if (ss) cover = ss.split(',')[0].trim().split(/\s+/)[0] || '';
    }
    if (!cover) {
      const ns = el.find('noscript img').first();
      cover = ns.attr('src') || ns.attr('data-src') || '';
    }
    if (!cover) {
      const bgEl = el.find('[style*="background"]').first();
      const bgm = String(bgEl.attr('style') || '').match(/url\(['"]?([^'")]+)['"]?\)/i);
      if (bgm) cover = bgm[1];
    }
    const dur = cleanText(el.find('.video-duration').text()) || cleanText(el.find('.video-foot').text());
    cards.push({
      vod_id: absUrl(href, host),
      vod_name: title,
      vod_pic: absUrl(cover, host),
      vod_remarks: dur,
    });
  });
  // 兜底：若主题结构变化，用通用 a[href*="/video/"] 掃一遍
  if (!cards.length) {
    const seen = new Set();
    $('a[href*="/video/"]').each((_, e) => {
      const el = $(e);
      const href = el.attr('href') || '';
      if (!/\/video\/[^/]+\//i.test(href)) return;
      const abs = absUrl(href, host);
      if (seen.has(abs)) return;
      seen.add(abs);
      const title = cleanText(el.attr('title')) || cleanText(el.text());
      if (!title) return;
      const img = el.find('img').first();
      let cover = '';
      const srcAttr2 = img.attr('src') || '';
      if (srcAttr2 && !srcAttr2.startsWith('data:') && !/\/404\.png$/i.test(srcAttr2) && !/\.svg(\?|#|$)/i.test(srcAttr2) && /^https?:\/\//i.test(srcAttr2)) cover = srcAttr2;
      if (!cover) cover = img.attr('data-wpsrc') || img.attr('data-lazy-src') || img.attr('data-src') || '';
      if (cover && (cover.startsWith('data:') || /\/404\.png$/i.test(cover) || /\.svg(\?|#|$)/i.test(cover))) cover = '';
      cards.push({ vod_id: abs, vod_name: title, vod_pic: absUrl(cover, host), vod_remarks: '' });
    });
  }
  return cards;
}

function parsePagecount(html, curPage) {
  let max = curPage;
  if (html) {
    const re = /\/page\/(\d+)\//g;
    let m;
    while ((m = re.exec(html)) !== null) {
      const n = parseInt(m[1], 10);
      if (n > max) max = n;
    }
  }
  return max;
}

// ---------- 播放链 ----------
// 从 iframe 页抽 m3u8/mp4（通用：直链、source 标签、JS 变量里的地址）。
function extractMediaFromIframe(html, base) {
  const urls = [];
  const seen = new Set();
  if (!html) return urls;
  const push = (u) => {
    u = String(u || '').trim().replace(/\\+$/, '').replace(/["'<>]+$/, '');
    if (!u) return;
    if (!/^https?:\/\//i.test(u) && u.startsWith('//')) u = 'https:' + u;
    if (!/^https?:\/\//i.test(u)) u = absUrl(u, base);
    if (!/\.(m3u8|mp4)(\?[^"'<>\s]*)?$/i.test(u)) return;
    if (seen.has(u)) return;
    seen.add(u);
    urls.push(u);
  };
  const re = /https?:\/\/[^"'<>\s\\]+\.(?:m3u8|mp4)(?:\?[^"'<>\s\\]*)?/gi;
  let m;
  while ((m = re.exec(html)) !== null) push(m[0]);
  const re2 = /\/\/(?:[^"'<>\s\\]+\.)?(?:[^"'<>\s\\]+\.(?:m3u8|mp4))(?:\?[^"'<>\s\\]*)?/gi;
  while ((m = re2.exec(html)) !== null) push(m[0]);
  return urls;
}

// 详情页 -> 真播放地址。返回 { lines: [{name, url}], referer }，失败返回 null。
// 链路（2026-12-03 按站方 cast.js 2.3.1 + video 页 main.js 0.17.0 实测重写）：
//   data-ts-live --RC4(后缀_0x48107a)--> sources token
//   --POST /api/play/ {sources, ep, ver:2}--> {"status":true,"data":"密文"}
//   --RC4(后缀'undefined')--> //video.{domain}/p/<id>?t=&s= iframe 地址
//   --取 iframe 页--> #jwplayer data-config 密文
//   --RC4(key=reverse(btoa(btoa(path+search).substring(6,22)+'_0x59a0e4')))--> JSON
//   --atob(src)--> [{file,type,label}] 真播放地址（Streamtape get_video 再跟跳到最终 mp4）。
function configDecrypt(blob, iframeAbs) {
  try {
    const m = String(iframeAbs || '').match(/^https?:\/\/[^/]+([^?#]*)(\?[^#]*)?/);
    const pathSearch = (m ? m[1] : '') + (m && m[2] ? m[2] : '');
    const keyStr = bytesToB64(strToBytes(pathSearch)).substring(6, 22);
    const keyB64 = bytesToB64(strToBytes(keyStr + '_0x59a0e4'));
    const keyBytes = strToBytes(keyB64.split('').reverse().join(''));
    const cipher = b64ToBytes(blob);
    if (!cipher.length || !keyBytes.length) return null;
    const plain = b64ToBytes(bytesToStr(rc4(keyBytes, cipher)));
    if (!plain.length) return null;
    return JSON.parse(bytesToStr(plain));
  } catch (e) { return null; }
}

async function postPlayApi(detailUrl, body, directOnly) {
  const apiUrl = HOST + '/api/play/';
  // 令牌绑铸造 IP：m3u8 的 token 只认铸出它的那个出口 IP。并行竞速会先取到
  // 中转（Vercel 出口）铸的令牌，手机再拿它去播就 403。故改串行直连优先：
  // 先试直连 8 秒（手机出口铸令牌，播时同一出口必通）；直连不通才走中转。
  // directOnly=true 时不走 Vercel 回落——play() 直连试探失败即代表令牌没被
  // 消耗，Worker 还能拿它去 POST；一旦走了 Vercel，令牌 60 秒内再 POST 必
  // 撞 E_API_HTTP403，Worker 路就死了。
  try {
    const r = await req.post(apiUrl, body, {
      headers: {
        'User-Agent': UA,
        'Referer': detailUrl,
        'Origin': HOST,
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'Accept': 'application/json, text/javascript, */*; q=0.01',
        'X-Requested-With': 'XMLHttpRequest',
      },
      timeout: 8000,
    });
    const t = typeof r.data === 'string' ? r.data : JSON.stringify(r.data || '');
    const resp = JSON.parse(t);
    if (resp && resp.status === true && resp.data) { jxLastMintVia = 'direct'; return resp; }
  } catch (e) { /* 落中转 */ }
  if (directOnly) return null;
  try {
    const r2 = await req.post('https://f4-sess-acme-a76e1.vercel.app/api/jpost?u=' + encodeURIComponent(apiUrl), body, {
      headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'x-ref': detailUrl },
      timeout: 30000,
    });
    const t2 = typeof r2.data === 'string' ? r2.data : JSON.stringify(r2.data || '');
    const resp2 = JSON.parse(t2);
    if (resp2 && resp2.status === true && resp2.data) { jxLastMintVia = 'vercel'; return resp2; }
  } catch (e) { /* 无中转 */ }
  return null;
}

async function fetchIframeHtml(iframeAbs, detailUrl, directOnly) {
  try {
    const r = await req.get(iframeAbs, {
      headers: { 'User-Agent': UA, 'Referer': detailUrl, 'Accept': 'text/html,application/xhtml+xml,*/*;q=0.8' },
      timeout: 8000,
    });
    const t = typeof r.data === 'string' ? r.data : '';
    if (t && t.includes('data-config')) return { html: t, via: 'direct' };
  } catch (e) { /* fallthrough */ }
  // directOnly 时不走 Vercel：嵌页一旦走 Vercel 取，m3u8 token 就绑 Vercel 出口，
  // 手机本地代理取不到；且 play() 直连试探就是要判断手机能不能直连，走了中转
  // 就失去判断意义。直连失败即回空，让 play() 去走 Worker。
  if (directOnly) return { html: '', via: '' };
  try {
    const r2 = await req.get('https://f4-sess-acme-a76e1.vercel.app/api/dfetch?u=' + encodeURIComponent(iframeAbs), {
      headers: { 'User-Agent': UA },
      timeout: 15000,
    });
    const t2 = typeof r2.data === 'string' ? r2.data : '';
    if (t2 && t2.includes('data-config')) return { html: t2, via: 'vercel' };
  } catch (e) { /* no relay */ }
  return { html: '', via: '' };
}

// Streamtape get_video 是 IP 绑定签名链：跟跳到最终 tapecontent mp4 再出（最终链不绑 IP）。
async function resolveStreamtape(file) {
  if (!/streamtape\.com\/get_video/i.test(file)) return file;
  try {
    const r = await req.get(file, {
      headers: { 'User-Agent': UA, 'Referer': 'https://streamtape.com/' },
      timeout: 15000, maxRedirects: 0, validateStatus: () => true,
    });
    const loc = r.headers && (r.headers.location || r.headers.Location);
    if (loc && /^https?:\/\//i.test(loc)) return loc;
  } catch (e) { /* keep original */ }
  return file;
}

// 单个 embed 页 -> 线路（带 type：'hls' | 'mp4'，供优先 HLS 用）。
// embed 地址若本身就是 .m3u8/.mp4 直链，直接回一条。
async function linesFromEmbed(detailUrl, iframeAbs, directOnly) {
  if (/\.(m3u8|mp4)(\?[^"'<>\s]*)?$/i.test(iframeAbs)) {
    const isH = /\.m3u8(\?|$)/i.test(iframeAbs);
    // embed 本身就是直链：没有取嵌页这一步，令牌绑的是 POST /api/play/ 的出口，
    // via 就取当时的 jxLastMintVia；不填则 play() 里 lineVia 为空、快路走不通。
    return [{ name: isH ? 'HLS' : 'MP4', url: iframeAbs, type: isH ? 'hls' : 'mp4', via: jxLastMintVia || '' }];
  }
  const got = await fetchIframeHtml(iframeAbs, detailUrl, directOnly);
  const iframeHtml = got.html || '';
  const via = got.via || '';
  const blob = (iframeHtml.match(/data-config="([^"]+)"/) || iframeHtml.match(/data-config='([^']+)'/) || [])[1] || '';
  if (blob) {
    const cfg = configDecrypt(blob, iframeAbs);
    if (cfg && cfg.src) {
      try {
        const sources = Array.isArray(cfg.src) ? cfg.src : JSON.parse(bytesToStr(b64ToBytes(String(cfg.src))));
        const lines = [];
        for (const srcItem of sources || []) {
          if (!srcItem || !srcItem.file) continue;
          const file = await resolveStreamtape(String(srcItem.file).replace(/\\\//g, '/'));
          const label = String(srcItem.label || '').trim();
          const type = String(srcItem.type || '').trim().toLowerCase();
          const isHls = type === 'hls' || /\.m3u8(\?|$)/i.test(file);
          lines.push({ name: label && label !== 'auto' ? label : (isHls ? 'HLS' : 'MP4'), url: file, type: isHls ? 'hls' : 'mp4', via });
        }
        if (lines.length) return lines;
      } catch (e) { /* fallthrough */ }
    }
  }
  const media = extractMediaFromIframe(iframeHtml, iframeAbs);
  if (media.length) {
    const m3u8 = media.filter((u) => /\.m3u8(\?|$)/i.test(u));
    const pick = m3u8.length ? m3u8[0] : media[0];
    return [{ name: m3u8.length ? 'HLS' : 'MP4', url: pick, type: m3u8.length ? 'hls' : 'mp4', via }];
  }
  return [{ name: '站内播放', url: iframeAbs, type: 'mp4', via }];
}

// 2026-12-05 根因修（用户报超 9 成片只出 MP4 线、播不了）：
//   /api/play/ 只解主 embed（resp.data）是错的——主 embed 几乎全是 streamtape MP4，
//   HLS 藏在备 embed（resp.reserve，6-7 条）里。实测 9 部片全有 HLS（maxstream /
//   pianopic / streamhls / acek-cdn），猫源却因只看主 embed 给了 MP4。
//   修法：主 + 备 embed 全解，串行逐个试（控 VPN 并发）、遇 HLS 即停；无 HLS 才回 MP4。
//   串行上限 4 个 embed（再多拖详情加载）；MP4 只记第一组作回落。
async function resolveEpOnce(detailUrl, tsId, token, ep, directOnly) {
  const body = 'sources=' + encodeURIComponent(token) + '&ep=' + ep + '&ver=2';
  const resp = await postPlayApi(detailUrl, body, directOnly);
  if (!resp) return [];
  const embeds = [];
  const main = fme(tsId, String(resp.data), false);
  if (main) embeds.push(main);
  if (resp.reserve) {
    try {
      const rj = fme(tsId, String(resp.reserve), false);
      const arr = JSON.parse(rj);
      if (Array.isArray(arr)) {
        for (const it of arr) {
          if (it && it.data) {
            const e = fme(tsId, String(it.data), false);
            if (e && embeds.indexOf(e) === -1) embeds.push(e);
          }
        }
      }
    } catch (e) { /* reserve 解不出就只用主 embed */ }
  }
  if (!embeds.length) return [];
  // 2026-12-05 修：不能遇第一个 HLS 就停——首个 embed 常是低清或死链
  // （juy-534 低清、dldss-583 播不了），后面的备 embed 才有高清/活链。
  // 全 embed 收集 HLS+MP4，按标签分辨率高到低排，play() 再逐条探活选。
  const allHls = [];
  const allMp4 = [];
  const embedList = embeds.slice(0, 7);
  const perEmbed = [];
  for (let i = 0; i < embedList.length; i += 3) {
    const batch = embedList.slice(i, i + 3);
    const got = await Promise.all(batch.map(async (e) => {
      try { return await linesFromEmbed(detailUrl, absUrl(e, HOST), directOnly); } catch (err) { return []; }
    }));
    perEmbed.push(...got);
  }
  for (const lines of perEmbed) {
    for (const l of lines || []) {
      if (!l || !l.url || l.name === '站内播放') continue;
      if (l.type === 'hls') { if (!allHls.some((x) => x.url === l.url)) allHls.push(l); }
      else if (!allMp4.some((x) => x.url === l.url)) allMp4.push(l);
    }
  }
  const hgt = (l) => { const m = String(l.name || '').match(/(\d{3,4})\s*p/i); return m ? parseInt(m[1], 10) : 0; };
  allHls.sort((a, b) => hgt(b) - hgt(a));
  allMp4.sort((a, b) => hgt(b) - hgt(a));
  return allHls.concat(allMp4);
}

// 解析失败多是手机侧一次性网络抖动：POST 或 iframe 取数失败即回落到播不了的
// 「站内播放」。这里先完整重来一次（重新 POST 取新 iframe 再解 config），
// 两次都拿不到源才认「站内播放」。已拿到真线路（HLS/MP4）不再重来——
// 重来一遍只是重复试同一批 embed，白白多一倍请求、拖详情加载。
async function resolveEp(detailUrl, tsId, token, ep, directOnly) {
  const first = await resolveEpOnce(detailUrl, tsId, token, ep, directOnly);
  const fellBack = !first.length || (first.length === 1 && first[0].name === '站内播放');
  if (!fellBack) return first;
  const second = await resolveEpOnce(detailUrl, tsId, token, ep, directOnly);
  if (second.length && !(second.length === 1 && second[0].name === '站内播放')) return second;
  return first.length ? first : second;
}

async function resolvePlay(detailUrl, detailHtml) {
  const $ = cheerio.load(detailHtml || '');
  const wrap = $('#player-wrapper');
  const tsId = wrap.attr('data-ts-id') || '';
  const tsLive = wrap.attr('data-ts-live') || '';
  if (!tsId || !tsLive) return null;
  const token = fme(tsId, tsLive, true);
  if (!token) return null;
  // 多场景：#scenes ul li a[index] 逐场景解析（ep=index）
  const scenes = [];
  $('#scenes ul li a').each((_, el) => {
    const idx = parseInt($(el).attr('index'), 10);
    if (idx >= 1) scenes.push({ ep: idx, name: cleanText($(el).text()) });
  });
  if (scenes.length > 1) {
    // 多场景串行解析（2026-12-05：原 Promise.all 并行 20 场景，详情一开即几十个
    // 并发连接打挂用户 VPN；串行只慢一点、不断网）。
    const picked = scenes.slice(0, 20);
    const eps = [];
    for (const sc of picked) {
      const lines = await resolveEp(detailUrl, tsId, token, sc.ep);
      if (!lines.length) continue;
      const base = sc.name || ('场景' + sc.ep);
      // 多场景重组时必须带上 via/type：丢了 via，play() 里 lineVia 为空、
      // phoneBound 恒为 false，快路走不通、白白多 8 秒探活还可能误判。
      lines.forEach((ln, i) => eps.push({ name: lines.length > 1 ? base + '·' + ln.name : base, url: ln.url, ep: sc.ep, idx: i, via: ln.via || '', type: ln.type || '' }));
    }
    if (eps.length) return { lines: eps, referer: detailUrl, live: tsLive, tid: tsId };
  }
  const lines = await resolveEp(detailUrl, tsId, token, 1);
  if (!lines.length) return null;
  lines.forEach((ln, i) => { ln.ep = 1; ln.idx = i; });
  return { lines, referer: detailUrl, live: tsLive, tid: tsId };
}

async function init() {
  return {};
}

// 标签/片商筛选卡：现取站方索引页生成（缓存 30 分钟），取不到回落常用清单
let taxCache = { ts: 0, tags: null, studios: null };
const TAG_FALLBACK = [
  ['big-tits', 'Big Tits'], ['creampie', 'Creampie'], ['big-ass', 'Big Ass'], ['solowork', 'Solowork'],
  ['married-woman', 'Married Woman'], ['mature-woman', 'Mature Woman'], ['beautiful-girl', 'Beautiful Girl'],
  ['digital-mosaic', 'Digital Mosaic'], ['slender', 'Slender'], ['squirting', 'Squirting'], ['pov', 'Pov'],
  ['drama', 'Drama'], ['blowjob', 'Blowjob'], ['cuckold', 'Cuckold'], ['older-sister', 'Older Sister'],
  ['variety', 'Variety'], ['documentary', 'Documentary'], ['voyeur', 'Voyeur'], ['cosplay', 'Cosplay'],
  ['facial', 'Facial'], ['handjob', 'Handjob'], ['over-4-hours', 'Over 4 Hours'], ['hi-def', 'Hi-Def'],
  ['featured-actress', 'Featured Actress'], ['amateur', 'Amateur'], ['beautiful-tits', 'Beautiful Tits'],
];
const STUDIO_FALLBACK = [
  ['s1-no-1-style', 'S1 NO.1 Style'], ['moodyz', 'MOODYZ'], ['madonna', 'MADONNA'], ['prestige', 'Prestige'],
  ['sod-create', 'SOD Create'], ['idea-pocket', 'Idea Pocket'], ['fc2', 'FC2'],
];
// 女优回落清单（/pornstars/ 取不到时用）
const ACTRESS_FALLBACK = [
  ['ai-sayama', 'Ai Sayama'], ['ai-uehara', 'Ai Uehara'], ['yua-mikami', 'Yua Mikami'], ['julia', 'Julia'],
  ['rara-anzai', 'Rara Anzai'], ['eimi-fukada', 'Eimi Fukada'], ['yui-hatano', 'Yui Hatano'],
  ['maria-ozawa', 'Maria Ozawa'], ['sora-aoi', 'Sora Aoi'], ['aika', 'Aika'],
  ['waka-misono', 'Waka Misono'], ['monami-takarada', 'Monami Takarada'],
];
async function loadTaxonomy() {
  if (taxCache.tags && Date.now() - taxCache.ts < 30 * 60 * 1000) return taxCache;
  const pairs = (html, re) => {
    const out = [];
    const seen = new Set();
    let m;
    while ((m = re.exec(html || '')) !== null) {
      const slug = m[1].toLowerCase();
      const name = cleanText(m[2]);
      if (!slug || !name || seen.has(slug)) continue;
      seen.add(slug);
      out.push({ n: name, v: slug });
      if (out.length >= 150) break;
    }
    return out;
  };
  try {
    const th = await getText(HOST + '/tags/', HOST + '/');
    const tags = pairs(th, /href="[^"]*\/tag\/([a-z0-9\-]+)\/"[^>]*>([^<]{1,40})</gi);
    if (tags.length) taxCache.tags = tags;
  } catch (e) { /* 回落 */ }
  try {
    const sh = await getText(HOST + '/studios/', HOST + '/');
    const studios = pairs(sh, /href="[^"]*(\/v\d+\/studio\/[a-z0-9\-]+\/)"[^>]*>([^<]{1,40})</gi);
    if (studios.length) taxCache.studios = studios;
  } catch (e) { /* 回落 */ }
  // 女优索引 /pornstars/（795 位，不截 150）
  try {
    const ah = await getText(HOST + '/pornstars/', HOST + '/');
    const actresses = [];
    const seenA = new Set();
    const reA = /href="[^"]*\/pornstar\/([a-z0-9\-]+)\/"[^>]*>([^<]{1,40})</gi;
    let mA;
    while ((mA = reA.exec(ah || '')) !== null) {
      const slug = mA[1].toLowerCase();
      const name = cleanText(mA[2]);
      if (!slug || !name || seenA.has(slug)) continue;
      seenA.add(slug);
      actresses.push({ n: name, v: slug });
      if (actresses.length >= 800) break;
    }
    if (actresses.length) taxCache.actresses = actresses;
  } catch (e) { /* 回落 */ }
  taxCache.ts = Date.now();
  return taxCache;
}
async function home() {
  const tax = await loadTaxonomy();
  const filters = Object.assign({}, FILTERS, {
    tags: [{ key: 'tag', name: '标签', value: tax.tags || TAG_FALLBACK.map(([v, n]) => ({ n, v })) }],
    studios: [{ key: 'studio', name: '片商', value: tax.studios || STUDIO_FALLBACK.map(([v, n]) => ({ n, v })) }],
    actress: [{ key: 'actress', name: '女优', value: tax.actresses || ACTRESS_FALLBACK.map(([v, n]) => ({ n, v })) }],
  });
  return { class: CLASSES, filters };
}

// 归一化番号（去重用）：去连字符/下划线、去 -decensored 后缀、数字段去前导零
// oned-772 / oned-772-decensored / oned00772 -> oned772
function jxNormCode(slug) {
  let s = String(slug || '').toLowerCase().replace(/[-_]/g, '');
  s = s.replace(/decensored$/, '');
  const m = s.match(/^(.*?)(\d+)$/);
  if (m) {
    const num = m[2].replace(/^0+/, '') || '0';
    return m[1] + num;
  }
  return s;
}
function jxDedupeByCode(list) {
  const seen = new Set();
  const out = [];
  for (const it of list || []) {
    const id = String(it.vod_id || '');
    const parts = id.split('/').filter(Boolean);
    const slug = parts.length ? parts[parts.length - 1] : '';
    const key = jxNormCode(slug);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(it);
  }
  return out;
}
// 多 tag 合并映射（大屁股：FC2+番号；巨臀：番号+FC2；巨尻单 tag huge-butt 全是番号，走通用 tag 分支）
const TAG_MERGE = {
  'tag-big-ass': ['big-ass', 'big-asses', 'huge-butt'],
  'tag-nice-butt': ['nice-butt', 'beautiful-buttocks'],
};
// 合并多个 tag 页（大屁股：big-ass FC2 + big-asses 番号 + huge-butt 番号），交错去重。
// 串行取（2026-12-05：原 Promise.all 并行 3 页、每页 getText 再竞速直连+jina，
// 一开分类即 6 个并发连接打挂用户 VPN；串行只慢 2-3 秒、不断网）。
async function jxMergeTags(tagSlugs, page) {
  const fetched = [];
  for (const ts of tagSlugs) {
    try {
      const url = HOST + '/tag/' + ts + '/' + (page > 1 ? 'page/' + page + '/' : '');
      const html = await getText(url, HOST + '/');
      fetched.push({ list: parseCards(html, HOST), pc: parsePagecount(html, page) });
    } catch (e) { fetched.push({ list: [], pc: page }); }
  }
  const merged = [];
  let idx = 0;
  let added = true;
  while (added) {
    added = false;
    for (const f of fetched) {
      if (idx < f.list.length) { merged.push(f.list[idx]); added = true; }
    }
    idx++;
  }
  const dedup = jxDedupeByCode(merged);
  let maxPc = page;
  for (const f of fetched) if (f.list.length && f.pc > maxPc) maxPc = f.pc;
  return { list: dedup, pagecount: dedup.length ? maxPc : page };
}

async function category(reqIn) {
  const body = reqIn?.body || {};
  const page = Math.max(1, parseInt(body.page, 10) || 1);
  let tid = String(body.id || 'censored').trim().toLowerCase();
  const extend = body.filters || body.extend || {};
  const sub = String(extend.sub || '').trim().toLowerCase();
  const slug = sub || tid;
  // 演员筛选卡：/pornstar/<slug>/（默认 Ai Sayama）
  if (tid === 'actress') {
    const aslug = String(extend.actress || '').trim().toLowerCase() || 'ai-sayama';
    const aurl = HOST + '/pornstar/' + aslug + '/' + (page > 1 ? 'page/' + page + '/' : '');
    const ahtml = await getText(aurl, HOST + '/');
    const alist = parseCards(ahtml, HOST);
    const apc = alist.length ? parsePagecount(ahtml, page) : page;
    return { page, pagecount: apc, limit: alist.length || 12, total: apc * 12, list: alist };
  }
  // 标签筛选卡 / 片商筛选卡
  if (tid === 'tags' || tid === 'studios') {
    const key = tid === 'tags' ? 'tag' : 'studio';
    const tslug = String(extend[key] || '').trim().toLowerCase() || (tid === 'tags' ? 'big-tits' : 's1-no-1-style');
    const turl = tid === 'tags'
      ? HOST + '/tag/' + tslug + '/' + (page > 1 ? 'page/' + page + '/' : '')
      : HOST + (tslug.charAt(0) === '/' ? tslug : '/v38/studio/' + tslug + '/') + (page > 1 ? 'page/' + page + '/' : '');
    const thtml = await getText(turl, HOST + '/');
    const tlist = parseCards(thtml, HOST);
    const tpc = tlist.length ? parsePagecount(thtml, page) : page;
    return { page, pagecount: tpc, limit: tlist.length || 12, total: tpc * 12, list: tlist };
  }
  // 多 tag 合并类（大屁股/巨臀）：并行取多 tag、交错去重
  if (TAG_MERGE[slug]) {
    const mg = await jxMergeTags(TAG_MERGE[slug], page);
    return { page, pagecount: mg.pagecount, limit: mg.list.length || 12, total: mg.pagecount * 12, list: mg.list };
  }
  // 标签类（大屁股/巨乳）走 /tag/
  if (slug.startsWith('tag-')) {
    const tslug = slug.slice(4);
    const turl = HOST + '/tag/' + tslug + '/' + (page > 1 ? 'page/' + page + '/' : '');
    const thtml = await getText(turl, HOST + '/');
    const tlist = parseCards(thtml, HOST);
    const tpc = tlist.length ? parsePagecount(thtml, page) : page;
    return { page, pagecount: tpc, limit: tlist.length || 12, total: tpc * 12, list: tlist };
  }
  // 已删分类（减码 rm）：不再走通用分类取数，直接回空，避免落到 /category/rm/ 误出内容
  if (slug === 'rm' || slug === 'rm2') {
    return { page, pagecount: 1, limit: 0, total: 0, list: [] };
  }
  // 先用 V_DEFAULT（已验正确），不先取首页——取首页要多一次 jina 调用，
  // 与分类页连发会撞 jina 限流。若列表为空再重解析首页取新 v 号重试。
  let v = vFor(slug, null);
  let path = '/' + v + '/category/' + slug + '/';
  let url = HOST + path + (page > 1 ? 'page/' + page + '/' : '');
  let html = await getText(url, HOST + '/');
  let list = parseCards(html, HOST);
  // 空结果且 v 号可能过期：重解析首页取新 v 号再试一次
  if (!list.length && page === 1) {
    const vmap2 = await getVMap(true);
    const v2 = vFor(slug, vmap2);
    if (v2 && v2 !== v) {
      v = v2;
      path = '/' + v + '/category/' + slug + '/';
      url = HOST + path;
      html = await getText(url, HOST + '/');
      list = parseCards(html, HOST);
    }
  }
  const pagecount = list.length ? parsePagecount(html, page) : page;
  return { page, pagecount, limit: list.length || 12, total: pagecount * 12, list };
}


// 详情 HTML + 解析线短缓存：detail 刚解析完，play 直接复用，省一整轮取页+铸造
const JX_CACHE = new Map();
async function jxGetDetailHtml(detailUrl, forceFresh) {
  const hit = JX_CACHE.get(detailUrl);
  if (!forceFresh && hit && hit.html && Date.now() - hit.ts < 120000) return hit.html;
  const html = await getText(detailUrl, HOST + '/');
  if (html) {
    // 取了新 HTML 也要保留旧解析与铸造出口（mintVia），否则 play() 里 via 丢了、
    // 快路误判；且 ts 沿用旧解析的创建时间——fresh 判断以解析时间为准，
    // 不能因刚取了 HTML 就把旧解析算成新鲜（旧令牌可能已过期，该重铸时要重铸）。
    const keepResolved = forceFresh ? null : (hit && hit.resolved) || null;
    JX_CACHE.set(detailUrl, {
      html,
      ts: keepResolved ? ((hit && hit.ts) || Date.now()) : Date.now(),
      resolved: keepResolved,
      mintVia: keepResolved ? ((hit && hit.mintVia) || '') : '',
    });
  }
  return html;
}
async function jxResolveCached(detailUrl, html, forceFresh) {
  const hit = JX_CACHE.get(detailUrl);
  if (!forceFresh && hit && hit.resolved && Date.now() - hit.ts < 90000) return hit.resolved;
  const resolved = await resolvePlay(detailUrl, html);
  if (resolved && resolved.lines && resolved.lines.length) {
    // 记下这次解析的铸令牌出口（按详情 URL 存，不用全局变量——用户连开两部片时
    // 全局 jxLastMintVia 会被后一部覆盖，play() 会拿错出口判断）。
    JX_CACHE.set(detailUrl, { html, ts: Date.now(), resolved, mintVia: jxLastMintVia });
  }
  return resolved;
}
async function detail(reqIn) {
  const body = reqIn?.body || {};
  const id = String(Array.isArray(body.id) ? body.id[0] : body.id || '').trim();
  if (!id) return { list: [] };
  const detailUrl = absUrl(id);
  const html = await jxGetDetailHtml(detailUrl);
  const $ = cheerio.load(html || '');
  const name = cleanText($('meta[property="og:title"]').attr('content')) || cleanText($('h1').first().text()) || cleanText($('title').text());
  const cover = absUrl($('meta[property="og:image"]').attr('content'), HOST);
  const content = cleanText($('meta[property="og:description"]').attr('content'));
  const code = cleanText($('.movie-description').text().match(/Code:\s*([A-Za-z0-9\-]+)/)?.[1] || '');
  const eps = [];
  // 2026-12-05 根因修：详情页不再做 /api/play/ POST 解析。
  //   站方 /api/play/ 令牌每片 60 秒内只认首次调用，连调即 E_API_HTTP403。
  //   详情时 POST 一次就把令牌消耗了，play() 再调 Worker /resolve2 拿同一个
  //   live 去 POST 必撞限流，Worker 回 ok:false，本地代理又因令牌绑 Vercel
  //   出口、手机取不到而 403——两条路全死，这就是 1.1.3 仍播不了的真根因。
  //   修法：详情只从 HTML 取场景列表、返回占位集（不消耗令牌）；真正的线路
  //   全在 play() 里现解（直连优先、Worker 兜底），令牌只被成功的那一路用一次。
  const slugM = detailUrl.match(/\/video\/([a-z0-9-]+)/i);
  const slug = slugM ? slugM[1] : '';
  const hasPlayer = !!($('#player-wrapper').attr('data-ts-live') && $('#player-wrapper').attr('data-ts-id'));
  if (slug && hasPlayer) {
    const scenes = [];
    $('#scenes ul li a').each((_, el) => {
      const idx = parseInt($(el).attr('index'), 10);
      if (idx >= 1) scenes.push({ ep: idx, name: cleanText($(el).text()) });
    });
    if (scenes.length > 1) {
      for (const sc of scenes.slice(0, 20)) {
        eps.push((sc.name || ('场景' + sc.ep)) + '$jx:' + slug + '@@' + sc.ep + '@@0');
      }
    } else {
      eps.push('1080p$jx:' + slug + '@@1@@1080');
      eps.push('720p$jx:' + slug + '@@1@@720');
      eps.push('480p$jx:' + slug + '@@1@@480');
      eps.push('MP4$jx:' + slug + '@@1@@1');
    }
  }
  const vod = {
    vod_id: detailUrl,
    vod_name: name,
    vod_pic: cover,
    vod_remarks: code,
    vod_content: (slug && typeof JX_DIAG !== 'undefined' && JX_DIAG.get(slug) ? JX_DIAG.get(slug) + ' ' : '') + content,
    vod_play_from: NAME,
    vod_play_url: eps.join('#'),
  };
  // 字幕：只有含可抽番号才预热（不 await）；预热键与 play 查询键一致（jx:<slug>），播放直接命中缓存
  const subUrls = eps.map((e) => e.split('$').pop()).filter(Boolean);
  for (const u of subUrls) subCacheName(u, name);
  const subSlug = (String(detailUrl || '').match(/\/video\/([a-z0-9-]+)/i) || [])[1] || '';
  if (subSlug) subCacheName('jx:' + subSlug, name);
  if (subUrls.length && subExtractCode(name || code)) {
    (async () => {
      try { await subSearchAll(subSlug ? 'jx:' + subSlug : subUrls[0]); } catch (e) {}
    })().catch(() => {});
  }
  return { list: [vod] };
}

// 最近一次 /api/play/ 铸令牌的出口：'direct'（手机直连，令牌绑手机 IP，本地探活/播放可通）
// 或 'vercel'（Vercel 中转铸的，令牌绑 Vercel IP，手机直取必 403，探活必失败、应跳过直奔 Worker）。
let jxLastMintVia = '';
// ---- 本地代理（24jav 先例式）----
// 站方令牌全链绑铸造出口 IP：播放时手机侧现铸 + 本地代理同出口取流，
// 播放器只连本地地址。本地验不过（直连被墙等）时回落 Vercel 中转（单次调用内铸造+取流）。
function jxB64url(s2) {
  return Buffer.from(String(s2 || ''), 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function jxUnb64url(s2) {
  return Buffer.from(String(s2 || '').replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
}
function jxProxyUrl(reqIn, kind, targetUrl, referer) {
  try {
    const server = reqIn?.server;
    const dynamic = server?.address?.()?.dynamic || 'js2p://_WEB_';
    const prefix = server?.prefix || ('/spider/' + KEY + '/3');
    return `${dynamic}${prefix}/proxy/${kind}?u=${jxB64url(targetUrl)}&r=${jxB64url(referer || '')}`;
  } catch (e) { return ''; }
}
async function jxFetchBytes(url, referer, range, timeoutMs, attempts) {
  let rorg = '';
  try { rorg = new URL(referer).origin; } catch (e) { /* ignore */ }
  const hd = { 'User-Agent': UA, 'Referer': referer || '', 'Accept': '*/*' };
  if (rorg) hd['Origin'] = rorg;
  if (range) hd['Range'] = range;
  const to = timeoutMs || 30000;
  const n = attempts || 2;
  for (let attempt = 0; attempt < n; attempt++) {
    try {
      const r = await req.get(url, { headers: hd, timeout: to, responseType: 'arraybuffer', maxRedirects: 5, validateStatus: () => true });
      if (r.status >= 200 && r.status < 300 && r.data) {
        return { buf: Buffer.from(r.data), status: r.status, headers: r.headers || {}, finalUrl: (r.request && r.request.res && r.request.res.responseUrl) || url };
      }
    } catch (e) { /* 重试 */ }
  }
  return null;
}
function jxStripPngPrefix(buf) {
  if (!buf || !buf.length) return buf;
  if (buf[0] === 0x47) return buf;
  for (let off = 0; off + 376 < buf.length; off++) {
    if (buf[off] === 0x47 && buf[off + 188] === 0x47 && buf[off + 376] === 0x47) return buf.subarray(off);
  }
  return buf;
}
// 相对分片/变体解析：new URL(相对路径, 播单地址) 会丢掉播单地址上的 query
// （maxstream 的 token 就在 query 里：?t=&s=&e=&f=&i=），分片没 token 直接 403。
// 这里解析后若新地址没 query，就把播单地址的 query 补上。
function jxResolveKeepQuery(rel, base) {
  try {
    const abs = new URL(rel, base);
    if (!abs.search && base) {
      const bq = String(base).split('?')[1] || '';
      if (bq) abs.search = bq.split('#')[0];
    }
    return abs.toString();
  } catch (e) { return rel; }
}
function jxRewriteM3u8(raw, playlistUrl, selfBase, referer) {
  const isMaster = String(raw).includes('#EXT-X-STREAM-INF');
  const lines = String(raw).split(/\r?\n/);
  const out = lines.map((line) => {
    const s2 = line.trim();
    if (!s2) return line;
    if (s2.startsWith('#')) {
      if (s2.includes('URI="')) {
        return line.replace(/URI="([^"]+)"/g, (m, uri) => {
          try {
            const abs = jxResolveKeepQuery(uri, playlistUrl);
            return `URI="${selfBase}/proxy/m3u8?u=${jxB64url(abs)}&r=${jxB64url(referer || '')}"`;
          } catch (e) { return m; }
        });
      }
      return line;
    }
    try {
      const abs = jxResolveKeepQuery(s2, playlistUrl);
      if (isMaster) return `${selfBase}/proxy/m3u8?u=${jxB64url(abs)}&r=${jxB64url(referer || '')}`;
      return `${selfBase}/proxy/${jxB64url(abs)}/${jxB64url(referer || '-')}.ts`;
    } catch (e) { return line; }
  });
  return out.join('\n');
}
const JX_PL_CACHE = new Map();
async function jxProxy(request, reply) {
  const q = request?.query || {};
  let uEnc = q.u || '';
  let rEnc = q.r || '';
  const isMp4 = String(request?.url || '').includes('/proxy/mp4');
  if (!uEnc) {
    const wild = request?.params && request.params['*'];
    let segs = [];
    if (wild) segs = String(wild).split('/').filter(Boolean);
    else {
      const rawPath = String((request?.raw && request.raw.url) || request?.url || '').split('?')[0];
      const pi = rawPath.indexOf('/proxy/');
      if (pi >= 0) segs = rawPath.slice(pi + 7).split('/').filter(Boolean);
    }
    if (segs.length && segs[segs.length - 1].endsWith('.ts')) segs[segs.length - 1] = segs[segs.length - 1].slice(0, -3);
    if (segs.length) { uEnc = segs[0]; rEnc = segs[1] || ''; }
  }
  if (!uEnc) { reply.code(400).send('missing u'); return; }
  let target = '';
  let referer = '';
  try {
    target = jxUnb64url(uEnc);
    referer = rEnc && rEnc !== '-' ? jxUnb64url(rEnc) : '';
  } catch (e) { reply.code(400).send('bad u'); return; }
  if (!/^https?:\/\//.test(target)) { reply.code(400).send('bad u'); return; }
  const host = request.headers && request.headers.host;
  const selfBase = host ? `http://${host}/spider/${KEY}/3` : '';
  try {
    if (isMp4) {
      const range = request?.headers && request.headers.range;
      const got = await jxFetchBytes(target, referer, range || '');
      if (!got || !got.buf.length) { reply.redirect(target); return; }
      reply.header('Content-Type', 'video/mp4');
      reply.header('Accept-Ranges', 'bytes');
      const cr = got.headers['content-range'] || got.headers['Content-Range'];
      if (got.status === 206 && cr) {
        reply.code(206);
        reply.header('Content-Range', cr);
      }
      reply.send(got.buf);
      return;
    }
    let got = JX_PL_CACHE.get(target);
    if (!got || Date.now() - got.ts > 30000) {
      got = await jxFetchBytes(target, referer, '');
      if (got && got.buf.length) JX_PL_CACHE.set(target, { buf: got.buf, finalUrl: got.finalUrl, ts: Date.now() });
    }
    if (!got || !got.buf.length) { reply.redirect(target); return; }
    const head = got.buf.subarray(0, Math.min(got.buf.length, 16)).toString('utf8');
    if (head.trimStart().startsWith('#EXTM3U')) {
      reply.header('Content-Type', 'application/vnd.apple.mpegurl');
      reply.header('Cache-Control', 'no-cache');
      reply.send(jxRewriteM3u8(got.buf.toString('utf8'), got.finalUrl, selfBase, referer));
      return;
    }
    const ts = jxStripPngPrefix(got.buf);
    const range = request?.headers && request.headers.range;
    const m = range ? String(range).match(/bytes=(\d+)-(\d*)/) : null;
    reply.header('Content-Type', 'video/mp2t');
    reply.header('Cache-Control', 'no-cache');
    reply.header('Accept-Ranges', 'bytes');
    if (m) {
      const start = Math.min(parseInt(m[1], 10) || 0, ts.length);
      const end = m[2] ? Math.min(parseInt(m[2], 10), ts.length - 1) : ts.length - 1;
      if (start <= end) {
        reply.code(206);
        reply.header('Content-Range', 'bytes ' + start + '-' + end + '/' + ts.length);
        reply.send(ts.subarray(start, end + 1));
        return;
      }
    }
    reply.send(ts);
  } catch (e) {
    try { reply.redirect(target); } catch (e2) { /* 已发送则忽略 */ }
  }
}


// HLS 验活：播单 -> (变体) -> 首分片须为真 TS
// Worker /resolve：入参详情页 URL，回 {ok, url}，url 即 Worker /h 播单地址（服务端现铸令牌、
// 同出口取流，播放器只连 Worker 地址）。HLS 必须走它，直给 m3u8 的变体不带 token 必 403。
async function jxWorkerUrl(detailUrl, want, live, tid) {
  // 直取 Worker（want=mp4 只取 MP4，默认优先 HLS）；不用 getText（会为 JSON 再试 jina/jfetch，拖几十秒）
  // 有 live/tid 就走 /resolve2（Worker 跳过取详情页，只做 POST + 嵌页，快得多）；
  // 拿不到才走 /resolve（Worker 自己取详情页，慢、常 12-30 秒）
  try {
    const q = want ? '&want=' + encodeURIComponent(want) : '';
    const path = (live && tid && live.length >= 20)
      ? '/resolve2?u=' + encodeURIComponent(detailUrl) + '&live=' + encodeURIComponent(live) + '&tid=' + encodeURIComponent(tid) + q
      : '/resolve?u=' + encodeURIComponent(detailUrl) + q;
    let t = '';
    try {
      const r = await req.get(JX_FETCH + path, { headers: { 'User-Agent': UA }, timeout: 25000, maxRedirects: 3, validateStatus: () => true });
      t = typeof r.data === 'string' ? r.data : (r.data ? JSON.stringify(r.data) : '');
    } catch (e) {}
    if (!t && typeof fetch === 'function') {
      const r2 = await fetch(JX_FETCH + path, { headers: { 'User-Agent': UA } });
      if (r2.ok) t = await r2.text();
    }
    const d = t ? JSON.parse(t) : null;
    if (d && d.ok && d.url) return d.url;
  } catch (e) { /* 回落本地代理 */ }
  return '';
}
// 从详情页 HTML 取 live/tid（#player-wrapper 的 data-ts-live / data-ts-id）
function jxLiveTid(html) {
  try {
    const $ = cheerio.load(html || '');
    const wrap = $('#player-wrapper');
    const live = wrap.attr('data-ts-live') || '';
    const tid = wrap.attr('data-ts-id') || '';
    return { live, tid };
  } catch (e) { return { live: '', tid: '' }; }
}
// 2026-12-05 根因修：maxstream 的 HLS 是 AES-128 加密（变体播单含 EXT-X-KEY），
// 分片首字节是密文、不是 TS 同步字节 0x47，旧探活恒判 false，HLS 线永远走不到
// 本地代理。修法：变体含 EXT-X-KEY 时分片取到非空即算通（只验可达性、不验 0x47）；
// 无加密时仍验 0x47（防 403 错误页/空播单）。
async function jxProbeHls(probe, url, referer) {
  try {
    const ptxt = probe.buf.toString('utf8');
    if (!ptxt.includes('#EXTM3U')) return false;
    const firstLine = (txt) => {
      for (const pl of txt.split(/\r?\n/)) {
        const s3 = pl.trim();
        if (s3 && !s3.startsWith('#')) return s3;
      }
      return '';
    };
    const l1 = firstLine(ptxt);
    if (!l1) return false;
    let segUrl = jxResolveKeepQuery(l1, probe.finalUrl || url);
    let encrypted = /#EXT-X-KEY/i.test(ptxt);
    if (ptxt.includes('#EXT-X-STREAM-INF')) {
      const vp = await jxFetchBytes(segUrl, referer, '');
      if (!vp || !vp.buf.length || !vp.buf.toString('utf8').includes('#EXTM3U')) return false;
      const vtxt = vp.buf.toString('utf8');
      if (/#EXT-X-KEY/i.test(vtxt)) encrypted = true;
      const l2 = firstLine(vtxt);
      if (!l2) return false;
      segUrl = jxResolveKeepQuery(l2, vp.finalUrl || segUrl);
    }
    const sp = await jxFetchBytes(segUrl, referer, 'bytes=0-1023');
    if (!sp || !sp.buf.length) return false;
    if (encrypted) return sp.buf.length > 100;
    return jxStripPngPrefix(sp.buf)[0] === 0x47;
  } catch (e) { return false; }
}
const JX_RELAY = 'https://f4-sess-acme-a76e1.vercel.app/api/jxrelay';
const JX_FETCH = 'https://javxxx-fetch.li768435813.workers.dev'; // javxxx-fetch Worker v6.2（want=mp4）：MP4/HLS 服务端现铸现取


const JX_DIAG = new Map();
async function play(reqIn) {
  const body = reqIn?.body || {};
  let id = String(Array.isArray(body.id) ? body.id[0] : body.id || '').trim();
  if (id.includes('$')) id = id.split('$').pop();
  if (!id) return { parse: 0, url: '' };
  const jm = id.match(/^jx:([a-z0-9-]+)@@(\d+)@@(\d+)$/i);
  if (!jm) {
    if (/^https?:\/\//.test(id)) {
      const isM3u8 = /\.m3u8(\?|$)/i.test(id);
      const pu = jxProxyUrl(reqIn, isM3u8 ? 'm3u8' : 'mp4', id, 'https://video.javxxx.me/');
      if (pu) return { parse: 0, url: pu, header: { 'User-Agent': UA } };
    }
    return { parse: 0, url: '' };
  }
  const slug = jm[1];
  const wantEp = parseInt(jm[2], 10) || 1;
  const wantIdx = parseInt(jm[3], 10) || 0;
  const detailUrl = HOST + '/video/' + slug + '/';
  const relayUrl = JX_RELAY + '?slug=' + encodeURIComponent(slug) + '&ep=' + wantEp + '&idx=' + wantIdx;
  const stages = [];
  const setDiag = () => { try { JX_DIAG.set(slug, '[JX ' + stages.join(' ') + ']'); } catch (e) {} };
  const subsP = (async () => {
    try { return subExtractCode(slug.toUpperCase()) ? await subSearchAll('jx:' + slug) : []; } catch (e) { return []; }
  })();
  const attach = async (result) => {
    setDiag();
    const subs = await Promise.race([subsP, new Promise((r) => setTimeout(() => r([]), 2000))]);
    if (subs && subs.length) result.subs = subs;
    return result;
  };
  const refFor = (u) => /tapecontent\.net|streamtape\.com/i.test(u || '') ? 'https://streamtape.com/' : 'https://video.javxxx.me/';
  const toProxy = (u) => {
    const isM3u8 = /\.m3u8(\?|$)/i.test(u || '');
    const pu = jxProxyUrl(reqIn, isM3u8 ? 'm3u8' : 'mp4', u, refFor(u));
    return pu ? { parse: 0, url: pu, header: { 'User-Agent': UA } } : null;
  };
  // Deep probe: HLS master -> variant -> first segment (jxProbeHls);
  // MP4 head must look like a real file. A 200 master alone is not playable.
  const probeLine = async (url, type) => {
    try {
      if (type === 'hls' || /\.m3u8(\?|$)/i.test(url)) {
        const probe = await jxFetchBytes(url, refFor(url), '', 8000, 1);
        if (!probe || !probe.buf.length) return null;
        return (await jxProbeHls(probe, url, refFor(url))) ? probe : null;
      }
      const probe = await jxFetchBytes(url, refFor(url), 'bytes=0-1023', 8000, 1);
      if (!probe || probe.buf.length < 100) return null;
      const head = probe.buf.toString('latin1');
      return (head.includes('ftyp') || head.includes('moov') || probe.status === 206) ? probe : null;
    } catch (e) { return null; }
  };

  // 2026-12-31 root cause: relay-first probing minted the token on the relay
  // egress (vdcdn master 403s there, and the debug direct URL is bound to
  // that egress so the phone proxy 403s too), then returned that dead URL
  // unprobed -- the phone-local mint, the only in-site leg bound to the
  // phone egress, never ran. Order now: phone-local direct mint first,
  // deep-probed; relay / worker / sniff only after it, each probed;
  // no unprobed dead URL ever short-circuits a later leg.
  let live = '';
  let tid = '';
  try {
    const html = await getText(detailUrl, HOST + '/');
    const lt = jxLiveTid(html);
    live = lt.live; tid = lt.tid;
    if (tid && live) {
      const token = fme(tid, live, true);
      if (token) {
        jxLastMintVia = '';
        const lines = await resolveEpOnce(detailUrl, tid, token, wantEp, true);
        const real = (lines || []).filter((l) => l && l.url && l.name !== '站内播放');
        stages.push('mint:' + (jxLastMintVia || 'none') + ' lines:' + real.length);
        const bad = (l) => /maxstream/i.test(l.url || '');
        const ordered = (wantIdx === 1
          ? real.filter((l) => l.type === 'mp4').concat(real.filter((l) => l.type !== 'mp4'))
          : real.filter((l) => l.type === 'hls' && !bad(l)).concat(real.filter((l) => l.type === 'mp4'), real.filter((l) => l.type === 'hls' && bad(l))));
        for (const cand of ordered.slice(0, 6)) {
          const probe = await probeLine(cand.url, cand.type);
          if (!probe) continue;
          let pick = cand;
          // Resolution choice from the real master, variant deep-probed too.
          if (cand.type === 'hls' && wantIdx >= 360) {
            const txt = probe.buf.toString('utf8');
            if (txt.includes('#EXT-X-STREAM-INF')) {
              const vars = [];
              const ls = txt.split(/\r?\n/);
              for (let i = 0; i < ls.length; i++) {
                const rm = ls[i].match(/RESOLUTION=(\d+)x(\d+)/);
                if (ls[i].includes('#EXT-X-STREAM-INF') && ls[i + 1] && !ls[i + 1].startsWith('#')) {
                  vars.push({ h: rm ? parseInt(rm[2], 10) : 0, u: jxResolveKeepQuery(ls[i + 1].trim(), probe.finalUrl || cand.url) });
                }
              }
              vars.sort((a, b) => b.h - a.h);
              const chosen = vars.find((v) => v.h <= wantIdx) || vars[vars.length - 1];
              if (chosen && chosen.u !== cand.url && await probeLine(chosen.u, 'hls')) {
                pick = { name: chosen.h + 'p', url: chosen.u, type: 'hls' };
              }
            }
          }
          stages.push('local:ok');
          const r = toProxy(pick.url);
          if (r) return attach(r);
          return attach({ parse: 0, url: pick.url, header: { 'User-Agent': UA, 'Referer': refFor(pick.url) } });
        }
        stages.push('local:dead');
      } else stages.push('mint:notoken');
    } else stages.push('mint:nolive');
  } catch (e) { stages.push('local:err'); }

  // Relay: same-egress mint+fetch, deep-probed (master -> variant -> seg line).
  try {
    const rp = await req.get(relayUrl, { headers: { 'User-Agent': UA, 'Range': 'bytes=0-1023' }, timeout: 10000, responseType: 'arraybuffer', validateStatus: () => true, maxRedirects: 3 });
    const rbuf = rp && rp.data ? Buffer.from(rp.data) : null;
    const rtxt = rbuf ? rbuf.toString('utf8') : '';
    const rct = String((rp.headers && (rp.headers['content-type'] || rp.headers['Content-Type'])) || '');
    if (rp && rp.status >= 200 && rp.status < 300 && rtxt.includes('#EXTM3U')) {
      const varLine = rtxt.split(/\r?\n/).map((s) => s.trim()).find((s) => s && !s.startsWith('#'));
      let ok = !rtxt.includes('#EXT-X-STREAM-INF');
      if (varLine && !ok) {
        const vp = await jxFetchBytes(varLine, '', '', 8000, 1);
        const vtxt = vp && vp.buf ? vp.buf.toString('utf8') : '';
        ok = vtxt.includes('#EXTM3U') && vtxt.split(/\r?\n/).some((s) => s.trim() && !s.trim().startsWith('#'));
      }
      if (ok) { stages.push('relay:ok'); return attach({ parse: 0, url: relayUrl, header: { 'User-Agent': UA } }); }
      stages.push('relay:deadvar');
    } else if (rp && rp.status >= 200 && rp.status < 300 && rbuf && rbuf.length > 100 && /video\/mp4|video\/mp2t|application\/octet-stream/i.test(rct)) {
      stages.push('relay:ok');
      return attach({ parse: 0, url: relayUrl, header: { 'User-Agent': UA } });
    } else stages.push('relay:' + ((rp && rp.status) || 0));
  } catch (e) { stages.push('relay:err'); }

  // Worker resolve2 with the live/tid already in hand (was discarded before).
  try {
    const wu = await jxWorkerUrl(detailUrl, wantIdx === 1 ? 'mp4' : '', live, tid);
    if (wu) { stages.push('worker:ok'); return attach({ parse: 0, url: wu, header: { 'User-Agent': UA } }); }
    stages.push('worker:no');
  } catch (e) { stages.push('worker:err'); }

  // Phone sniff of the in-site embed page, last; result deep-probed.
  try {
    const dr = await req.get(JX_RELAY + '?slug=' + encodeURIComponent(slug) + '&idx=' + wantIdx + '&debug=1', { headers: { 'User-Agent': UA }, timeout: 15000, responseType: 'text', transformResponse: [(d) => d], validateStatus: () => true });
    const dj = typeof dr.data === 'string' ? JSON.parse(dr.data) : dr.data;
    const server = reqIn && reqIn.server;
    if (dj && dj.iframeAbs && server && typeof server.messageToDart === 'function') {
      const sn = await server.messageToDart({ action: 'sniff', opt: { url: dj.iframeAbs, timeout: 12000, rule: '(\\.m3u8|\\.mp4)' } });
      if (sn && sn.url && await probeLine(sn.url, /\.m3u8(\?|$)/i.test(sn.url) ? 'hls' : 'mp4')) {
        stages.push('sniff:ok');
        const pr = toProxy(sn.url);
        if (pr) return attach(pr);
        return attach({ parse: 0, url: sn.url, header: { 'User-Agent': UA, Referer: 'https://video.javxxx.me/' } });
      }
      stages.push('sniff:' + (sn && sn.url ? 'dead' : 'none'));
    } else stages.push('sniff:noembed');
  } catch (e) { stages.push('sniff:err'); }

  stages.push('fallback:relay');
  return attach({ parse: 0, url: relayUrl, header: { 'User-Agent': UA } });
}

async function search(reqIn) {
  const body = reqIn?.body || {};
  const page = Math.max(1, parseInt(body.page, 10) || 1);
  const wd = String(body.wd || '').trim();
  if (!wd) return { page, pagecount: page, limit: 12, total: 0, list: [] };
  const url = HOST + '/?s=' + encodeURIComponent(wd) + (page > 1 ? '&paged=' + page : '');
  const html = await getText(url, HOST + '/');
  const list = parseCards(html, HOST);
  const pagecount = list.length ? parsePagecount(html, page) : page;
  return { page, pagecount, limit: list.length || 12, total: pagecount * 12, list };
}

// ---------- 共享字幕芯（与 av01/av123 等蜘蛛同款自包含块：
//   迅雷 > 迅雷看看 > SubtitleCat；只挂有番号条目；全局上限 10、单槽 8；
//   总预算 6s、失败静默；无结果不带 subs 键）----------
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
      fastify.get('/proxy/*', jxProxy);
      fastify.get('/proxy/m3u8', jxProxy);
      fastify.get('/proxy/mp4', jxProxy);
      fastify.post('/search', search);
    },
  };
}
