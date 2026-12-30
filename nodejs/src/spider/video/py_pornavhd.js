import req from '../../util/req.js';
import crypto from 'crypto';

// PornAVHD (py_pornavhd) — pornavhd.com（WordPress：OnlyFans/Twitter/FC2）
// 2026-12-08 新增：最新/热门/最多观看/最长 + 分类（Onlyfans/Twitter/FC2/MyFans/中国）+ 演员筛选卡；
// 详情嵌页四家族：playerrecord（embedorigin API）、recordplay（StreamHG 打包脚本解包 links 主单）、
// playrecord、wishfast；真实档位分线，播放现铸（令牌过期）。解析不出线路回空线，不再出原页线。
// FC2 番号条目挂字幕聚合。取数：直连→dfetch 中转→jina HTML。

const SITE = 'https://pornavhd.com';
const KEY = 'py_pornavhd';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const DFETCH = 'https://f4-sess-acme-a76e1.vercel.app/api/dfetch?u=';
const PLAYER_ORIGIN = 'https://video.playerrecord.cfd';

// ---------- 本机 HLS 代理（抄 5LXTV 已验模式，2026-12-11 为 PornAVHD 加） ----------
// 根因：hls2 主单令牌绑铸造出口（手机本机），源站 premilkyway 对服务器出口
// 静默丢包（VM/CF/Vercel/jina 全灭，只剩手机直取）；播放器直取主单常被源站
// 丢弃。改走本机 /proxy：蜘蛛用同出口取主单/变体/分片并改写地址，播放器只
// 取本机 loopback；取不到时 302 回原地址（与直取等价，不更差）。MP4 直链
// 不走代理（整文件进内存）。分片出 .ts 后缀 + video/mp2t + Range 206。
function b64url(s) {
  try { return Buffer.from(String(s), 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, ''); } catch (e) { return ''; }
}
function unb64url(s) {
  return Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
}
async function fetchBytes(url, referer) {
  try {
    const r = await req.get(url, { headers: { 'User-Agent': UA, 'Referer': referer || (SITE + '/'), 'Accept': '*/*' }, timeout: 10000, responseType: 'arraybuffer', validateStatus: () => true });
    if (!r || r.status !== 200 || !r.data) return null;
    return Buffer.isBuffer(r.data) ? r.data : Buffer.from(r.data);
  } catch (e) { return null; }
}
function proxyUrl(reqIn, path, targetUrl, referer) {
  try {
    const server = reqIn && reqIn.server;
    const dynamic = (server && server.address && server.address().dynamic) || 'js2p://_WEB_';
    const prefix = (server && server.prefix) || ('/spider/' + KEY + '/3');
    return dynamic + prefix + path + '?u=' + b64url(targetUrl) + '&r=' + b64url(referer || '');
  } catch (e) { return ''; }
}
function rewritePhM3u8(raw, playlistUrl, selfBase, referer) {
  const isMaster = String(raw).indexOf('#EXT-X-STREAM-INF') >= 0;
  const lines = String(raw).split(/\r?\n/);
  const out = lines.map((line) => {
    const s = line.trim();
    if (!s) return line;
    if (s.charAt(0) === '#') {
      if (s.indexOf('URI="') >= 0) {
        return line.replace(/URI="([^"]+)"/g, (all, uri) => {
          try { const abs = new URL(uri, playlistUrl).toString(); return 'URI="' + selfBase + '/proxy/m3u8?u=' + b64url(abs) + '&r=' + b64url(referer || '') + '"'; } catch (e) { return all; }
        });
      }
      return line;
    }
    try { const abs = new URL(s, playlistUrl).toString(); if (isMaster || /\.m3u8(\?|$)/i.test(abs)) return selfBase + '/proxy/m3u8?u=' + b64url(abs) + '&r=' + b64url(referer || ''); return selfBase + '/proxy/' + b64url(abs) + '/' + b64url(referer || '-') + '.ts'; } catch (e) { return line; }
  });
  return out.join('\n');
}
async function m3u8Proxy(request, reply) {
  const q = (request && request.query) || {};
  let uEnc = q.u || '';
  let rEnc = q.r || '';
  if (!uEnc) {
    const wild = request && request.params && request.params['*'];
    let segs = [];
    if (wild) segs = String(wild).split('/').filter(Boolean);
    else {
      const rawPath = String((request && request.raw && request.raw.url) || (request && request.url) || '').split('?')[0];
      const pi = rawPath.indexOf('/proxy/');
      if (pi >= 0) segs = rawPath.slice(pi + 7).split('/').filter(Boolean);
    }
    if (segs.length && segs[segs.length - 1].endsWith('.ts')) segs[segs.length - 1] = segs[segs.length - 1].slice(0, -3);
    if (segs.length) { uEnc = segs[0]; rEnc = segs[1] || ''; }
  }
  if (!uEnc) { reply.code(400).send('missing u'); return; }
  let target = '';
  let referer = SITE + '/';
  try {
    target = unb64url(uEnc);
    if (rEnc && rEnc !== '-') referer = unb64url(rEnc) || referer;
  } catch (e) { reply.code(400).send('bad u'); return; }
  if (!/^https?:\/\//.test(target)) { reply.code(400).send('bad u'); return; }
  const host = request.headers && request.headers.host;
  const selfBase = host ? 'http://' + host + '/spider/' + KEY + '/3' : (proxyUrl(request, '', '', '').replace(/\?.*$/, '') || ('/spider/' + KEY + '/3'));
  try {
    const buf = await fetchBytes(target, referer);
    if (!buf || !buf.length) { reply.redirect(target); return; }
    const head = buf.subarray(0, Math.min(buf.length, 16)).toString('utf8');
    if (head.trimStart().startsWith('#EXTM3U')) {
      reply.header('Content-Type', 'application/vnd.apple.mpegurl');
      reply.header('Cache-Control', 'no-cache');
      reply.send(rewritePhM3u8(buf.toString('utf8'), target, selfBase, referer));
      return;
    }
    const range = request && request.headers && request.headers.range;
    const m = range ? String(range).match(/bytes=(\d+)-(\d*)/) : null;
    reply.header('Content-Type', 'video/mp2t');
    reply.header('Cache-Control', 'no-cache');
    reply.header('Accept-Ranges', 'bytes');
    if (m) {
      const start = Math.min(parseInt(m[1], 10) || 0, buf.length);
      const end = m[2] ? Math.min(parseInt(m[2], 10), buf.length - 1) : buf.length - 1;
      if (start <= end) { reply.code(206); reply.header('Content-Range', 'bytes ' + start + '-' + end + '/' + buf.length); reply.send(buf.subarray(start, end + 1)); return; }
    }
    reply.send(buf);
  } catch (e) {
    try { reply.redirect(target); } catch (e2) { /* 已发送则忽略 */ }
  }
}

function t(v) { return String(v == null ? '' : v).trim(); }
function clean(s) {
  return t(s).replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ');
}
function absUrl(u) {
  u = t(u).replace(/\\\//g, '/');
  if (!u) return '';
  if (u.indexOf('//') === 0) return 'https:' + u;
  if (/^https?:\/\//i.test(u)) return u;
  if (u.charAt(0) === '/') return SITE + u;
  return SITE + '/' + u;
}
async function fetchOnce(url, referer, jinaHtml) {
  const headers = { 'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'Accept-Language': 'en-US,en;q=0.9' };
  if (referer) headers.Referer = referer;
  if (jinaHtml) headers['x-respond-with'] = 'html';
  const r = await req.get(url, { headers, timeout: 10000, responseType: 'text' });
  return typeof r === 'string' ? r : String((r && r.data) || '');
}
async function fetchParsed(url, parser) {
  const legs = [
    () => fetchOnce(url, SITE + '/'),
    () => fetchOnce(DFETCH + encodeURIComponent(url), ''),
    () => fetchOnce('https://r.jina.ai/' + url, '', true),
  ];
  const results = await Promise.all(legs.map(async (leg) => {
    let html = '';
    try { html = await leg(); } catch (e) { html = ''; }
    if (!html || /Just a moment|Attention Required/.test(html.slice(0, 2000))) return null;
    try { return parser(html); } catch (e) { return null; }
  }));
  for (const parsed of results) {
    const ok = Array.isArray(parsed) ? parsed.length > 0 : !!parsed;
    if (ok) return parsed;
  }
  return results.find((r) => r != null) || null;
}
function parseCards(html) {
  const list = [];
  const seen = {};
  const re = /<a[^>]+href="(https:\/\/pornavhd\.com\/\d{4}\/\d{2}\/\d{2}\/[^"]+)"[^>]*title="([^"]*)"/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const id = m[1];
    if (seen[id]) continue;
    const win = html.slice(Math.max(0, m.index - 500), m.index + 900);
    const pic = (win.match(/data-main-thumb="([^"]+)"/i) || win.match(/<img[^>]+src="(https:[^"]+)"/i) || [])[1] || '';
    const dur = (win.match(/class="duration"[^>]*>([^<]+)</i) || [])[1] || '';
    seen[id] = true;
    list.push({
      vod_id: id,
      vod_name: clean(m[2]) || clean(id.split('/').filter(Boolean).pop().replace(/[-_]/g, ' ')),
      vod_pic: absUrl(pic),
      vod_remarks: clean(dur),
    });
  }
  return list;
}
function parseActors(html) {
  const out = [];
  const seen = {};
  const re = /actors-([a-z0-9._-]+)/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    if (seen[m[1]]) continue;
    seen[m[1]] = true;
    out.push({ name: m[1], value: m[1] });
  }
  return out;
}
async function loadActors() {
  const all = [];
  const seen = {};
  for (let p = 1; p <= 8; p++) {
    const terms = await fetchParsed(SITE + '/' + (p > 1 ? 'page/' + p + '/' : ''), parseActors);
    let added = 0;
    for (const it of terms || []) { if (seen[it.value]) continue; seen[it.value] = true; all.push(it); added++; }
    if (!added) break;
  }
  return all.slice(0, 160);
}
function listUrl(id, page, filters) {
  const p = page > 1 ? 'page/' + page + '/' : '';
  if (id === 'cats') return t(filters.cat) ? SITE + '/category/' + t(filters.cat) + '/' + p : SITE + '/' + p + '?filter=latest';
  if (id === 'actors') return t(filters.actor) ? SITE + '/actors/' + t(filters.actor) + '/' + p : SITE + '/' + p + '?filter=latest';
  const f = id === 'popular' ? 'popular' : id === 'mostviewed' ? 'most-viewed' : id === 'longest' ? 'longest' : 'latest';
  return SITE + '/' + p + '?filter=' + f;
}
function spsHeight(buf) {
  try {
    let i = -1;
    for (let k = 0; k + 4 < buf.length; k++) {
      if (buf[k] === 0 && buf[k + 1] === 0 && buf[k + 2] === 1 && (buf[k + 3] & 0x1f) === 7) { i = k + 3; break; }
      if (buf[k] === 0 && buf[k + 1] === 0 && buf[k + 2] === 0 && buf[k + 3] === 1 && (buf[k + 4] & 0x1f) === 7) { i = k + 4; break; }
    }
    if (i < 0) return 0;
    const rbsp = [];
    for (let k = i + 1; k < Math.min(buf.length, i + 200); k++) {
      if (k + 2 < buf.length && buf[k] === 0 && buf[k + 1] === 0 && buf[k + 2] === 3) { rbsp.push(0, 0); k += 2; continue; }
      rbsp.push(buf[k]);
    }
    let bit = 0;
    const getBit = () => { const v = (rbsp[bit >> 3] >> (7 - (bit & 7))) & 1; bit++; return v; };
    const getBits = (n) => { let v = 0; for (let x = 0; x < n; x++) v = (v << 1) | getBit(); return v; };
    const ue = () => { let z = 0; while (!getBit()) z++; return (1 << z) - 1 + getBits(z); };
    const profile = getBits(8); getBits(8); getBits(8);
    ue();
    let chroma = 1;
    if ([100, 110, 122, 244, 44, 83, 86, 118, 128, 138, 139, 134].includes(profile)) {
      chroma = ue();
      if (chroma === 3) getBit();
      ue(); ue(); getBit();
      if (getBit()) {
        const n = chroma !== 3 ? 8 : 12;
        for (let x = 0; x < n; x++) {
          if (getBit()) {
            let size = x < 6 ? 16 : 64;
            let last = 8; let next = 8;
            for (let j = 0; j < size; j++) {
              if (next) { let z = 0; while (!getBit()) z++; const delta = ((1 << z) - 1 + getBits(z)); next = (last + ((delta & 1) ? Math.ceil(delta / 2) : -delta / 2) + 256) % 256; }
              last = next || last;
            }
          }
        }
      }
    }
    ue();
    const pocType = ue();
    if (pocType === 0) ue();
    else if (pocType === 1) { getBit(); ue(); ue(); const n = ue(); for (let x = 0; x < n; x++) ue(); }
    ue(); getBit();
    const wMbs = ue() + 1;
    const hMap = ue() + 1;
    const frameMbsOnly = getBit();
    if (!frameMbsOnly) getBit();
    getBit();
    let cropL = 0, cropR = 0, cropT = 0, cropB = 0;
    if (getBit()) { cropL = ue(); cropR = ue(); cropT = ue(); cropB = ue(); }
    const subW = chroma === 1 ? 2 : chroma === 2 ? 2 : 1;
    const subH = chroma === 1 ? 2 : 1;
    const w = wMbs * 16 - (cropL + cropR) * subW;
    const h = (2 - frameMbsOnly) * hMap * 16 - (cropT + cropB) * subH * (2 - frameMbsOnly);
    return h >= 100 && h <= 4320 ? h : 0;
  } catch (e) { return 0; }
}
async function probeSegHeight(variantUrl) {
  try {
    let vt = '';
    for (const vu of [DFETCH + encodeURIComponent(variantUrl), variantUrl]) {
      try {
        const vr = await req.get(vu, { headers: { 'User-Agent': UA, Referer: PLAYER_ORIGIN + '/' }, timeout: 10000, responseType: 'text', validateStatus: () => true });
        const tx = String((vr && vr.data) || '');
        if (vr && vr.status === 200 && tx.indexOf('#EXTM3U') >= 0) { vt = tx; break; }
      } catch (e) { /* 下一腿 */ }
    }
    if (!vt) return 0;
    const seg = vt.split('\n').map((x) => x.trim()).find((x) => x && x.charAt(0) !== '#');
    if (!seg) return 0;
    const sr = await req.get(new URL(seg, variantUrl).href, { headers: { 'User-Agent': UA, Referer: PLAYER_ORIGIN + '/', Range: 'bytes=0-65535' }, timeout: 10000, responseType: 'arraybuffer', validateStatus: () => true });
    if (!sr || (sr.status !== 200 && sr.status !== 206) || !sr.data) return 0;
    return spsHeight(Buffer.from(sr.data));
  } catch (e) { return 0; }
}
const mintCache = new Map();

// ---- 嵌页收集：详情页 iframe 四家族（大小写标签都要认），广告 iframe 跳过 ----
function collectEmbeds(html) {
  const out = [];
  const re = /<iframe[^>]*?\b(?:src|data-src|data-lazy-src)\s*=\s*["']([^"']+)["']/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    let u = m[1].replace(/\\\//g, '/').replace(/&amp;/g, '&');
    if (u.indexOf('//') === 0) u = 'https:' + u;
    if (/whitetrafsa|nettrck/i.test(u)) continue;
    if (/playerrecord\.cfd\/e\/[A-Za-z0-9]+/i.test(u)) out.push({ family: 'playerrecord', url: u });
    else if (/recordplay\.biz\/e\/[A-Za-z0-9]+/i.test(u)) out.push({ family: 'recordplay', url: u });
    else if (/playrecord\.biz\/embed\/[A-Za-z0-9]+/i.test(u)) out.push({ family: 'playrecord', url: u });
    else if (/wishfast\.top\/e\/[A-Za-z0-9]+/i.test(u)) out.push({ family: 'wishfast', url: u });
  }
  return out;
}

// Dean Edwards 打包脚本静态解包（只做字符串表替换，不执行解包后的代码）
function unpackPacker(src) {
  const m = String(src || '').match(/\}\('([\s\S]*?)',(\d+),(\d+),'([\s\S]*?)'\.split\('\|'\)/);
  if (!m) return '';
  let p = m[1];
  const a = parseInt(m[2], 10);
  let c = parseInt(m[3], 10);
  const k = m[4].split('|');
  const dict = {};
  while (c--) { if (k[c]) dict[c.toString(a)] = k[c]; }
  return p.replace(/\b\w+\b/g, (w) => (dict[w] !== undefined ? dict[w] : w));
}

function tierLabelWH(w, h) {
  if (!h) return 'HLS';
  if (w && w < h) return w + 'x' + h + '竖屏';
  return h + 'p';
}

async function fetchMasterVars(master, referer) {
  let mt = '';
  // 2026-12-11 第四轮重修：主单取不到就只剩 HLS 线（播不了），看着跟
  // 没修一样。改法：直连腿超时 8 秒→15 秒、失败重试 1 次（手机网络
  // 首包慢）；直连优先（令牌绑本机 IP，中转取的令牌手机用不了），
  // 只有直连两度失败才走 DFETCH。
  for (let attempt = 0; attempt < 2 && !mt; attempt++) {
    try {
      const mr = await req.get(master, { headers: { 'User-Agent': UA, Referer: referer || '', Origin: 'https://pornavhd.com' }, timeout: 8000, responseType: 'text', validateStatus: () => true });
      const tx = String((mr && mr.data) || '');
      if (mr && mr.status === 200 && tx.indexOf('#EXTM3U') >= 0) { mt = tx; break; }
    } catch (e) { /* 重试或下一腿 */ }
  }
  if (!mt) {
    try {
      const mr = await req.get(DFETCH + encodeURIComponent(master), { headers: { 'User-Agent': UA, Referer: referer || '' }, timeout: 8000, responseType: 'text', validateStatus: () => true });
      const tx = String((mr && mr.data) || '');
      if (mr && mr.status === 200 && tx.indexOf('#EXTM3U') >= 0) mt = tx;
    } catch (e) { /* 无 */ }
  }
  if (!mt) return null;
  if (mt.indexOf('#EXT-X-STREAM-INF') < 0) return { master, vars: [{ w: 0, h: 0, url: master }] };
  const vars = [];
  const ml = mt.split('\n');
  for (let i = 0; i < ml.length; i++) {
    if (ml[i].indexOf('#EXT-X-STREAM-INF') !== 0) continue;
    const rm = ml[i].match(/RESOLUTION=(\d+)x(\d+)/i);
    let uri = '';
    for (let j = i + 1; j < ml.length; j++) { const u = (ml[j] || '').trim(); if (u && u.charAt(0) !== '#') { uri = u; break; } }
    if (!uri) continue;
    vars.push({ w: rm ? parseInt(rm[1], 10) : 0, h: rm ? parseInt(rm[2], 10) : 0, url: new URL(uri, master).href });
  }
  return vars.length ? { master, vars } : null;
}

function pickTiers(vars) {
  const sorted = vars.slice().sort((a, b) => b.h - a.h);
  const hi = sorted.filter((v) => v.h >= 720);
  return hi.length ? hi : sorted.slice(0, 1);
}

// recordplay（StreamHG/xupload）：嵌页打包脚本解包 → links 主单（hls2 优先，现铸同链取主单）
async function resolveRecordplay(embedUrl) {
  // 2026-12-11：嵌页必须直连取——links 里的主单令牌含 asn=，绑取嵌页那次请求的
  // 出口；经 dfetch/jina 中转取嵌页会铸出中转 ASN 的令牌，播放器（手机出口）
  // 取主单即 403，只能转圈。直连失败宁可无线路，不回毒令牌。
  let html = '';
  try { html = await fetchOnce(embedUrl, SITE + '/'); } catch (e) { html = ''; }
  PA_STAGE = 'rpHtml:' + (html ? html.length : 0);
  if (!html || html.indexOf("split('|')") < 0) { PA_STAGE += html && /just a moment|attention required/i.test(html.slice(0,2000)) ? '/cf' : '/nopack'; return null; }
  const un = unpackPacker(html);
  const lm = un.match(/var links=(\{[\s\S]*?\});/);
  if (!lm) { PA_STAGE += '/nolinks'; return null; }
  let links = null;
  try { links = JSON.parse(lm[1]); } catch (e) { PA_STAGE += '/badlinks'; return null; }
  PA_STAGE += '/keys:' + Object.keys(links).join('+');
  // 2026-12-11：hls2（真 .m3u8，premilkyway）优先；hls3 是 .txt 主单，其宿主
  // strategicplanning.sbs 根路径即 404、主单取不到，旧顺序把它当 firstMaster
  // 交给播放器只会转圈。hls4 有则其后。
  const order = ['hls2', 'hls4', 'hls3'];
  let firstMaster = '';
  for (const key of order) {
    const raw = links[key];
    if (!raw) continue;
    const master = raw.indexOf('http') === 0 ? raw : 'https://recordplay.biz' + raw;
    if (!firstMaster) firstMaster = master;
    const got = await fetchMasterVars(master, embedUrl);
    if (got) return { family: 'recordplay', embedUrl, master: got.master, vars: got.vars };
  }
  // 2026-12-10：主单令牌绑 ASN/IP（t= 签名含 asn=），蜘蛛侧（VM/中转出口轮换）
  // 探活恒 403，但令牌是手机直连嵌页现铸的、播放器同出口取主单大概率能通；
  // playerrecord/playrecord 同款：探不过照样回现铸主单，不回空线。
  if (firstMaster) return { family: 'recordplay', embedUrl, master: firstMaster, vars: [{ w: 0, h: 0, url: firstMaster }] };
  return null;
}

// playerrecord：两段式 #so-play 取数（2026-12-10 新腿，旧 embedorigin API 已 404）。
// 嵌页 video.playerrecord.cfd/e/<code> 是 Next.js 应用：SSR 的 #so-play 元素含 JSON，
// 其中 data.ad 是 ad-gate token（hls/mp4 此时均空）；客户端再取
// /e/<code>?ad=<token>&ref=<详情页>，二次返回的 #so-play 即含真 hls 主单
// （s1.so279tk.cc 签名主单，约 4 小时有效；主单单视频变体 + 独立音频轨，播放交主单）。
// ad token 须现取现用（与嵌页同链取数）。
async function resolvePlayerrecord(embedUrl, durl) {
  const code = (embedUrl.match(/playerrecord\.cfd\/e\/([A-Za-z0-9]+)/i) || [])[1] || '';
  if (!code) return null;
  const eurl = PLAYER_ORIGIN + '/e/' + code;
  const fetchEmbed = async (u) => {
    const legs = [
      () => req.get(u, { headers: { 'User-Agent': UA, Referer: durl || PLAYER_ORIGIN + '/' }, timeout: 10000, responseType: 'text' }),
      () => req.get(DFETCH + encodeURIComponent(u), { headers: { 'User-Agent': UA }, timeout: 10000, responseType: 'text' }),
    ];
    for (const leg of legs) {
      try {
        const r = await leg();
        const t = typeof r === 'string' ? r : String((r && r.data) || '');
        if (t && t.indexOf('so-play') >= 0) return t;
      } catch (e) { /* 下一腿 */ }
    }
    return '';
  };
  const soPlay = (html) => {
    const m = String(html || '').match(/id="so-play"[^>]*>([\s\S]*?)<\/\s*script/i) || String(html || '').match(/id="so-play"[^>]*>([^<]*)</i);
    if (!m) return null;
    try { return JSON.parse(m[1]); } catch (e) { return null; }
  };
  const html1 = await fetchEmbed(eurl);
  if (!html1) return null;
  const j1 = soPlay(html1);
  const d1 = (j1 && j1.data) || {};
  // 第一段若已含 hls/mp4（少数情况），直接用
  let hls = t(d1.hls) || '';
  let mp4 = t(d1.mp4) || '';
  if (!hls && !mp4) {
    const ad = t(d1.ad) || '';
    if (!ad) return null;
    // 2026-12-30 站方新门：先 POST beat 带 view 登记会话，再带 k=hash(ad) 取第二段，
    // 否则恒回 link expired（真机解析不出线路的根因）。
    try {
      const session = Math.random().toString(36).slice(2) + Date.now().toString(36);
      await req.post(PLAYER_ORIGIN + '/app/v1/play/' + code + '/beat', { session, watched_sec: 0, adblock: false, ref: durl || '', pos: 0, len: 0, view: t(d1.view) || '' }, { headers: { 'User-Agent': UA, Referer: eurl, 'Content-Type': 'application/json' }, timeout: 8000, validateStatus: () => true });
    } catch (e) {}
    const qp = [];
    if (durl) qp.push('ref=' + encodeURIComponent(durl));
    qp.push('ad=' + encodeURIComponent(ad));
    if (d1.rn) qp.push('rn=' + encodeURIComponent(d1.rn));
    if (d1.fb) qp.push('fb=' + encodeURIComponent(d1.fb));
    if (d1.f) { try { const k = String(Function('t', d1.f)(ad || d1.rn || d1.fb || '')); if (k) qp.push('k=' + encodeURIComponent(k)); } catch (e) {} }
    const html2 = await fetchEmbed(eurl + '?' + qp.join('&'));
    if (!html2) return null;
    const j2 = soPlay(html2);
    const d2 = (j2 && j2.data) || {};
    hls = t(d2.hls) || '';
    mp4 = t(d2.mp4) || '';
  }
  if (!hls && !mp4) return null;
  if (mp4 && !hls) return { family: 'playerrecord', embedUrl, master: mp4, vars: [{ w: 0, h: 0, url: mp4 }], mp4: true };
  const got = await fetchMasterVars(hls, PLAYER_ORIGIN + '/');
  if (!got) return { family: 'playerrecord', embedUrl, master: hls, vars: [{ w: 0, h: 0, url: hls }] };
  if (got.vars.length && !got.vars[0].h) got.vars[0].h = await probeSegHeight(got.vars[0].url);
  return { family: 'playerrecord', embedUrl, master: got.master, vars: got.vars };
}

// playrecord：302 跳 vidhigh-play 播放页 → AES-CBC 加密 slug 调 /api/stream/tracking，
// 密文在响应头 x-tracking，解密得 stream.hls 主单（主单带独立音频轨，播放交主单）。
const VH_KEY_CHARS = ['\u{1D54A}', '\u{1D53C}', '\u{1D56E}', '\u{1D681}', '\u{1D53C}', '\u{1D683}', '\u{1D4DA}', '\u{1D4D4}', '\u{1D4E8}', '\u{1D7D9}', '\u{1D7DA}', '\u{1D7DB}'];
const VH_SALT_CHARS = ['\u{1F510}', '\u{1F5DD}', '\u{1F511}', '\u{1F6AA}', '\u{1F6E1}', '\u{26A1}'];
function vhKey() {
  let e = '';
  for (const o of VH_KEY_CHARS) e += o.codePointAt(0).toString(16);
  e += Math.floor(Date.now() / 864e5).toString(16);
  return e.slice(0, 32).padEnd(32, '0');
}
function vhIV(extra) {
  let n = '';
  for (const o of VH_SALT_CHARS) n += o.codePointAt(0).toString(16);
  if (extra) n += Buffer.from(String(extra), 'utf8').toString('hex');
  return n.length > 32 ? n.slice(0, 32) : n.padEnd(32, '0');
}
function vhEncrypt(text, extra) {
  const c = crypto.createCipheriv('aes-128-cbc', Buffer.from(vhKey(), 'hex'), Buffer.from(vhIV(extra), 'hex'));
  return Buffer.concat([c.update(String(text), 'utf8'), c.final()]).toString('hex');
}
function vhDecrypt(hex, extra) {
  const d = crypto.createDecipheriv('aes-128-cbc', Buffer.from(vhKey(), 'hex'), Buffer.from(vhIV(extra), 'hex'));
  return Buffer.concat([d.update(Buffer.from(String(hex).trim(), 'hex')), d.final()]).toString('utf8');
}
async function resolvePlayrecord(embedUrl) {
  // 302 取 vidhigh slug（手动跟跳，dfetch 会丢 slug 故只走直连）
  let slug = '';
  try {
    const r = await req.get(embedUrl, { headers: { 'User-Agent': UA, Referer: SITE + '/' }, timeout: 8000, responseType: 'text', maxRedirects: 0, validateStatus: () => true });
    const loc = String((r && r.headers && (r.headers.location || r.headers.Location)) || '');
    slug = (loc.match(/vidhigh-play\.com\/([A-Za-z0-9_-]+)/) || [])[1] || '';
  } catch (e) { /* 落空 */ }
  if (!slug) return null;
  const host = 'vidhigh-play.com';
  let master = '';
  try {
    const c = vhEncrypt(slug, host);
    const r = await req.get('https://vidhigh-play.com/api/stream/tracking?c=' + c, {
      headers: { 'User-Agent': UA, Referer: 'https://vidhigh-play.com/' + slug, Accept: 'application/json, text/plain, */*' },
      timeout: 8000, responseType: 'text', validateStatus: () => true,
    });
    const xt = String((r && r.headers && (r.headers['x-tracking'] || r.headers['X-Tracking'])) || '');
    if (!xt) return null;
    const j = JSON.parse(vhDecrypt(xt, host));
    master = t(j && j.stream && j.stream.hls);
  } catch (e) { return null; }
  if (!/^https?:\/\//i.test(master)) return null;
  const got = await fetchMasterVars(master, 'https://vidhigh-play.com/' + slug);
  if (!got) return { family: 'playrecord', embedUrl, master, vars: [{ w: 0, h: 0, url: master }] };
  return { family: 'playrecord', embedUrl, master: got.master, vars: got.vars };
}

// wishfast：机房出口被域名级拦截，手机直连优先；页面若为 StreamHG 打包脚本同 recordplay 解包
async function resolveWishfast(embedUrl) {
  let html = '';
  try { html = await fetchOnce(embedUrl, SITE + '/'); } catch (e) { html = ''; }
  if (!html || html.indexOf('blocked') >= 0 && html.length < 600) {
    try { html = await fetchOnce(DFETCH + encodeURIComponent(embedUrl), ''); } catch (e) { html = ''; }
  }
  if (!html) return null;
  const direct = (html.match(/https?:\/\/[^\s"'<>\\]+\.m3u8[^\s"'<>\\]*/) || [])[0] || '';
  if (direct) {
    const got = await fetchMasterVars(direct, embedUrl);
    if (got) return { family: 'wishfast', embedUrl, master: got.master, vars: got.vars };
    return { family: 'wishfast', embedUrl, master: direct, vars: [{ w: 0, h: 0, url: direct }] };
  }
  const un = unpackPacker(html);
  const lm = un.match(/var links=(\{[\s\S]*?\});/);
  if (!lm) return null;
  let links = null;
  try { links = JSON.parse(lm[1]); } catch (e) { return null; }
  let firstMaster = '';
  for (const key of ['hls2', 'hls4', 'hls3']) {
    const raw = links[key];
    if (!raw) continue;
    const master = raw.indexOf('http') === 0 ? raw : 'https://wishfast.top' + raw;
    if (!firstMaster) firstMaster = master;
    const got = await fetchMasterVars(master, embedUrl);
    if (got) return { family: 'wishfast', embedUrl, master: got.master, vars: got.vars };
  }
  // 同 recordplay：令牌绑铸造出口，蜘蛛侧探不过照样回现铸主单（与直链分支同款）。
  if (firstMaster) return { family: 'wishfast', embedUrl, master: firstMaster, vars: [{ w: 0, h: 0, url: firstMaster }] };
  return null;
}

async function resolveEmbed(emb, durl) {
  if (emb.family === 'recordplay') return resolveRecordplay(emb.url);
  if (emb.family === 'playerrecord') return resolvePlayerrecord(emb.url, durl);
  if (emb.family === 'playrecord') return resolvePlayrecord(emb.url);
  if (emb.family === 'wishfast') return resolveWishfast(emb.url);
  return null;
}

// 集 id 壳：PA:<family>|<embedUrl>|<height>，播放时现铸选档（令牌会过期）
function shellId(family, embedUrl, h, durl) {
  return 'PA:' + family + '|' + embedUrl + '|' + (h || 0) + '|' + (durl || '');
}

let PA_DIAG='';
let PA_STAGE='';
async function resolveDetail(durl) {
  const hit = mintCache.get(durl);
  if (hit && Date.now() - hit.ts < 120000) return hit.out;
  const html = await fetchParsed(durl, (h) => (h.indexOf('og:title') >= 0 ? h : null));
  PA_DIAG = 'html:' + (html ? html.length : 0);
  if (!html) return null;
  const title = clean(((html.match(/og:title" content="([^"]+)"/i) || [])[1] || (html.match(/<title>([^<]+)/i) || [])[1] || 'PornAVHD'));
  const pic = absUrl((html.match(/og:image" content="([^"]+)"/i) || [])[1] || '');
  const lines = [];
  const embeds = collectEmbeds(html);
  PA_DIAG += ' emb:' + embeds.map((e) => e.family).join(',');
  let firstHls = null;
  for (const emb of embeds) {
    let res = null;
    try { res = await resolveEmbed(emb, durl); } catch (e) { res = null; }
    PA_DIAG += ' res:' + (res ? res.family + '/' + (res.vars||[]).length : 'null') + (PA_STAGE ? ' ' + PA_STAGE : ''); PA_STAGE='';
    if (!res) continue;
    const tiers = pickTiers(res.vars);
    if (!tiers.length) continue;
    // 2026-12-11 第三轮（用户真机：HLS 主单线播不了，只有分辨率线能播）：
    // 档位未解析（h=0，回主单地址）时先不收线，继续试下一个嵌页——有的嵌页
    // 主单取不到/是单媒体单，换一家往往能拆出真档位；全部嵌页都无档位时，
    // 才回落第一条 HLS 线（总比空详情强）。
    const hasRes = tiers.some((v) => v && v.h > 0);
    if (!hasRes) {
      if (!firstHls) firstHls = tiers.map((v) => [tierLabelWH(v.w, v.h), shellId(res.family, res.embedUrl, v.h, durl)]);
      continue;
    }
    for (const v of tiers) lines.push([tierLabelWH(v.w, v.h), shellId(res.family, res.embedUrl, v.h, durl)]);
    if (lines.length) break;
  }
  if (!lines.length && firstHls) lines.push.apply(lines, firstHls);
  if (!lines.length && embeds.length) lines.push(['HLS', shellId(embeds[0].family, embeds[0].url, 0, durl)]);
  const out = { title, pic, lines };
  if (lines.length) mintCache.set(durl, { ts: Date.now(), out });
  return out;
}

function subAttachLines(lines, durl, title) {
  const vod = {
    vod_id: durl,
    vod_name: title,
    vod_play_url: lines.map((l) => l[0] + '$' + l[1]).join('$$$'),
  };
  subRegister([durl], vod);
  return lines;
}

export default function createSpider() {
  return {
    meta: { key: 'py_pornavhd', name: 'PornAVHD', type: 3 },
    api: async (fastify) => {
      fastify.post('/init', async () => ({}));
      fastify.post('/home', async () => {
        const actors = await loadActors();
        return {
          class: [
            { type_id: 'latest', type_name: '最新' },
            { type_id: 'popular', type_name: '热门' },
            { type_id: 'mostviewed', type_name: '最多观看' },
            { type_id: 'longest', type_name: '最长' },
            { type_id: 'cats', type_name: '分类' },
            { type_id: 'actors', type_name: '演员' },
          ],
          filters: {
            cats: [{ key: 'cat', name: '分类', value: [
              { name: 'Onlyfans', value: 'onlyfans' },
              { name: 'Twitter', value: 'twitter' },
              { name: 'FC2 PPV', value: 'fc2' },
              { name: 'MyFans', value: 'myfans' },
              { name: '中国', value: 'chinese' },
            ] }],
            actors: [{ key: 'actor', name: '演员', value: actors.length ? actors : [{ name: 'retsu_dao', value: 'retsu_dao' }] }],
          },
        };
      });
      fastify.post('/category', async (reqIn) => {
        const body = (reqIn && reqIn.body) || {};
        const id = String(body.id || 'latest');
        const page = Math.max(1, parseInt(body.page, 10) || 1);
        const filters = body.filters || body.extend || {};
        const list = await fetchParsed(listUrl(id, page, filters), parseCards);
        return { page, pagecount: list && list.length ? page + 1 : page, limit: 30, total: 30, list: list || [] };
      });
      fastify.post('/detail', async (reqIn) => {
        const body = (reqIn && reqIn.body) || {};
        const durl = String(body.id || '');
        const info = await resolveDetail(durl);
        if (!info) {
          return { list: [{ vod_id: durl, vod_name: '[PA ' + PA_DIAG + '] PornAVHD', vod_play_from: '', vod_play_url: '' }] };
        }
        const lines = info.lines.length ? subAttachLines(info.lines, durl, info.title) : [];
        return {
          list: [{
            vod_id: durl,
            vod_name: '[PA ' + PA_DIAG + '] ' + info.title,
            vod_pic: info.pic,
            vod_content: '[PA ' + PA_DIAG + '] ' + info.title,
            vod_play_from: lines.map((l) => l[0]).join('$$$'),
            vod_play_url: lines.map((l) => l[0] + '$' + l[1]).join('$$$'),
          }],
        };
      });
      fastify.post('/play', async (reqIn) => {
        const body = (reqIn && reqIn.body) || {};
        const id = String(body.id || '');
        if (id.indexOf('PA:') === 0) {
          const parts = id.slice(3).split('|');
          const family = parts[0] || '';
          const embedUrl = parts[1] || '';
          const wantH = parseInt(parts[2], 10) || 0;
          const subsP = subSearchAll(id).catch(() => []);
          let res = null;
          try { res = await resolveEmbed({ family, url: embedUrl }, parts[3] || ''); } catch (e) { res = null; }
          if (res) {
            const header = { 'User-Agent': UA, Referer: family === 'playerrecord' ? PLAYER_ORIGIN + '/' : family === 'playrecord' ? 'https://vidhigh-play.com/' : embedUrl };
            // playerrecord/playrecord 主单带独立音频轨，交主单；recordplay/wishfast 档位已混流，交档位地址
            let url = res.master;
            if (family !== 'playerrecord' && family !== 'playrecord' && !res.mp4) {
              const vars = res.vars.slice().sort((a, b) => b.h - a.h);
              const pick = vars.find((v) => v.h === wantH) || vars.find((v) => v.h <= wantH) || vars[0];
              if (pick) url = pick.url;
            }
            // 2026-12-30：recordplay/wishfast 主单令牌绑手机出口、播放器直取
            // premilkyway 等分片宿主常被丢弃（真机出 HLS 线仍转圈）。改走本机
            // /proxy：蜘蛛同出口取播单/变体/分片并改写（蘑菇视频已验模式），
            // master 变体行走 /proxy/m3u8 不再误写 .ts。建不出代理地址回直链。
            if ((family === 'recordplay' || family === 'wishfast') && !res.mp4 && /^https?:\/\//i.test(url)) {
              const proxied = proxyUrl(reqIn, '/proxy/m3u8', url, embedUrl);
              if (proxied) url = proxied;
            }
            return subAttach({ parse: 0, url, header }, subsP);
          }
          return subAttach({ parse: 1, jx: 0, url: embedUrl, header: { 'User-Agent': UA, Referer: SITE + '/' } }, subsP);
        }
        return { parse: 0, url: '', header: { 'User-Agent': UA } };
      });
      fastify.post('/search', async (reqIn) => {
        const body = (reqIn && reqIn.body) || {};
        const wd = t(body.wd || '');
        const page = Math.max(1, parseInt(body.page, 10) || 1);
        if (!wd) return { page, pagecount: 1, limit: 30, total: 0, list: [] };
        const url = SITE + '/' + (page > 1 ? 'page/' + page + '/' : '') + '?s=' + encodeURIComponent(wd);
        const list = await fetchParsed(url, parseCards);
        return { page, pagecount: list && list.length ? page + 1 : page, limit: 30, total: 30, list: list || [] };
      });
      fastify.get('/proxy/m3u8', m3u8Proxy);
      fastify.get('/proxy/*', m3u8Proxy);
    },
  };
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
