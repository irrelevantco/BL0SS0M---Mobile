/* ============================================
   BL0SS0M — UI Controller (PWA)
   In-app error display
   ============================================ */

(function () {
  'use strict';

  var engine = new BlossomEngine();
  console.log('[BL0SS0M UI] Initializing PWA');

  // ---- DOM References ----
  var dropZone = document.getElementById('dropZone');
  var fileInput = document.getElementById('fileInput');
  var browseBtn = document.getElementById('browseBtn');
  var waveformSection = document.getElementById('waveformSection');
  var waveformCanvas = document.getElementById('waveformCanvas');
  var waveformCtx = waveformCanvas.getContext('2d');
  var playBtn = document.getElementById('playBtn');
  var playIcon = document.getElementById('playIcon');
  var pauseIcon = document.getElementById('pauseIcon');
  var stopBtn = document.getElementById('stopBtn');
  var newFileBtn = document.getElementById('newFileBtn');
  var fileName = document.getElementById('fileName');
  var fileInfo = document.getElementById('fileInfo');
  var timeDisplay = document.getElementById('timeDisplay');
  var bypassBtn = document.getElementById('bypassBtn');
  var exportBar = document.getElementById('exportBar');
  var exportBtn = document.getElementById('exportBtn');
  var sampleRateSelect = document.getElementById('sampleRate');
  var bitDepthSelect = document.getElementById('bitDepth');
  var processingOverlay = document.getElementById('processingOverlay');

  // Bloom knob
  var bloomKnobContainer = document.getElementById('bloomKnobContainer');
  var bloomCanvas = document.getElementById('bloomKnob');
  var bloomValue = document.getElementById('bloomValue');

  // Analysis display
  var analysisPanel = document.getElementById('analysisPanel');
  var analysisStatus = document.getElementById('analysisStatus');
  var analysisRMS = document.getElementById('analysisRMS');
  var analysisPeak = document.getElementById('analysisPeak');
  var analysisLUFS = document.getElementById('analysisLUFS');
  var analysisDynamic = document.getElementById('analysisDynamic');
  var analysisSections = document.getElementById('analysisSections');
  var analysisVerdict = document.getElementById('analysisVerdict');

  // Live correction display
  var corrLow = document.getElementById('corrLow');
  var corrMud = document.getElementById('corrMud');
  var corrPresence = document.getElementById('corrPresence');
  var corrAir = document.getElementById('corrAir');
  var corrComp = document.getElementById('corrComp');

  // Spectrum canvas
  var spectrumCanvas = document.getElementById('spectrumCanvas');
  var spectrumCtx = spectrumCanvas ? spectrumCanvas.getContext('2d') : null;

  // Readouts
  var grReadout = document.getElementById('grReadout');
  var lufsReadout = document.getElementById('lufsReadout');
  var peakReadout = document.getElementById('peakReadout');

  // Meter canvases
  var inputMeterCanvas = document.getElementById('inputMeter');
  var outputMeterCanvas = document.getElementById('outputMeter');
  var inputMeterCtx = inputMeterCanvas.getContext('2d');
  var outputMeterCtx = outputMeterCanvas.getContext('2d');

  // VHS overlay
  var vhsOverlay = document.getElementById('vhsOverlay');

  // State
  var bloomVal = 0.5;
  var activeKnob = false;
  var knobStartY = 0;
  var knobStartValue = 0;
  var audioLoaded = false;
  var animFrame = null;
  var vhsTrackingY = 0;
  var vhsGlitchTimer = 0;
  var vhsFrameCount = 0;

  // ============ IN-APP ERROR DISPLAY ============
  // Shows errors inside the drop zone instead of using alert()

  function showError(message) {
    console.error('[BL0SS0M] Error:', message);
    // Reset UI to drop zone
    dropZone.classList.remove('hidden');
    waveformSection.classList.add('hidden');
    exportBar.classList.add('hidden');
    if (analysisPanel) analysisPanel.classList.add('hidden');
    processingOverlay.classList.add('hidden');
    audioLoaded = false;

    // Show error in the drop zone text
    var dropText = dropZone.querySelector('.drop-text');
    var dropSub = dropZone.querySelector('.drop-sub');
    if (dropText) dropText.textContent = 'Error loading file';
    if (dropSub) dropSub.textContent = message;

    // Reset text after 5 seconds
    setTimeout(function () {
      if (dropText) dropText.textContent = 'Drop your track';
      if (dropSub) dropSub.textContent = 'WAV \u00B7 MP3 \u00B7 FLAC \u00B7 AAC \u00B7 M4A';
    }, 5000);
  }

  // ============ BLOOM FLOWER KNOB ============

  function drawBloomKnob() {
    if (!bloomCanvas) return;
    var size = 160;
    var dpr = window.devicePixelRatio || 1;
    bloomCanvas.width = size * dpr;
    bloomCanvas.height = size * dpr;
    bloomCanvas.style.width = size + 'px';
    bloomCanvas.style.height = size + 'px';
    var ctx = bloomCanvas.getContext('2d');
    ctx.scale(dpr, dpr);

    var cx = size / 2;
    var cy = size / 2;
    var val = bloomVal;

    ctx.clearRect(0, 0, size, size);

    var outerR = size * 0.44;
    var startAngle = (225 * Math.PI) / 180;
    var sweep = 270;
    var endAngle = startAngle - (sweep * Math.PI) / 180;
    var valueAngle = startAngle - (val * sweep * Math.PI) / 180;

    ctx.beginPath();
    ctx.arc(cx, cy, outerR, startAngle, endAngle, true);
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#2a2224';
    ctx.lineCap = 'round';
    ctx.stroke();

    if (val > 0.005) {
      ctx.beginPath();
      ctx.arc(cx, cy, outerR, startAngle, valueAngle, true);
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#d4a0aa';
      ctx.lineCap = 'round';
      ctx.shadowColor = '#d4a0aa';
      ctx.shadowBlur = 10;
      ctx.stroke();
      ctx.shadowBlur = 0;
    }

    for (var i = 0; i <= 4; i++) {
      var tickAngle = startAngle - (i * 0.25 * sweep * Math.PI) / 180;
      var tx1 = cx + Math.cos(tickAngle) * (outerR + 5);
      var ty1 = cy + Math.sin(tickAngle) * (outerR + 5);
      var tx2 = cx + Math.cos(tickAngle) * (outerR + 9);
      var ty2 = cy + Math.sin(tickAngle) * (outerR + 9);
      ctx.beginPath();
      ctx.moveTo(tx1, ty1);
      ctx.lineTo(tx2, ty2);
      ctx.lineWidth = 1;
      ctx.strokeStyle = '#4a3e40';
      ctx.stroke();
    }

    var petalCount = 5;
    var innerR = size * 0.30;
    var petalLength = 12 + val * 18;
    var petalWidth = 7 + val * 5;
    var petalOpacity = 0.3 + val * 0.6;

    for (var p = 0; p < petalCount; p++) {
      var angle = (p * 2 * Math.PI) / petalCount - Math.PI / 2;
      ctx.save();
      ctx.translate(cx + Math.cos(angle) * (innerR * 0.35), cy + Math.sin(angle) * (innerR * 0.35));
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.ellipse(petalLength / 2, 0, petalLength / 2, petalWidth / 2, 0, 0, Math.PI * 2);
      ctx.fillStyle = p % 2 === 0
        ? 'rgba(212,160,170,' + petalOpacity + ')'
        : 'rgba(160,112,120,' + petalOpacity + ')';
      if (audioLoaded && engine.isPlaying) {
        ctx.shadowColor = 'rgba(212,160,170,0.4)';
        ctx.shadowBlur = 6 + val * 8;
      }
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.restore();
    }

    var centerR = 8 + val * 4;
    ctx.beginPath();
    ctx.arc(cx, cy, centerR, 0, Math.PI * 2);
    var centerGrad = ctx.createRadialGradient(cx - 2, cy - 2, 1, cx, cy, centerR);
    centerGrad.addColorStop(0, '#f0c4ce');
    centerGrad.addColorStop(0.5, '#d4a0aa');
    centerGrad.addColorStop(1, '#8a6068');
    ctx.fillStyle = centerGrad;
    if (audioLoaded && engine.isPlaying) {
      ctx.shadowColor = '#e8b4bc';
      ctx.shadowBlur = 12 + val * 10;
    }
    ctx.fill();
    ctx.shadowBlur = 0;

    var indX = cx + Math.cos(valueAngle) * (innerR * 0.8);
    var indY = cy + Math.sin(valueAngle) * (innerR * 0.8);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(indX, indY);
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(240,196,206,0.6)';
    ctx.lineCap = 'round';
    ctx.stroke();

    if (bloomValue) bloomValue.textContent = Math.round(val * 100) + '%';
  }

  // ============ KNOB INTERACTION ============

  document.addEventListener('mousedown', function (e) {
    if (!e.target.closest('#bloomKnobContainer')) return;
    activeKnob = true;
    knobStartY = e.clientY;
    knobStartValue = bloomVal;
    document.body.style.cursor = 'grabbing';
    e.preventDefault();
  });

  document.addEventListener('mousemove', function (e) {
    if (!activeKnob) return;
    var dy = knobStartY - e.clientY;
    var newVal = knobStartValue + dy * 0.004;
    bloomVal = Math.max(0, Math.min(1, newVal));
    drawBloomKnob();
    engine.setBloom(bloomVal);
  });

  document.addEventListener('mouseup', function () {
    if (activeKnob) { activeKnob = false; document.body.style.cursor = ''; }
  });

  document.addEventListener('touchstart', function (e) {
    var touch = e.touches[0];
    if (!touch.target.closest('#bloomKnobContainer')) return;
    activeKnob = true;
    knobStartY = touch.clientY;
    knobStartValue = bloomVal;
    e.preventDefault();
  }, { passive: false });

  document.addEventListener('touchmove', function (e) {
    if (!activeKnob) return;
    var dy = knobStartY - e.touches[0].clientY;
    bloomVal = Math.max(0, Math.min(1, knobStartValue + dy * 0.004));
    drawBloomKnob();
    engine.setBloom(bloomVal);
    e.preventDefault();
  }, { passive: false });

  document.addEventListener('touchend', function () { activeKnob = false; });

  if (bloomKnobContainer) {
    bloomKnobContainer.addEventListener('dblclick', function () {
      bloomVal = 0.5;
      drawBloomKnob();
      engine.setBloom(0.5);
    });
  }

  // ============ ANALYSIS DISPLAY ============

  function showAnalysis(analysis) {
    if (!analysisPanel) return;
    analysisPanel.classList.remove('hidden');

    if (analysisStatus) analysisStatus.textContent = 'ANALYZED';
    if (analysisRMS) analysisRMS.textContent = analysis.globalRMSdB.toFixed(1) + ' dB';
    if (analysisPeak) analysisPeak.textContent = analysis.globalPeakdB.toFixed(1) + ' dB';
    if (analysisLUFS) analysisLUFS.textContent = analysis.currentLUFS.toFixed(1) + ' LUFS';
    if (analysisDynamic) analysisDynamic.textContent = analysis.dynamicRange.toFixed(1) + ' dB';
    if (analysisSections) analysisSections.textContent = analysis.numSections;

    if (analysisVerdict) {
      var verdicts = [];
      if (analysis.currentLUFS < -20) verdicts.push('Quiet mix \u2014 boosting');
      else if (analysis.currentLUFS > -10) verdicts.push('Hot mix \u2014 taming');
      if (analysis.needsBrightening) verdicts.push('Adding air');
      if (analysis.needsTaming) verdicts.push('Smoothing highs');
      if (analysis.crestFactor < 6) verdicts.push('Gentle touch');
      if (analysis.crestFactor > 18) verdicts.push('Leveling dynamics');
      if (verdicts.length === 0) verdicts.push('Balanced mix');
      analysisVerdict.textContent = verdicts.join(' \u00B7 ');
    }
  }

  engine.onAnalysisComplete = function (analysis) { showAnalysis(analysis); };

  // ============ LIVE CORRECTIONS DISPLAY ============

  function updateLiveCorrections(corr) {
    if (corrLow) {
      var v = corr.lowGain;
      corrLow.textContent = (v >= 0 ? '+' : '') + v.toFixed(1);
      corrLow.className = 'corr-value ' + (v > 0.5 ? 'boost' : v < -0.5 ? 'cut' : 'neutral');
    }
    if (corrMud) {
      var v2 = corr.mudGain;
      corrMud.textContent = (v2 >= 0 ? '+' : '') + v2.toFixed(1);
      corrMud.className = 'corr-value ' + (v2 > 0.5 ? 'boost' : v2 < -0.5 ? 'cut' : 'neutral');
    }
    if (corrPresence) {
      var v3 = corr.presenceGain;
      corrPresence.textContent = (v3 >= 0 ? '+' : '') + v3.toFixed(1);
      corrPresence.className = 'corr-value ' + (v3 > 0.5 ? 'boost' : v3 < -0.5 ? 'cut' : 'neutral');
    }
    if (corrAir) {
      var v4 = corr.airGain;
      corrAir.textContent = (v4 >= 0 ? '+' : '') + v4.toFixed(1);
      corrAir.className = 'corr-value ' + (v4 > 0.5 ? 'boost' : v4 < -0.5 ? 'cut' : 'neutral');
    }
    if (corrComp) {
      corrComp.textContent = corr.compThreshold.toFixed(0) + ' / ' + corr.compRatio.toFixed(1);
    }
  }

  engine.onLiveUpdate = function (corr) { updateLiveCorrections(corr); };

  // ============ SPECTRUM ANALYZER ============

  function drawSpectrum() {
    if (!spectrumCanvas || !spectrumCtx) return;
    var data = engine.getLiveSpectrum();
    if (!data) return;

    var dpr = window.devicePixelRatio || 1;
    var rect = spectrumCanvas.getBoundingClientRect();
    spectrumCanvas.width = rect.width * dpr;
    spectrumCanvas.height = rect.height * dpr;
    spectrumCtx.scale(dpr, dpr);

    var w = rect.width;
    var h = rect.height;

    spectrumCtx.clearRect(0, 0, w, h);
    spectrumCtx.fillStyle = 'rgba(26,21,23,0.8)';
    spectrumCtx.fillRect(0, 0, w, h);

    spectrumCtx.strokeStyle = 'rgba(58,46,48,0.3)';
    spectrumCtx.lineWidth = 0.5;
    for (var g = 1; g < 4; g++) {
      var gy = (g / 4) * h;
      spectrumCtx.beginPath();
      spectrumCtx.moveTo(0, gy);
      spectrumCtx.lineTo(w, gy);
      spectrumCtx.stroke();
    }

    var freqLabels = [100, 500, 1000, 3000, 10000];
    spectrumCtx.font = '7px "Courier Prime", monospace';
    spectrumCtx.fillStyle = '#4a3e40';
    freqLabels.forEach(function (freq) {
      var logPos = Math.log2(freq / 20) / Math.log2(20000 / 20);
      var x = logPos * w;
      spectrumCtx.fillText(freq >= 1000 ? (freq / 1000) + 'k' : freq + '', x - 6, h - 3);
    });

    var sr = 44100;
    var binCount = data.length;
    var minDb = -90;
    var maxDb = -20;

    spectrumCtx.beginPath();
    for (var x = 0; x < w; x++) {
      var logPos = x / w;
      var freq = 20 * Math.pow(20000 / 20, logPos);
      var binIndex = Math.round(freq / (sr / 2) * binCount);
      var clampedBin = Math.min(binCount - 1, Math.max(0, binIndex));
      var db = data[clampedBin];
      var normalized = Math.max(0, Math.min(1, (db - minDb) / (maxDb - minDb)));
      var y = h - (normalized * h * 0.85);
      if (x === 0) spectrumCtx.moveTo(x, y);
      else spectrumCtx.lineTo(x, y);
    }
    spectrumCtx.lineTo(w, h);
    spectrumCtx.closePath();

    var grad = spectrumCtx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, 'rgba(212,160,170,0.4)');
    grad.addColorStop(0.5, 'rgba(212,160,170,0.15)');
    grad.addColorStop(1, 'rgba(212,160,170,0.02)');
    spectrumCtx.fillStyle = grad;
    spectrumCtx.fill();

    spectrumCtx.beginPath();
    for (var x2 = 0; x2 < w; x2++) {
      var logPos2 = x2 / w;
      var freq2 = 20 * Math.pow(20000 / 20, logPos2);
      var binIndex2 = Math.round(freq2 / (sr / 2) * binCount);
      var clampedBin2 = Math.min(binCount - 1, Math.max(0, binIndex2));
      var db2 = data[clampedBin2];
      var normalized2 = Math.max(0, Math.min(1, (db2 - minDb) / (maxDb - minDb)));
      var y2 = h - (normalized2 * h * 0.85);
      if (x2 === 0) spectrumCtx.moveTo(x2, y2);
      else spectrumCtx.lineTo(x2, y2);
    }
    spectrumCtx.strokeStyle = 'rgba(240,196,206,0.7)';
    spectrumCtx.lineWidth = 1.5;
    spectrumCtx.stroke();

    spectrumCtx.beginPath();
    spectrumCtx.setLineDash([3, 3]);
    var targetPoints = [
      { freq: 40, db: -3 }, { freq: 100, db: 2 }, { freq: 250, db: -2.5 },
      { freq: 800, db: 0 }, { freq: 3000, db: 3 }, { freq: 5000, db: 2 },
      { freq: 10000, db: 1.5 }, { freq: 16000, db: -1 }
    ];
    var targetBaseline = h * 0.5;
    targetPoints.forEach(function (pt, idx) {
      var logPos3 = Math.log2(pt.freq / 20) / Math.log2(20000 / 20);
      var x3 = logPos3 * w;
      var y3 = targetBaseline - (pt.db / 10) * h * 0.3;
      if (idx === 0) spectrumCtx.moveTo(x3, y3);
      else spectrumCtx.lineTo(x3, y3);
    });
    spectrumCtx.strokeStyle = 'rgba(138,96,104,0.5)';
    spectrumCtx.lineWidth = 1;
    spectrumCtx.stroke();
    spectrumCtx.setLineDash([]);
  }

  // ============ VHS OVERLAY ============

  function animateVHS() {
    if (!vhsOverlay) return;
    vhsFrameCount++;
    if (vhsFrameCount % 3 !== 0) return;

    var canvas = vhsOverlay;
    var ctx = canvas.getContext('2d');
    var dpr = window.devicePixelRatio || 1;
    var rect = canvas.parentElement.getBoundingClientRect();

    var targetW = Math.round(rect.width * dpr);
    var targetH = Math.round(rect.height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
      canvas.style.width = rect.width + 'px';
      canvas.style.height = rect.height + 'px';
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var w = rect.width;
    var h = rect.height;
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(0,0,0,0.03)';
    for (var y = 0; y < h; y += 4) {
      ctx.fillRect(0, y, w, 1);
    }

    vhsTrackingY += 1.2;
    if (vhsTrackingY > h + 20) vhsTrackingY = -20;
    ctx.fillStyle = 'rgba(255,255,255,0.04)';
    ctx.fillRect(0, vhsTrackingY, w, 3);
    ctx.fillStyle = 'rgba(255,255,255,0.02)';
    ctx.fillRect(0, vhsTrackingY - 8, w, 20);

    vhsGlitchTimer++;
    if (vhsGlitchTimer > 120 && Math.random() < 0.03) {
      var glitchY = Math.random() * h;
      var glitchH = 2 + Math.random() * 6;
      ctx.fillStyle = 'rgba(212,160,170,0.06)';
      ctx.fillRect(0, glitchY, w, glitchH);
      if (vhsGlitchTimer > 180) vhsGlitchTimer = 0;
    }

    var vigGrad = ctx.createRadialGradient(w / 2, h / 2, h * 0.3, w / 2, h / 2, h * 0.8);
    vigGrad.addColorStop(0, 'rgba(0,0,0,0)');
    vigGrad.addColorStop(1, 'rgba(0,0,0,0.15)');
    ctx.fillStyle = vigGrad;
    ctx.fillRect(0, 0, w, h);
  }

  // ============ METERS ============

  function drawMeter(ctx, canvas, level) {
    var w = canvas.width;
    var h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#1a1517';
    ctx.fillRect(0, 0, w, h);

    var minDb = -48, maxDb = 0;
    var fraction = (Math.max(minDb, Math.min(maxDb, level)) - minDb) / (maxDb - minDb);
    var barHeight = fraction * h;

    var grad = ctx.createLinearGradient(0, h, 0, 0);
    grad.addColorStop(0, '#4a8c5c');
    grad.addColorStop(0.5, '#d4a040');
    grad.addColorStop(0.85, '#c45050');
    grad.addColorStop(1, '#ff3030');
    ctx.fillStyle = grad;
    ctx.fillRect(0, h - barHeight, w, barHeight);

    for (var i = 1; i < 12; i++) {
      ctx.fillStyle = '#0e0c0d';
      ctx.fillRect(0, (i / 12) * h, w, 1);
    }
  }

  // ============ WAVEFORM ============

  function drawWaveform() {
    var data = engine.getWaveformData();
    if (!data) return;

    var dpr = window.devicePixelRatio || 1;
    var rect = waveformCanvas.getBoundingClientRect();
    waveformCanvas.width = rect.width * dpr;
    waveformCanvas.height = rect.height * dpr;
    waveformCtx.scale(dpr, dpr);

    var w = rect.width;
    var h = rect.height;
    var mid = h / 2;

    waveformCtx.clearRect(0, 0, w, h);

    waveformCtx.beginPath();
    waveformCtx.moveTo(0, mid);
    waveformCtx.lineTo(w, mid);
    waveformCtx.strokeStyle = '#2a2224';
    waveformCtx.lineWidth = 1;
    waveformCtx.stroke();

    var sectionEnergies = engine.getSectionEnergies();
    var duration = engine.getDuration();
    var progress = duration > 0 ? engine.getCurrentTime() / duration : 0;

    var barW = w / data.length;
    for (var i = 0; i < data.length; i++) {
      var amp = data[i] * mid * 0.9;
      var x = i * barW;
      var barProgress = i / data.length;

      if (barProgress < progress) {
        waveformCtx.fillStyle = '#f0c4ce';
      } else if (sectionEnergies) {
        var barTime = barProgress * duration;
        var color = '#4a3e40';
        for (var s = 0; s < sectionEnergies.length; s++) {
          var sec = sectionEnergies[s];
          if (barTime >= sec.startTime && barTime < sec.endTime) {
            var intensity = Math.max(0, Math.min(1, (sec.rmsdB + 40) / 30));
            color = 'rgb(' + Math.floor(74 + intensity * 40) + ',' + Math.floor(62 + intensity * 10) + ',' + Math.floor(64 + intensity * 20) + ')';
            break;
          }
        }
        waveformCtx.fillStyle = color;
      } else {
        waveformCtx.fillStyle = '#4a3e40';
      }

      waveformCtx.fillRect(x, mid - amp, Math.max(1, barW - 0.5), amp * 2);
    }
  }

  // ============ ANIMATION LOOP ============

  function animate() {
    animFrame = requestAnimationFrame(animate);
    animateVHS();
    drawBloomKnob();

    if (engine.isPlaying) {
      drawMeter(inputMeterCtx, inputMeterCanvas, engine.getInputLevel());
      drawMeter(outputMeterCtx, outputMeterCanvas, engine.getOutputLevel());

      grReadout.textContent = Math.abs(engine.getGainReduction()).toFixed(1) + ' dB';
      var lufs = engine.getLUFS();
      lufsReadout.textContent = (lufs > -100 ? lufs.toFixed(1) : '\u2014') + ' LUFS';
      var peak = engine.getPeakLevel();
      peakReadout.textContent = (peak > -100 ? peak.toFixed(1) : '\u2014') + ' dB';

      timeDisplay.textContent = formatTime(engine.getCurrentTime()) + ' / ' + formatTime(engine.getDuration());
      drawWaveform();
      drawSpectrum();
    }
  }

  function formatTime(seconds) {
    var m = Math.floor(seconds / 60);
    var s = Math.floor(seconds % 60);
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  // ============ FILE LOADING ============

  // Drag and drop
  dropZone.addEventListener('dragover', function (e) { e.preventDefault(); dropZone.classList.add('drag-over'); });
  dropZone.addEventListener('dragleave', function () { dropZone.classList.remove('drag-over'); });
  dropZone.addEventListener('drop', function (e) {
    e.preventDefault();
    dropZone.classList.remove('drag-over');
    if (e.dataTransfer.files[0]) {
      console.log('[BL0SS0M UI] File dropped:', e.dataTransfer.files[0].name);
      loadAudioFromFile(e.dataTransfer.files[0]);
    }
  });

  // Browse button
  browseBtn.addEventListener('click', function () {
    fileInput.click();
  });

  // HTML file input change (browser path)
  fileInput.addEventListener('change', function () {
    if (fileInput.files[0]) {
      console.log('[BL0SS0M UI] File selected via input:', fileInput.files[0].name);
      loadAudioFromFile(fileInput.files[0]);
    }
  });

  // ============ FILE LOADING (File API) ============

  async function loadAudioFromFile(file) {
    try {
      showLoadingState('Loading ' + file.name + '...');

      console.log('[BL0SS0M UI] Loading file:', file.name, file.size, 'bytes, type:', file.type);

      // Ensure AudioContext is initialized with a user gesture
      await engine.init();

      showLoadingState('Decoding audio...');

      var info = await engine.loadFile(file);
      console.log('[BL0SS0M UI] Audio loaded successfully:', info.name, info.duration, 'seconds');

      onAudioLoaded(info);

    } catch (err) {
      console.error('[BL0SS0M UI] Browser load failed:', err);
      showError(err.message || 'Failed to load audio file');
    }
  }

  // ============ COMMON POST-LOAD HANDLER ============

  function showLoadingState(text) {
    if (analysisStatus) analysisStatus.textContent = 'LOADING...';
    processingOverlay.classList.remove('hidden');
    var processingText = processingOverlay.querySelector('.processing-text');
    if (processingText) processingText.textContent = text || 'Loading...';
  }

  async function onAudioLoaded(info) {
    audioLoaded = true;

    fileName.textContent = info.name;
    fileInfo.textContent = info.channels + 'ch \u00B7 ' + info.sampleRate + 'Hz \u00B7 ' + (info.size / (1024 * 1024)).toFixed(1) + 'MB';
    timeDisplay.textContent = '0:00 / ' + formatTime(info.duration);

    dropZone.classList.add('hidden');
    waveformSection.classList.remove('hidden');
    exportBar.classList.remove('hidden');

    // Draw waveform immediately
    drawWaveform();

    // Run analysis
    showLoadingState('Analyzing track...');
    if (analysisStatus) analysisStatus.textContent = 'ANALYZING...';

    try {
      await engine.analyzeTrack();
      drawWaveform();
    } catch (err) {
      console.warn('[BL0SS0M UI] Analysis failed (non-fatal):', err);
    }

    // Hide processing overlay
    processingOverlay.classList.add('hidden');
    var processingText = processingOverlay.querySelector('.processing-text');
    if (processingText) processingText.textContent = 'Mastering...';

    console.log('[BL0SS0M UI] File fully loaded and analyzed');
  }

  // ============ TRANSPORT ============

  playBtn.addEventListener('click', togglePlay);
  function togglePlay() {
    if (!audioLoaded) return;
    if (engine.isPlaying) { engine.pause(); showPlayState(); }
    else { engine.play(); showPauseState(); }
  }

  function stopPlayback() {
    if (!audioLoaded) return;
    engine.stop();
    engine.pauseOffset = 0;
    showPlayState();
    timeDisplay.textContent = '0:00 / ' + formatTime(engine.getDuration());
    drawWaveform();
    drawMeter(inputMeterCtx, inputMeterCanvas, -60);
    drawMeter(outputMeterCtx, outputMeterCanvas, -60);
    grReadout.textContent = '0.0 dB';
  }

  function resetToBeginning() { if (!audioLoaded) return; engine.resetToStart(); drawWaveform(); }

  if (stopBtn) stopBtn.addEventListener('click', stopPlayback);

  function showPlayState() { playIcon.classList.remove('hidden'); pauseIcon.classList.add('hidden'); }
  function showPauseState() { playIcon.classList.add('hidden'); pauseIcon.classList.remove('hidden'); }

  engine.onPlaybackEnd = function () { showPlayState(); drawWaveform(); };

  waveformCanvas.addEventListener('click', function (e) {
    if (!audioLoaded) return;
    var rect = waveformCanvas.getBoundingClientRect();
    engine.seek(((e.clientX - rect.left) / rect.width) * engine.getDuration());
    drawWaveform();
  });

  // Touch seek support for mobile
  waveformCanvas.addEventListener('touchend', function (e) {
    if (!audioLoaded) return;
    e.preventDefault();
    var touch = e.changedTouches[0];
    var rect = waveformCanvas.getBoundingClientRect();
    engine.seek(((touch.clientX - rect.left) / rect.width) * engine.getDuration());
    drawWaveform();
  }, { passive: false });

  newFileBtn.addEventListener('click', function () {
    engine.stop();
    audioLoaded = false;
    dropZone.classList.remove('hidden');
    waveformSection.classList.add('hidden');
    exportBar.classList.add('hidden');
    if (analysisPanel) analysisPanel.classList.add('hidden');
    showPlayState();
    grReadout.textContent = '0.0 dB';
    lufsReadout.textContent = '\u2014 LUFS';
    peakReadout.textContent = '\u2014 dB';
    drawMeter(inputMeterCtx, inputMeterCanvas, -60);
    drawMeter(outputMeterCtx, outputMeterCanvas, -60);
    fileInput.value = '';
  });

  // Bypass
  var isBypassed = false;
  bypassBtn.addEventListener('click', function () {
    isBypassed = !isBypassed;
    bypassBtn.classList.toggle('active', isBypassed);
    engine.setBypassed(isBypassed);
  });

  // ============ MOBILE DETECTION ============

  function isMobile() {
    return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  }

  function isIOS() {
    return /iPhone|iPad|iPod/i.test(navigator.userAgent);
  }

  function isAndroid() {
    return /Android/i.test(navigator.userAgent);
  }

  // ============ MOBILE SAVE MODAL ============

  var mobileSaveModal = document.getElementById('mobileSaveModal');
  var mobileSaveContent = document.getElementById('mobileSaveContent');
  var closeSaveModal = document.getElementById('closeSaveModal');

  if (closeSaveModal) {
    closeSaveModal.addEventListener('click', function () {
      if (mobileSaveModal) mobileSaveModal.classList.add('hidden');
    });
  }

  if (mobileSaveModal) {
    mobileSaveModal.addEventListener('click', function (e) {
      if (e.target === mobileSaveModal) mobileSaveModal.classList.add('hidden');
    });
  }

  function showMobileSaveModal(blob, defaultName) {
    if (!mobileSaveModal || !mobileSaveContent) return;

    var objectUrl = URL.createObjectURL(blob);

    if (isIOS()) {
      mobileSaveContent.innerHTML =
        '<div class="save-instructions">' +
        '<div class="save-step">' +
        '<span class="save-step-num">1</span>' +
        '<span class="save-step-text">Tap the button below to open the file</span>' +
        '</div>' +
        '<div class="save-step">' +
        '<span class="save-step-num">2</span>' +
        '<span class="save-step-text">Tap &amp; hold the audio player that appears, then tap <strong>Share</strong></span>' +
        '</div>' +
        '<div class="save-step">' +
        '<span class="save-step-num">3</span>' +
        '<span class="save-step-text">Choose <strong>Save to Files</strong> to keep it on your device</span>' +
        '</div>' +
        '<a href="' + objectUrl + '" target="_blank" class="mobile-open-btn">OPEN FILE</a>' +
        '<p class="save-note">File: ' + defaultName + '</p>' +
        '</div>';
    } else if (isAndroid()) {
      mobileSaveContent.innerHTML =
        '<div class="save-instructions">' +
        '<div class="save-step">' +
        '<span class="save-step-num">1</span>' +
        '<span class="save-step-text">Tap the button below to download</span>' +
        '</div>' +
        '<div class="save-step">' +
        '<span class="save-step-num">2</span>' +
        '<span class="save-step-text">If prompted, tap <strong>Download</strong> or <strong>Save</strong> in your browser</span>' +
        '</div>' +
        '<div class="save-step">' +
        '<span class="save-step-num">3</span>' +
        '<span class="save-step-text">Find the file in your <strong>Downloads</strong> folder</span>' +
        '</div>' +
        '<a href="' + objectUrl + '" download="' + defaultName + '" class="mobile-open-btn">DOWNLOAD FILE</a>' +
        '<p class="save-note">File: ' + defaultName + '</p>' +
        '</div>';
    } else {
      // Desktop fallback (should not normally reach here)
      var a = document.createElement('a');
      a.href = objectUrl;
      a.download = defaultName;
      a.click();
      setTimeout(function () { URL.revokeObjectURL(objectUrl); }, 10000);
      return;
    }

    mobileSaveModal.classList.remove('hidden');

    // Clean up object URL after a delay
    setTimeout(function () { URL.revokeObjectURL(objectUrl); }, 120000);
  }

  // ============ EXPORT HANDLER ============

  exportBtn.addEventListener('click', async function () {
    if (!audioLoaded) return;
    processingOverlay.classList.remove('hidden');
    var processingText = processingOverlay.querySelector('.processing-text');
    if (processingText) processingText.textContent = 'Exporting WAV...';

    try {
      await new Promise(function (r) { setTimeout(r, 50); });

      var blob = await engine.exportWAV(sampleRateSelect.value, bitDepthSelect.value);
      var defaultName = fileName.textContent.replace(/\.[^.]+$/, '') + '_MASTERED.wav';

      // Try Web Share API first (best on iOS/Android)
      if (isMobile() && navigator.canShare && navigator.share) {
        var shareFile = new File([blob], defaultName, { type: 'audio/wav' });
        if (navigator.canShare({ files: [shareFile] })) {
          processingOverlay.classList.add('hidden');
          if (processingText) processingText.textContent = 'Mastering...';
          try {
            await navigator.share({
              files: [shareFile],
              title: 'BL0SS0M Mastered Track',
              text: defaultName
            });
            return;
          } catch (shareErr) {
            // User cancelled or share failed — fall through to modal
            if (shareErr.name === 'AbortError') return;
            console.warn('[BL0SS0M UI] Web Share failed, falling back:', shareErr);
          }
        }
      }

      // Mobile fallback: show save modal with instructions
      if (isMobile()) {
        processingOverlay.classList.add('hidden');
        if (processingText) processingText.textContent = 'Mastering...';
        showMobileSaveModal(blob, defaultName);
        return;
      }

      // Desktop: standard anchor download
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = defaultName;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('[BL0SS0M UI] Export failed:', err);
      showError('Export failed: ' + (err.message || 'Unknown error'));
    }
    processingOverlay.classList.add('hidden');
    if (processingText) processingText.textContent = 'Mastering...';
  });

  // ============ KEYBOARD SHORTCUTS ============

  document.addEventListener('keydown', function (e) {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
    switch (e.key) {
      case ' ': e.preventDefault(); togglePlay(); break;
      case 'Enter': e.preventDefault(); resetToBeginning(); break;
      case 'Escape': e.preventDefault(); stopPlayback(); break;
      case 'b': case 'B': bypassBtn.click(); break;
      case 'e': case 'E': if (audioLoaded) exportBtn.click(); break;
    }
  });

  // ============ INIT ============

  function init() {
    drawBloomKnob();
    drawMeter(inputMeterCtx, inputMeterCanvas, -60);
    drawMeter(outputMeterCtx, outputMeterCanvas, -60);
    animate();
    console.log('[BL0SS0M UI] App initialized');
  }

  window.addEventListener('resize', function () {
    drawBloomKnob();
    if (audioLoaded) drawWaveform();
  });

  init();
})();
