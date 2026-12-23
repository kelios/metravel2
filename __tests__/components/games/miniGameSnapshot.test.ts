import {newMiniSnapshot,parseMiniSnapshot} from '@/components/games/miniGameSnapshot'
import {miniRoundStep,newMiniRound} from '@/components/games/miniGameRound'
import type {MiniGameEdition} from '@/components/games/gameQuestionData'
const play={mode:'together' as const,players:2}
const tf:MiniGameEdition={kind:'truefalse',items:[{travelId:1,statement:'A',isTrue:true,explain:'A'}]}
const memory:MiniGameEdition={kind:'memory',pairs:[{travelId:1,image:'/a.webp',label:'A'},{travelId:2,image:'/b.webp',label:'B'}]}
const estimate:MiniGameEdition={kind:'estimate',questions:[{travelId:1,question:'A',min:0,max:10,step:1,answer:5,unit:'m'}]}
const reveal:MiniGameEdition={kind:'reveal',travelId:1,image:'/a.webp',alt:'Wall',answer:0,options:['A','B']}
it.each([tf,memory,estimate,reveal])('rejects impossible terminal %s with no engine progress',game=>{
 const snap=newMiniSnapshot(game,play,false,false,false)
 expect(parseMiniSnapshot({...snap,round:{...snap.round,done:true}},game)).toBeNull()
 expect(parseMiniSnapshot({...snap,round:{...snap.round,phase:'mark'}},game)).toBeNull()
 expect(parseMiniSnapshot(snap,game)).not.toBeNull()
})
it('accepts a coherent terminal true/false review but rejects inconsistent count/state',()=>{
 const snap=newMiniSnapshot(tf,play,false,false,false)
 const valid={...snap,round:{...snap.round,done:true,moves:1,hits:1,points:[1,0],phase:'feedback'},
   fields:{index:0,answer:true,score:1,finished:true,answers:[true]}}
 expect(parseMiniSnapshot(valid,tf)).not.toBeNull()
 expect(parseMiniSnapshot({...valid,round:{...valid.round,moves:0,hits:0,points:[0,0]}},tf)).toBeNull()
 expect(parseMiniSnapshot({...valid,fields:{...valid.fields,finished:false}},tf)).toBeNull()
})
it('reducer rejects queued same-attempt revision after first memory reveal, and old attempt after settlement',()=>{
 const team={mode:'teams' as const,players:2 as const}
 let r=newMiniRound(team)
 r=miniRoundStep(r,team,'memory',{type:'bet',team:1,stake:2})
 r=miniRoundStep(r,team,'memory',{type:'memory-opened'})
 expect(miniRoundStep(r,team,'memory',{type:'revise',team:1,stake:1,attempt:0})).toBe(r)
 r=miniRoundStep(r,team,'memory',{type:'answer',correct:true})
 expect(r.bets[1].points).toBe(2)
 expect(r.memoryOpened).toBe(false)
 expect(miniRoundStep(r,team,'memory',{type:'revise',team:1,stake:1,attempt:0})).toBe(r)
})
