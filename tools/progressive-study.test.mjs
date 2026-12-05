import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Session} from '../godot/bridge/session.mjs';
import {LEARNING_REWARDS} from '../godot/bridge/recruitment.mjs';
const book='tb:pep-primary-g5-s1-new#u1';
const begin=(phone=false,id=book)=>{
 const s=new Session(null,{drawOnly:true});s.phoneLayout=phone;
 s.command('book_plan_save',{id,batch:5,goal:5,difficulty:'all'});
 s.command('curriculum_practice',{id});return s;
};
const cooldown=s=>{for(let n=0;s.cooldown>0&&n<20;n++)s.command('tick',{delta:500});};
const recognize=s=>{
 let last;for(let n=0;s.choiceMode&&n<50;n++){
  const q=s.choice();last=q;s.command('choose',{option:q.correctId,token:q.token});cooldown(s);
 }
 assert.equal(s.effectiveAnswerMode,'spelling');assert.equal(s.state.outcome,null);return last;
};
const finish=s=>{
 for(let n=0;!s.state.outcome&&n<100;n++){
  if(s.cooldown>0){cooldown(s);continue;}
  if(s.choiceMode){const q=s.choice();s.command('choose',{option:q.correctId,token:q.token});}
  else s.command('submit',{text:s.word.word});
 }
 assert.equal(s.state.outcome,'victory');
};

test('textbook cannot finish with choices only; stage two hides English and requires actual typing',()=>{
 const s=begin(),last=recognize(s),state=s.snapshot();
 assert.equal(state.learningMission.progressive,true);assert.equal(state.learningMission.stageIndex,2);
 assert.equal(state.learningMission.recognized,5);assert.equal(state.learningMission.recalled,0);
 assert.equal(state.answerMode,'spelling');assert.equal(state.stage.answerMode,'spelling');assert.equal(state.choice,null);
 assert.equal(state.prompt,s.word.meaning);assert.notEqual(state.prompt,s.word.word);
 assert.throws(()=>s.command('choose',{option:last.correctId,token:last.token}),/题目已更新/);
 const before=s.index;s.command('submit',{text:' '});assert.equal(s.index,before);
 const due=s.study.data.cards[s.word.id].due,word=s.word;
 s.command('submit',{text:word.word});assert.equal(s.lastAnswer.independent,true);
 assert.equal(s.study.data.cards[word.id].due,due,'immediate recall must not repeatedly push out the FSRS due date');
 assert.equal(s.study.data.curriculum[word.entryId].lastSpellingCorrect,true);assert.ok(s.study.data.evidence[word.id].practiceIndependent>0);assert.notEqual(s.study.wordStatus(word,s.profile).status,'待独立回忆');
 cooldown(s);finish(s);
 assert.equal(s.mission.summary(s.index).recalled,5);assert.equal(s.mission.summary(s.index).needsReview,0);
 assert.equal(s.learningRewards.xp,LEARNING_REWARDS.new.xp*5,'choice and typing upgrade to one capped reward');
});

test('wrong spelling and prompted correction do not count as independent recall; spaced retry does',()=>{
 const s=begin();recognize(s);const word=s.word;
 s.command('submit',{text:'not-the-answer'});assert.equal(s.lastAnswer.correct,false);assert.equal(s.mission.summary(s.index).recalled,0);
 assert.equal(s.study.data.curriculum[word.entryId].lastSpellingCorrect,false);
 s.command('hint');s.command('submit',{text:word.word});assert.equal(s.lastAnswer.independent,false);
 assert.equal(s.study.data.curriculum[word.entryId].independent??0,0);
 assert.ok(s.mission.items.filter(i=>i.word.id===word.id&&i.mode==='retest').length===1);
 assert.ok(s.mission.items.length>10);cooldown(s);finish(s);
 assert.equal(s.mission.summary(s.index).recalled,5);assert.equal(s.study.data.curriculum[word.entryId].lastSpellingCorrect,true);
});

test('wrong recognition retries stay in stage one before any spelling item',()=>{
 const s=begin(),q=s.choice();const wrong=q.options.find(o=>!o.correct);
 s.command('choose',{option:wrong.id,token:q.token});cooldown(s);
 const boundary=s.mission.items.findIndex(i=>i.mode==='recall');
 assert.ok(boundary>5);assert.ok(s.mission.items.slice(0,boundary).every(i=>i.mode.startsWith('choice')));
 recognize(s);finish(s);assert.equal(s.mission.summary(s.index).recalled,5);
});

