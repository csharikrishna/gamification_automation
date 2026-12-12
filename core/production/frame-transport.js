'use strict';

// One indexed, complete JPEG per request. Never pipe partial or concurrent
// HTTP requests directly into the image2pipe encoder. A write acknowledgement
// means the entire validated buffer has been handed to the encoder stream.
const MAX_FRAME_BYTES=16*1024*1024;
function validateJpeg(buffer){
  if(!Buffer.isBuffer(buffer)||buffer.length<128||buffer.length>MAX_FRAME_BYTES||
    buffer[0]!==0xff||buffer[1]!==0xd8||buffer[buffer.length-2]!==0xff||buffer[buffer.length-1]!==0xd9)
    throw new Error('Incomplete or invalid JPEG frame');
}
function readBounded(req,maxBytes){
  return new Promise((resolve,reject)=>{
    let length=0;const parts=[];
    const declared=req.headers?.['content-length'];
    const expected=declared===undefined?null:Number(declared);
    if(expected!==null&&(!/^\d+$/.test(String(declared))||!Number.isSafeInteger(expected)||expected<0||expected>maxBytes)){
      reject(new Error('Invalid or oversized request length'));req.destroy();return;
    }
    req.on('data',chunk=>{
      length+=chunk.length;
      if(length>maxBytes||(expected!==null&&length>expected)){reject(new Error('Frame request too large'));req.destroy();return;}
      parts.push(chunk);
    });
    req.on('error',reject);req.on('aborted',()=>reject(new Error('Frame request aborted')));
    req.on('end',()=>{
      if(expected!==null&&length!==expected)return reject(new Error('Incomplete request body'));
      // Most small frames arrive as a single Buffer. Avoid copying it again.
      resolve(parts.length===1?parts[0]:Buffer.concat(parts,length));
    });
  });
}
function createFrameTransport(stream,expectedCount,{rawFrameBytes=null}={}){
  if(rawFrameBytes!==null&&(!Number.isSafeInteger(rawFrameBytes)||rawFrameBytes<4||rawFrameBytes>MAX_FRAME_BYTES||rawFrameBytes%4!==0))throw new Error('Invalid RGBA frame size');
  if(!Number.isInteger(expectedCount)||expectedCount<1)throw new Error('Invalid expected frame count');
  let count=0,busy=false,finished=false,failed=false;
  let bytes=0,maxFrameBytes=0,readMs=0,encoderWriteMs=0;
  const reply=(res,status,message)=>{if(!res.destroyed&&!res.headersSent){res.writeHead(status,{'Content-Type':'text/plain'});res.end(message);}};
  return {
    async frame(req,res){
      if(failed||finished||busy||String(req.headers['x-frame-index'])!==String(count)||count>=expectedCount){
        failed=true;reply(res,409,'Unexpected frame index or stream state');return;
      }
      busy=true;
      try{
        const readAt=performance.now();
        const buffer=await readBounded(req,rawFrameBytes??MAX_FRAME_BYTES);
        readMs+=performance.now()-readAt;
        if(rawFrameBytes===null)validateJpeg(buffer);
        else if(buffer.length!==rawFrameBytes)throw new Error('Incomplete RGBA frame');
        if(failed)throw new Error('Transport already failed');
        const writeAt=performance.now();
        await new Promise((resolve,reject)=>stream.write(buffer,error=>error?reject(error):resolve()));
        encoderWriteMs+=performance.now()-writeAt;
        if(failed)throw new Error('Transport already failed');
        bytes+=buffer.length;maxFrameBytes=Math.max(maxFrameBytes,buffer.length);
        count++;reply(res,200,'ok');
      }catch(error){failed=true;reply(res,422,error.message);}
      finally{busy=false;}
    },
    async finish(req,res){
      try{
        await readBounded(req,1024);
        if(failed||finished||busy||count!==expectedCount)throw new Error('Incomplete frame sequence: '+count+'/'+expectedCount);
        finished=true;stream.end();reply(res,200,'ok');return true;
      }catch(error){failed=true;reply(res,409,error.message);return false;}
    },
    stats(){return {expectedCount,acceptedCount:count,finished,failed};},
    metrics(){return {bytes,maxFrameBytes,readMs,encoderWriteMs};}
  };
}
module.exports={createFrameTransport,validateJpeg,MAX_FRAME_BYTES};
