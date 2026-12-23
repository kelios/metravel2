import { publicPhotoArticlePath, publicGalleryPhotoLink, resolveGalleryPhotoFragment, fullscreenArticlePhotoFrames } from '@/components/travel/details/travelPhotoLink'

const article={slug:'rodniki-belarusi',publication_status:'published',publish:true,moderation:true}
const path='/travels/rodniki-belarusi'
const gallery=[{id:0,url:'/gallery/legacy.webp'},{id:41,photoId:41,url:'/gallery/photo.webp'},
  {id:836,photoId:836,url:'/gallery/photo2.webp',print_url:'https://private.example/signature'}]
it('shares only published actual backend identity, never an index or original URL',()=>{
  expect(publicPhotoArticlePath(article)).toBe(path)
  expect(publicGalleryPhotoLink(path,gallery,0)).toBeNull()
  expect(publicGalleryPhotoLink(path,gallery,2)).toBe('https://metravel.by/travels/rodniki-belarusi#photo-836')
  expect(publicGalleryPhotoLink(path,[...gallery,gallery[2]],2)).toBeNull()
  expect(publicGalleryPhotoLink(path,[{photoId:NaN,url:'/x'}],0)).toBeNull()
  for(const candidate of [
    {...article,publish:false},{...article,moderation:0},{...article,publication_status:'draft'},
    {...article,slug:'998'},{...article,slug:'https://other.example/x'},{...article,slug:'rodniki?private=1'},
  ])expect(publicPhotoArticlePath(candidate)).toBeNull()
  expect(publicGalleryPhotoLink('/travels/998',gallery,2)).toBeNull()
})
it('uses current ordered gallery IDs, respects unrelated fragments and returns to main gallery if unavailable',()=>{
  expect(resolveGalleryPhotoFragment(path,path,'#photo-836',gallery)).toBe(2)
  expect(resolveGalleryPhotoFragment(path,path,'#photo-836',[gallery[2],gallery[1]])).toBe(0)
  expect(resolveGalleryPhotoFragment(path,path,'#photo-9999',gallery)).toBe(0)
  expect(resolveGalleryPhotoFragment(path,path,'#photo-0',gallery)).toBe(0)
  expect(resolveGalleryPhotoFragment(path,path,'#photo-9007199254740993',gallery)).toBe(0)
  expect(resolveGalleryPhotoFragment(path,path,'#photo-836',[...gallery,gallery[2]])).toBe(0)
  expect(resolveGalleryPhotoFragment(path,path,'#святые-криницы',gallery)).toBeNull()
  expect(resolveGalleryPhotoFragment(path,'/travels/998','#photo-41',gallery)).toBeNull()
})

it('qualifies fullscreen links before filtering missing URL rows, keeping the visible index mapping',()=>{
  const duplicate=[{photoId:41,url:''},{photoId:41,url:'/gallery/real.webp'},{photoId:77,url:'/gallery/other.webp'}]
  expect(publicGalleryPhotoLink(path,duplicate,1)).toBeNull()
  expect(resolveGalleryPhotoFragment(path,path,'#photo-41',duplicate)).toBe(1)
  expect(fullscreenArticlePhotoFrames(path,duplicate).map(row=>[row.sourceIndex,row.image.id,row.link])).toEqual([
    [1,41,null],[2,77,'https://metravel.by/travels/rodniki-belarusi#photo-77'],
  ])
})
