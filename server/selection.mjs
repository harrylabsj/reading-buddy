import { safeSlice } from './domain.mjs';

// Return bounded excerpts to the model; full originals remain in the local profile.
export function noteCatalog(notes,limit=30){return notes.slice(0,limit).map(n=>({id:n.id,bookId:n.bookId,title:safeSlice(n.title,200),chapter:safeSlice(n.chapter,120),date:n.date,type:n.type}));}
export function noteExcerpts(notes,budget=12000){
  let remaining=Math.max(0,Number.isFinite(budget)?Math.floor(budget):12000);
  const perNote=notes.length?Math.max(1,Math.floor(remaining/notes.length)):remaining;
  return notes.map((n,index)=>{
    const share=Math.max(perNote,remaining-(notes.length-1-index)*Math.min(200,perNote));
    const cap=Math.max(0,Math.min(remaining,share));
    const quote=safeSlice(n.quote,Math.min(800,cap));remaining=Math.max(0,remaining-quote.length);
    const thought=safeSlice(n.thought,Math.min(800,Math.max(0,cap-quote.length),remaining));remaining=Math.max(0,remaining-thought.length);
    return {...n,title:safeSlice(n.title,200),chapter:safeSlice(n.chapter,120),quote,thought,truncated:quote.length<n.quote.length||thought.length<n.thought.length,originalChars:n.quote.length+n.thought.length};
  });
}
