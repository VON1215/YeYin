import { playerSentenceIndex,toPlayerSentences } from '../entry/src/main/ets/service/PlayerView.ts';
const segments=[];
for(let i=0;i<2000;i++)for(let j=0;j<5;j++)segments.push({paragraph:i,start:j*4,text:'word',role:'narrator',dialogue:false});
const rows=toPlayerSentences(segments); const runs=[];
for(let i=0;i<6;i++){
 let sum=0;const t=performance.now();
 for(let j=0;j<rows.length;j++)sum+=playerSentenceIndex(rows,rows[j].paragraph,rows[j].start);
 runs.push(performance.now()-t);
 if(sum!==49995000)throw Error('incorrect source anchor');
}
const sorted=[...runs].sort((a,b)=>a-b);
console.log(JSON.stringify({runsMs:runs,medianMs:(sorted[2]+sorted[3])/2,rangeMs:[sorted[0],sorted.at(-1)]}));
