'use strict';
/* 账户凭据由本机服务保管：只存盐与密码派生值，不存明文密码，也不存邮箱验证码。
   凭据落在本机服务上，账户就能在任意浏览器使用；健康档案等用户数据仍留在浏览器本机。 */
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const crypto=require('node:crypto');

const dir=path.join(os.homedir(),'.config','nuvia');
const file=process.env.NUVIA_ACCOUNTS_FILE||path.join(dir,'accounts.json');
const pattern=/^([a-z0-9_+%-]+\.)*[a-z0-9_+%-]+@([a-z0-9-]+\.)+[a-z]{2,63}$/;

function same(a,b){
  if(typeof a!=='string'||typeof b!=='string')return false;
  const x=Buffer.from(a,'utf8'),y=Buffer.from(b,'utf8');
  return x.length===y.length&&crypto.timingSafeEqual(x,y);
}
function accountService({store=file,now=Date.now}={}){
  // 失败次数记在这一个账户库里，不跟别的库串。
  const attempts=new Map();
  let db={};
  try{
    const parsed=JSON.parse(fs.readFileSync(store,'utf8'));
    if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed))db=parsed;
  }catch(_){}
  const save=()=>{
    fs.mkdirSync(path.dirname(store),{recursive:true,mode:0o700});
    const temp=store+'.'+crypto.randomUUID();
    fs.writeFileSync(temp,JSON.stringify(db),{mode:0o600});
    fs.renameSync(temp,store);
    try{fs.chmodSync(store,0o600);}catch(_){}
  };
  const error=(status,message)=>[status,{ok:false,message}];
  const emailOf=(body)=>{
    const email=typeof body?.email==='string'?body.email.trim().toLowerCase():'';
    if(!email||email.length>254||!pattern.test(email))return {bad:error(400,'请检查邮箱地址。')};
    return {email};
  };
  const hashOf=(body)=>{
    const hash=body?.hash;
    if(typeof hash!=='string'||!/^[a-f0-9]{64}$/.test(hash))return {bad:error(400,'凭据格式不正确。')};
    return {hash};
  };
  const read=(body)=>{
    const who=emailOf(body);
    if(who.bad)return who;
    const sum=hashOf(body);
    if(sum.bad)return sum;
    const salt=body?.salt;
    if(!Array.isArray(salt)||salt.length<16||salt.length>32||!salt.every(x=>Number.isInteger(x)&&x>=0&&x<=255))
      return {bad:error(400,'凭据格式不正确。')};
    return {email:who.email,hash:sum.hash,salt};
  };
  const LIMIT=5;
  const locked=(email)=>{
    const entry=attempts.get(email);
    if(!entry)return false;
    if(entry.until<=now()){attempts.delete(email);return false;}
    return entry.count>=LIMIT;
  };
  const fail=(email)=>{
    const entry=attempts.get(email)||{count:0,until:now()+900000};
    entry.count++;attempts.set(email,entry);
  };
  function handle(route,body,grant){
    // 只问邮箱在不在：注册与重设密码前都要先确认这个邮箱是否已有账户。
    if(route==='/api/account/salt'){
      const who=emailOf(body);
      if(who.bad)return who.bad;
      const found=db[who.email];
      if(!found)return error(404,'这个邮箱还没有账户，请先注册。');
      return [200,{ok:true,salt:found.salt}];
    }
    // 登录：拿现有凭据直接比对，不必再带盐。
    if(route==='/api/account/login'){
      const who=emailOf(body);
      if(who.bad)return who.bad;
      const sum=hashOf(body);
      if(sum.bad)return sum.bad;
      const record=db[who.email];
      if(!record)return error(404,'这个邮箱还没有账户，请先注册。');
      if(route==='/api/account/login'){
        if(locked(who.email))return error(429,'尝试次数过多，请稍后再试。');
        if(!same(record.hash,sum.hash)){fail(who.email);return error(401,'密码不正确，请再试一次。');}
        attempts.delete(who.email);
        return [200,{ok:true,id:record.id}];
      }
    }
    const parsed=read(body);
    if(parsed.bad)return parsed.bad;
    const {email,salt,hash}=parsed;
    const record=db[email];
    if(route==='/api/account/register'){
      if(record)return error(409,'这个邮箱已经注册过了，请切换到登录。');
      const allowed=grant(email,'register');
      if(allowed===false)return error(403,'请先用邮箱验证码确认这个邮箱。');
      const id=crypto.randomBytes(16).toString('hex');
      db[email]={id,salt,hash,created:now()};
      save();
      return [200,{ok:true,id}];
    }
    if(route==='/api/account/import'){
      // 旧版本把凭据存在浏览器里，这里只在后端还没有该邮箱时接手，让老账户不必重新注册。
      // 沿用原来的账户编号，健康档案等按编号分开存放的数据才接得上。
      if(record)return error(409,'这个邮箱已经注册过了，请切换到登录。');
      const id=typeof body?.id==='string'&&/^[a-f0-9]{32}$/.test(body.id)?body.id:crypto.randomBytes(16).toString('hex');
      db[email]={id,salt,hash,created:now()};
      save();
      return [200,{ok:true,id}];
    }
    if(route==='/api/account/reset'){
      if(!record)return error(404,'这个邮箱还没有账户，请先注册。');
      if(!grant(email,'reset'))return error(403,'请先用邮箱验证码确认这个邮箱。');
      db[email]={...record,salt,hash};
      attempts.delete(email);
      save();
      return [200,{ok:true,id:record.id}];
    }
    return error(404,'未知的账户操作。');
  }
  return {handle};
}
module.exports={accountService};
