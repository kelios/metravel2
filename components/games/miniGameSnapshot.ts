import type { GameSnapshotFields } from '@/components/gameKit/GameProvider'
import { gameEstimateClamp, gameMemoryLayout, REVEAL_ORDER, REVEAL_TILES } from '@/components/gameKit/rules'
import { asGameRecord } from '@/utils/games/gameProgressMerge'
import type { MiniGameEdition } from './gameQuestionData'
import { GAME_PLAY_MODES, GAME_PLAYERS_MAX, GAME_PLAYERS_MIN } from './gamePlayMode'
import { miniMemoryOrder,newMiniMemorySeed,type MiniMemorySeed } from './miniMemoryShuffle'
import { newMiniRound, type MiniPlay } from './miniGameRound'

export type MiniDifficulty = 'normal' | 'easy'
export function miniDifficultyGame(game:MiniGameEdition,difficulty:MiniDifficulty):MiniGameEdition {
  if(game.kind!=='reveal'||difficulty!=='easy'||game.options.length<=2)return game
  const keep=[game.answer,(game.answer+1)%game.options.length].sort((a,b)=>a-b)
  return {...game,options:keep.map(i=>game.options[i]),answer:keep.indexOf(game.answer)}
}

export type MiniSnapshot = {
  schema: 1
  runId:string
  kind: MiniGameEdition['kind']
  difficulty: MiniDifficulty
  memorySeed: MiniMemorySeed|null
  play: MiniPlay
  timed: boolean
  notice: boolean
  replayed: boolean
  round: ReturnType<typeof newMiniRound>
  fields: GameSnapshotFields
  deadline: number | null
  pausedMs: number | null
}

const int = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max
const bool = (v: unknown): v is boolean => typeof v === 'boolean'
const ints = (v: unknown, min: number, max: number, length: number, unique = false): v is number[] =>
  Array.isArray(v) && v.length <= length && v.every(n => int(n,min,max)) && (!unique || new Set(v).size === v.length)

let runSerial=0
const newRunId=()=>globalThis.crypto?.randomUUID?.()??[Date.now().toString(36),(++runSerial).toString(36),Math.random().toString(36).slice(2)].join('-')

export function newMiniSnapshot(game: MiniGameEdition, play: MiniPlay, timed: boolean, notice: boolean, replayed: boolean, difficulty:MiniDifficulty='normal',previousSeed:MiniMemorySeed|null=null): MiniSnapshot {
  const memorySeed=game.kind==='memory'&&replayed?newMiniMemorySeed(game.pairs.length*2,previousSeed?miniMemoryOrder(game.pairs.length*2,previousSeed)[0]:gameMemoryLayout(game.pairs)[0]):null
  return { schema: 1, runId:newRunId(),kind: game.kind, difficulty, memorySeed, play, timed, notice, replayed, fields:game.kind==='reveal'&&difficulty==='easy'?{opened:REVEAL_ORDER.slice(0,3)}:{}, round: newMiniRound(play), deadline: timed && !notice ? Date.now() + 300_000 : null, pausedMs:null }
}

