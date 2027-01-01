import { popen } from 'fs';

// LuCI checks the session and POST token before dispatch. No shell arguments from request data.
return {
 view_wifi: function() {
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
  const net = http.formvalue('network');
  let cmd;
  switch (net) {
   case 'wifi24': cmd='/usr/libexec/yx-wifi-view wifi24'; break;
   case 'wifi5': cmd='/usr/libexec/yx-wifi-view wifi5'; break;
   default: http.status(400, 'Bad Request'); return;
  }
  const pipe = popen(cmd, 'r');
  const value = pipe?.read('line');
  const rc = pipe?.close();
  if (rc != 0 || length(value) < 9 || length(value) > 65 || substr(value,-1) != '\n') {
   http.status(503, 'Unavailable'); return;
  }
  http.prepare_content('application/json; charset=UTF-8');
  http.write_json({value:substr(value,0,length(value)-1)});
 }
};
