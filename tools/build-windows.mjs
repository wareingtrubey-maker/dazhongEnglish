import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {copyFileSync,cpSync,mkdirSync,mkdtempSync,readFileSync,renameSync,rmSync,writeFileSync} from 'node:fs';
import {basename,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const project=join(root,'godot');
const nodeRelease='node-v22.23.5-win-x64';
const nodeChecksum='4a191082e9706866830379d577d2cc8a50c776fcd9436a8d061b063ed0d9a0e3';
const nodeZip=process.argv[2];
const godot=process.env.GODOT_BIN||'godot';
const dist=resolve(process.argv[3]||join(root,'dist'));
const bundleName='DazhongEnglish-Windows-x64';

if(!nodeZip)throw new Error(`请提供 Node.js 官方归档 ${nodeRelease}.zip 的路径。`);
if(createHash('sha256').update(readFileSync(nodeZip)).digest('hex')!==nodeChecksum)
  throw new Error(`Node.js 归档校验失败，请使用官方 ${nodeRelease}.zip。`);
if(!execFileSync(godot,['--version'],{encoding:'utf8'}).trim().startsWith('4.5.1.stable.'))
  throw new Error('请使用 Godot 4.5.1 稳定版及同版本导出模板。');

mkdirSync(dist,{recursive:true});
const work=mkdtempSync(join(dist,'.windows-build-'));
const bundle=join(work,bundleName);
const runtime=join(bundle,'runtime');
const legal=join(bundle,'licenses');
const archive=bundleName+'.zip';
try{
  mkdirSync(runtime,{recursive:true});
  cpSync(join(root,'docs','licenses'),legal,{recursive:true});
  for(const name of ['COPYRIGHT.md','OPEN_SOURCE.md','ASSET_SOURCES.md'])
    copyFileSync(join(project,name),join(legal,name));
  for(const name of ['bridge','data','legacy','vendor'])
    cpSync(join(project,name),join(runtime,name),{recursive:true,filter:source=>basename(source)!=='.gdignore'});
  execFileSync('unzip',['-jq',resolve(nodeZip),`${nodeRelease}/node.exe`,`${nodeRelease}/LICENSE`,'-d',runtime],{stdio:'inherit'});
  renameSync(join(runtime,'LICENSE'),join(legal,'Node.js-LICENSE.txt'));

  execFileSync(godot,['--headless','--path',project,'--editor','--import','--quit'],{stdio:'inherit'});
  execFileSync(godot,['--headless','--path',project,'--export-release','Windows x64',join(bundle,'DazhongEnglish.exe')],{stdio:'inherit'});
  writeFileSync(join(bundle,'README.txt'),'\uFEFF大中三角洲行动\r\n\r\n适用 Windows 10 / 11（64 位）。\r\n完整解压后双击 DazhongEnglish.exe，首次启动点击「进入游戏」。\r\n客户端已附带本地玩法服务和词库，可离线练习。请将 runtime 文件夹与程序放在一起。\r\n学习进度保存在 %APPDATA%\\Godot\\app_userdata\\LiuXiaoyanAction-GitHub。\r\n版权、素材来源及第三方许可证请见 licenses 文件夹。\r\n');
  execFileSync('zip',['-qrX',archive,bundleName],{cwd:work,stdio:'inherit'});
  execFileSync('unzip',['-tq',archive],{cwd:work,stdio:'inherit'});
  renameSync(join(work,archive),join(dist,archive));
  console.log(join(dist,archive));
}finally{
  rmSync(work,{recursive:true,force:true});
}
