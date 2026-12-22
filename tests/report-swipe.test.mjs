import {test} from 'node:test';
import assert from 'node:assert/strict';
import {installReportSwipe} from '../ui/reports/comparison-layout.js';

test('report swipes navigate and leave native gestures and controls alone',()=>{
 const handlers={},changes=[];
 let dialog=false;
 const root={addEventListener(name,handler,options){assert.equal(options.passive,true);handlers[name]=handler;},querySelector:()=>dialog?{}:null};
 installReportSwipe(root,n=>changes.push(n));
 const target=(inside=true,interactive=false)=>({closest:s=>s==='.report-slide'?(inside?{}:null):(interactive?{}:null)});
 const touch=(x,y,id=1)=>({clientX:x,clientY:y,identifier:id});
 const begin=(t=target(),touches=[touch(200,100)])=>handlers.touchstart({target:t,touches});
 const move=(touches)=>handlers.touchmove({touches});
 const end=(x,y,id=1,touches=[])=>handlers.touchend({touches,changedTouches:[touch(x,y,id)]});
 begin();end(100,110);assert.deepEqual(changes,[1]);
 begin();end(300,105);assert.deepEqual(changes,[1,-1]);
 begin();end(170,100); // tap / short drag
 begin();end(100,180); // diagonal
 begin();move([touch(195,150)]);end(90,155); // scrolling with later drift
 begin(target(true,true));end(100,100); // interactive content
 begin(target(false));end(100,100); // outside slide
 begin(target(),[touch(200,100),touch(220,100,2)]);end(100,100); // pinch
 begin();move([touch(200,100),touch(220,100,2)]);end(100,100);
 begin();handlers.touchcancel();end(100,100);
 begin();end(100,100,2); // wrong finger
 begin();dialog=true;end(100,100);dialog=false; // vocabulary modal
 assert.deepEqual(changes,[1,-1]);
 begin();end(100,100);assert.deepEqual(changes,[1,-1,1]);
});
