import {cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync} from 'node:fs';
import {join, relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

const root=fileURLToPath(new URL('..',import.meta.url)).replace(/\/$/,'');
const source=join(root,'experts','reading-buddy-expert');
const out=join(root,'dist','expert','reading-buddy-expert');

if(!existsSync(source))throw Error('找不到读书搭子专家源码。');
rmSync(out,{recursive:true,force:true});
mkdirSync(out,{recursive:true});
// Only ship known resources: local WorkBuddy experts may be uploaded for cloud tasks.
// Internal submission checklists (SUBMISSION.md) stay in source only.
for(const file of ['.codebuddy-plugin/plugin.json','avatars/reading-buddy.png','agents/reading-buddy-expert.md','README.md'])
  cpSync(join(source,file),join(out,file));
const skill=spawnSync(process.execPath,[join(root,'scripts/build-skill.mjs'),'--workbuddy-expert'],{cwd:root,stdio:'inherit'});
if(skill.status!==0)throw skill.error||Error('无法构建专家的本地 Skill。');

const required=[
  '.codebuddy-plugin/plugin.json',
  'agents/reading-buddy-expert.md',
  'avatars/reading-buddy.png',
  'skills/reading-buddy-local/SKILL.md',
  'skills/reading-buddy-local/scripts/yearbook/expert.py',
  'skills/reading-buddy-local/scripts/weread.mjs',
  'skills/reading-buddy-local/scripts/reading-buddy.mjs'
];
for(const file of required){
  const path=join(out,file);
  if(!existsSync(path))throw Error(`专家包缺少 ${file}`);
  if(lstatSync(path).isSymbolicLink())throw Error(`专家包不允许符号链接：${file}`);
}

const manifest=JSON.parse(readFileSync(join(out,'.codebuddy-plugin/plugin.json'),'utf8'));
if(manifest.dependencies||existsSync(join(source,'.mcp.json')))throw Error('离线专家不得隐式启用 MCP 或依赖授权。');
const avatar=statSync(join(out,'avatars','reading-buddy.png'));
if(avatar.size>500*1024)throw Error('专家头像超过 500KB。');
const files=[];
function walk(dir){for(const name of readdirSync(dir)){const path=join(dir,name);const stat=lstatSync(path);if(stat.isSymbolicLink())throw Error(`专家包不允许符号链接：${relative(out,path)}`);if(stat.isDirectory())walk(path);else files.push(path);}}
walk(out);
for(const file of files){
  if(/\.(mjs|md|json|py|js|css)$/u.test(file)){
    const text=readFileSync(file,'utf8');
    if(/wrk-[A-Za-z0-9_-]{8,}/.test(text))throw Error(`专家包疑似包含凭证：${relative(out,file)}`);
    if(text.includes(root))throw Error(`专家包包含本机绝对路径：${relative(out,file)}`);
    if(file.endsWith('.md')&&/auth\s+(import|revoke)|WEREAD_API_KEY\s*=|credentials\.json/u.test(text))
      throw Error(`专家文档使用了旧的凭证入口：${relative(out,file)}`);
  }
}
console.log(`已生成读书搭子专家包：${relative(root,out)}/`);
