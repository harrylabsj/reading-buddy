import {existsSync,readFileSync} from 'node:fs';
import {initWasm,Resvg} from '@resvg/resvg-wasm';

// Use only known local CJK faces. No font discovery, embedding or downloads.
const fonts={
  darwin:[['/System/Library/Fonts/Supplemental/Songti.ttc','Songti SC'],['/System/Library/Fonts/STHeiti Medium.ttc','Heiti SC']],
  win32:[['C:/Windows/Fonts/simsun.ttc','SimSun'],['C:/Windows/Fonts/msyh.ttc','Microsoft YaHei']],
  linux:[['/usr/share/fonts/opentype/noto/NotoSerifCJK-Regular.ttc','Noto Serif CJK SC'],['/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc','Noto Sans CJK SC']]
};
let ready;
const fontCache=new Map();

// A missing font or disabled WASM must not block a private report: the browser
// can still display and save the original vector with its own fallback fonts.
export async function pngRenderer(){
  const face=fonts[process.platform]?.find(([path])=>existsSync(path));
  if(!face)return null;
  try{
    const wasm=typeof __READING_OFFLINE_EXPERT__!=='undefined'
      ?new URL('../assets/resvg.wasm',import.meta.url)
      :new URL(import.meta.resolve('@resvg/resvg-wasm/index_bg.wasm'));
    if(!ready){
      ready=initWasm(readFileSync(wasm)).catch(err=>{ready=undefined;throw err;});
    }
    await ready;
    const [path,family]=face;
    let fontBuffer=fontCache.get(path);
    if(!fontBuffer){fontBuffer=readFileSync(path);fontCache.set(path,fontBuffer);}
    const font={fontBuffers:[fontBuffer],defaultFontFamily:family,serifFamily:family,sansSerifFamily:family};
    return svg=>{
      const doc=new Resvg(svg,{font});
      try{
        const image=doc.render();
        try{return Buffer.from(image.asPng());}finally{image.free();}
      }finally{doc.free();}
    };
  }catch{return null;}
}
