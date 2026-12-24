import assert from 'node:assert/strict';
import { createCameraControls, DEFAULT_CAMERA_DISTANCE } from '../src/camera-controls.js';

let time=0;
const camera=createCameraControls(()=>time);
const mouse=(x,y=100,extra={})=>({pointerId:1,button:0,isPrimary:true,pointerType:'mouse',buttons:1,clientX:x,clientY:y,...extra});
const wheel=(deltaY,extra={})=>({deltaY,deltaMode:0,ctrlKey:false,...extra});

camera.zoom(wheel(-100),false);
assert.equal(camera.state.distance,DEFAULT_CAMERA_DISTANCE,'Home scrolling must not alter the hidden town zoom');
camera.beginPointer(mouse(100));
camera.movePointer(mouse(150));
camera.endPointer(mouse(150));
camera.step(.2);
camera.zoom(wheel(-100),true);
const before={yaw:camera.state.yaw,distance:camera.state.distance};
for(const id of ['gallery','dango','tea','wish','telescope']){
  camera.suspend(id);
  for(let i=0;i<30;i++){
    camera.zoom(wheel(-200),true);
    camera.beginPointer(mouse(100));
    camera.movePointer(mouse(900));
    camera.step(.05);
  }
  camera.resume(id);
  assert.equal(camera.state.distance,before.distance,'Overlay changed the camera distance: '+id);
  assert.equal(camera.state.yaw,before.yaw,'Overlay changed the camera angle: '+id);
  camera.zoom(wheel(-1000),true);
  assert.equal(camera.state.distance,before.distance,'Residual panel scrolling zoomed the town: '+id);
  time+=1000;
}
camera.suspend('modal');
camera.suspend('viewer');
camera.resume('viewer');
assert.ok(camera.blocked,'Closing a nested viewer must not unlock its parent panel');
camera.resume('modal');
time+=1000;

camera.beginPointer(mouse(100));
camera.cancelPointer();
const angle=camera.state.targetYaw;
assert.equal(camera.movePointer(mouse(800)),false);
assert.equal(camera.state.targetYaw,angle,'A cancelled drag continued rotating');
assert.equal(camera.endPointer(mouse(100)),false,'Orphan pointerup activated an object');
camera.beginPointer(mouse(100));
camera.movePointer(mouse(160));
camera.movePointer(mouse(100));
assert.equal(camera.endPointer(mouse(100)),false,'A drag returning to its starting point opened an activity');
camera.beginPointer(mouse(100));
camera.movePointer(mouse(101,100,{buttons:0}));
assert.equal(camera.pointerId,null,'A missed mouse release left the camera dragging');
assert.equal(camera.beginPointer(mouse(100,100,{button:2})),false);

for(let i=0;i<100;i++)camera.zoom(wheel(-1000),true);
assert.equal(camera.state.distance,11.8,'Zoom can get too close to Cyril');
for(let i=0;i<100;i++)camera.zoom(wheel(1000),true);
assert.equal(camera.state.distance,18,'Zoom-out exceeds the supported framing');
camera.state.yaw=Math.PI*8+.4;
camera.reset();
assert.equal(camera.state.distance,DEFAULT_CAMERA_DISTANCE);
assert.ok(Math.abs(camera.state.targetYaw-camera.state.yaw)<=Math.PI,'Reset spins through multiple revolutions');
assert.ok(Math.abs(Math.sin(camera.state.targetYaw))<1e-8,'Reset failed to restore the front-facing angle');
const townCamera=createCameraControls(()=>time,{defaultDistance:11.8,minDistance:10.2,maxDistance:16});
townCamera.zoom(wheel(-100),true);
townCamera.suspend('modal');
townCamera.zoom(wheel(-1000),true);
townCamera.resume('modal');
assert.equal(townCamera.state.distance,11.3,'Town camera did not preserve its own framing');
townCamera.reset();
assert.equal(townCamera.state.distance,11.8,'Town reset did not restore its original starting distance');
console.log('PASS: repeated gallery/activity/viewer round trips preserve zoom and angle; scroll momentum is ignored; drag cancellation and orphan events are safe; zoom bounds and shortest-turn reset work.');
