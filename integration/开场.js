/* 账户凭据由本机服务保管：只存盐与密码派生值，不存明文密码，也不记邮箱验证码。
   凭据不跟浏览器走，任何浏览器都能登录同一个账户；健康档案等用户数据仍只留在本机。 */
(function(){
  'use strict';
  const byId = id => document.getElementById(id);
  const dialog=byId('welcome'), intro=byId('nv-intro'), login=byId('nv-login'), account=byId('nv-account');
  const panels=Array.from(intro.querySelectorAll('article')), dots=Array.from(intro.querySelectorAll('.nv-steps button'));
  const form=byId('nv-form'), email=form.elements.email, password=form.elements.password;
  let recovering=false;
  const next=byId('nv-next'), wash=dialog.querySelector('.nv-wash');
  const meta=document.querySelector('meta[name="theme-color"]'), originalTheme=meta.content;
  const seen='nuvia.welcome.v1', colors=['#98B0FB','#DE98FA','#F69825','#98B0FB','#FFFFFF'];
  const staticSite=document.documentElement.dataset.hosting==='static';
  const signedIn=!!accountPrefix;
  let current=0, animation=null, fromProfile=false, startX=null, register=true, pending=false;
  const prefersStill=()=>window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  function scene(i, instant=false){
    if(pending||i<0||i>4||(!instant&&i===current))return;
    const old=current;
    current=i;
    if(animation) animation.cancel();
    dialog.style.setProperty('--scene', colors[instant ? i : old]);
    wash.style.background=colors[i];
    if(!instant&&!prefersStill()&&wash.animate&&colors[i]!==colors[old]){
      const from=i>old?'50% 110%':'50% -10%';
      animation=wash.animate([{clipPath:'circle(0% at '+from+')'},{clipPath:'circle(160% at '+from+')'}],
        {duration:590,easing:'cubic-bezier(.35,.05,.22,1)',fill:'both'});
    }
    meta.content=colors[i];
    dialog.dataset.step=String(i);
    dialog.querySelectorAll('[data-brand-logo]').forEach(mark => {
      mark.src = (i === 0 || i === 3) ? 'assets/nuvia-on-blue.svg' : 'assets/nuvia-blue.svg';
    });
    dialog.scrollTop=0;
    dialog.style.setProperty('--tone',['#111114','#111114','#111114','#111114','#111114'][i]);
    intro.hidden=i>2;login.hidden=i!==3;account.hidden=i!==4;
    panels.forEach((panel,k)=>{
      panel.hidden=k!==i;
      if(k===i)dots[k].setAttribute('aria-current','step');
      else dots[k].removeAttribute('aria-current');
    });
    next.querySelector('span').textContent=i===2?'开始使用':'下一步';
    byId('nv-replay-close').hidden=!fromProfile;
    if(i!==4){generation++;otp.value=password.value='';clearTip();}
    if(!instant&&i!==old&&Math.max(i,old)>=3){
      (i===4?byId('nv-form-title'):i===3?byId('nv-login-title'):next).focus({preventScroll:true});
    }
  }
  function open(i,profile){
    fromProfile=profile;
    if(dialog.open)return;
    scene(i,true);
    if(dialog.showModal) dialog.showModal();
    else dialog.setAttribute('open','');
  }
  function finish(){
    if(pending)return;
    try{localStorage.setItem(seen,'1');}catch(_){}
    meta.content=originalTheme;
    form.reset();
    if(dialog.close)dialog.close();else dialog.removeAttribute('open');
  }
  function advance(){
    if(current===2&&(signedIn||staticSite))finish();
    else if(current<3)scene(current+1);
  }
  function back(){
    if(pending||sending)return;
    if(current===4&&recovering)setMode(false);
    else if(current===4)scene(3);
    else if(current===3)scene(2);
    else if(fromProfile)finish();
    else if(current>0)scene(current-1);
  }
  dots.forEach((button,i)=>button.onclick=()=>scene(i));
  next.onclick=advance;
  byId('nv-replay-close').onclick=finish;
  byId('nv-back').onclick=back;
  byId('nv-return').onclick=back;
  login.querySelector('.nv-guest').onclick=finish;
  dialog.addEventListener('cancel',e=>{e.preventDefault();back();});
  dialog.addEventListener('keydown',e=>{
    e.stopPropagation();
    if(current>2)return;
    if(e.key==='ArrowRight'){e.preventDefault();advance();}
    if(e.key==='ArrowLeft'){e.preventDefault();scene(current-1);}
  });
  intro.addEventListener('pointerdown',e=>{
    if(!e.isPrimary||e.button!==0||e.target.closest('button'))return;
    startX=e.clientX;intro.setPointerCapture?.(e.pointerId);
  });
  intro.addEventListener('pointercancel',()=>{startX=null;});
  intro.addEventListener('pointerup',e=>{
    if(!e.isPrimary||startX===null)return;
    const dx=e.clientX-startX;startX=null;
    if(dx < -42 && current<2)scene(current+1);
    else if(dx>42)scene(current-1);
  });
  intro.querySelector('img').draggable=false;
  byId('nv-replay').onclick=()=>open(0,true);
  const access=byId('nv-access');
  access.hidden=staticSite;
  access.querySelector('.access-label').textContent=signedIn?'退出登录':'登录 / 注册';
  access.onclick=()=>{
    if(!signedIn){open(3,true);return;}
    sessionStorage.removeItem('nuvia.active');
    location.reload();
  };
  const reveal=byId('nv-reveal');
  function showPassword(visible){
    password.type=visible?'text':'password';
    reveal.setAttribute('aria-label',visible?'隐藏密码':'显示密码');
  }
  reveal.onclick=()=>showPassword(password.type==='password');
  const otp=byId('nv-otp'), send=byId('nv-send'), status=byId('nv-mail-status');
  // 三态：null 表示还在探测，别在探测回来之前就下结论说邮件服务不可用。
  let mailAvailable=null, mailMode=false, sending=false, generation=0, timer;
  const cooldowns=new Map();
  const addressOf=()=>email.value.trim().toLowerCase();
  const purpose=()=>recovering?'reset':'register';
  const network=typeof window.fetch==='function' && /^https?:$/.test(location.protocol);
  async function mailRequest(route,body){
    const res=await window.fetch('/api/mail/'+route,{
      method:body?'POST':'GET',cache:'no-store',redirect:'error',
      ...(body?{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})
    });
    return res.json();
  }
  function refreshSend(){
    clearTimeout(timer);
    const seconds=Math.ceil(((cooldowns.get(addressOf())||0)-Date.now())/1000);
    send.disabled=sending||pending||seconds>0;
    send.textContent=sending?'发送中…':seconds>0?seconds+' 秒后重发':'获取验证码';
    if(seconds>0&&mailMode)timer=setTimeout(refreshSend,1000);
  }
  function method(useMail){
    // 正在发验证码时切换模式，不该把这次请求作废。
    if(!sending)generation++;
    clearTip();
    mailMode=useMail;
    otp.value='';
    byId('nv-mail-area').hidden=otp.disabled=!useMail;
    byId('nv-recover-note').hidden=!recovering;
    byId('nv-recover-note').textContent='用注册邮箱收验证码设置新密码，换个浏览器也能找回。';
    status.textContent='';
    refreshSend();
  }
  email.addEventListener('input',()=>{
    generation++;otp.value='';status.textContent='';
    if(invalidField===otp)clearTip();
    refreshSend();
  });
  send.onclick=async()=>{
    if(sending||pending||!mailMode)return;
    const address=addressOf(), action=purpose(), request=generation;
    const issue=fieldIssue(email);
    if(issue){pearTip(email,issue);return;}
    clearTip();status.textContent='';sending=true;refreshSend();
    try{
      const exists=await accountExists(address);
      if(request!==generation)return;
      if(exists!==(action==='reset')){
        pearTip(email,exists?'这个邮箱已注册，请切换到登录。':'这个邮箱还没有注册过，请先注册。');return;
      }
      const data=await mailRequest('send',{email:address,purpose:action});
      if(data.ok)cooldowns.set(address,Date.now()+60000);
      if(request!==generation)return;
      if(!data.ok){pearTip(otp,data.message||'暂时无法发送，请稍后再试。');return;}
      otp.value='';
      status.textContent='小梨已发出验证码，5 分钟内有效。';
      otp.focus();
    }catch(_){if(request===generation)pearTip(otp,'无法连接邮件服务，请检查本机服务。');}
    finally{sending=false;refreshSend();}
  };
  let checking;
  function checkMail(){
    if(!network||checking)return;
    checking=mailRequest('status').then(data=>{
      mailAvailable=data.enabled===true;
      if(register&&current===4&&!pending&&mailAvailable&&!mailMode)method(true);
    }).catch(()=>{}).finally(()=>{checking=null;});
  }
  checkMail();
  function setMode(create,reset=false){
    if(pending)return;
    register=create;
    recovering=reset;
    byId('nv-form-title').textContent=reset?'重设密码':create?'创建账户':'欢迎回来';
    byId('nv-submit').textContent=reset?'重设密码':create?'注册并进入':'登录';
    byId('nv-question').textContent=reset?'想起密码了？':create?'已有账户？':'还没有账户？';
    byId('nv-mode').textContent=reset?'返回登录':create?'登录':'注册';
    byId('nv-forgot').hidden=create||reset;
    byId('nv-pass-label').textContent=reset?'新密码':'密码';
    byId('nv-return').setAttribute('aria-label',reset?'返回登录':'返回登录选项');
    // 找回密码只有邮箱验证码这一条路；注册则视邮件服务是否可用决定要不要验证码。
    method(reset||(create&&mailAvailable));
    if(create&&!mailAvailable)checkMail();
    showPassword(false);
    password.placeholder=create||reset?'至少 8 位字符':'请输入密码';
    clearTip();
    password.value='';
    password.autocomplete=create||reset?'new-password':'current-password';
    dialog.scrollTop=0;
  }
  byId('nv-forgot').onclick=()=>{
    if(mailAvailable===false){pearTip(email,'邮件服务暂不可用，暂时无法用邮箱找回密码。');return;}
    setMode(false,true);
  };

  byId('nv-email').onclick=()=>{
    let existing=false;
    try{existing=!!localStorage.getItem('nuvia.hasAccount');}catch(_){}
    setMode(!existing);scene(4);
  };
  byId('nv-mode').onclick=()=>setMode(!register&&!recovering);
  const encode=bytes=>Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
  const tip=byId('nv-pear-tip'), msg=byId('nv-error');
  let invalidField=null;
  function clearTip(){
    if(invalidField){
      invalidField.removeAttribute('aria-invalid');
      invalidField.removeAttribute('aria-describedby');
    }
    invalidField=null;
    tip.hidden=true;
    msg.textContent='';
  }
  function pearTip(field,text){
    clearTip();
    field.closest('.nv-field').after(tip);
    tip.hidden=false;
    msg.textContent=text;
    invalidField=field;
    field.setAttribute('aria-invalid','true');
    field.setAttribute('aria-describedby','nv-error');
    field.focus();
    tip.scrollIntoView?.({block:'nearest'});
  }
  function fieldIssue(field){
    if(field===otp)return /^\d{6}$/.test(otp.value)?'':'请填写邮件中的 6 位验证码。';
    if(field===email){
      if(!email.value.trim())return '先填一下邮箱地址吧。';
      if(!email.validity.valid)return '邮箱格式不对，请检查一下 @ 和域名。';
    }else{
      if(!password.value.trim())return '还差密码，填好就可以继续啦。';
      if(password.value.length<8)return '密码至少需要 8 位字符。';
    }
    return '';
  }
  form.addEventListener('input',e=>{
    if(invalidField!==e.target)return;
    const issue=fieldIssue(invalidField);
    if(!issue)clearTip();
    else if(msg.textContent!==issue)msg.textContent=issue;
  });
  let accountState=null;
  async function accountReady(){
    if(accountState===null){
      try{
        const res=await window.fetch('/api/account/status',{cache:'no-store',redirect:'error'});
        accountState=res.ok===true;
      }catch(_){accountState=false;}
    }
    return accountState;
  }
  async function accountRequest(route,body){
    const res=await window.fetch('/api/account/'+route,{method:'POST',cache:'no-store',redirect:'error',
      headers:{'Content-Type':'application/json'},body:JSON.stringify(body||{})});
    let data={};
    try{data=await res.json();}catch(_){}
    return {status:res.status,ok:res.ok===true&&data.ok===true,message:data.message||'',...data};
  }
  async function deriveHash(secret,salt){
    const utf=new TextEncoder();
    const material=await crypto.subtle.importKey('raw',utf.encode(secret),'PBKDF2',false,['deriveBits']);
    const bits=await crypto.subtle.deriveBits({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},material,256);
    return encode(bits);
  }
  async function accountExists(address){
    if(await accountReady()){
      try{
        const r=await accountRequest('salt',{email:address});
        return r.ok===true;
      }catch(_){}
    }
    try{
      const key='nuvia.account.'+encode(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(address)));
      return !!localStorage.getItem(key);
    }catch(_){return false;}
  }
  // 账户凭据由本机服务保管：这里算出的只是密码派生值，明文密码不落盘也不出浏览器。
  async function localRecord(address){
    try{
      const key='nuvia.account.'+encode(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(address)));
      return JSON.parse(localStorage.getItem(key)||'null');
    }catch(_){return null;}
  }
  async function submitRemote(address,secret,pin){
    let grant=null;
    if(mailMode){
      let data;
      try{data=await mailRequest('verify',{email:address,purpose:purpose(),code:pin});}
      catch(_){pearTip(otp,'验证服务暂不可用，请稍后再试。');return 'done';}
      if(data.ok!==true){pearTip(otp,data.message||'验证失败，请重新获取验证码。');return 'done';}
      grant=data.grant||null;
    }
    let salt;
    if(register||recovering){
      salt=crypto.getRandomValues(new Uint8Array(16));
    }else{
      // 登录：盐可能只留在旧的本机档案里，这时交给后端接手。
      let known=null;
      try{known=await accountRequest('salt',{email:address});}
      catch(_){}
      if(known&&known.ok){
        salt=new Uint8Array(known.salt);
      }else if(known&&known.status===404){
        const local=await localRecord(address);
        if(!local){pearTip(email,'这个邮箱还没有账户，请先注册。');return 'done';}
        salt=new Uint8Array(local.salt);
      }else{
        pearTip(email,'账户服务暂不可用，请稍后再试。');return 'done';
      }
    }
    const hash=await deriveHash(secret,salt);
    let result;
    if(register){
      result=await accountRequest('register',{email:address,salt:Array.from(salt),hash,grant});
      if(!result.ok){pearTip(email,result.message||'注册失败，请稍后再试。');return 'done';}
    }else if(recovering){
      result=await accountRequest('reset',{email:address,salt:Array.from(salt),hash,grant});
      if(!result.ok){pearTip(password,result.message||'重设失败，请重新获取验证码。');return 'done';}
    }else{
      result=await accountRequest('login',{email:address,hash});
      if(result.status===404){
        // 后端还不认识这个邮箱，而旧的本机档案在：把凭据交给后端接手，账户编号沿用原来的。
        const local=await localRecord(address);
        let moved=null;
        if(local&&local.hash===hash)
          moved=await accountRequest('import',{email:address,id:local.id,salt:local.salt,hash:local.hash});
        if(!moved||!moved.ok){pearTip(email,'这个邮箱还没有账户，请先注册。');return 'done';}
        result=moved;
      }else if(!result.ok){pearTip(password,result.message||'密码不正确，请再试一次。');return 'done';}
    }
    sessionStorage.setItem('nuvia.active',result.id);sessionStorage.setItem('nuvia.preview.email',address);
    localStorage.setItem('nuvia.hasAccount','1');
    localStorage.setItem(seen,'1');
    form.reset();location.reload();
    return 'done';
  }
  // 本机服务不可用时的退路：凭据只留在这台机器的浏览器里，换浏览器就看不到。
  async function submitLocal(address,secret){
    const utf=new TextEncoder();
    const key='nuvia.account.'+encode(await crypto.subtle.digest('SHA-256',utf.encode(address)));
    const snapshot=localStorage.getItem(key);
    const record=JSON.parse(snapshot||'null');
    if(register&&record){pearTip(email,'这台设备已有此账户，请切换到登录。');return 'done';}
    if(!register&&!record){pearTip(email,'这台设备没有此账户，请先注册。');return 'done';}
    const salt=record&&!recovering?new Uint8Array(record.salt):crypto.getRandomValues(new Uint8Array(16));
    const hash=await deriveHash(secret,salt);
    if(record&&!recovering&&record.hash!==hash){pearTip(password,'密码不正确，请重新输入。');return 'done';}
    const id=record?record.id:encode(crypto.getRandomValues(new Uint8Array(16)));
    if(localStorage.getItem(key)!==snapshot){pearTip(email,'账户信息已更新，请重新操作。');return 'done';}
    localStorage.setItem(key,JSON.stringify({...record,id,salt:Array.from(salt),hash}));
    localStorage.setItem('nuvia.hasAccount','1');
    localStorage.setItem(seen,'1');
    sessionStorage.setItem('nuvia.active',id);sessionStorage.setItem('nuvia.preview.email',address);
    form.reset();location.reload();
    return 'done';
  }
  form.onsubmit=async e=>{
    e.preventDefault();
    if(pending||sending)return;
    if(register&&checking){
      await checking;
      if(!register||current!==4||pending||sending)return;
    }
    for(const field of (mailMode?[email,otp,password]:[email,password])){
      const issue=fieldIssue(field);
      if(issue){pearTip(field,issue);return;}
    }
    clearTip();
    if(!window.crypto?.subtle){pearTip(password,'当前浏览器无法安全处理密码，请使用本机预览或 HTTPS。');return;}
    pending=true;byId('nv-submit').disabled=true;
    try{
      const address=email.value.trim().toLowerCase(), secret=password.value;
      const pin=otp.value;
      if(await accountReady()) await submitRemote(address,secret,pin);
      else await submitLocal(address,secret);
    }catch(_){pearTip(password,'无法访问账户服务，请检查本机服务是否在运行。');}
    finally{pending=false;byId('nv-submit').disabled=false;refreshSend();}
  };
  let first=true;
  try{first=localStorage.getItem(seen)!=='1';}catch(_){}
  const preview=new URL(location.href);
  const introPage=preview.searchParams.get('intro');
  const previewStep=(staticSite?['1','2','3']:['1','2','3','4']).indexOf(introPage);
  if(previewStep>=0){
    first=true;
    preview.searchParams.delete('intro');
    try{window.history.replaceState(window.history.state,'',preview.href);}catch(_){}
  }
  if(first)open(Math.max(0,previewStep),false);

})();
