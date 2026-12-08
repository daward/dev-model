import {config,simulate} from '../dist/experiments/split-engine.js';
const presets={Waterfall:{thetaI:1,thetaF:.1},Agile:{thetaI:.25,thetaF:1},CA:{thetaI:.25,thetaF:1,fD:.25,fR:.05,kD:100,kR:2}};
for(const size of [200,400,1000])for(const CG of [.8,.9])for(const [name,settings] of Object.entries(presets))for(const splitPools of [false,true]){
 const results=[],failures={};for(let seed=83000;seed<83024;seed++){try{results.push(simulate(config({T0:size,CG,...settings}),seed,{splitPools}));}catch(e){failures[e.message]=(failures[e.message]||0)+1;}}
 const avg=k=>results.length?+(results.reduce((a,r)=>a+r[k],0)/results.length).toFixed(2):null;
 console.log('SPLIT_STUDY '+JSON.stringify({size,CG,name,splitPools,n:results.length,failures,effort:avg('effort'),detectI:avg('detect_I'),detectF:avg('detect_F'),build:avg('build'),resolution:avg('resolution'),rework:avg('rework'),qa:avg('qa_repair')}));
}
