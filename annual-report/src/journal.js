// Redraw from a single visible selection. Never export the document or the evidence array.
function journalShare() {
  const sheet = $('#portrait'), c = sheet.getContext('2d'), art = $('#landscape');
  const tabs = $$('#editions button'), note = $('#page-note'), send = $('#send-page');
  if ($('.cover-art-img')) $('.cover-art-img').src = art.src;
  let active = 0, file, revision = 0;
  function paragraph(text, y, size, limit, bold = false) {
    let rows;
    do {
      c.font = (bold ? '600 ' : '') + size + 'px "Songti SC","STSong",serif';
      rows = [''];
      for (const ch of text.replace(/[^\S\n]+/g, ' ')) {
        if (ch==='\n') { rows.push(''); continue; }
        if (c.measureText(rows[rows.length - 1] + ch).width > 860 && !'，。！？、」'.includes(ch)) rows.push('');
        rows[rows.length - 1] += ch;
      }
      if (rows.length * size * 1.5 <= limit || size <= 30) break;
      size -= 2;
    } while (true);
    for (const row of rows) {
      c.fillText(row, 90, y, 900);
      y += size * 1.5;
    }
  }
  function paint(i) {
    active = i;
    const ticket = ++revision;
    file = null;
    send.hidden = true;
    tabs.forEach((b,k) => b.setAttribute('aria-pressed', String(i===k)));
    const [kind,title,line,ask] = r.editions[i];
    sheet.setAttribute('aria-label', [kind,title,line,ask].join(' '));
    c.fillStyle = '#faf7f1'; c.fillRect(0,0,1080,1440);
    if (art.naturalWidth) {
      c.drawImage(art,0,900,1080,540);
      const wash = c.createLinearGradient(0,900,0,1030);
      wash.addColorStop(0,'#faf7f1'); wash.addColorStop(1,'rgba(250,247,241,0)');
      c.fillStyle = wash; c.fillRect(0,900,1080,130);
    }
    c.textBaseline = 'top';
    c.fillStyle = '#9e412b';
    const label = kind==='阅读画像' ? '你是什么样的人？' : kind;
    paragraph(r.year+'　/　'+label+(r.source.startsWith('演示版')?' · 演示':''),86,38,66);
    c.fillStyle = '#173e37';
    const halves = title.split(/[，,]/);
    const balanced = kind==='阅读画像' && halves.length===2 && halves.every(x=>x.length>=3 && x.length<=10);
    paragraph(balanced ? halves.join('\n') : title,200,92,245,true);
    paragraph(line,483,51,365);
    c.fillStyle = '#97452b'; paragraph(ask,881,37,124);
    c.fillStyle = '#173e37'; paragraph('读书搭子',1285,38,66,true);
    note.textContent = i===0 ? '这一页只含阅读统计与提问。' : '这一页含个人内容，请确认预览后再分享。';
    sheet.toBlob(blob => {
      if (ticket!==revision || !blob) return;
      file = new File([blob],r.year+'-'+kind+'.png',{type:'image/png'});
      send.hidden = !(navigator.share && navigator.canShare?.({files:[file]}));
    }, 'image/png');
  }
  tabs.forEach((b,i) => b.onclick = () => paint(i));
  const choose = $('#choose-reader');
  if (choose) choose.onclick = () => paint(r.editions.findIndex(card => card[0]==='阅读画像'));
  $('#save-page').onclick = () => {
    if (file) download(file.name,file);
    else sheet.toBlob(blob => { if (blob) download(r.year+'-阅读手记.png',blob); });
  };
  send.onclick = async () => {
    if (!file) return;
    try { await navigator.share({files:[file]}); }
    catch (err) { if (err.name!=='AbortError') note.textContent = '请保存图片后再分享。'; }
  };
  art.addEventListener('load', () => paint(active));
  paint(0);
}
journalShare();