/** Local storage is untrusted. Invalid, incompatible or internally contradictory states start afresh. */
export function parseMiniSnapshot(value: unknown, game: MiniGameEdition): MiniSnapshot | null {
  const s = asGameRecord(value), p = asGameRecord(s?.play), r = asGameRecord(s?.round), f = asGameRecord(s?.fields)
  const difficulty=s?.difficulty??'normal'
  if(difficulty!=='normal'&&(difficulty!=='easy'||game.kind!=='reveal'))return null
  game=miniDifficultyGame(game,difficulty)
  if (s?.schema !== 1 || typeof s.runId!=='string'||!(/^[a-z0-9-]{1,100}$/.test(s.runId)) || s.kind !== game.kind || !p || !r || !f ||
      !int(p.players, GAME_PLAYERS_MIN, GAME_PLAYERS_MAX) ||
      !(p.mode === 'teams' || p.mode === 'kids' ? p.players === 2 && (p.mode !== 'kids' || game.kind === 'memory') : GAME_PLAY_MODES.some(mode => mode === p.mode)) ||
      !bool(s.timed) || (p.mode === 'kids' && s.timed) || !bool(s.notice) || !bool(s.replayed) ||
      !(s.deadline === null || int(s.deadline,0,Number.MAX_SAFE_INTEGER)) ||
      !(s.pausedMs === undefined || s.pausedMs === null || int(s.pausedMs,0,300000)) ||
      (s.pausedMs != null && s.deadline !== null) ||
      !int(r.moves,0,100000) || !int(r.hits,0,r.moves) ||
      !ints(r.points,-300000,300000,p.players) || r.points.length !== p.players ||
      !ints(r.marked,0,p.players-1,p.players,true) ||
      !['playing','mark','feedback'].includes(String(r.phase)) || !bool(r.ready) || !bool(r.done)) return null
  const host=game.kind!=='memory'&&(p.mode==='teams'||p.mode==='aloud')
  const marking=r.phase==='mark'
  if((marking&&!host)||(!marking&&r.marked.length!==0)||(!r.ready&&(p.mode!=='pass'||r.phase!=='playing'||r.done))||
    (r.done&&!r.ready))return null
  const bets = asGameRecord(r.bets)
  for (const id of ['1','2']) {
    const b = asGameRecord(bets?.[id])
    if (!b || !int(b.points,-300000,300000) || !int(b.attempt,0,r.moves) || !(b.stake === null || int(b.stake,1,3))) return null
    if(p.mode==='teams'){
      const expected=host?r.moves:id==='1'?Math.ceil(r.moves/2):Math.floor(r.moves/2)
      if(b.attempt!==expected||Math.abs(b.points)>3*expected||r.points[Number(id)-1]!==b.points)return null
    }else if(b.points!==0||b.attempt!==0||b.stake!==null)return null
  }
  const rawSeed=asGameRecord(s.memorySeed)
  let memorySeed:MiniMemorySeed|null=null
  if(s.memorySeed!=null){
    if(game.kind!=='memory'||!rawSeed||!int(rawSeed.head,0,game.pairs.length*2-1)||!int(rawSeed.entropy,0,0xffffffff))return null
    memorySeed={head:rawSeed.head,entropy:rawSeed.entropy}
  }
  const completedMoves=r.moves
  if(p.mode!=='teams'&&r.points.some(n=>n<0||n>completedMoves))return null
  const fields: GameSnapshotFields = {}
  let memoryOpened=false
  if (game.kind === 'truefalse') {
    const index = f.index ?? 0, answer = f.answer ?? null, score = f.score ?? 0, finished = f.finished ?? false
    if (!int(index,0,game.items.length-1) || !(answer === null || bool(answer)) || !int(score,0,index + Number(answer !== null)) || !bool(finished) ||
        (finished && (index !== game.items.length-1 || answer === null || !r.done))) return null
    const answered=answer!==null
    if(r.moves!==index+Number(answered&&!marking)||r.done!==finished||
      (answered?r.phase!=='mark'&&r.phase!=='feedback':r.phase!=='playing')||
      (finished&&(marking||r.moves!==game.items.length))||(!host&&score!==r.hits))return null
    const answers=f.answers??[]
    if(!Array.isArray(answers)||answers.length>index+Number(answer!==null)||answers.some(v=>v!==null&&!bool(v)))return null
    Object.assign(fields,{index,answer,score,finished,answers})
  } else if (game.kind === 'estimate') {
    const index = f.index ?? 0, answered = f.answered ?? false, stars = f.stars ?? []
    if (!int(index,0,game.questions.length-1) || !bool(answered) || !ints(stars,1,3,game.questions.length) || stars.length !== index + Number(answered)) return null
    if(r.moves!==index+Number(answered&&!marking)||r.done!==(answered&&index===game.questions.length-1)||
      (answered?r.phase!=='mark'&&r.phase!=='feedback':r.phase!=='playing')||
      (!host&&r.hits!==stars.filter(star=>star===3).length))return null
    const question = game.questions[index]
    const guess = f.value ?? gameEstimateClamp(question,(question.min+question.max)/2)
    if (!int(guess,question.min,question.max)||(guess-question.min)%question.step!==0) return null
    const answers=f.answers??[]
    const questions=game.questions
    if(!Array.isArray(answers)||answers.length>index+Number(answered)||answers.some((v,i)=>v!==null&&
      (!int(v,questions[i].min,questions[i].max) ||
       (v-questions[i].min)%questions[i].step!==0)))return null
    Object.assign(fields,{index,answered,stars,value:guess,answers})
  } else if (game.kind === 'memory') {
    const found = f.found ?? [], open = f.open ?? [], moves = f.moves ?? 0
    if (!ints(found,0,game.pairs.length-1,game.pairs.length,true) || !ints(open,0,game.pairs.length*2-1,2,true) ||
        open.some(card=>found.includes(Math.floor(card/2))) || !int(moves,found.length,100000) ||
        moves !== r.moves || found.length !== r.hits || (open.length === 2 && Math.floor(open[0]/2) === Math.floor(open[1]/2))) return null
    memoryOpened=open.length===1
    if(r.done!==(found.length===game.pairs.length)||(r.done&&open.length!==0)||
      (r.phase==='feedback')!==(open.length===2)||
      (r.memoryOpened!==undefined&&r.memoryOpened!==memoryOpened))return null
    Object.assign(fields,{found,open,moves})
  } else {
    const opened = f.opened ?? [REVEAL_ORDER[0]], wrong = f.wrong ?? [], solvedWith = f.solvedWith ?? null, choicesShown = f.choicesShown ?? false
    if (!ints(opened,0,REVEAL_TILES-1,REVEAL_TILES,true) || !opened.includes(REVEAL_ORDER[0]) ||
        !ints(wrong,0,game.options.length-1,game.options.length,true) || wrong.includes(game.answer) ||
        !(solvedWith === null || int(solvedWith,1,opened.length)) || !bool(choicesShown)) return null
    const solved=solvedWith!==null
    if(r.done!==solved||r.moves!==wrong.length+Number(solved&&!marking)||
      r.phase==='feedback'||(marking&&!solved)||(!host&&r.hits!==Number(solved)))return null
    Object.assign(fields,{opened,wrong,solvedWith,choicesShown})
  }
  return { schema:1,runId:s.runId,kind:game.kind,difficulty,memorySeed,play:{mode:p.mode,players:p.players} as MiniPlay,timed:s.timed,notice:s.notice,replayed:s.replayed,
    deadline:s.deadline,pausedMs:(s.pausedMs ?? null) as number|null,fields,round:{moves:r.moves,hits:r.hits,points:r.points,bets:r.bets,phase:r.phase,marked:r.marked,ready:r.ready,done:r.done,memoryOpened} as MiniSnapshot['round'] }
}
