(function () {
  'use strict';

  var pdfjsLib = window.pdfjsLib;
  var PDFLib = window.PDFLib;
  pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js';

  var $ = function (id) { return document.getElementById(id); };
  var home = $('home'), stagewrap = $('stagewrap'), stage = $('stage');
  var canvas = $('pdfCanvas'), overlay = $('overlay');
  var toolbar = $('toolbar'), pagenav = $('pagenav'), pageLabel = $('pageLabel');
  var filePdf = $('filePdf'), fileImg = $('fileImg');
  var sigModal = $('sigModal'), sigPadCanvas = $('sigPad');

  var srcBytes = null;        // master Uint8Array of the working PDF
  var pdfDoc = null;          // pdf.js document
  var numPages = 1, currentPage = 1;
  var overlayW = 0, overlayH = 0;
  var placements = [];        // master list across all pages
  var selected = null;
  var idSeq = 1;
  var savedSig = localStorage.getItem('signsnap_sig') || null;
  var signaturePad = null;

  function show(el) { el.classList.remove('hidden'); }
  function hide(el) { el.classList.add('hidden'); }
  function toast(msg) {
    var t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(t._t); t._t = setTimeout(function () { t.classList.remove('show'); }, 1900);
  }

  // ---------- load documents ----------
  function loadPdfBytes(bytes) {
    srcBytes = new Uint8Array(bytes);
    return pdfjsLib.getDocument({ data: srcBytes.slice() }).promise.then(function (doc) {
      pdfDoc = doc;
      numPages = doc.numPages;
      currentPage = 1;
      placements = [];
      selected = null;
      overlay.innerHTML = '';
      hide(home); show(stagewrap); show(toolbar); show($('newDoc'));
      if (numPages > 1) { show(pagenav); } else { hide(pagenav); }
      return renderPage(currentPage);
    });
  }

  function imageToPdf(file) {
    return file.arrayBuffer().then(function (buf) {
      var bytes = new Uint8Array(buf);
      return PDFLib.PDFDocument.create().then(function (doc) {
        var embed = file.type.indexOf('png') !== -1 ? doc.embedPng(bytes) : doc.embedJpg(bytes);
        return embed.then(function (img) {
          var page = doc.addPage([img.width, img.height]);
          page.drawImage(img, { x: 0, y: 0, width: img.width, height: img.height });
          return doc.save();
        });
      });
    });
  }

  // ---------- render ----------
  function renderPage(n) {
    return pdfDoc.getPage(n).then(function (page) {
      var avail = Math.min(stagewrap.clientWidth - 28, 1000);
      var base = page.getViewport({ scale: 1 });
      var scale = avail / base.width;
      var vp = page.getViewport({ scale: scale });
      var dpr = window.devicePixelRatio || 1;
      var ctx = canvas.getContext('2d');
      canvas.width = Math.floor(vp.width * dpr);
      canvas.height = Math.floor(vp.height * dpr);
      canvas.style.width = Math.floor(vp.width) + 'px';
      canvas.style.height = Math.floor(vp.height) + 'px';
      var transform = dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null;
      return page.render({ canvasContext: ctx, viewport: vp, transform: transform }).promise.then(function () {
        overlayW = Math.floor(vp.width);
        overlayH = Math.floor(vp.height);
        overlay.style.width = overlayW + 'px';
        overlay.style.height = overlayH + 'px';
        stage.style.width = overlayW + 'px';
        pageLabel.textContent = currentPage + ' / ' + numPages;
        renderPlacements();
      });
    });
  }

  function renderPlacements() {
    overlay.innerHTML = '';
    selected = null;
    placements.forEach(function (p) { if (p.page === currentPage) buildEl(p); });
  }

  function buildEl(p) {
    var el = document.createElement('div');
    el.className = 'place';
    p.el = el;
    if (p.type === 'sig') {
      var img = document.createElement('img');
      img.src = p.dataUrl;
      el.appendChild(img);
    } else {
      var span = document.createElement('div');
      span.className = 'txt';
      span.textContent = p.text;
      el.appendChild(span);
    }
    var del = document.createElement('div'); del.className = 'handle del'; del.textContent = '×';
    var rez = document.createElement('div'); rez.className = 'handle resize';
    el.appendChild(del); el.appendChild(rez);
    overlay.appendChild(el);
    layoutEl(p);
    attachInteractions(p, el, del, rez);
  }

  function layoutEl(p) {
    var el = p.el;
    el.style.left = (p.xFrac * overlayW) + 'px';
    el.style.top = (p.yFrac * overlayH) + 'px';
    el.style.width = (p.wFrac * overlayW) + 'px';
    el.style.height = (p.hFrac * overlayH) + 'px';
    if (p.type === 'text') {
      el.querySelector('.txt').style.fontSize = (p.hFrac * overlayH) + 'px';
    }
  }

  function select(p) {
    if (selected && selected.el) selected.el.classList.remove('selected');
    selected = p;
    if (p && p.el) p.el.classList.add('selected');
  }

  function attachInteractions(p, el, del, rez) {
    var mode = null, sx = 0, sy = 0, ox = 0, oy = 0, ow = 0, oh = 0;

    el.addEventListener('pointerdown', function (e) {
      if (e.target === del || e.target === rez) return;
      e.preventDefault(); select(p);
      mode = 'move'; sx = e.clientX; sy = e.clientY;
      ox = parseFloat(el.style.left); oy = parseFloat(el.style.top);
      try { el.setPointerCapture(e.pointerId); } catch (x) {}
    });
    rez.addEventListener('pointerdown', function (e) {
      e.preventDefault(); e.stopPropagation(); select(p);
      mode = 'resize'; sx = e.clientX; sy = e.clientY;
      ow = parseFloat(el.style.width); oh = parseFloat(el.style.height);
      try { rez.setPointerCapture(e.pointerId); } catch (x) {}
    });
    function onMove(e) {
      if (!mode) return;
      var dx = e.clientX - sx, dy = e.clientY - sy;
      if (mode === 'move') {
        var w = parseFloat(el.style.width), h = parseFloat(el.style.height);
        var nx = Math.max(0, Math.min(overlayW - w, ox + dx));
        var ny = Math.max(0, Math.min(overlayH - h, oy + dy));
        el.style.left = nx + 'px'; el.style.top = ny + 'px';
      } else {
        var nw = Math.max(30, ow + dx);
        var nh;
        if (p.ratio) { nh = nw * p.ratio; } else { nh = Math.max(14, oh + dy); }
        nw = Math.min(nw, overlayW - parseFloat(el.style.left));
        nh = Math.min(nh, overlayH - parseFloat(el.style.top));
        el.style.width = nw + 'px'; el.style.height = nh + 'px';
        if (p.type === 'text') el.querySelector('.txt').style.fontSize = nh + 'px';
      }
    }
    function onUp() {
      if (!mode) return;
      mode = null;
      p.xFrac = parseFloat(el.style.left) / overlayW;
      p.yFrac = parseFloat(el.style.top) / overlayH;
      p.wFrac = parseFloat(el.style.width) / overlayW;
      p.hFrac = parseFloat(el.style.height) / overlayH;
    }
    el.addEventListener('pointermove', onMove);
    rez.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    rez.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
    rez.addEventListener('pointercancel', onUp);

    del.addEventListener('pointerdown', function (e) {
      e.preventDefault(); e.stopPropagation();
      placements = placements.filter(function (x) { return x !== p; });
      el.remove(); if (selected === p) selected = null;
    });
    if (p.type === 'text') {
      el.addEventListener('dblclick', function () { editText(p); });
    }
  }

  function addPlacement(part) {
    var p = Object.assign({ id: idSeq++, page: currentPage }, part);
    placements.push(p);
    buildEl(p);
    select(p);
    return p;
  }

  // ---------- signature ----------
  function openSigPad() {
    show(sigModal);
    requestAnimationFrame(function () {
      var ratio = window.devicePixelRatio || 1;
      var w = sigPadCanvas.offsetWidth || (window.innerWidth - 68);
      var h = 200;
      sigPadCanvas.width = w * ratio;
      sigPadCanvas.height = h * ratio;
      sigPadCanvas.style.height = h + 'px';
      var ctx = sigPadCanvas.getContext('2d');
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      signaturePad = new SignaturePad(sigPadCanvas, { penColor: '#0a1a3f', minWidth: 1.1, maxWidth: 3.0 });
      signaturePad.clear();
    });
  }

  function placeSignature(dataUrl) {
    var img = new Image();
    img.onload = function () {
      var ratio = img.height / img.width;
      var wFrac = 0.32;
      var wpx = wFrac * overlayW;
      var hpx = wpx * ratio;
      addPlacement({
        type: 'sig', dataUrl: dataUrl, ratio: ratio,
        xFrac: 0.34, yFrac: 0.70, wFrac: wFrac, hFrac: hpx / overlayH
      });
      toast('Drag to position, pull the corner to resize');
    };
    img.src = dataUrl;
  }

  // ---------- text / date ----------
  function editText(p) {
    var v = window.prompt('Edit text', p.text);
    if (v != null) { p.text = v; p.el.querySelector('.txt').textContent = v; }
  }
  function addText(initial) {
    var v = (initial != null) ? initial : window.prompt('Enter text', '');
    if (v == null || v === '') return;
    addPlacement({
      type: 'text', text: v,
      xFrac: 0.12, yFrac: 0.50, wFrac: 0.5, hFrac: 26 / overlayH
    });
  }
  function todayStr() {
    var d = new Date();
    var m = ['January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December'];
    return m[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear();
  }

  // ---------- export ----------
  function exportPdf() {
    if (!srcBytes) return Promise.resolve();
    if (placements.length === 0) { toast('Add a signature or text first'); return Promise.resolve(); }
    toast('Building your signed PDF...');
    return PDFLib.PDFDocument.load(srcBytes.slice()).then(function (doc) {
      var pages = doc.getPages();
      return doc.embedFont(PDFLib.StandardFonts.Helvetica).then(function (font) {
        var embedded = {};
        var chain = Promise.resolve();
        placements.forEach(function (p) {
          chain = chain.then(function () {
            var pg = pages[p.page - 1];
            if (!pg) return;
            var size = pg.getSize();
            var PW = size.width, PH = size.height;
            var x = p.xFrac * PW;
            var wpt = p.wFrac * PW;
            var hpt = p.hFrac * PH;
            var yTop = p.yFrac * PH;
            if (p.type === 'sig') {
              var got = embedded[p.dataUrl]
                ? Promise.resolve(embedded[p.dataUrl])
                : doc.embedPng(p.dataUrl).then(function (png) { embedded[p.dataUrl] = png; return png; });
              return got.then(function (png) {
                pg.drawImage(png, { x: x, y: PH - yTop - hpt, width: wpt, height: hpt });
              });
            }
            pg.drawText(p.text, {
              x: x, y: PH - yTop - hpt * 0.8, size: hpt, font: font, color: PDFLib.rgb(0, 0, 0)
            });
          });
        });
        return chain.then(function () { return doc.save(); });
      });
    }).then(function (out) {
      var fname = 'signed-' + Date.now() + '.pdf';
      return shareSignedPdf(out, fname);
    });
  }

  // Always share the finished PDF as a real file, never a link.
  function shareSignedPdf(out, fname) {
    var cap = window.Capacitor;
    var native = cap && cap.isNativePlatform && cap.isNativePlatform();
    if (native && cap.Plugins && cap.Plugins.Filesystem && cap.Plugins.Share) {
      var FS = cap.Plugins.Filesystem, SH = cap.Plugins.Share;
      return FS.writeFile({ path: fname, data: uint8ToBase64(out), directory: 'CACHE' })
        .then(function () { return FS.getUri({ path: fname, directory: 'CACHE' }); })
        .then(function (res) {
          return SH.share({ title: 'Signed document', files: [res.uri], dialogTitle: 'Share signed PDF' });
        })
        .then(function () { toast('Shared'); })
        .catch(function () { webShareOrDownload(out, fname); });
    }
    return webShareOrDownload(out, fname);
  }

  function webShareOrDownload(out, fname) {
    var blob = new Blob([out], { type: 'application/pdf' });
    var file = new File([blob], fname, { type: 'application/pdf' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      return navigator.share({ files: [file], title: 'Signed document' })
        .then(function () { toast('Shared'); })
        .catch(function () { downloadBlob(blob, fname); });
    }
    downloadBlob(blob, fname);
    return Promise.resolve();
  }

  function uint8ToBase64(bytes) {
    var chunk = 0x8000, parts = [];
    for (var i = 0; i < bytes.length; i += chunk) {
      parts.push(String.fromCharCode.apply(null, bytes.subarray(i, i + chunk)));
    }
    return btoa(parts.join(''));
  }

  function downloadBlob(blob, fname) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = fname;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
    toast('Saved to your downloads');
  }

  // ---------- wire up ----------
  $('openPdf').addEventListener('click', function () { filePdf.click(); });
  $('openImg').addEventListener('click', function () { fileImg.click(); });
  $('newDoc').addEventListener('click', function () {
    pdfDoc = null; srcBytes = null; placements = []; overlay.innerHTML = '';
    hide(stagewrap); hide(toolbar); hide(pagenav); hide($('newDoc')); show(home);
  });

  filePdf.addEventListener('change', function (e) {
    var f = e.target.files[0]; if (!f) return;
    f.arrayBuffer()
      .then(loadPdfBytes)
      .catch(function (err) { console.error(err); toast('Could not open that PDF'); });
    filePdf.value = '';
  });
  fileImg.addEventListener('change', function (e) {
    var f = e.target.files[0]; if (!f) return;
    imageToPdf(f)
      .then(loadPdfBytes)
      .catch(function (err) { console.error(err); toast('Could not open that photo'); });
    fileImg.value = '';
  });

  $('prevPage').addEventListener('click', function () {
    if (currentPage > 1) { currentPage--; renderPage(currentPage); }
  });
  $('nextPage').addEventListener('click', function () {
    if (currentPage < numPages) { currentPage++; renderPage(currentPage); }
  });

  // Sign: tap places saved signature, long press redraws
  (function () {
    var btn = $('tSign'); var timer = null; var longed = false;
    btn.addEventListener('pointerdown', function () {
      longed = false;
      timer = setTimeout(function () { longed = true; openSigPad(); }, 550);
    });
    btn.addEventListener('pointerup', function () {
      clearTimeout(timer);
      if (!longed) { if (savedSig) placeSignature(savedSig); else openSigPad(); }
    });
    btn.addEventListener('pointerleave', function () { clearTimeout(timer); });
    btn.addEventListener('pointercancel', function () { clearTimeout(timer); });
  })();

  $('tText').addEventListener('click', function () { addText(); });
  $('tDate').addEventListener('click', function () { addText(todayStr()); });
  $('tSave').addEventListener('click', function () {
    exportPdf().catch(function (err) { console.error(err); toast('Export failed'); });
  });

  $('sigClear').addEventListener('click', function () { if (signaturePad) signaturePad.clear(); });
  $('sigCancel').addEventListener('click', function () { hide(sigModal); });
  $('sigSave').addEventListener('click', function () {
    if (!signaturePad || signaturePad.isEmpty()) { toast('Draw your signature first'); return; }
    var dataUrl = signaturePad.toDataURL('image/png');
    savedSig = dataUrl;
    try { localStorage.setItem('signsnap_sig', dataUrl); } catch (x) {}
    hide(sigModal); placeSignature(dataUrl);
  });

  overlay.addEventListener('pointerdown', function (e) { if (e.target === overlay) select(null); });

  var rT;
  window.addEventListener('resize', function () {
    if (!pdfDoc) return;
    clearTimeout(rT);
    rT = setTimeout(function () { renderPage(currentPage); }, 200);
  });
})();
