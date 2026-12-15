import http from 'node:http';

const PORT = Number(process.env.PORT || 8787);
const HOST = '0.0.0.0';
const CLIENT_TOKEN = process.env.NEXUS_CLIENT_TOKEN || '';
const AI_API_KEY = process.env.AI_API_KEY || '';
const AI_BASE_URL = (process.env.AI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
const AI_MODEL = process.env.AI_MODEL || 'gpt-4o-mini';
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || '').split(',').map(x => x.trim()).filter(Boolean);
const rate = new Map();

function send(res, status, data, origin) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    ...(origin ? { 'access-control-allow-origin': origin, 'vary': 'Origin' } : {})
  });
  res.end(JSON.stringify(data));
}
function readBody(req, limit=64*1024) {
  return new Promise((resolve,reject) => {
    let body='';
    req.on('data', chunk => { body += chunk; if (Buffer.byteLength(body)>limit) { reject(new Error('Request too large')); req.destroy(); } });
    req.on('end', () => { try { resolve(JSON.parse(body || '{}')); } catch { reject(new Error('Invalid JSON')); } });
    req.on('error', reject);
  });
}
function allowedOrigin(origin) {
  if (!origin) return '';
  if (ALLOWED_ORIGINS.includes('*')) return origin;
  return ALLOWED_ORIGINS.includes(origin) ? origin : null;
}
function authorized(req) {
  return CLIENT_TOKEN && req.headers.authorization === `Bearer ${CLIENT_TOKEN}`;
}
function rateAllowed(ip) {
  const now=Date.now(), item=rate.get(ip) || { start: now, count: 0 };
  if (now-item.start > 60_000) { item.start=now; item.count=0; }
  item.count++; rate.set(ip,item);
  return item.count <= 20;
}

const server = http.createServer(async (req,res) => {
  const origin = req.headers.origin || '';
  const corsOrigin = allowedOrigin(origin);
  if (origin && corsOrigin === null) return send(res,403,{error:'Origin not allowed'});
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'access-control-allow-methods':'GET, POST, OPTIONS',
      'access-control-allow-headers':'Content-Type, Authorization',
      ...(corsOrigin ? {'access-control-allow-origin':corsOrigin,'vary':'Origin'} : {})
    }); return res.end();
  }
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (req.method==='GET' && url.pathname==='/health') return send(res,200,{ok:true,service:'NEXUS INFINITY API',aiConfigured:Boolean(AI_API_KEY),sync:'not-enabled'},corsOrigin);
  if (req.method==='POST' && url.pathname==='/api/ai') {
    if (!rateAllowed(req.socket.remoteAddress || 'unknown')) return send(res,429,{error:'Rate limit exceeded'},corsOrigin);
    if (!authorized(req)) return send(res,401,{error:'Unauthorized: configure NEXUS_CLIENT_TOKEN'},corsOrigin);
    if (!AI_API_KEY) return send(res,503,{error:'AI_API_KEY is not configured on the server'},corsOrigin);
    try {
      const body=await readBody(req);
      if (typeof body.prompt!=='string' || !body.prompt.trim() || body.prompt.length>12000) return send(res,400,{error:'prompt must be 1..12000 characters'},corsOrigin);
      const response=await fetch(`${AI_BASE_URL}/chat/completions`,{
        method:'POST', headers:{'content-type':'application/json','authorization':`Bearer ${AI_API_KEY}`},
        body:JSON.stringify({model:AI_MODEL,messages:[{role:'system',content:'You are NEXUS, a practical planning assistant. Be clear, supportive, and do not claim to have changed user data.'},{role:'user',content:body.prompt}],temperature:0.4})
      });
      const result=await response.json().catch(()=>({}));
      if (!response.ok) return send(res,502,{error:'AI provider request failed',status:response.status},corsOrigin);
      return send(res,200,{reply:result.choices?.[0]?.message?.content || '',model:result.model || AI_MODEL},corsOrigin);
    } catch (error) { return send(res,400,{error:error.message || 'Bad request'},corsOrigin); }
  }
  if (url.pathname.startsWith('/api/sync')) return send(res,501,{error:'Cloud sync is not enabled in this package. Configure an authenticated database-backed sync service before using personal data.'},corsOrigin);
  return send(res,404,{error:'Not found'},corsOrigin);
});
server.listen(PORT,HOST,()=>console.log(`NEXUS INFINITY API listening on ${HOST}:${PORT}`));
