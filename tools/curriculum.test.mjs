import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Session} from '../godot/bridge/session.mjs';
import {BOOKS,TEXTBOOKS,allBookWords,bookCatalog,requireBook,compareWords} from '../godot/bridge/wordbooks.mjs';
import {createChoice} from '../godot/bridge/choice-questions.mjs';

test('verified vocabulary covers both semesters of all six grades and original exams keep counts and order',()=>{
 assert.deepEqual(BOOKS.map(b=>[b.id,b.count]),[['zk',1597],['gk',3674],['cet4',3836],['cet6',5390],['ky',4793]]);
 const verified=TEXTBOOKS.filter(b=>b.meaningStatus==='textbook-checked'&&b.grouping==='unit');
 const coverage=Array.from({length:12},(_,i)=>[Math.floor(i/2)+1,i%2+1]);
 for(const [grade,term] of coverage){
  const books=verified.filter(b=>b.grade===grade&&b.term===term);assert.ok(books.length,`grade ${grade}, term ${term}`);
  if(grade<=2){
   assert.ok(books.some(b=>b.id.endsWith('-starting-g1')));
   assert.ok(books.some(b=>b.id.endsWith('-prep-new')));
  }else{
   assert.ok(books.some(b=>b.edition.endsWith('经典版')));
   if(grade!==6||term!==2)assert.ok(books.some(b=>b.id.endsWith('-new')));
  }
 }
 assert.deepEqual(TEXTBOOKS.filter(b=>!verified.includes(b)).map(b=>b.id),['pep-primary-g6-s1']);
 const provenance=JSON.parse(readFileSync(new URL('../curriculum-staging/source/provenance.json',import.meta.url)));
 const s=new Session(null,{drawOnly:true});assert.equal(bookCatalog(s.profile,s.study).length,5);
 for(const v of TEXTBOOKS){
  const raw=JSON.parse(readFileSync(new URL(`../godot/data/books/${v.id}.json`,import.meta.url)));
  assert.ok(provenance.resources[`${v.id}.json`]);
  assert.equal(raw.length,v.count);assert.equal(v.units.reduce((n,u)=>n+u.count,0),v.count);
  assert.equal(new Set(raw.map(w=>w.entryId)).size,raw.length);
  assert.equal(allBookWords('tb:'+v.id).length,v.uniqueCount);
  for(const u of v.units){const id='tb:'+v.id+'#'+u.id,rows=allBookWords(id);assert.ok(rows.length);
   assert.deepEqual(rows,rows.slice().sort(compareWords));
   for(const w of rows){assert.notEqual(w.meaning,'无');assert.ok(w.originalMeaning.includes(w.meaning)||w.meaning.includes('，'));
    for(const mode of ['choose_meaning','choose_word']){
     const q=createChoice(w,id,mode,'t');assert.equal(q.options.length,4);assert.equal(q.options.filter(o=>o.correct).length,1);
    }
   }
  }
 }
 for(const id of ['tb:zk','tb:pep-primary-g5-s1#u99','tb:pep-primary-g5-s1#u1#u2','tb:'])assert.throws(()=>requireBook(id));
});

test('each textbook unit and training group plays through battle and keeps per-entry evidence',()=>{
 for(const volume of TEXTBOOKS)for(const group of volume.units){
  const s=new Session(null,{drawOnly:true});s.command('curriculum_practice',{id:`tb:${volume.id}#${group.id}`});
  assert.equal(s.stage.answerMode,'choose_meaning');assert.ok(s.stage.curriculumScene);
  const initial=s.pool.map(w=>w.id);let steps=0;
  while(!s.state.outcome&&steps++<160){
   if(s.cooldown>0){s.command('tick',{delta:350});continue;}
   if(s.choiceMode){const q=s.choice();s.command('choose',{option:q.correctId,token:q.token});}
   else s.command('submit',{text:s.word.word});
  }
  assert.equal(s.state.outcome,'victory',`${volume.id}/${group.id}`);
  assert.equal(s.mission.summary(s.index).recognized,s.pool.length);assert.ok(s.learningRewards.xp>0);assert.ok(Object.keys(s.study.data.curriculum).length);
  const recalled=Object.values(s.study.data.evidence).reduce((n,e)=>n+e.independent,0);assert.equal(recalled,0);assert.equal(s.mission.summary(s.index).recalled,s.pool.length);assert.equal(s.study.dayStatus().practiceRecallCount,s.pool.length);
  s.command('curriculum_practice',{id:`tb:${volume.id}#${group.id}`});
  if(group.count>initial.length)assert.notDeepEqual(s.pool.map(w=>w.id),initial,'repeat practice rotates under-practiced words');
 }
});

