import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import { createClient } from '@supabase/supabase-js';
import { DEFAULT_SETTINGS, SettingsSchema } from './settings.js';

const env = process.env;
for (const key of ['SUPABASE_URL','SUPABASE_SERVICE_KEY','SUPABASE_ANON_KEY'] as const) {
  if (!env[key]) throw new Error(`Missing required environment variable: ${key}`);
}
const db = createClient(env.SUPABASE_URL!, env.SUPABASE_SERVICE_KEY!, { auth: { persistSession:false, autoRefreshToken:false } });
const app = express();
app.disable('x-powered-by');
app.use(express.json({limit:'1mb'}));
app.use(cors({ origin(origin, cb) {
  const allowed = (env.PANEL_ORIGIN ?? 'http://localhost:5500').split(',').map(x=>x.trim());
  if (!origin || allowed.includes(origin)) return cb(null,true);
  return cb(new Error('Origin is not allowed.'));
}}));

type AuthRequest = Request & { userId?: string };
const route = (fn:(req:AuthRequest,res:Response)=>Promise<unknown>) => (req:Request,res:Response,next:NextFunction) => Promise.resolve(fn(req as AuthRequest,res)).catch(next);
const userId = (req:AuthRequest) => req.userId!;
const normalizeDomain = (v:string) => v.toLowerCase().trim().replace(/^https?:\/\//,'').replace(/^www\./,'').replace(/\/$/,'');
const domainPattern = /^(?!-)(?:[a-z0-9-]{1,63}\.)+[a-z]{2,24}$/;
const select = 'id,owner,name,domain,domain_status,settings,published,created_at,updated_at';

async function vercel(path:string, method='GET', body?:unknown) {
  if (!env.VERCEL_TOKEN || !env.VERCEL_PROJECT_ID) throw new Error('Custom-domain management is not configured.');
  const team = env.VERCEL_TEAM_ID ? `?teamId=${encodeURIComponent(env.VERCEL_TEAM_ID)}` : '';
  const r = await fetch(`https://api.vercel.com${path}${team}`, {method,headers:{Authorization:`Bearer ${env.VERCEL_TOKEN}`,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
  return {ok:r.ok,data:await r.json().catch(()=>({})) as Record<string,any>};
}
async function owned(req:AuthRequest) {
  const {data} = await db.from('sites').select('*').eq('id',req.params.id).eq('owner',userId(req)).maybeSingle();
  return data;
}

app.get('/health',(_req,res)=>res.json({status:'ok',service:'Vintel FX Site Manager'}));
app.get('/public/config',route(async(req,res)=>{
  const domain=normalizeDomain(String(req.query.host??''));
  if(!domainPattern.test(domain)) return res.status(400).json({error:'A valid host is required.'});
  const {data,error}=await db.from('sites').select('name,domain,settings').eq('domain',domain).eq('published',true).maybeSingle();
  if(error) return res.status(500).json({error:'Unable to load website settings.'});
  if(!data) return res.status(404).json({error:'Website not found or not published.'});
  res.set('Cache-Control','public, max-age=30, stale-while-revalidate=60');
  res.json({name:data.name,settings:data.settings});
}));
app.use('/api',(req:Request,res:Response,next:NextFunction)=>{
  const token=(req.headers.authorization??'').replace(/^Bearer\s+/i,'');
  if(!token) return res.status(401).json({error:'Sign in to continue.'});
  db.auth.getUser(token).then(({data,error})=>{
    if(error||!data.user) return res.status(401).json({error:'Your session is invalid or expired.'});
    (req as AuthRequest).userId=data.user.id; next();
  }).catch(next);
});
app.get('/api/sites',route(async(req,res)=>{
  const {data,error}=await db.from('sites').select(select).eq('owner',userId(req)).order('created_at');
  if(error) return res.status(500).json({error:'Could not load your websites.'});
  res.json(data??[]);
}));
app.post('/api/sites',route(async(req,res)=>{
  const name=String(req.body.name??'').trim().slice(0,60);
  if(!name) return res.status(400).json({error:'Enter a website name.'});
  const settings={...DEFAULT_SETTINGS,brand:{...DEFAULT_SETTINGS.brand,name}};
  const {data,error}=await db.from('sites').insert({owner:userId(req),name,settings,published:false}).select(select).single();
  if(error) return res.status(400).json({error:'Website could not be created.'});
  res.status(201).json(data);
}));
app.get('/api/sites/:id',route(async(req,res)=>{
  const site=await owned(req); if(!site) return res.status(404).json({error:'Website not found.'}); res.json(site);
}));
app.put('/api/sites/:id',route(async(req,res)=>{
  const site=await owned(req); if(!site) return res.status(404).json({error:'Website not found.'});
  const patch:Record<string,unknown>={};
  if(req.body.name!==undefined){const name=String(req.body.name).trim().slice(0,60);if(!name)return res.status(400).json({error:'Website name cannot be empty.'});patch.name=name;}
  if(req.body.settings!==undefined){const parsed=SettingsSchema.safeParse(req.body.settings);if(!parsed.success)return res.status(400).json({error:parsed.error.issues[0].message});patch.settings=parsed.data;}
  if(typeof req.body.published==='boolean')patch.published=req.body.published;
  if(!Object.keys(patch).length)return res.status(400).json({error:'No valid changes supplied.'});
  const {data,error}=await db.from('sites').update(patch).eq('id',site.id).select(select).single();
  if(error)return res.status(500).json({error:'Changes could not be saved.'});res.json(data);
}));
app.get('/api/sites/:id/versions',route(async(req,res)=>{
  if(!await owned(req))return res.status(404).json({error:'Website not found.'});
  const {data,error}=await db.from('site_versions').select('id,version,name,settings,published,created_at').eq('site_id',req.params.id).order('version',{ascending:false}).limit(30);
  if(error)return res.status(500).json({error:'Could not load version history.'});res.json(data??[]);
}));
app.post('/api/sites/:id/restore/:version',route(async(req,res)=>{
  const site=await owned(req);if(!site)return res.status(404).json({error:'Website not found.'});
  const version=Number(req.params.version);if(!Number.isInteger(version)||version<1)return res.status(400).json({error:'Invalid version.'});
  const {data:snapshot}=await db.from('site_versions').select('name,settings,published').eq('site_id',site.id).eq('version',version).maybeSingle();
  if(!snapshot)return res.status(404).json({error:'Version not found.'});
  const {data,error}=await db.from('sites').update(snapshot).eq('id',site.id).select(select).single();
  if(error)return res.status(500).json({error:'Could not restore this version.'});res.json(data);
}));
app.post('/api/sites/:id/domain',route(async(req,res)=>{
  const site=await owned(req);if(!site)return res.status(404).json({error:'Website not found.'});
  const domain=normalizeDomain(String(req.body.domain??''));if(!domainPattern.test(domain))return res.status(400).json({error:'Enter a valid domain.'});
  const {data:existing}=await db.from('sites').select('id').eq('domain',domain).neq('id',site.id).maybeSingle();
  if(existing)return res.status(409).json({error:'That domain is already connected.'});
  try{
    const project=encodeURIComponent(env.VERCEL_PROJECT_ID!);
    for(const item of [{name:`www.${domain}`},{name:domain,redirect:`www.${domain}`,redirectStatusCode:308}]){
      const result=await vercel(`/v10/projects/${project}/domains`,'POST',item);
      if(!result.ok&&!/already/i.test(String(result.data?.error?.message??'')))return res.status(502).json({error:'The hosting provider rejected the domain.'});
    }
  }catch(e){return res.status(503).json({error:e instanceof Error?e.message:'Domain service unavailable.'});}
  const {error}=await db.from('sites').update({domain,domain_status:'pending'}).eq('id',site.id);
  if(error)return res.status(500).json({error:'Domain was added to hosting but could not be saved.'});
  res.json({domain,address:`https://www.${domain}`,status:'pending',dns:[{type:'CNAME',name:'www',value:'cname.vercel-dns.com'},{type:'A',name:'@',value:'76.76.21.21'}]});
}));
app.get('/api/sites/:id/domain/status',route(async(req,res)=>{
  const site=await owned(req);if(!site?.domain)return res.status(404).json({error:'Connect a domain first.'});
  try{const result=await vercel(`/v6/domains/www.${site.domain}/config`);const status=result.ok&&result.data.misconfigured===false?'live':'pending';if(site.domain_status!==status)await db.from('sites').update({domain_status:status}).eq('id',site.id);res.json({status});}
  catch(e){res.status(503).json({error:e instanceof Error?e.message:'Could not check domain status.'});}
}));
app.use((err:Error,_req:Request,res:Response,_next:NextFunction)=>{console.error('[Vintel FX API]',err.message);res.status(500).json({error:'An unexpected server error occurred.'});});
const port=Number(env.PORT??8787);
app.listen(port,()=>console.log(`Vintel FX Site Manager listening on port ${port}`));
