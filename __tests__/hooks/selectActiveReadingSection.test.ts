import { selectActiveReadingSection as select } from '@/utils/selectActiveReadingSection'

describe('reading line geometry',()=>{
  const boxes=[{key:'a',top:-20,bottom:120,width:80},{key:'b',top:60,bottom:160,width:80},{key:'c',top:180,bottom:300,width:80}]
  it('keeps current nested section while crossing; otherwise selects closest start',()=>{
    expect(select(boxes,100,'a')).toBe('a')
    expect(select(boxes,100,'')).toBe('b')
    expect(select(boxes,140,'a')).toBe('b')
    expect(select(boxes,180,'b')).toBe('c')
  })
  it('gap, top and footer preserve existing policy',()=>{
    expect(select(boxes,170,'a')).toBe('b')
    const shifted=boxes.map(box=>({...box,top:box.top+200,bottom:box.bottom+200}))
    expect(select(shifted,100,'')).toBe('a')
    const above=boxes.map(box=>({...box,top:box.top-400,bottom:box.bottom-400}))
    expect(select(above,100,'')).toBe('c')
  })
  it('discards zero width/height and nonfinite geometry; lazy sections re-enter once measurable',()=>{
    expect(select([{key:'hidden',top:0,bottom:500,width:0},{key:'collapsed',top:20,bottom:23},{key:'invalid',top:NaN,bottom:150}],100,'')).toBeNull()
    const hidden={key:'hidden',top:80,bottom:220,width:0}
    expect(select([...boxes,hidden],100,'')).toBe('b')
    expect(select([...boxes,{...hidden,width:50}],100,'')).toBe('hidden')
    expect(select([...boxes,{...hidden,width:50}],100,'b')).toBe('b')
  })
  it('uses relative coordinates for nested scroll and is stable on equal top',()=>{
    expect(select([{key:'x',top:20,bottom:200},{key:'y',top:20,bottom:250}],80,'')).toBe('x')
  })
})
