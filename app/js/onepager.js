/* The one-page PDF a coach can scan in a few seconds. Built on the athlete's own device; nothing is uploaded. */
const OnePager = (() => {
  let ready;
  const script = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('Could not load ' + src)); document.head.append(s); });
  async function font(name) {
    const r = await fetch(`fonts/archivo-${name}.ttf`); if (!r.ok) throw new Error('Could not load a font');
    const b = new Uint8Array(await r.arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s);
  }
  const load = () => ready ??= Promise.all([script('vendor/jspdf.umd.min.js'), ...['regular', 'bold', 'display'].map(font)]).then(x => x.slice(1)).catch(e => { ready = null; throw e; });

  async function build(p) {
    const fonts = await load(), doc = new jspdf.jsPDF({ unit: 'pt', format: 'letter' }), W = 612, H = 792, M = 46, CW = W - 2 * M;
    ['regular', 'bold', 'display'].forEach((n, i) => { doc.addFileToVFS(n + '.ttf', fonts[i]); doc.addFont(n + '.ttf', n, 'normal'); });
    const blue = [29, 53, 201], ink = [20, 23, 43], soft = [88, 93, 120], set = (f, size, color) => { doc.setFont(f, 'normal'); doc.setFontSize(size); doc.setTextColor(...color); };
    const clean = s => String(s ?? '').replace(/\s+/g, ' ').trim();
    // Shrinks a line until it fits, so a long name or stat never runs off the page.
    const line = (s, x, y, f, size, color, max, min = 9) => { s = clean(s); set(f, size, color); while (size > min && doc.getTextWidth(s) > max) doc.setFontSize(--size); if (doc.getTextWidth(s) > max) { while (s && doc.getTextWidth(s + '…') > max) s = s.slice(0, -1); s += '…'; } doc.text(s, x, y); return size; };
    const para = (s, y, f, size, color, rows) => { set(f, size, color); const all = doc.splitTextToSize(clean(s), CW), l = all.slice(0, rows); if (all.length > rows) l[rows - 1] = l[rows - 1].replace(/\s*\S*$/, '…'); doc.text(l, M, y, { lineHeightFactor: 1.4 }); return y + l.length * size * 1.4; };
    const heading = (s, y) => { doc.setDrawColor(...ink); doc.setLineWidth(1.4); doc.line(M, y, W - M, y); line(s, M, y + 20, 'bold', 12, ink, CW); return y + 34; };

    doc.setFillColor(...blue); doc.rect(0, 0, W, 188, 'F');
    const white = [255, 255, 255];
    line(p.name || 'Your name', M, 78, 'display', 42, white, CW, 20);
    line([p.grad_year && 'Class of ' + p.grad_year, p.position].filter(Boolean).join('  |  '), M, 108, 'bold', 18, white, CW);
    line([p.high_school, p.hometown].filter(Boolean).join(', '), M, 130, 'regular', 12.5, white, CW);
    line([p.phone, p.email].filter(Boolean).join('  |  '), M, 160, 'bold', 12.5, white, CW);

    let y = 226;
    const film = (p.films || []).filter(f => /^https?:\/\//i.test(f.url || '')).slice(0, 3);
    if (p.proof) { line(p.proof, M, y + 6, 'display', 24, ink, CW, 13); y += 26; }
    if (p.season_line) y = para(p.season_line, y + 6, 'regular', 13, ink, 3) + 6;
    film.forEach((f, i) => { y += 8; doc.setFillColor(...blue); doc.roundedRect(M, y, CW, 32, 5, 5, 'F'); const label = 'Watch film: ' + clean(f.label || (i ? 'more film' : 'highlights')); const size = line(label, M + 14, y + 21, 'bold', 13, white, CW * .5); doc.setFontSize(size); const at = M + 26 + doc.getTextWidth(label.length > 60 ? label.slice(0, 60) : label); line(f.url.replace(/^https?:\/\/(www\.)?/, ''), Math.min(at, M + CW * .55), y + 21, 'regular', 10.5, white, W - M - 14 - Math.min(at, M + CW * .55), 8); doc.link(M, y, CW, 32, { url: f.url }); y += 32; });

    const grid = (title, items) => {
      if (!items.length) return; y = heading(title, y + 24); const cols = items.length === 4 || items.length > 6 ? 4 : 3, w = CW / cols;
      items.forEach(([a, b], i) => { const x = M + (i % cols) * w, t = y + Math.floor(i / cols) * 50; line(b, x, t + 18, 'display', 20, ink, w - 12, 10); line(a, x, t + 33, 'regular', 10, soft, w - 12, 7); });
      y += Math.ceil(items.length / cols) * 50 - 6;
    };
    grid('Size and school', [['Height', p.height], ['Weight', p.weight], ['GPA', p.gpa], ['Test score', p.test_score]].filter(x => clean(x[1])));
    grid('Key numbers', (p.metrics || []).filter(m => clean(m.label) && clean(m.value)).slice(0, 8).map(m => [m.label, m.value]));
    if (clean(p.bio) && y < H - 150) { y = heading('About', y + 24); y = para(p.bio, y + 6, 'regular', 11.5, ink, Math.max(1, Math.min(6, Math.floor((H - 100 - y) / 16)))); }
    if (clean(p.hs_coach)) { doc.setDrawColor(220, 222, 234); doc.setLineWidth(.8); doc.line(M, H - 62, W - M, H - 62); line('High school coach: ' + clean(p.hs_coach), M, H - 42, 'regular', 11, ink, CW); }
    doc.setProperties({ title: [p.name, p.grad_year, p.position].filter(Boolean).join(' ') });
    return doc.output('blob');
  }
  const filename = p => [p.name || 'profile', p.grad_year, p.position].filter(Boolean).join('-').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') + '.pdf';
  return { build, filename, load };
})();
