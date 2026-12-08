import React, {useState} from 'react';
import {fireEvent,render,screen,within} from '@testing-library/react';
import {handleWebRadioGroupKeyDown} from '@/components/ui/SelectionGroup';

function Choices({name}:{name:string}){
  const [selected,setSelected]=useState(1);
  return <div role="radiogroup" aria-label={name} onKeyDown={handleWebRadioGroupKeyDown}>
    {[1,2,3].map(number=><button
      key={number}
      type="button"
      role="radio"
      aria-checked={number===selected}
      tabIndex={number===selected?0:-1}
      onClick={()=>setSelected(number)}
    >{number}</button>)}
  </div>;
}

it('cycles, jumps and selects by keyboard only in the focused group; leaves Tab and other keys alone',()=>{
  render(<><Choices name="Columns"/><Choices name="Photos per page"/></>);
  const columns=within(screen.getByRole('radiogroup',{name:'Columns'}));
  const photos=within(screen.getByRole('radiogroup',{name:'Photos per page'}));
  const one=columns.getByRole('radio',{name:'1'});
  const two=columns.getByRole('radio',{name:'2'});
  const three=columns.getByRole('radio',{name:'3'});
  one.focus();
  expect(fireEvent.keyDown(one,{key:'ArrowLeft'})).toBe(false);
  expect(document.activeElement).toBe(three);
  expect(three.getAttribute('aria-checked')).toBe('true');
  fireEvent.keyDown(three,{key:'Home'});
  expect(document.activeElement).toBe(one);
  fireEvent.keyDown(one,{key:'ArrowDown'});
  expect(document.activeElement).toBe(two);
  expect(two.tabIndex).toBe(0);
  expect(one.tabIndex).toBe(-1);
  fireEvent.keyDown(two,{key:'End'});
  expect(document.activeElement).toBe(three);
  two.focus();
  fireEvent.keyDown(two,{key:' '});
  expect(two.getAttribute('aria-checked')).toBe('true');
  expect(fireEvent.keyDown(two,{key:'Tab'})).toBe(true);
  expect(fireEvent.keyDown(two,{key:'ArrowRight',altKey:true})).toBe(true);
  expect(document.activeElement).toBe(two);
  expect(photos.getByRole('radio',{checked:true}).textContent).toBe('1');
});
