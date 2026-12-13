/* ============================================================
   老式接收机播放器 —— 逻辑
   ------------------------------------------------------------
   只给 art.html 用。做的三件事：
     1. 磁迹列表 ↔ <audio> 的加载 / 播放 / 前后切
     2. 显像管屏上的示波器：能拿到 Web Audio 就画真实波形，
        拿不到（file:// 下的 CORS 限制）就画模拟信号噪声
     3. 电平条 + 磁带轮 + 计时器

   加一条音轨要改两处：
     · art.html 里 <button data-src="assets/audio/xxx.mp3" …>
     · 不用改这个文件
   ============================================================ */
(function () {
  var deck = document.getElementById('deck');
  if (!deck) return;

  var audio = document.getElementById('dk-audio');
  var canvas = document.getElementById('viz');
  var ctx2d = canvas.getContext('2d');
  var elTitle = document.getElementById('dk-title');
  var elSub = document.getElementById('dk-sub');
  var elTime = document.getElementById('dk-time');
  var elCh = document.getElementById('dk-ch');
  var btnPlay = document.getElementById('dk-play');
  var vuBars = [].slice.call(document.querySelectorAll('.vu i'));
  var tracks = [].slice.call(document.querySelectorAll('.trk button'));

  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var state = { idx: -1, playing: false, level: 0 };
  var analyser = null, freqData = null, timeData = null, audioCtx = null;

  /* ---------- Web Audio（拿不到就算了） ---------- */
  try {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (AC && audio) {
      audioCtx = new AC();
      var srcNode = audioCtx.createMediaElementSource(audio);
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.72;
      srcNode.connect(analyser);
      analyser.connect(audioCtx.destination);
      freqData = new Uint8Array(analyser.frequencyBinCount);
      timeData = new Uint8Array(analyser.fftSize);
    }
  } catch (e) {
    analyser = null;
  }

  /* ---------- 画布尺寸 ---------- */
  function fit() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var r = canvas.getBoundingClientRect();
    canvas.width = Math.max(1, Math.round(r.width * dpr));
    canvas.height = Math.max(1, Math.round(r.height * dpr));
    ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener('resize', fit);

  /* ---------- 示波器 ---------- */
  var phase = 0, noise = [];

  function drawIdle(W, H) {
    // 没音源时：一条抖动的基线 + 偶尔冒出来的尖峰，像没调准的台
    var mid = H * 0.62;
    ctx2d.beginPath();
    for (var x = 0; x <= W; x += 2) {
      var n = 0;
      if (!reduced) {
        n = (Math.random() - 0.5) * 5 + Math.sin((x + phase) * 0.06) * 2.2;
        if (Math.random() < 0.004) n += (Math.random() - 0.5) * 34;
      }
      var y = mid + n;
      x === 0 ? ctx2d.moveTo(x, y) : ctx2d.lineTo(x, y);
    }
    ctx2d.strokeStyle = 'rgba(92,255,157,.55)';
    ctx2d.lineWidth = 1.4;
    ctx2d.shadowBlur = 9;
    ctx2d.shadowColor = 'rgba(92,255,157,.8)';
    ctx2d.stroke();
    ctx2d.shadowBlur = 0;
    phase += 1.6;
  }

  function drawLive(W, H) {
    if (analyser) {
      analyser.getByteTimeDomainData(timeData);
      ctx2d.beginPath();
      var step = W / timeData.length;
      for (var i = 0; i < timeData.length; i++) {
        var y = H * 0.58 + ((timeData[i] - 128) / 128) * (H * 0.34);
        i === 0 ? ctx2d.moveTo(0, y) : ctx2d.lineTo(i * step, y);
      }
      ctx2d.strokeStyle = 'rgba(92,255,157,.92)';
      ctx2d.lineWidth = 1.7;
      ctx2d.shadowBlur = 12;
      ctx2d.shadowColor = 'rgba(92,255,157,.9)';
      ctx2d.stroke();
      ctx2d.shadowBlur = 0;
      // 频谱条（屏幕下半）
      analyser.getByteFrequencyData(freqData);
      var n = 48, bw = W / n;
      ctx2d.fillStyle = 'rgba(92,255,157,.30)';
      for (var k = 0; k < n; k++) {
        var v = freqData[Math.floor(k * freqData.length / n / 2)] / 255;
        var bh = v * H * 0.26;
        ctx2d.fillRect(k * bw + 1, H - 6 - bh, bw - 2, bh);
      }
      // 电平
      var sum = 0;
      for (var q = 0; q < freqData.length; q++) sum += freqData[q];
      state.level = Math.min(1, (sum / freqData.length) / 110);
    } else {
      // 没接上 Web Audio：合成一条跟着时间走的假波形
      var t = audio ? audio.currentTime : 0;
      ctx2d.beginPath();
      for (var x = 0; x <= W; x += 2) {
        var y2 = H * 0.58 +
          Math.sin(x * 0.045 + t * 5.5) * H * 0.10 +
          Math.sin(x * 0.13 + t * 11) * H * 0.05 +
          (Math.random() - 0.5) * 3;
        x === 0 ? ctx2d.moveTo(x, y2) : ctx2d.lineTo(x, y2);
      }
      ctx2d.strokeStyle = 'rgba(92,255,157,.85)';
      ctx2d.lineWidth = 1.6;
      ctx2d.shadowBlur = 10;
      ctx2d.shadowColor = 'rgba(92,255,157,.85)';
      ctx2d.stroke();
      ctx2d.shadowBlur = 0;
      state.level = 0.35 + Math.sin(t * 3) * 0.2 + Math.random() * 0.15;
    }
  }

  function loop() {
    var W = canvas.width / (Math.min(window.devicePixelRatio || 1, 2));
    var H = canvas.height / (Math.min(window.devicePixelRatio || 1, 2));
    ctx2d.clearRect(0, 0, W, H);
    state.playing && audio && !audio.paused ? drawLive(W, H) : drawIdle(W, H);

    // VU
    for (var i = 0; i < vuBars.length; i++) {
      var th = (i + 1) / vuBars.length;
      var s = state.level > th * 0.9 ? 0.5 + Math.random() * 0.5 : 0.3;
      vuBars[i].style.transform = 'scaleY(' + s.toFixed(2) + ')';
    }
    if (!state.playing) state.level *= 0.9;

    requestAnimationFrame(loop);
  }

  /* ---------- 时间 ---------- */
  function fmt(s) {
    if (!isFinite(s) || s < 0) s = 0;
    var m = Math.floor(s / 60), x = Math.floor(s % 60);
    return (m < 10 ? '0' : '') + m + ':' + (x < 10 ? '0' : '') + x;
  }
  function tickTime() {
    var dur = audio && isFinite(audio.duration) ? audio.duration : 0;
    var cur = audio ? audio.currentTime : 0;
    elTime.textContent = fmt(cur) + ' / ' + (dur ? fmt(dur) : '--:--');
  }

  /* ---------- 选轨 ---------- */
  function pick(i, autoplay) {
    if (i < 0 || i >= tracks.length) return;
    var b = tracks[i];
    state.idx = i;
    tracks.forEach(function (x, k) { x.classList.toggle('on', k === i); });

    var src = b.getAttribute('data-src') || '';
    elCh.textContent = b.getAttribute('data-no') || String(i + 1).padStart(2, '0');
    elTitle.textContent = b.getAttribute('data-title') || b.textContent.trim();
    elSub.textContent = b.getAttribute('data-freq') || '';

    if (audio) {
      audio.pause();
      if (src) {
        audio.src = src;
        audio.load();
      } else {
        audio.removeAttribute('src');
        audio.load();
      }
    }
    elSub.textContent = (b.getAttribute('data-freq') || '') + (src ? '' : '　·　无音源');
    tickTime();
    if (autoplay && src) play();
  }

  /* ---------- 播放 / 暂停 ---------- */
  function play() {
    if (!audio || !audio.src) {
      elTitle.textContent = 'NO SIGNAL';
      elSub.textContent = '先把音轨放进 assets/audio/';
      return;
    }
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
    audio.play().then(function () {
      state.playing = true;
      deck.classList.add('playing');
      btnPlay.classList.add('on');
      btnPlay.innerHTML = '❚❚<span class="lbl">PAUSE</span>';
    }).catch(function () {
      elSub.textContent = '音源读不出来（检查路径）';
    });
  }

  function pause() {
    if (audio) audio.pause();
    state.playing = false;
    deck.classList.remove('playing');
    btnPlay.classList.remove('on');
    btnPlay.innerHTML = '▶<span class="lbl">PLAY</span>';
  }

  /* ---------- 绑定 ---------- */
  btnPlay.addEventListener('click', function () {
    if (state.playing) { pause(); return; }
    if (state.idx < 0) pick(0, false);
    play();
  });
  document.getElementById('dk-prev').addEventListener('click', function () {
    pick(Math.max(0, state.idx - 1), state.playing);
  });
  document.getElementById('dk-next').addEventListener('click', function () {
    pick(Math.min(tracks.length - 1, state.idx + 1), state.playing);
  });
  tracks.forEach(function (b, i) {
    b.addEventListener('click', function () { pick(i, true); });
  });

  if (audio) {
    audio.addEventListener('timeupdate', tickTime);
    audio.addEventListener('loadedmetadata', tickTime);
    audio.addEventListener('ended', function () {
      if (state.idx < tracks.length - 1) pick(state.idx + 1, true);
      else pause();
    });
  }

  /* ---------- 起步 ---------- */
  fit();
  tickTime();
  if (tracks.length) pick(0, false);
  requestAnimationFrame(loop);
})();
