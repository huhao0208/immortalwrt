import { connect } from 'ubus';
import { popen, readfile, stat } from 'fs';

// Only a fixed operation and bounded base64 JSON reach the transaction helper.
return {
 change_wifi: function() {
  http.header('Cache-Control', 'no-store, private, max-age=0');
  http.header('Pragma','no-cache');
  http.header('X-Content-Type-Options','nosniff');
  // Current installation uses a /24 management LAN. Fail closed outside that LAN.
  const addr = http.getenv('SERVER_ADDR');
  const peer = http.getenv('REMOTE_ADDR');
  if (!addr || !peer || !match(addr, /^192\.168\.[0-9]+\.[0-9]+$/) ||
      substr(addr,0,rindex(addr,'.')+1) != substr(peer,0,rindex(peer,'.')+1) ||
      ctx.authuser != 'root' || !ctx.authsession || http.getenv('REQUEST_METHOD') != 'POST' ||
      http.getenv('HTTP_ORIGIN') != 'http://' + http.getenv('SERVER_ADDR')) {
   http.status(403, 'Forbidden');
   return;
  }
  const op = http.formvalue('op');
  const body = http.formvalue('body');
  if (op=='installer') {
   let script;
   // The browser cannot select a file, arguments or the initialization mode.
   if (stat('/usr/libexec/yx-generate')) {
    const builder=popen('/usr/libexec/yx-generate --stdout 2>/dev/null','r');
    script=builder?.read('all');
    if (builder?.close()!=0) script=null;
   } else {
    script=readfile('/etc/yx-access/xiaomi-rd08.sh');
   }
   if (!script || length(script)>100000 || index(script,'#!/bin/sh')!=0) { http.status(503,'Unavailable');return; }
   http.header('Content-Disposition','attachment; filename="xiaomi-rd08.sh"');
   http.prepare_content('application/octet-stream');
   http.write(script);
   return;
  }
  const pairing=op=='prepare' || op=='confirm';
  if (pairing && (type(body)!='string' || length(body)>980 ||
    (op=='confirm' && !match(body,/^[0-9a-f-]{36}$/)) ||
    (op=='prepare' && !match(body,/^YX1\|[0-9.]+\|[0-9a-f:]+\|[A-Za-z0-9+\/=]+$/)))) {
   http.status(400,'Bad Request');return;
  }
  if ((!pairing && index(['check','apply','status','keep','revert'],op)<0) ||
      type(body)!='string' || !length(body) || length(body)>3000) {
   http.status(400,'Bad Request'); return;
  }
  // Keep the one-time confirmation in this server-side LuCI session only.
  const bus=pairing ? connect() : null;
  if (op=='confirm') {
   const proof=bus?.call('session','get',{ubus_rpc_session:ctx.authsession,keys:['yx_enroll']});
   if (!proof || proof.values?.yx_enroll!=body) {
    http.status(403,'Forbidden');return;
   }
   bus.call('session','unset',{ubus_rpc_session:ctx.authsession,keys:['yx_enroll']});
  }
  const data=b64enc(body);
  if (!match(data,/^[A-Za-z0-9+\/=]+$/)) { http.status(400,'Bad Request'); return; }
  const program=pairing?'/usr/libexec/yx-pair ':'/usr/libexec/yx-wifi-change ';
  const pipe=popen(program+op+' '+data+' 2>/dev/null','r');
  const line=pipe?.read('line');
  const rc=pipe?.close();
  let reply;
  try { if (rc==0 && line) reply=json(line); } catch(e) {}
  if (op=='prepare' && reply?.state=='checked') {
   bus.call('session','set',{ubus_rpc_session:ctx.authsession,values:{yx_enroll:reply.id}});
   const saved=bus.call('session','get',{ubus_rpc_session:ctx.authsession,keys:['yx_enroll']});
   if (saved?.values?.yx_enroll!=reply.id) { http.status(503,'Unavailable');return; }
  }
  http.prepare_content('application/json; charset=UTF-8');
  http.write_json({state:reply?.state ?? 'unconfirmed',id:reply?.id,left:reply?.left,addr:reply?.addr,fp:reply?.fp});
 }
};
