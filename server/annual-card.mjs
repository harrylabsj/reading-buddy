// The cover and the detachable card share a print. Only the card's visible
// words enter its file — never serialize the surrounding private report.
export const escapeText=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const paper='#fff0cc', ink='#10233e', orange='#ff683d';
const repeat=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('');

// An open book as a night sea. Keep the engraving deterministic across exports.
export function seascape(){
  const stars=repeat(52,i=>{
    const x=(i*137+21)%600,y=(i*i*13+27*i+9)%175;
    return i%8===0?`<path transform="translate(${x} ${y})" d="M0 -7Q1 0 5 0Q0 1 0 7Q-1 0 -5 0Q0 -1 0 -7"/>`:
      `<circle cx="${x}" cy="${y}" r="${i%3===0?1.6:1}" opacity=".65"/>`;
  });
  const pages=repeat(13,i=>`<path d="M-5 ${262+8*i} Q132 ${210+13*i} 300 ${335+6*i} Q468 ${210+13*i} 605 ${262+8*i}"/>`);
  const ripples=repeat(46,i=>{
    const width=10+i%7*6;
    const x=365+Math.floor((i%2?1:-1)*(i*47%60)*(.4+i/48));
    return `<path d="M${x-width/2} ${164+i*3}h${width}"/>`;
  });
  return `<svg viewBox="0 0 600 435" aria-hidden="true" width="600" height="435">
  <defs>
    <linearGradient id="sky" x2="0" y2="1"><stop stop-color="${ink}"/><stop offset="1" stop-color="#376696"/></linearGradient>
    <linearGradient id="sea" x2="0" y2="1"><stop stop-color="#4686a3"/><stop offset="1" stop-color="#122c58"/></linearGradient>
    <linearGradient id="sun" x2="0" y2="1"><stop stop-color="#ffac53"/><stop offset="1" stop-color="#ff492d"/></linearGradient>
    <pattern id="etch" width="4" height="4" patternUnits="userSpaceOnUse"><path d="M0 4L4 0" stroke="${ink}" opacity=".25"/></pattern>
  </defs>
  <path fill="url(#sky)" d="M0 0H600V164H0Z"/>
  <g fill="${paper}">${stars}</g>
  <circle cx="365" cy="127" r="99" fill="url(#sun)"/>
  <path fill="#416e91" d="M0 114L64 94 128 131 155 120 231 147 278 151 321 164H0ZM600 98L554 123 502 126 465 150 410 162H600Z"/>
  <path fill="#203e68" d="M0 117L88 135 123 129 189 151 211 149 266 162H0ZM600 122L560 130 524 148 499 145 455 162H600Z"/>
  <path fill="url(#sea)" d="M0 162H600V345H0Z"/>
  <path stroke="${paper}" d="M0 162H600"/>
  <g fill="none" stroke="#ffb36e" stroke-width="1.8">${ripples}</g>
  <g stroke="#96c2ca" opacity=".7">${repeat(60,i=>`<path d="M${(i*83)%600} ${169+i*i%91}h${8+i%6*6}"/>`)}</g>
  <g fill="none" stroke="${ink}" stroke-width="3" stroke-linecap="round"><path d="M316 83q11 0 17 8q2 -9 15 -15M362 98q9 0 13 7q2 -8 12 -11M358 59q6 -1 10 5q1 -5 8 -8"/></g>
  <g transform="translate(215 230)">
    <path fill="${ink}" d="M-61 -16H56L33 1H-40Z"/><path stroke="${paper}" stroke-width="2" d="M-55 -12H49M0 -17V-137"/>
    <path fill="${paper}" d="M-5 -128Q-12 -72 -69 -23Q-44 -29 -5 -21Z"/>
    <path fill="url(#etch)" d="M-5 -128Q-12 -72 -69 -23Q-44 -29 -5 -21Z"/>
    <path fill="${orange}" d="M4 -122Q50 -71 52 -22L4 -28ZM0 -138l-28 6 28 4Z"/>
    <path fill="none" stroke="${ink}" stroke-width="2" d="M-38 5h72m-58 6h45m-51 6H2m-12 6h27"/>
  </g>
  <path fill="${ink}" d="M0 260Q138 206 300 331Q462 206 600 260V435H0Z"/>
  <g stroke="#7fb4c3" stroke-width="2" fill="none">${pages}</g>
  <path fill="${paper}" d="M0 253Q134 196 300 330Q445 198 600 253V273Q466 212 300 345Q134 212 0 273Z"/>
  <path fill="${orange}" d="M0 373Q147 330 300 417Q453 330 600 373V382Q448 339 300 426Q152 339 0 382Z"/>
  <path fill="${orange}" d="M458 272l35 -10 15 136 -20 -13 -16 20Z"/>
  </svg>`;
}

// Leave space for wide glyphs and move closing punctuation with its word.
export function cardLines(question){
  const text=String(question??'').trim();
  const chars=Array.from(text);
  if(!chars.length || chars.length>36 || /[\p{Cc}\p{Cs}\u202a-\u202e\u2066-\u2069\ufffe\uffff]/u.test(text))return null;
  const lines=[];
  while(chars.length){
    let n=Math.ceil(chars.length/Math.ceil(chars.length/9));
    const comma=chars.slice(Math.ceil(n*.6)-1,n).findIndex(c=>'，。；、：？！'.includes(c));
    if(comma>=0&&chars.length>n)n=Math.ceil(n*.6)+comma;
    while(n>1&&(/[，。；、：？！）》」”.,!?]/u.test(chars[n]??'')||/[（《「“]/u.test(chars[n-1])))n--;
    const line=chars.splice(0,n).join('').trim();
    if(line)lines.push(line);
  }
  return lines.length>0&&lines.length<=4?lines:null;
}

export function cardImage(year,{caption,lines,kicker},render){
  const safeLines=(lines||[]).filter(l=>Array.from(l).length>0);
  const longest=Math.max(1,...safeLines.map(l=>Array.from(l).length));
  const size=Math.min(safeLines.length>3?48:60,Math.floor(488/longest));
  const title=safeLines.map((line,i)=>`<text x="46" y="${Math.round(219+(i-(safeLines.length-1)/2)*size*1.2)}">${escapeText(line)}</text>`).join('');
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1440" viewBox="0 0 600 800">
    <rect width="600" height="800" fill="${ink}"/>
    <g fill="${paper}" font-family="PingFang SC, Microsoft YaHei, sans-serif">
      <text x="48" y="57" font-size="20" letter-spacing="3">${year}　/　${escapeText(kicker)}</text>
      <text x="552" y="57" text-anchor="end" font-size="17" letter-spacing="2">读书搭子</text>
      <path stroke="${paper}" opacity=".55" d="M48 78H552"/>
      <g font-size="${size}" font-weight="bold" font-family="Songti SC, STSong, SimSun, serif">${title}</g>
      <text x="48" y="345" font-size="21" fill="#ffaf71">${escapeText(caption)}</text>
      <g transform="translate(0 365)">${seascape()}</g>
    </g>
  </svg>`;
  // Let the browser handle emoji and supplementary characters that may be
  // absent from the single local print face.
  if(render&&!/[\p{Extended_Pictographic}\u{10000}-\u{10ffff}]/u.test(svg)){
    try{return {ext:'png',src:'data:image/png;base64,'+render(svg).toString('base64')};}
    catch{/* Keep the SVG if the rasterizer cannot handle this card. */}
  }
  return {ext:'svg',src:'data:image/svg+xml;base64,'+Buffer.from(svg).toString('base64')};
}
