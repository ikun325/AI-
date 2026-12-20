'use strict';
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const crypto=require('node:crypto');
const nodemailer=require('nodemailer');
const file=path.join(os.homedir(),'.config','nuvia','smtp.json');
const qq=/^[a-z0-9._-]+@qq\.com$/i;
function settings(){
  try {
    const c=process.env.NUVIA_SMTP_USER ? {user:process.env.NUVIA_SMTP_USER,pass:process.env.NUVIA_SMTP_PASS} :
      JSON.parse(fs.readFileSync(file,'utf8'));
    return qq.test(c.user)&&typeof c.pass==='string'&&c.pass ? c : null;
  }catch{return null;}
}
function smtp(c){
  return nodemailer.createTransport({host:'smtp.qq.com',port:465,secure:true,
    connectionTimeout:10000,greetingTimeout:10000,socketTimeout:15000,
    auth:{user:c.user,pass:c.pass},disableFileAccess:true,disableUrlAccess:true});
}
async function send(to,purpose,code){
  const c=settings();
  if(!c)throw Error('not configured');
  const action=purpose==='register'?'注册账户':'重设密码';
  const result=await smtp(c).sendMail({from:{name:'Nuvia',address:c.user},to:{address:to,name:''},
    subject:'Nuvia · '+action+'验证码',
    text:'你正在'+action+'。\n\n验证码为 '+code+'，5 分钟内有效，仅可使用一次。请勿转发。\n\n如果不是你本人操作，请忽略此邮件。\nNuvia · Know Every Bite.'});
  if(!result.accepted?.length)throw Error('not accepted');
}
function mailService({deliver=send,now=Date.now,enabled=()=>!!settings()}={}){
  const codes=new Map(), limits=new Map();
  const key=crypto.randomBytes(32);
  const digest=(id,code)=>crypto.createHmac('sha256',key).update(id+'|'+code).digest();
  const error=(status,message)=>[status,{ok:false,message}];
  // 验证码通过后签发一张短时凭证，证明这个邮箱刚被验证过，账户接口据此放行注册与重设密码。
  const grantFor=(email,purpose)=>{
    const exp=Math.floor(now()/1000)+600;
    return crypto.createHmac('sha256',key).update('grant|'+email+'|'+purpose+'|'+exp).digest('hex')+'.'+exp;
  };
  const grantOk=(email,purpose,token)=>{
    if(typeof token!=='string')return false;
    const cut=token.lastIndexOf('.');
    if(cut<0)return false;
    const mac=token.slice(0,cut),exp=Number(token.slice(cut+1));
    if(!Number.isInteger(exp)||exp*1000<now())return false;
    const expect=crypto.createHmac('sha256',key).update('grant|'+email+'|'+purpose+'|'+exp).digest('hex');
    return mac.length===expect.length&&crypto.timingSafeEqual(Buffer.from(mac),Buffer.from(expect));
  };
  async function handle(route,body,ip){
    const email=typeof body?.email==='string'?body.email.trim().toLowerCase():'';
    const purpose=body?.purpose;
    if(!['register','reset'].includes(purpose)||email.length>254||!/^([a-z0-9_+%-]+\.)*[a-z0-9_+%-]+@([a-z0-9-]+\.)+[a-z]{2,63}$/.test(email))
      return error(400,'请检查邮箱地址。');
    const id=purpose+'|'+email, t=now();
    for(const [k,v] of codes)if(v.expires<=t)codes.delete(k);
    for(const [k,v] of limits)if(v.until<=t)limits.delete(k);
    if(route==='/api/mail/verify'){
      const entry=codes.get(id);
      if(!entry||!entry.ready)return error(400,'请先获取有效的邮箱验证码。');
      if(typeof body.code!=='string'||!/^\d{6}$/.test(body.code)||!crypto.timingSafeEqual(entry.hash,digest(id,body.code))){
        if(--entry.tries<=0)codes.delete(id);
        return error(400,entry.tries?'验证码不正确，请再试一次。':'尝试次数已用完，请重新获取验证码。');
      }
      codes.delete(id);
      return [200,{ok:true,grant:grantFor(email,purpose)}];
    }
    if(!enabled())return error(503,'邮箱服务尚未配置，请联系管理员。');
    // 同一出口 IP 可能是一整个会场，20 封/小时会让不相干的人互相抢配额，因此按 IP 放宽。
    const policies=[['wait:'+email,1,60000],['to:'+email,5,3600000],['ip:'+ip,100,3600000],['total',300,3600000]];
    for(const [k,n] of policies)if((limits.get(k)?.count||0)>=n)return error(429,'发送过于频繁，请稍后再试。');
    for(const [k,,duration] of policies){
      const bucket=limits.get(k)||{count:0,until:t+duration};
      bucket.count++;limits.set(k,bucket);
    }
    const code=String(crypto.randomInt(1000000)).padStart(6,'0');
    const entry={hash:digest(id,code),tries:5,expires:t+300000,ready:false};
    codes.set(id,entry);
    try{await deliver(email,purpose,code);}
    catch{
      if(codes.get(id)===entry){codes.delete(id);limits.delete('wait:'+email);}
      return error(502,'邮件未能发送，请检查发信配置或稍后重试。');
    }
    if(codes.get(id)!==entry)return error(409,'请使用最新的验证码。');
    entry.ready=true;entry.expires=now()+300000;
    return [200,{ok:true}];
  }
  return {enabled,handle,grantOk};
}
module.exports={mailService};
if(require.main===module){
  (async()=>{
    const [user,pass]=fs.readFileSync(0,'utf8').trim().split('\n');
    if(!qq.test(user)||!pass)throw Error('input');
    await smtp({user,pass}).verify();
    fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});
    const temp=file+'.'+crypto.randomUUID();
    fs.writeFileSync(temp,JSON.stringify({user,pass}),{flag:'wx',mode:0o600});
    fs.renameSync(temp,file);
    console.log('QQ 邮箱认证通过。重新打开登录页即可使用。');
  })().catch(e=>{console.error(e.code==='EAUTH'?'认证失败，请检查 QQ 邮箱地址和 SMTP 授权码。':'连接未成功，请检查输入、网络及 QQ 邮箱 SMTP 设置。未更改配置。');process.exitCode=1;});
}
