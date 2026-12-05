import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,existsSync,unlinkSync,copyFileSync,readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {join} from 'node:path';
const root=fileURLToPath(new URL('../',import.meta.url));
const godot=process.env.GODOT_BIN??'/Applications/Godot.app/Contents/MacOS/Godot';
const run=(exe,args)=>execFileSync(exe,args,{cwd:root,stdio:'inherit'});
run(process.execPath,['tools/build-curriculum.mjs']);
run('npm',['run','build','--prefix','web']);
run(godot,['--headless','--path','godot','--editor','--import','--quit']);
const pack=join(root,'docs/index.pck');
run(godot,['--headless','--path','godot','--export-pack','Web',pack]);
const raw=readFileSync(pack),compressed=gzipSync(raw,{level:9}),hash=createHash('sha256').update(compressed).digest('hex').slice(0,16);
const filename=`data.${hash}.data`;
let html=readFileSync(join(root,'web/preview.html'),'utf8');
const previous=JSON.parse(/window.WordAssetManifest=(\{.*?\});/.exec(html)[1]);
const current=JSON.parse(/window.WordAssetManifest=(\{.*?\});/.exec(readFileSync(join(root,'docs/index.html'),'utf8'))[1]);
const manifest={...previous,'index.data':{file:filename,bytes:compressed.length,rawBytes:raw.length,mime:'application/octet-stream'}};
html=html.replace(/window.WordAssetManifest=\{.*?\};/,()=>`window.WordAssetManifest=${JSON.stringify(manifest)};`).replace(/"index.pck":\d+/,`"index.pck":${raw.length}`);
const versioned=name=>`${name}?v=${createHash('sha256').update(readFileSync(join(root,'docs',name))).digest('hex').slice(0,16)}`;
html=html.replace(/const learningFile='[^']+',engineFile='[^']+';/,()=>`const learningFile='${versioned('learning.js')}',engineFile='${versioned('index.js')}';`);
writeFileSync(join(root,'docs',filename),compressed);writeFileSync(join(root,'docs/index.html'),html);
copyFileSync(join(root,'godot/assets/branding/zhuangzhuang-wordmark.png'),join(root,'docs/wordmark.png'));
unlinkSync(pack);
for(const old of new Set([previous['index.data'].file,current['index.data'].file]))if(old!==filename&&existsSync(join(root,'docs',old)))unlinkSync(join(root,'docs',old));
for(const file of readdirSync(join(root,'docs')))if(/^data\.[a-f0-9]+\.data$/.test(file)&&file!==filename)unlinkSync(join(root,'docs',file));
const textbooks=JSON.parse(readFileSync(join(root,'godot/data/books/catalog.json'),'utf8'))
  .filter(book=>book.stage==='primary'&&book.kind==='textbook');
const verified=textbooks.filter(book=>book.grouping==='unit'&&book.meaningStatus==='textbook-checked');
writeFileSync(join(root,'docs/release.json'),JSON.stringify({
  name:'大中三角洲行动',build:'primary-curriculum-preview',
  volumes:textbooks.map(book=>book.name),
  textbookVolumes:verified.length,
  textbookEntries:verified.reduce((total,book)=>total+book.count,0),
  note:'小学一至六年级上下册，可按教材版本选整册或单元练习。',pack:filename
},null,2));
console.log(`Preview ready: ${raw.length} pack bytes, ${compressed.length} compressed bytes.`);
