import React from 'react'
import {act,renderHook,waitFor} from '@testing-library/react-native'
import { QueryClient,QueryClientProvider } from '@tanstack/react-query'
import {useArticleRating} from '@/hooks/useArticleRating'
import {usePlaceRating} from '@/hooks/usePlaceRating'
import {getArticleRating,rateArticle} from '@/api/articleRating'
import {getPlaceRating,ratePlace} from '@/api/placeRating'
import {useAuthStore} from '@/stores/authStore'

jest.mock('@/context/AuthContext',()=>({useAuth:()=>({isAuthenticated:true})}))
jest.mock('@/hooks/useRequireAuth',()=>({useRequireAuth:()=>({requireAuth:jest.fn()})}))
jest.mock('@/api/articleRating',()=>({getArticleRating:jest.fn(),rateArticle:jest.fn()}))
jest.mock('@/api/placeRating',()=>({getPlaceRating:jest.fn(),ratePlace:jest.fn()}))
jest.mock('@/utils/toast',()=>({showToast:jest.fn()}))

const initial={initialRating:4,initialCount:2}
const cases=[
 {name:'article',get:getArticleRating,rate:rateArticle,use:()=>useArticleRating({articleId:1,...initial})},
 {name:'place',get:getPlaceRating,rate:ratePlace,use:()=>usePlaceRating({placeId:1,...initial})},
]
it.each(cases)('keeps $name aggregate unchanged until authoritative vote response',async test=>{
 const prior=useAuthStore.getState();useAuthStore.setState({authReady:true,isAuthenticated:true,userId:'900001'});
 const client=new QueryClient({defaultOptions:{queries:{retry:false,gcTime:Infinity}}});
 const wrapper=({children}:{children:React.ReactNode})=><QueryClientProvider client={client}>{children}</QueryClientProvider>;
 const get=test.get as jest.Mock,rate=test.rate as jest.Mock;
 get.mockImplementation(()=>new Promise(()=>{}));
 let confirm!:(value:{rating:number;rating_count:number;user_rating:number})=>void;
 rate.mockImplementationOnce(()=>new Promise(resolve=>{confirm=resolve;}));
 const view=await renderHook(test.use,{wrapper});
 try{
  await act(async()=>view.result.current.handleRate(5));
  await waitFor(()=>expect(view.result.current.userRating).toBe(5));
  expect(view.result.current.rating).toBe(4);expect(view.result.current.ratingCount).toBe(2);
  await waitFor(()=>expect(rate).toHaveBeenCalledTimes(1));
  await act(async()=>{confirm({rating:4.3,rating_count:3,user_rating:5});});
  await waitFor(()=>expect(view.result.current.ratingCount).toBe(3));
  expect(view.result.current.rating).toBe(4.3);
 }finally{await view.unmount();client.clear();useAuthStore.setState(prior);get.mockReset();rate.mockReset();}
});

it.each(cases)('keeps $name confirmed vote count, rolls back a rejected edit, reconciles success', async test => {
 const prior=useAuthStore.getState();useAuthStore.setState({authReady:true,isAuthenticated:true,userId:'900001'});
 const client=new QueryClient({defaultOptions:{queries:{retry:false,gcTime:Infinity}}});
 const wrapper=({children}:{children:React.ReactNode})=><QueryClientProvider client={client}>{children}</QueryClientProvider>;
 const get=test.get as jest.Mock,rate=test.rate as jest.Mock;
 const confirmed={rating:4,rating_count:2,user_rating:3};
 get.mockResolvedValue(confirmed);
 let reject!:(error:Error)=>void;
 rate.mockImplementationOnce(()=>new Promise((_resolve,rejectPromise)=>{reject=rejectPromise;}));
 const view=await renderHook(test.use,{wrapper});
 try{
  await waitFor(()=>expect(view.result.current.userRating).toBe(3));
  await act(async()=>view.result.current.handleRate(5));
  await waitFor(()=>expect(view.result.current.rating).toBe(5));
  expect(view.result.current.ratingCount).toBe(2);
  await waitFor(()=>expect(rate).toHaveBeenCalledTimes(1));
  await act(async()=>reject(new Error('synthetic rejection')));
  await waitFor(()=>expect(view.result.current.userRating).toBe(3));
  expect(view.result.current.rating).toBe(4);expect(view.result.current.ratingCount).toBe(2);
  rate.mockResolvedValueOnce({rating:4.5,rating_count:2,user_rating:4});
  await act(async()=>view.result.current.handleRate(4));
  await waitFor(()=>expect(view.result.current.rating).toBe(4.5));
  expect(view.result.current.ratingCount).toBe(2);expect(view.result.current.userRating).toBe(4);
 }finally{await view.unmount();client.clear();useAuthStore.setState(prior);get.mockReset();rate.mockReset();}
});
