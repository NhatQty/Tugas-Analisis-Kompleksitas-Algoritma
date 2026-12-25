// Memecah grafik "Best / Average / Worst Case" menjadi 3 grafik.
(function () {
  let report = null, drawn = null;

  // ambil data yang sama dengan yang diterima halaman dari /api/benchmark
  const asli = window.fetch;
  window.fetch = async function (...args) {
    const res = await asli.apply(this, args);
    const url = String(args[0].url || args[0]);
    if (res.ok && url.includes('/api/benchmark')) {
      res.clone().json().then(d => { report = d; pasang(); });
    }
    return res;
  };

  function grafik(judul, kasus) {
    const W = 800, H = 300, L = 70, R = 30, T = 20, B = 40;
    const sizes = report.sizes;
    const nilai = algo => sizes.map(s =>
      report.results.find(r => r.size === s && r.algo === algo && r.case === kasus).avgNs);
    const it = nilai('iterative'), rc = nilai('recursive');
    const max = Math.max(...it, ...rc) * 1.15 || 1;
    const x = i => L + i * (W - L - R) / Math.max(sizes.length - 1, 1);
    const y = v => T + (1 - v / max) * (H - T - B);
    const teks = (px, py, isi, rata) =>
      `<text x="${px}" y="${py}" text-anchor="${rata}" fill="currentColor" font-size="13">${isi}</text>`;
    let svg = '';
    for (let k = 0; k <= 4; k++) {
      const v = max * k / 4;
      svg += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="currentColor" opacity=".15"/>`;
      svg += teks(L - 8, y(v) + 4, v.toFixed(1) + ' ns', 'end');
    }
    sizes.forEach((s, i) => svg += teks(x(i), H - 14, s.toLocaleString('id-ID'), 'middle'));
    [[it, '#00bfa5'], [rc, '#ff6b6b']].forEach(([d, warna]) => {
      svg += `<polyline fill="none" stroke="${warna}" stroke-width="2.5" points="${d.map((v, i) => x(i) + ',' + y(v)).join(' ')}"/>`;
      d.forEach((v, i) => svg += `<circle cx="${x(i)}" cy="${y(v)}" r="4" fill="${warna}"><title>${v.toFixed(2)} ns</title></circle>`);
    });
    return `<div style="margin:16px 0;padding:24px;border:1px solid #8884;border-radius:16px">
      <h3 style="margin:0 0 8px">${judul}</h3>
      <div><span style="color:#00bfa5">● Iteratif</span> &nbsp; <span style="color:#ff6b6b">● Rekursif</span></div>
      <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto">${svg}</svg></div>`;
  }

  function pasang() {
    if (!report) return;
    let kartu = [...document.querySelectorAll('h1,h2,h3,h4')]
      .find(h => h.textContent.trim() === 'Best / Average / Worst Case');
    if (!kartu) return;
    while (kartu.parentElement && !kartu.querySelector('svg,canvas')) kartu = kartu.parentElement;
    let wadah = document.getElementById('tiga-grafik');
    if (wadah && drawn === report) return;
    if (wadah) wadah.remove();
    wadah = document.createElement('div');
    wadah.id = 'tiga-grafik';
    wadah.style.gridColumn = '1 / -1';
    wadah.innerHTML = grafik('Best Case', 'best') + grafik('Average Case', 'hit') + grafik('Worst Case', 'miss');
    kartu.style.display = 'none';
    kartu.after(wadah);
    drawn = report;
  }

  new MutationObserver(pasang).observe(document.documentElement, { childList: true, subtree: true });
})();
