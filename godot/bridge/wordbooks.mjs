import {readFileSync} from 'node:fs';
import {WORDS,ARCHIVED_WORD_IDS} from '../legacy/packages/client/src/academy/words.ts';
import {activeCustomWords,CUSTOM_BOOK_ID,getCustomBook,hasCustomBook} from './custom-book.mjs';

const read=name=>JSON.parse(readFileSync(new URL('../data/books/'+name,import.meta.url),'utf8'));
for(const id of read('archived-words.json'))ARCHIVED_WORD_IDS.add(id);
export const ALL_BOOKS=read('catalog.json');
export const BOOKS=ALL_BOOKS.filter(b=>b.kind!=='textbook');
export const TEXTBOOKS=ALL_BOOKS.filter(b=>b.kind==='textbook');
const pools=new Map(ALL_BOOKS.map(book=>[book.id,read(book.id+'.json')]));
// The original engine intentionally reads its extensible StudyWord array at runtime.
// Extend its contents without changing any source file, function or record schema.
const known=new Set(WORDS.map(word=>word.id));
for(const pool of pools.values())for(const word of pool){
  if(word.trainable===false||known.has(word.id))continue;
  const {id,meaning,example,translation,pack}=word;
  WORDS.push({id,word:word.word,meaning,example,translation,pack});known.add(id);
}
const basicWords=new Set(BOOKS.map(b=>pools.get(b.id)).flatMap(rows=>rows.filter(w=>w.frequency>0&&w.frequency<=2000).map(w=>w.word.toLowerCase())));
let builtInMeanings;
export function lookupBuiltInMeaning(term) {
  if (!builtInMeanings) {
    builtInMeanings = new Map();
    for (const word of WORDS) {
      const key=word.word.toLowerCase();
      if (word.meaning && !builtInMeanings.has(key)) builtInMeanings.set(key,word.meaning);
    }
  }
  return builtInMeanings.get(term);
}
export const WORD_DIFFICULTIES=Object.freeze({all:'全部词汇',basic:'只练基础',skip_basic:'跳过基础'});
export const matchesDifficulty=(word,difficulty)=>{
  if(difficulty==='all')return true;
  const basic=basicWords.has(word.word.toLowerCase());
  return difficulty==='basic'?basic:!basic;
};
export function parseBookId(id){
  if(typeof id!=='string'||!id.startsWith('tb:'))return null;
  const m=/^tb:([a-z0-9-]+)(?:#([a-z0-9-]+))?$/.exec(id);
  if(!m)throw Error('教材选择格式无效。');
  const volume=TEXTBOOKS.find(b=>b.id===m[1]);
  if(!volume||m[2]&&!volume.units.some(u=>u.id===m[2]))throw Error('教材或行动分组不存在，请重新选择。');
  return {volume,unitId:m[2]??null};
}
export function textbookRows(spec){
  const rows=pools.get(spec.volume.id).filter(w=>w.trainable!==false&&(!spec.unitId||w.unit===spec.unitId)),seen=new Set();
  return rows.filter(w=>!seen.has(w.id)&&seen.add(w.id));
}
export const compareWords=(a,b)=>a.unitNo!==undefined&&b.unitNo!==undefined
  ?a.unitNo-b.unitNo||a.seq-b.seq||a.word.localeCompare(b.word)
  :a.frequency-b.frequency||a.word.localeCompare(b.word);
export function curriculumCatalog(study){
  const progress=study?.data.curriculum??{};
  const summary=rows=>({practiced:rows.filter(w=>progress[w.entryId]?.attempts>0).length,spelled:rows.filter(w=>(progress[w.entryId]?.independent??0)>0).length,needsReview:rows.filter(w=>progress[w.entryId]&&!(progress[w.entryId].lastSpellingCorrect??progress[w.entryId].lastCorrect)).length});
  return TEXTBOOKS.map(v=>({...v,...summary(textbookRows({volume:v})),notice:v.notice??'行动为训练分组，非已核验教材单元',units:v.units.map(u=>{const rows=textbookRows({volume:v,unitId:u.id});return {...u,uniqueCount:rows.length,...summary(rows)};})}));
}
export function requireBook(id,profile){
  const spec=parseBookId(id);
  if(spec){const unit=spec.volume.units.find(u=>u.id===spec.unitId);return {id,name:spec.volume.name+(unit?' · '+unit.title:''),count:textbookRows(spec).length,kind:'textbook'};}

  if(id===CUSTOM_BOOK_ID){
    const book=getCustomBook(profile);
    if(book)return {id,name:book.name,count:book.words.length};
  }
  const book=BOOKS.find(x=>x.id===id);
  if(!book)throw Error('请选择可用的词书，或先保存自定义词书。');
  return book;
}
export function allBookWords(id,profile){
  requireBook(id,profile);
  const spec=parseBookId(id);
  return spec?textbookRows(spec):id===CUSTOM_BOOK_ID?activeCustomWords(profile):pools.get(id);
}
export function wordsAtDifficulty(id,profile,difficulty='all'){
  const rows=allBookWords(id,profile);
  return id.startsWith('tb:')||difficulty==='all'?rows:rows.filter(w=>matchesDifficulty(w,difficulty));
}
export function bookPool(id,profile,count=60,difficulty='all'){
  return [...wordsAtDifficulty(id,profile,difficulty)].sort((a,b)=>(profile.words[a.id]?.due??0)-(profile.words[b.id]?.due??0)||compareWords(a,b)).slice(0,count);
}
export function bookCatalog(profile,study=null){
  const books=hasCustomBook(profile)?[...BOOKS,requireBook(CUSTOM_BOOK_ID,profile)]:BOOKS;
  return books.map(book=>{
    const rows=allBookWords(book.id,profile),cards=study?.data.cards??{},now=study?.now()??new Date();
    const seen=w=>!!cards[w.id]||!!profile.words[w.id];
    return {...book,basicCount:rows.filter(w=>matchesDifficulty(w,'basic')).length,seen:rows.filter(seen).length,
      mastered:rows.filter(w=>(cards[w.id]?.stability??0)>=21||(profile.words[w.id]?.streak??0)>=3).length,
      due:rows.filter(w=>seen(w)&&new Date(cards[w.id]?.due??profile.words[w.id]?.due??0)<=now).length,
      preview:bookPool(book.id,profile,6).map(w=>({word:w.word,meaning:w.meaning,phonetic:w.phonetic}))};
  });
}
