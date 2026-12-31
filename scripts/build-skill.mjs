import {build} from 'esbuild';
import {mkdirSync,writeFileSync,copyFileSync,rmSync,readdirSync,readFileSync,lstatSync} from 'node:fs';
import {join,relative} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('..',import.meta.url)).replace(/\/$/,'');
const offline=process.argv.includes('--workbuddy-expert');
const out=join(root,offline?'dist/expert/reading-buddy-expert/skills/reading-buddy-local':'dist/skill/reading-buddy');
const src=join(root,offline?'experts/reading-buddy-expert/skills/reading-buddy':'skills/reading-buddy');
rmSync(out,{recursive:true,force:true});
mkdirSync(join(out,'scripts'),{recursive:true});
mkdirSync(join(out,'references'),{recursive:true});
mkdirSync(join(out,'assets'),{recursive:true});

// Compile the workspace as a browser program, independent of Node bundle helpers and minification.
const workspace=await build({
  entryPoints:[join(root,'src/study.mjs')],bundle:true,minify:true,platform:'browser',
  format:'iife',globalName:'ReadingWorkspace',target:'es2022',write:false,charset:'utf8',
});
const result=await build({entryPoints:[join(root,'server/cli.mjs')],bundle:true,minify:true,platform:'node',format:'esm',target:'es2022',write:false,external:['node:*'],define:{__READING_STUDY_SCRIPT__:JSON.stringify(workspace.outputFiles[0].text),__READING_OFFLINE_EXPERT__:String(offline),__READING_CONNECTOR__:'false'}});
const code=result.outputFiles[0].text.replace(/^(#![^\n]*\n)+/,'');
writeFileSync(join(out,'scripts','reading-buddy.mjs'),'#!/usr/bin/env node\n'+code,{mode:0o755});
copyFileSync(join(src,'SKILL.md'),join(out,'SKILL.md'));
for(const name of ['commands.md','readers.md','security.md',offline?'examples.md':'book-review.md'])copyFileSync(join(src,'references',name),join(out,'references',name));
if(offline)copyFileSync(join(root,'skills/reading-buddy/references/book-review.md'),join(out,'references/book-review.md'));
// 报告需要复用已生成的图片素材（内嵌进 HTML）；随包分发，脚本按自身位置查找，不依赖仓库路径。
for(const name of ['reading-light.jpg','demo-book.jpg'])copyFileSync(join(root,'public','assets',name),join(out,'assets',name));

if(offline){
  await build({entryPoints:[join(root,'server/expert-direct.mjs')],bundle:true,minify:true,
    platform:'node',format:'esm',target:'es2022',outfile:join(out,'scripts/weread.mjs'),
    define:{__READING_OFFLINE_EXPERT__:'false',__READING_DIRECT_EXPERT__:'true'}});
  // Ship only the local rendering engine. No gateway, private reports or Python caches.
  const engine = join(out,'scripts','yearbook');
  mkdirSync(join(engine,'src'),{recursive:true});
  for (const file of ['expert.py','generate_report.py',...['__init__.py','analyzer.py','demo_data.py',
    'insights.py','editorial.py','annual_flow.py','journal.py','journal.css','journal.js','models.py','render_html.py','render_markdown.py','sources.py','cover.png','style.css','report.js'].map(n=>'src/'+n)])
    copyFileSync(join(root,'annual-report',file),join(engine,file));
  // Offline PNG export is only used by the offline expert's annual report command.
  const wasmUrl=new URL(import.meta.resolve('@resvg/resvg-wasm/index_bg.wasm'));
  const resvgPkg=JSON.parse(readFileSync(new URL('./package.json',wasmUrl),'utf8'));
  const resvgVersion=resvgPkg.version;
  copyFileSync(wasmUrl,join(out,'assets','resvg.wasm'));
  writeFileSync(join(out,'assets','resvg-NOTICE.txt'),`@resvg/resvg-wasm ${resvgVersion} (MPL-2.0)
Source: https://github.com/yisibl/resvg-js/tree/v${resvgVersion}
License: https://www.mozilla.org/MPL/2.0/
`);
}

// 交付边界自检：文本文件内不得出现 node_modules、连接器清单、凭证、MCP 运行时、本机绝对路径或开发端口。
const banned=[/node_modules/,/connector-meta/,/token-schema/,/mcp\.json/,/runtime\.json/,/localhost:3788/,/@modelcontextprotocol/,/StdioServerTransport/,new RegExp(root.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'))];
const files=[];
(function walk(dir){for(const name of readdirSync(dir)){const p=join(dir,name);const stat=lstatSync(p);if(stat.isSymbolicLink())throw Error(`Skill 包不允许符号链接：${relative(out,p)}`);if(stat.isDirectory())walk(p);else files.push(p);}})(out);
const textFiles=files.filter(p=>/\.(mjs|md|json|html|txt|py|js|css)$/.test(p));
for(const file of textFiles){const text=readFileSync(file,'utf8');if(/wrk-[A-Za-z0-9_-]{8,}/.test(text))throw Error('Skill 包疑似包含凭证。');for(const pattern of banned)if(pattern.test(text))throw new Error(`Skill 包包含不允许的内容（${pattern}）：${relative(root,file)}`);}
console.log(`已生成本地 Skill 包：${relative(root,out)}/（${files.length} 个文件）。`);
