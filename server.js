// Primordia's website: serves the game and passes messages between the people in a room.
// The world itself runs in the host's browser, so this needs very little computing power.
const http=require('http'),fs=require('fs'),path=require('path'),{WebSocketServer}=require('ws');
const page={'/':['index.html','text/html; charset=utf-8'],'/net.js':['net.js','text/javascript; charset=utf-8']};
const server=http.createServer((req,res)=>{
  const hit=page[req.url.split('?')[0]];
  if(!hit){res.writeHead(404);return res.end('Not found')}
  fs.readFile(path.join(__dirname,'public',hit[0]),(err,data)=>{
    if(err){res.writeHead(500);return res.end('Error')}
    res.writeHead(200,{'Content-Type':hit[1],'Cache-Control':'no-cache'});res.end(data);
  });
});
const GUESTS=3,ROOMS=50,LETTERS='ABCDEFGHJKMNPQRSTUVWXYZ',rooms=new Map();
const wss=new WebSocketServer({server,maxPayload:4*1024*1024,
  // squeeze the messages down; the lightest setting is nearly free and saves most of the data
  perMessageDeflate:{zlibDeflateOptions:{level:1},threshold:1024}});
const send=(ws,m)=>{if(ws&&ws.readyState===1&&ws.bufferedAmount<8e6)ws.send(m)};
wss.on('connection',ws=>{
  let room=null,id=0;
  ws.alive=true;ws.on('pong',()=>ws.alive=true);ws.on('error',()=>{});
  ws.on('message',data=>{
    const text=data.toString();
    if(!room){
      let m;try{m=JSON.parse(text)}catch{return}
      if(m.t==='host'){
        if(rooms.size>=ROOMS)return send(ws,'!'+JSON.stringify({t:'error',why:'The server is full. Try again later.'}));
        let code;do code=Array.from({length:4},()=>LETTERS[Math.random()*LETTERS.length|0]).join('');while(rooms.has(code));
        room={code,host:ws,guests:new Map()};rooms.set(code,room);send(ws,'!'+JSON.stringify({t:'room',code}));
      }else if(m.t==='join'){
        const r=rooms.get(String(m.code||'').toUpperCase());
        if(!r)return send(ws,'!'+JSON.stringify({t:'error',why:'No game has that code. Check it with your friend.'}));
        let n=1;while(r.guests.has(n))n++;
        if(n>GUESTS)return send(ws,'!'+JSON.stringify({t:'error',why:'That game is full.'}));
        room=r;id=n;r.guests.set(n,ws);send(ws,'!'+JSON.stringify({t:'joined'}));
      }
      return;
    }
    if(id===0){ // from the host: "guest number\nmessage"
      const i=text.indexOf('\n');if(i>0)send(room.guests.get(+text.slice(0,i)),text.slice(i+1));
    }else send(room.host,id+'\n'+text);
  });
  ws.on('close',()=>{
    if(!room)return;
    if(id===0){rooms.delete(room.code);for(const g of room.guests.values()){send(g,'!'+JSON.stringify({t:'error',why:'The host left, so the game ended.'}));g.close()}}
    else if(room.guests.get(id)===ws){room.guests.delete(id);send(room.host,'!'+JSON.stringify({t:'left',id}))}
  });
});
// hosting services drop quiet connections, and dead ones need clearing out
setInterval(()=>{for(const ws of wss.clients){if(!ws.alive){ws.terminate();continue}ws.alive=false;ws.ping()}},25000);
const port=process.env.PORT||3000;
server.listen(port,()=>console.log('Primordia is running on port '+port));