test('settings and curriculum evidence survive restart; invalid selection is rejected',()=>{
 const dir=mkdtempSync(join(tmpdir(),'zhuang-study-')),path=join(dir,'learning.json');
 try{
  const s=new Session(path,{drawOnly:true});
  s.command('book_plan_save',{id:'cet4',batch:5,goal:30,difficulty:'basic'});
  s.command('curriculum_practice',{id:'tb:pep-primary-g5-s1#u1'});
  assert.equal(s.study.data.settings.batch,5);assert.equal(s.study.data.settings.goal,30);assert.equal(s.study.data.settings.difficulty,'all');
  const q=s.choice();s.command('choose',{option:q.correctId,token:q.token});
  const next=new Session(path,{drawOnly:true});assert.equal(next.bookSettings.selected,'tb:pep-primary-g5-s1#u1');assert.ok(Object.keys(next.study.data.curriculum).length);
  const old=s.study.data.settings;assert.throws(()=>s.command('book_plan_save',{id:'tb:pep-primary-g5-s1#u99',batch:10,goal:20}));assert.equal(s.study.data.settings,old);
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test('grade-five resource matches the confirmed old PEP textbook, with real units and textbook senses',()=>{
 const book=TEXTBOOKS.find(b=>b.id==='pep-primary-g5-s1');
 assert.equal(book.grouping,'unit');assert.equal(book.count,131);assert.equal(book.uniqueCount,130);
 assert.deepEqual(book.units.map(u=>u.title),["Unit 1 What's he like?",'Unit 2 My week','Unit 3 What would you like?','Unit 4 What can you do?','Unit 5 There is a big bed','Unit 6 In a nature park']);
 assert.deepEqual(book.units.map(u=>u.count),[19,28,16,28,25,15]);
 const words=allBookWords('tb:'+book.id),word=id=>words.find(w=>w.id===id);
 assert.match(word('ms').meaning,/女士/);assert.equal(word('sing english songs').meaning,'唱英文歌曲');assert.equal(word('play the pipa').meaning,'弹琵琶');
 assert.equal(word('hot').meaning,'辣的；辛辣的');assert.equal(word('plant').meaning,'植物');
 assert.ok(words.every(w=>w.meaningStatus==='textbook-checked'&&w.entryId.includes('@whats-he-like-glossary-v1/')));
 assert.equal(allBookWords('tb:'+book.id+'#u2')[0].word,'Monday');
 const six=TEXTBOOKS.find(b=>b.id==='pep-primary-g6-s1');assert.equal(six.grouping,'training');assert.equal(six.uniqueCount,146);
});

test('classic sixth grade uses the textbook units while legacy six-upper saves still load',()=>{
 const classic=TEXTBOOKS.find(b=>b.id==='pep-primary-g6-s1-classic');
 const lower=TEXTBOOKS.find(b=>b.id==='pep-primary-g6-s2');
 assert.equal(classic.units[0].title,'Unit 1 How can I get there?');
 assert.deepEqual(lower.units.map(u=>u.count),[21,24,24,22]);
 const dir=mkdtempSync(join(tmpdir(),'zhuang-six-')),path=join(dir,'learning.json');
 try{
  const legacy='tb:pep-primary-g6-s1#u2';
  const s=new Session(path,{drawOnly:true});s.command('book_plan_save',{id:legacy,batch:5,goal:5,difficulty:'all'});
  assert.equal(new Session(path,{drawOnly:true}).bookSettings.selected,legacy);
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test('regrouping does not reuse old group evidence; shared word memory remains available',()=>{
 const s=new Session(null,{drawOnly:true}),id='tb:pep-primary-g5-s1#u1';
 s.study.data.curriculum={'pep-primary-g5-s1/u1/1':{attempts:3,lastCorrect:true}};
 s.profile.words.old={attempts:3,correct:3,streak:3,due:0};
 const state=s.snapshot(),g5=state.curriculum.find(b=>b.id==='pep-primary-g5-s1');
 assert.equal(g5.practiced,0);assert.ok(s.study.selection(id,s.profile,{source:'new',difficulty:'all'}).pool.every(w=>w.id!=='old'));
 s.command('curriculum_practice',{id});
 const q=s.choice();s.command('choose',{option:q.correctId,token:q.token});
 assert.ok(s.study.data.curriculum['pep-primary-g5-s1@whats-he-like-glossary-v1/u1/1']);
});

test('new edition matches the photographed Unit 1 and publisher glossary without mixing classic units',()=>{
 const book=TEXTBOOKS.find(b=>b.id==='pep-primary-g5-s1-new');
 assert.equal(book.grouping,'unit');assert.equal(book.count,119);assert.equal(book.uniqueCount,119);
 assert.deepEqual(book.units.map(u=>u.title),['Unit 1 Different friends','Unit 2 My feelings','Unit 3 Work and play','Unit 4 Healthy habits','Unit 5 Food we eat','Unit 6 Nature and us']);
 assert.deepEqual(book.units.map(u=>u.count),[18,17,20,21,20,23]);
 const first=allBookWords('tb:'+book.id+'#u1');
 assert.deepEqual(first.map(w=>w.word),['team','player','him','lovely','clever','young','hard-working','science','robot','jump','rope','piano','chess','front','easy','star','wonderful','Australia']);
 assert.ok(first.every(w=>typeof w.core==='boolean'&&typeof w.starred==='boolean'));
 assert.equal(first[0].meaning,'（游戏或运动的）队；（一起工作的）组，班');
 assert.ok(!allBookWords('tb:'+book.id+'#u2').some(w=>w.word==='Monday'));
 assert.ok(allBookWords('tb:'+book.id+'#u3').some(w=>w.word==='Monday'));
 assert.equal(allBookWords('tb:pep-primary-g5-s1#u1')[0].word,'old');
 assert.ok(first.every(w=>w.entryId.startsWith('pep-primary-g5-s1-new@')));
});
