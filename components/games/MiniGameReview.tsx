import { View, StyleSheet } from 'react-native'
import { Body, Heading } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { formatInteger,formatNumber } from '@/i18n/format'
import { useTranslation } from '@/i18n/LocaleProvider'
import type { GameSnapshotFields } from '@/components/gameKit/GameProvider'
import type { MiniGameEdition } from './gameQuestionData'

/** Only mounted at the explicit final of the completed run. No future answers. */
export default function MiniGameReview({game,fields,host}:{game:MiniGameEdition;fields:GameSnapshotFields;host:boolean}){
  const {t}=useTranslation()
  const answers=Array.isArray(fields.answers)?fields.answers:[]
  const truth=(v:boolean)=>t(v?'gameKitStatic:game.truefalse.true':'gameKitStatic:game.truefalse.false')
  const absent=t(host?'gamesStatic:miniReviewHost':'gamesStatic:miniReviewMissing')
  const fmt=(n:number,unit:string)=>`${formatNumber(n,{useGrouping:false})} ${unit}`
  if(game.kind==='memory')return null // the board itself lists completed pairs, not questions.
  return <View style={styles.group} testID="mini-answer-review">
    <Heading level={2}>{t('gamesStatic:miniReviewTitle')}</Heading>
    {game.kind==='truefalse'&&game.items.map((item,index)=>{
      const answer=answers[index]
      return <View key={index} style={styles.row} testID={`mini-review-row-${index}`}>
        <Body variant="strong">{formatInteger(index+1)}. {item.statement}</Body>
        <Body>{typeof answer==='boolean'
          ?t('gamesStatic:miniReviewYour',{answer:truth(answer)})
          :absent}</Body>
        <Body>{t('gamesStatic:miniReviewCorrect',{answer:truth(item.isTrue)})}</Body>
        {typeof answer==='boolean'&&<Body variant="small">{t(answer===item.isTrue?'gamesStatic:miniReviewRight':'gamesStatic:miniReviewWrong')}</Body>}
        <Body muted variant="small">{item.explain}</Body>
      </View>
    })}
    {game.kind==='estimate'&&game.questions.map((question,index)=>{
      const answer=answers[index],earned=Array.isArray(fields.stars)?fields.stars[index]:undefined
      return <View key={index} style={styles.row} testID={`mini-review-row-${index}`}>
        <Body variant="strong">{formatInteger(index+1)}. {question.question}</Body>
        <Body>{typeof answer==='number'?t('gamesStatic:miniReviewYour',{answer:fmt(answer,question.unit)}):absent}</Body>
        <Body>{t('gamesStatic:miniReviewCorrect',{answer:fmt(question.answer,question.unit)})}</Body>
        {!host&&typeof earned==='number'&&<Body>{t('gamesStatic:miniStars',{value1:formatInteger(earned),value2:formatInteger(3)})}</Body>}
        {!!question.fact&&<Body muted variant="small">{question.fact}</Body>}
      </View>
    })}
    {game.kind==='reveal'&&<View style={styles.row} testID="mini-review-row-0">
      <Body>{t('gamesStatic:miniReviewCorrect',{answer:game.options[game.answer]})}</Body>
      {!host&&Array.isArray(fields.wrong)&&fields.wrong.length>0&&<Body>{t('gamesStatic:miniReviewWrongGuesses',{answers:fields.wrong.map(i=>game.options[i]).join(', ')})}</Body>}
      {!!game.fact&&<Body muted variant="small">{game.fact}</Body>}
    </View>}
  </View>
}
const styles=StyleSheet.create({group:{gap:DESIGN_TOKENS.spacing.sm},row:{gap:DESIGN_TOKENS.spacing.xs,paddingVertical:DESIGN_TOKENS.spacing.xs}})
