import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const root=new URL('../',import.meta.url),read=p=>JSON.parse(readFileSync(new URL(p,root),'utf8'));
const old=read('godot/data/books/catalog.json').filter(b=>b.kind!=='textbook');
const freq=new Map();
for(const book of old)for(const w of read(`godot/data/books/${book.id}.json`)){const id=w.word.toLowerCase();freq.set(id,Math.min(freq.get(id)??Infinity,w.frequency));}
const source=read('curriculum-staging/source/provenance.json');
const review=[],books=[],outputs=new Map(),overrides=read('curriculum-staging/meaning-overrides.json');
const sourceBooks=source.books;
if(!Array.isArray(sourceBooks)||!sourceBooks.length||new Set(sourceBooks).size!==sourceBooks.length)throw Error('教材文件清单为空、无效或重复');
for(const file of sourceBooks){
 if(typeof file!=='string'||!/^pep-primary-g\d+-s[12](?:-[a-z0-9-]+)?\.json$/.test(file))throw Error('教材文件名无效');
 const id=file.slice(0,-5),bytes=readFileSync(new URL(`curriculum-staging/source/${file}`,root));
 if(createHash('sha256').update(bytes).digest('hex')!==source.files[file])throw Error('源文件校验失败');
 const raw=JSON.parse(bytes),rows=[],grouping=raw.grouping??'training';
 const grade=raw.grade??Number(/-g(\d+)-/.exec(id)[1]),term=raw.term??Number(/-s([12])/.exec(id)[1]);
 if(!Number.isInteger(grade)||grade<1||grade>6||![1,2].includes(term)||id.split('-').slice(2,4).join('-')!==`g${grade}-s${term}`)throw Error(`教材年级学期无效：${id}`);
 if(raw.id&&raw.id!==id)throw Error(`教材来源 id 不匹配：${id}`);
 if(!['unit','training'].includes(grouping))throw Error(`未知教材分组类型：${id}`);
 if(raw.resourceVersion&&!/^[a-zA-Z0-9._-]+$/.test(raw.resourceVersion))throw Error(`资源版本格式无效：${id}`);
 const entryPrefix=raw.resourceVersion?`${id}@${raw.resourceVersion}`:id;
 const sourceChecked=raw.meaningStatus==='textbook-checked';
 const unitIds=new Set();
 raw.units.forEach((unit,i)=>{
  if(!/^[a-z0-9-]+$/.test(unit.id)||unitIds.has(unit.id)||!unit.title?.trim()||!unit.words?.length)throw Error(`教材单元无效或重复：${id}/${unit.id}`);
  unitIds.add(unit.id);
  unit.words.forEach((w,j)=>{
   if(!w.en?.trim()||!w.zh?.trim())throw Error(`缺词或释义 ${id}/${i}/${j}`);
   const word=w.en.trim(),originalMeaning=w.zh.trim(),checked=w.meaningStatus==='textbook-checked'||sourceChecked;
   const selected=checked?null:overrides[word.toLowerCase()];
   if(selected&&!originalMeaning.includes(selected))throw Error('释义修订不在原文中 '+word);
   const meaning=checked?originalMeaning:selected??originalMeaning.split(/[；;]/)[0].split(/[，,]/).slice(0,2).join('，');
   const trainable=typeof w.trainable==='boolean'?w.trainable:originalMeaning!=='无'&&(checked||word!=='Ms');
   const item={id:word.toLowerCase(),word,pack:id,meaning,originalMeaning,phonetic:w.phonetic??'',example:'',translation:'',frequency:freq.get(word.toLowerCase())??99999,grade,term,unit:unit.id,unitNo:i+1,seq:j+1,entryId:`${entryPrefix}/${unit.id}/${j+1}`,isPhrase:!/^[a-z]+$/i.test(word),...(w.sourcePage?{sourcePage:w.sourcePage}:{}),...(typeof w.core==='boolean'?{core:w.core}:{}),...(typeof w.starred==='boolean'?{starred:w.starred}:{}),meaningStatus:checked?'textbook-checked':selected?'source-sense-selected':'source-unverified',trainable};
   rows.push(item);
   if(!checked||!trainable)review.push({entryId:item.entryId,word,originalMeaning,meaning,trainable,status:item.meaningStatus});
  });
 });
 outputs.set(file,rows);
 const verified=sourceChecked&&grouping==='unit';
 books.push({id,name:raw.name??`${'一二三四五六'[grade-1]}年级${term===1?'上':'下'}册`,kind:'textbook',stage:'primary',grade,term,edition:raw.edition??'PEP · 源版本待核对',grouping,resourceVersion:raw.resourceVersion??null,meaningStatus:sourceChecked?'textbook-checked':'source-unverified',notice:raw.notice??(verified?'按课本单元及词汇表核对；保留教材释义。':grouping==='unit'?'按教材单元整理；版本及释义待核对。':'训练分组，教材版本及单元待核对；释义保留源词典内容。'),count:rows.length,uniqueCount:new Set(rows.filter(w=>w.trainable).map(w=>w.id)).size,units:raw.units.map((u,i)=>({id:u.id,title:grouping==='unit'?u.title:`行动 ${i+1}`,no:i+1,count:u.words.length}))});
}
for(const [file,rows] of outputs)writeFileSync(new URL(`godot/data/books/${file}`,root),JSON.stringify(rows));
writeFileSync(new URL('godot/data/books/catalog.json',root),JSON.stringify([...old,...books]));
writeFileSync(new URL('curriculum-staging/review-meaning.json',root),JSON.stringify(review,null,2));
writeFileSync(new URL('curriculum-staging/report.json',root),JSON.stringify({revision:source.revision,volumes:books.length,entries:books.reduce((n,b)=>n+b.count,0),groups:books.reduce((n,b)=>n+b.units.length,0),books:books.map(({id,edition,resourceVersion,grouping,count,uniqueCount,notice})=>({id,edition,resourceVersion,grouping,count,uniqueCount,notice})),notice:'教材核对状态按册记录；未核对内容保留在 review-meaning.json。'},null,2));
console.log(books.map(b=>`${b.name}: ${b.count} 条 / ${b.uniqueCount} 不重复词`).join('\n'));