test('phone layout changes never turn progressive spelling back into choices',()=>{
 const s=begin(true);recognize(s);
 for(let n=0;n<3;n++){s.command('state');assert.equal(s.choiceMode,false);assert.equal(s.snapshot().answerMode,'spelling');}
 s.phoneLayout=false;s.command('state');s.phoneLayout=true;s.command('state');
 assert.equal(s.effectiveAnswerMode,'spelling');finish(s);assert.equal(s.mission.summary(s.index).recalled,5);
});

test('phrases and contractions can be typed; apostrophe and whitespace normalization preserves hyphens',()=>{
 const s=begin(true,'tb:pep-primary-g5-s1#u4');
 const chosen=s.pool.find(w=>w.word.includes(' '));assert.ok(chosen);
 recognize(s);let tested=false;
 while(!s.state.outcome){
  const word=s.word;
  s.command('submit',{text:word.word.replace(/ /g,'  ').replace(/'/g,'’')});
  assert.equal(s.lastAnswer.correct,true);if(word.id===chosen.id)tested=true;cooldown(s);
 }
 assert.ok(tested);assert.equal(s.mission.summary(s.index).recalled,5);
});

test('legacy exam choice-only and spelling-only behavior stays available',()=>{
 for(const mode of ['choose_meaning','spelling']){
  const s=new Session(null,{drawOnly:true});
  s.command('book_plan_save',{id:'cet4',batch:5,goal:5,difficulty:'all'});
  s.command('study_settings',{answerMode:mode,source:'all',recall:mode==='spelling'});
  s.command('study_start');assert.equal(s.mission.progressive,false);
  assert.equal(s.choiceMode,mode!=='spelling');assert.equal(s.mission.items.length,5);
  finish(s);
 }
});

test('actual contraction typing accepts typographic apostrophes while omitting a hyphen is an error',()=>{
 const s=begin(false,'tb:pep-primary-g5-s1');
 // A small remaining daily batch can contain the two contraction entries.
 const raw=JSON.parse(readFileSync(new URL('../godot/data/books/pep-primary-g5-s1.json',import.meta.url)));
 const words=[raw.find(w=>w.id==="we'll"),raw.find(w=>w.id==="aren't")];
 s.startStudy(false,{pool:words,settings:{source:'all',difficulty:'all',recall:true},sourceLabel:'缩写'});
 recognize(s);
 for(const word of words){s.command('submit',{text:word.word.replace(/'/g,'’')});assert.equal(s.lastAnswer.independent,true);cooldown(s);}
 assert.equal(s.state.outcome,'victory');
 const h=begin(),hyphen=JSON.parse(readFileSync(new URL('../godot/data/books/pep-primary-g5-s1-new.json',import.meta.url))).find(w=>w.id==='hard-working');
 h.startStudy(false,{pool:[hyphen],settings:{source:'all',difficulty:'all',recall:true},sourceLabel:'连字符'});recognize(h);
 h.command('submit',{text:'hardworking'});assert.equal(h.lastAnswer.correct,false);finish(h);
});

test('phone ultimate is separate from typed retrieval and never completes a word',()=>{
 const s=begin(true);recognize(s);const index=s.index,steps=s.lesson.completed;
 s.command('chant');assert.equal(s.state.ultimateUses,1);assert.equal(s.chanting,false);
 assert.equal(s.index,index);assert.equal(s.lesson.completed,steps);assert.equal(s.effectiveAnswerMode,'spelling');
});

test('classic textbook accepts ASCII ellipses and spells out annotated ordinals',()=>{
 for(const [unit,word,input] of [['u1','have … class','have ... class'],['u4','first (1st)','first']]){
  const s=begin(true,`tb:pep-primary-g5-s2#${unit}`);recognize(s);
  while(s.word.word!==word&&!s.state.outcome){
   s.command('submit',{text:s.word.word});cooldown(s);
  }
  assert.equal(s.word.word,word);
  s.command('submit',{text:input});assert.equal(s.lastAnswer.independent,true);
 }
});
