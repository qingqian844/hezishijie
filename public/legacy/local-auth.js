(function(){
  'use strict';
  var accountInput=document.getElementById('accountTxt'),passwordInput=document.getElementById('passwordTxt'),rememberInput=document.getElementById('rememberMe'),busy=false;
  var loginGate=BoxCaptcha.createGate(),status=document.getElementById('login-status');
  function loginStatus(text){status.textContent=text||'';}
  loginGate.warm().catch(function(){loginStatus('行为验证暂不可用，点击登录可重试');});
  passwordInput.value='';
  try{var saved=localStorage.getItem('box-world-remember-account');if(/^\d{1,9}$/.test(saved||''))accountInput.value=saved;}catch(_){}
  function remember(){try{if(rememberInput.checked)localStorage.setItem('box-world-remember-account',accountInput.value);else localStorage.removeItem('box-world-remember-account');}catch(_){}}
  function proceed(){remember();var next=function(){if(!window.BoxMobile?.navigate('index.html?select=1'))window.top.location.href='index.html?select=1';};if(window.BoxLoading)BoxLoading.run({container:document.getElementById('loginContainer'),assets:BoxLoading.assetGroups.server,onComplete:next});else next();}
  function bind(id,fn){var el=document.getElementById(id);el.addEventListener('click',fn);el.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();fn(e);}});}
  async function register(){
    if(busy)return;var form=document.createElement('div');form.className='register-fields';
    [['name','盒子昵称','text','2—12个字'],['password','设置密码','password','8—72位密码'],['confirmPassword','确认密码','password','再输入一次密码']].forEach(function(row){var label=document.createElement('label');label.textContent=row[1];var input=document.createElement('input');input.name=row[0];input.type=row[2];input.placeholder=row[3];input.autocomplete=row[0]==='name'?'nickname':'new-password';input.maxLength=row[0]==='name'?12:72;label.appendChild(input);form.appendChild(label);});
    var error=document.createElement('p');error.className='register-error';error.setAttribute('role','alert');form.appendChild(error);
    var gate=BoxCaptcha.createGate(),active=true;
    gate.warm().catch(function(){if(active)error.textContent='行为验证暂不可用，点击注册可重试';});
    swal({title:'注册盒子账号',text:'填写昵称并设置密码，完成行为验证后注册。',content:form,buttons:{cancel:'取消',confirm:{text:'注册',closeModal:false}},closeOnClickOutside:false,closeOnEsc:false}).then(function(answer){if(answer===null){active=false;gate.destroy();}});
    var confirm=document.querySelector('.swal-button--confirm');
    var cancel=document.querySelector('.swal-button--cancel');
    confirm.onclick=async function(){
      if(busy)return;var name=form.querySelector('[name=name]').value.trim(),password=form.querySelector('[name=password]').value,repeat=form.querySelector('[name=confirmPassword]').value;
      if(name.length<2||name.length>12||password.length<8||password.length>72||password!==repeat){error.textContent=password!==repeat?'两次密码不一致':'昵称需要2—12个字，密码需要8—72位';swal.stopLoading();return;}
      busy=true;error.textContent='请完成行为验证…';
      try{var captcha=await gate.run();if(!active)return;if(cancel)cancel.disabled=true;error.textContent='正在注册…';var result=await BoxAPI.request('/api/register',{method:'POST',body:{name:name,password:password,confirmPassword:repeat,captcha:captcha}});active=false;gate.destroy();accountInput.value=result.profile.account;try{sessionStorage.setItem('box-music-entry','intro:'+result.profile.account);}catch{}passwordInput.value='';remember();await swal({title:'注册成功',text:'你的盒号是 '+result.profile.account+'。请记住盒号和刚设置的密码。',buttons:'进入选服'});proceed();}
      catch(e){if(active){error.textContent=e.message;swal.stopLoading();gate.reset();}}finally{if(cancel)cancel.disabled=false;busy=false;}
    };
    form.addEventListener('keydown',function(e){if(e.key==='Enter'){e.preventDefault();confirm.click();}});
  }
  async function needAccount(text){var answer=await swal({title:'需要账号和密码',text:text,buttons:{cancel:'返回',register:{text:'注册账号',value:'register'}}});if(answer==='register')register();}
  document.getElementById('loginContainer').addEventListener('submit',async function(e){
    e.preventDefault();if(busy)return;var account=accountInput.value.trim(),password=passwordInput.value;
    if(!account||!password){needAccount('还没有账号和密码？请先注册账号并设置密码，再登录游戏。');return;}
    if(!/^\d{1,9}$/.test(account)){swal('提示','请输入正确的盒号');return;}busy=true;loginStatus('请完成行为验证…');
    try{var captcha=await loginGate.run();loginStatus('正在登录…');await BoxAPI.request('/api/login',{method:'POST',body:{account:account,password:password,captcha:captcha}});proceed();}catch(error){busy=false;loginStatus(error.code==='CAPTCHA_CANCELLED'?'已取消验证，可重新登录':error.message);loginGate.reset();if(error.code!=='CAPTCHA_CANCELLED')swal('登录失败',error.message);}
  });
  bind('regsiterBtn',register);
  document.getElementById('findPassword').addEventListener('click',function(e){e.preventDefault();swal('找回密码','请联系服务器管理员核实身份并重置密码。');});
  bind('starBtn',function(){swal('收藏盒子','按 Ctrl+D，把盒子世界加入浏览器收藏夹。');});
  // Login illustration is decorative: input is available while its images arrive.
  // The authenticated station/game preload in proceed() remains a navigation gate.
})();
