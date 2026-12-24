import { selectOptimisticRating } from '@/utils/ratingHelpers'

const initial={rating:4,ratingCount:2,userRating:3}
it('distinguishes no snapshot from authoritative null own vote',()=>{
  expect(selectOptimisticRating(undefined,5,initial)).toEqual({rating:4,ratingCount:2,userRating:5})
  expect(selectOptimisticRating({rating:4,rating_count:2,user_rating:null},null,initial)).toEqual({rating:4,ratingCount:2,userRating:null})
  expect(selectOptimisticRating({rating:4,rating_count:2,user_rating:null},5,initial)).toEqual({rating:4.3,ratingCount:3,userRating:5})
})
it('edits an existing vote without adding a voter, rejection restores confirmed snapshot',()=>{
  const confirmed={rating:4,rating_count:2,user_rating:3}
  expect(selectOptimisticRating(confirmed,5,initial)).toEqual({rating:5,ratingCount:2,userRating:5})
  expect(selectOptimisticRating(confirmed,null,initial)).toEqual(initial)
  expect(selectOptimisticRating({rating:0,rating_count:0,user_rating:null},2,initial)).toEqual({rating:2,ratingCount:1,userRating:2})
})
