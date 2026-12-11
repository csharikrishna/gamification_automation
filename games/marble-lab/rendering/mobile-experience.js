// Legacy import compatibility; camera and HUD ownership now resides in core.
(function(root,factory){
  if(typeof module==='object' && module.exports) module.exports=factory(
    require('../../../core/visual/camera-director').CameraDirector,
    require('../../../core/visual/hud-renderer').HUDRenderer);
  else root.MarbleLabMobileExperience=factory(root.CameraDirector,root.HUDRenderer);
})(typeof globalThis!=='undefined'?globalThis:this,function(Camera,HUD){
  'use strict';
  if(!Camera || !HUD) throw new Error('Shared visual directors must precede Marble Lab presentation');
  return {viewport:Camera.marbleViewport,boundsOfBalls:Camera.boundsOfBalls,
    layout:Camera.marbleLayout,smoothFocus:Camera.smoothMarbleFocus,currentMoment:HUD.marbleMoment,
    drawHUD:HUD.drawMobileMarbleHUD,teamScore:HUD.marbleTeamScore,scoreUnit:HUD.marbleScoreUnit};
});
