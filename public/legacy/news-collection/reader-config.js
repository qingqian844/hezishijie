/* Use only the known, bundled Ruffle runtime. The paper cannot call page JS,
   navigate to its historical websites, submit forms or load network content. */
(function(){
  'use strict';
  window.RufflePlayer={config:{
    autoplay:'on',unmuteOverlay:'hidden',publicPath:'../script/ruffle/',
    polyfills:false,splashScreen:false,contextMenu:'off',showSwfDownload:false,
    allowScriptAccess:false,allowNetworking:'none',openUrlMode:'deny',
    allowFullscreen:false,credentialAllowList:[],socketProxy:[],fontSources:[],
    maxExecutionDuration:3,scale:'showAll',forceScale:true,letterbox:'on',
    // These original papers use unembedded Songti device-font text fields.
    // Canvas accesses the reader's installed CJK fonts without a network font.
    deviceFontRenderer:'canvas',
    warnOnUnsupportedContent:true
  }};
  window.open=function(){return null};
  HTMLFormElement.prototype.submit=function(){};
  HTMLFormElement.prototype.requestSubmit=function(){};
  document.addEventListener('submit',function(event){event.preventDefault()},true);
  document.addEventListener('click',function(event){
    const anchor=event.target.closest?.('a[href]');
    if(anchor)event.preventDefault();
  },true);
})();
