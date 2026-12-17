'use strict';
const path=require('node:path');
const {createStudioServer,listenLocal}=require('../core/production/studio-http');
listenLocal(createStudioServer(path.resolve(__dirname,'..')),8080)
  .then(({port})=>console.log('Studio running at http://127.0.0.1:'+port))
  .catch(error=>{console.error(error.message);process.exitCode=1;});
