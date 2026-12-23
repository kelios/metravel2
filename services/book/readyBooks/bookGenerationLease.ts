// A cancelled archive/PDF may still be in noninterruptible work. Keep one
// in-memory generation lease until that work actually settles, even if its
// preview unmounts and the user opens a different format immediately.
let active=false;
export async function withBookGeneration<T>(job:()=>Promise<T>):Promise<T>{
  if(active)throw new Error('BOOK_GENERATION_BUSY');
  active=true;try{return await job();}finally{active=false;}
}
