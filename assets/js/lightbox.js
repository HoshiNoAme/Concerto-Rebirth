/* ============================================================
   灯箱（点海报放大）
   ------------------------------------------------------------
   给带 data-lightbox 的 <a> 生效。没开 JS 时它们就是普通链接，
   点开浏览器直接显示原图，功能不会丢。

   用法：
     <a class="poster-shot" href="assets/img/x.jpg" data-lightbox>
       <img src="assets/img/x.jpg" alt="…">
     </a>
   ============================================================ */
(function () {
  var triggers = [].slice.call(document.querySelectorAll('[data-lightbox]'));
  if (!triggers.length) return;

  var lb = document.createElement('div');
  lb.className = 'lightbox';
  lb.innerHTML =
    '<div class="lightbox-bar">' +
      '<span class="lightbox-hint">点图切换 适应屏幕 / 原尺寸　·　ESC 关闭</span>' +
      '<button class="lightbox-x" type="button" aria-label="关闭">✕</button>' +
    '</div>' +
    '<div class="lightbox-scroll"><img alt=""></div>';
  document.body.appendChild(lb);

  var img = lb.querySelector('img');
  var scrollBox = lb.querySelector('.lightbox-scroll');
  var lastFocus = null;

  function open(src, alt) {
    lastFocus = document.activeElement;
    img.src = src;
    img.alt = alt || '';
    lb.classList.remove('zoomed');
    lb.classList.add('on');
    document.body.style.overflow = 'hidden';
    scrollBox.scrollTop = 0;
  }

  function close() {
    lb.classList.remove('on', 'zoomed');
    img.removeAttribute('src');
    document.body.style.overflow = '';
    if (lastFocus) lastFocus.focus();
  }

  triggers.forEach(function (a) {
    a.addEventListener('click', function (e) {
      // 有修饰键（新标签打开）时别拦
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
      e.preventDefault();
      var im = a.querySelector('img');
      open(a.getAttribute('href'), im ? im.getAttribute('alt') : '');
    });
  });

  img.addEventListener('click', function () {
    var zoom = !lb.classList.contains('zoomed');
    lb.classList.toggle('zoomed', zoom);
    if (!zoom) scrollBox.scrollTop = 0;
  });

  // 点空白处关闭（点在图上是切换缩放）
  scrollBox.addEventListener('click', function (e) {
    if (e.target === scrollBox) close();
  });
  lb.querySelector('.lightbox-x').addEventListener('click', close);

  document.addEventListener('keydown', function (e) {
    if (!lb.classList.contains('on')) return;
    if (e.key === 'Escape') close();
  });
})();
