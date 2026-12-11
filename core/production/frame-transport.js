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
    req.on('data',chunk=>{
      length+=chunk.length;
      if(length>maxBytes){reject(new Error('Frame request too large'));req.destroy();return;}
      parts.push(chunk);
    });
    req.on('error',reject);req.on('aborted',()=>reject(new Error('Frame request aborted')));
    req.on('end',()=>resolve(Buffer.concat(parts)));
  });
}
function createFrameTransport(stream,expectedCount){
  if(!Number.isInteger(expectedCount)||expectedCount<1)throw new Error('Invalid expected frame count');
  let count=0,busy=false,finished=false,failed=false;
  const reply=(res,status,message)=>{if(!res.destroyed&&!res.headersSent){res.writeHead(status,{'Content-Type':'text/plain'});res.end(message);}};
  return {
    async frame(req,res){
      if(failed||finished||busy||String(req.headers['x-frame-index'])!==String(count)||count>=expectedCount){
        failed=true;reply(res,409,'Unexpected frame index or stream state');return;
      }
      busy=true;
      try{
        const buffer=await readBounded(req,MAX_FRAME_BYTES);
        validateJpeg(buffer);
        if(failed)throw new Error('Transport already failed');
        await new Promise((resolve,reject)=>stream.write(buffer,error=>error?reject(error):resolve()));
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
    stats(){return {expectedCount,acceptedCount:count,finished,failed};}
  };
}
module.exports={createFrameTransport,validateJpeg,MAX_FRAME_BYTES};
