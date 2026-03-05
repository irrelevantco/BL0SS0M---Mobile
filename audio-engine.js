/* ============================================
   BL0SS0M — Adaptive Mastering
   Single BLOOM knob — multipressor blend
   Real-time FFT analyzer → adaptive chain
   by iRRELEVANT CO.
   ============================================ */

class BlossomEngine {
  constructor() {
    this.audioContext = null;
    this.sourceNode = null;
    this.audioBuffer = null;
    this.isPlaying = false;
    this.isBypassed = false;
    this.startTime = 0;
    this.pauseOffset = 0;

    // Pre-scan analysis result
    this.analysis = null;

    // Single unified control
    this.bloomAmount = 0.5;

    // Live processing nodes
    this._liveNodes = null;

    // Real-time analyzer for live modulation
    this._analyzerTimer = null;
    this._liveSpectrum = null;

    // Target curve
    this._targetCurve = {
      sub:      { freq: 40,    targetRel: -3 },
      bass:     { freq: 100,   targetRel: 2 },
      lowMid:   { freq: 250,   targetRel: -2.5 },
      mid:      { freq: 800,   targetRel: 0 },
      presence: { freq: 3000,  targetRel: 3 },
      clarity:  { freq: 5000,  targetRel: 2 },
      air:      { freq: 10000, targetRel: 1.5 },
      brilliance:{ freq: 16000, targetRel: -1 }
    };

    // Metering
    this.inputAnalyser = null;
    this.outputAnalyser = null;
    this.compressor = null;
    this.peakLevel = -60;
    this.lufsEstimate = -14;

    // Live correction state
    this.liveCorrections = {
      lowGain: 0,
      mudGain: 0,
      presenceGain: 0,
      airGain: 0,
      compThreshold: -18,
      compRatio: 2.0,
      inputGain: 1.0
    };

    this.onPlaybackEnd = null;
    this.onAnalysisComplete = null;
    this.onLiveUpdate = null;
  }

  async init() {
    try {
      this.audioContext = new (window.AudioContext || window.webkitAudioContext)({
        sampleRate: 44100,
        latencyHint: 'interactive'
      });
      console.log('[BL0SS0M] AudioContext created, state:', this.audioContext.state);
      if (this.audioContext.state === 'suspended') {
        await this.audioContext.resume();
        console.log('[BL0SS0M] AudioContext resumed, state:', this.audioContext.state);
      }
    } catch (err) {
      console.error('[BL0SS0M] Failed to initialize AudioContext:', err);
      throw err;
    }
  }

  // Load from a File object (browser-style)
  async loadFile(file) {
    if (!this.audioContext) await this.init();

    console.log('[BL0SS0M] loadFile called:', file.name, file.size, 'bytes', file.type);

    try {
      console.log('[BL0SS0M] Reading file as ArrayBuffer...');
      var arrayBuffer = await file.arrayBuffer();
      console.log('[BL0SS0M] ArrayBuffer obtained, size:', arrayBuffer.byteLength);

      if (arrayBuffer.byteLength === 0) {
        throw new Error('File is empty (0 bytes)');
      }

      console.log('[BL0SS0M] Decoding audio data...');
      this.audioBuffer = await this._decodeWithFallback(arrayBuffer);
      console.log('[BL0SS0M] Audio decoded successfully:', this.audioBuffer.duration, 'seconds,', this.audioBuffer.numberOfChannels, 'channels');

      this.pauseOffset = 0;
      this.analysis = null;
      return {
        duration: this.audioBuffer.duration,
        sampleRate: this.audioBuffer.sampleRate,
        channels: this.audioBuffer.numberOfChannels,
        name: file.name,
        size: file.size
      };
    } catch (err) {
      console.error('[BL0SS0M] loadFile failed:', err);
      throw err;
    }
  }

  // Load from an ArrayBuffer directly (for Electron IPC path)
  async loadFromBuffer(arrayBuffer, fileName, fileSize) {
    if (!this.audioContext) await this.init();

    console.log('[BL0SS0M] loadFromBuffer called:', fileName, fileSize, 'bytes');

    try {
      if (!arrayBuffer || arrayBuffer.byteLength === 0) {
        throw new Error('Buffer is empty');
      }

      console.log('[BL0SS0M] Decoding audio data from buffer...');
      this.audioBuffer = await this._decodeWithFallback(arrayBuffer);
      console.log('[BL0SS0M] Audio decoded successfully:', this.audioBuffer.duration, 'seconds,', this.audioBuffer.numberOfChannels, 'channels');

      this.pauseOffset = 0;
      this.analysis = null;
      return {
        duration: this.audioBuffer.duration,
        sampleRate: this.audioBuffer.sampleRate,
        channels: this.audioBuffer.numberOfChannels,
        name: fileName,
        size: fileSize
      };
    } catch (err) {
      console.error('[BL0SS0M] loadFromBuffer failed:', err);
      throw err;
    }
  }

  // Decode with multiple attempts — handles Chromium codec quirks
  async _decodeWithFallback(arrayBuffer) {
    // Attempt 1: Standard decodeAudioData with Promise
    try {
      var decoded = await this.audioContext.decodeAudioData(arrayBuffer.slice(0));
      return decoded;
    } catch (err1) {
      console.warn('[BL0SS0M] decodeAudioData attempt 1 failed:', err1.message);
    }

    // Attempt 2: Callback-based decodeAudioData (some Electron versions need this)
    try {
      var decoded2 = await new Promise(function (resolve, reject) {
        this.audioContext.decodeAudioData(
          arrayBuffer.slice(0),
          function (buffer) { resolve(buffer); },
          function (err) { reject(err); }
        );
      }.bind(this));
      return decoded2;
    } catch (err2) {
      console.warn('[BL0SS0M] decodeAudioData attempt 2 failed:', err2.message || err2);
    }

    // Attempt 3: Create a fresh AudioContext and try again
    try {
      console.log('[BL0SS0M] Trying with fresh AudioContext...');
      var freshCtx = new (window.AudioContext || window.webkitAudioContext)();
      var decoded3 = await freshCtx.decodeAudioData(arrayBuffer.slice(0));
      // If this works, replace our context
      this.audioContext.close();
      this.audioContext = freshCtx;
      return decoded3;
    } catch (err3) {
      console.error('[BL0SS0M] All decode attempts failed:', err3);
      throw new Error('Could not decode this audio file. Try converting it to WAV format first.');
    }
  }

  // ============ PRE-SCAN ANALYSIS (NON-BLOCKING) ============

  analyzeTrack() {
    var self = this;
    return new Promise(function (resolve) {
      if (!self.audioBuffer) { resolve(null); return; }

      var buffer = self.audioBuffer;
      var sr = buffer.sampleRate;
      var ch0 = buffer.getChannelData(0);
      var ch1 = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : ch0;
      var length = ch0.length;

      var globalRMS = 0;
      var globalPeak = 0;
      var chunkSize = 65536;
      var currentIndex = 0;

      function processChunk() {
        var end = Math.min(currentIndex + chunkSize, length);
        for (var i = currentIndex; i < end; i++) {
          var mono = (ch0[i] + ch1[i]) * 0.5;
          var abs = Math.abs(mono);
          globalRMS += mono * mono;
          if (abs > globalPeak) globalPeak = abs;
        }
        currentIndex = end;

        if (currentIndex < length) {
          setTimeout(processChunk, 0);
        } else {
          finalize();
        }
      }

      function finalize() {
        globalRMS = Math.sqrt(globalRMS / length);
        var globalRMSdB = globalRMS > 0 ? 20 * Math.log10(globalRMS) : -60;
        var globalPeakdB = globalPeak > 0 ? 20 * Math.log10(globalPeak) : -60;
        var crestFactor = globalPeakdB - globalRMSdB;

        var windowSize = Math.floor(sr * 2);
        var numWindows = Math.floor(length / windowSize);
        var sections = [];

        for (var w = 0; w < numWindows; w++) {
          var start = w * windowSize;
          var secEnd = Math.min(start + windowSize, length);
          var rms = 0, peak = 0, zcr = 0;
          for (var i = start; i < secEnd; i++) {
            var mono = (ch0[i] + ch1[i]) * 0.5;
            rms += mono * mono;
            var abs = Math.abs(mono);
            if (abs > peak) peak = abs;
            if (i > start && ((ch0[i] >= 0) !== (ch0[i - 1] >= 0))) zcr++;
          }
          rms = Math.sqrt(rms / (secEnd - start));
          sections.push({
            startTime: start / sr,
            endTime: secEnd / sr,
            rms: rms,
            rmsdB: rms > 0 ? 20 * Math.log10(rms) : -60,
            peakdB: peak > 0 ? 20 * Math.log10(peak) : -60,
            zcr: zcr / (secEnd - start)
          });
        }

        var avgZCR = sections.reduce(function (a, s) { return a + s.zcr; }, 0) / Math.max(sections.length, 1);
        var currentLUFS = globalRMSdB - 0.691;
        var targetLUFS = -14;
        var lufsCorrection = targetLUFS - currentLUFS;
        var targetGainLinear = Math.pow(10, lufsCorrection / 20);

        self.analysis = {
          globalRMSdB: globalRMSdB,
          globalPeakdB: globalPeakdB,
          crestFactor: crestFactor,
          currentLUFS: currentLUFS,
          targetLUFS: targetLUFS,
          targetGainLinear: Math.max(0.25, Math.min(4.0, targetGainLinear)),
          avgZCR: avgZCR,
          needsBrightening: avgZCR < 0.08,
          needsTaming: avgZCR > 0.15,
          dynamicRange: sections.length > 0
            ? Math.max.apply(null, sections.map(function (s) { return s.rmsdB; })) - Math.min.apply(null, sections.map(function (s) { return s.rmsdB; }))
            : 0,
          sections: sections,
          numSections: sections.length,
          sampleRate: sr
        };

        console.log('[BL0SS0M] Analysis complete:', self.analysis.globalRMSdB.toFixed(1), 'dB RMS,', self.analysis.numSections, 'sections');
        if (self.onAnalysisComplete) self.onAnalysisComplete(self.analysis);
        resolve(self.analysis);
      }

      processChunk();
    });
  }

  // Synchronous analysis for offline export
  _analyzeTrackSync() {
    if (!this.audioBuffer) return null;

    var buffer = this.audioBuffer;
    var sr = buffer.sampleRate;
    var ch0 = buffer.getChannelData(0);
    var ch1 = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : ch0;
    var length = ch0.length;

    var globalRMS = 0, globalPeak = 0;
    for (var i = 0; i < length; i++) {
      var mono = (ch0[i] + ch1[i]) * 0.5;
      var abs = Math.abs(mono);
      globalRMS += mono * mono;
      if (abs > globalPeak) globalPeak = abs;
    }
    globalRMS = Math.sqrt(globalRMS / length);
    var globalRMSdB = globalRMS > 0 ? 20 * Math.log10(globalRMS) : -60;
    var globalPeakdB = globalPeak > 0 ? 20 * Math.log10(globalPeak) : -60;
    var crestFactor = globalPeakdB - globalRMSdB;

    var windowSize = Math.floor(sr * 2);
    var numWindows = Math.floor(length / windowSize);
    var sections = [];

    for (var w = 0; w < numWindows; w++) {
      var start = w * windowSize;
      var end = Math.min(start + windowSize, length);
      var rms = 0, peak = 0, zcr = 0;
      for (var i2 = start; i2 < end; i2++) {
        var mono2 = (ch0[i2] + ch1[i2]) * 0.5;
        rms += mono2 * mono2;
        var abs2 = Math.abs(mono2);
        if (abs2 > peak) peak = abs2;
        if (i2 > start && ((ch0[i2] >= 0) !== (ch0[i2 - 1] >= 0))) zcr++;
      }
      rms = Math.sqrt(rms / (end - start));
      sections.push({
        startTime: start / sr,
        endTime: end / sr,
        rms: rms,
        rmsdB: rms > 0 ? 20 * Math.log10(rms) : -60,
        peakdB: peak > 0 ? 20 * Math.log10(peak) : -60,
        zcr: zcr / (end - start)
      });
    }

    var avgZCR = sections.reduce(function (a, s) { return a + s.zcr; }, 0) / Math.max(sections.length, 1);
    var currentLUFS = globalRMSdB - 0.691;
    var targetLUFS = -14;
    var lufsCorrection = targetLUFS - currentLUFS;
    var targetGainLinear = Math.pow(10, lufsCorrection / 20);

    this.analysis = {
      globalRMSdB: globalRMSdB,
      globalPeakdB: globalPeakdB,
      crestFactor: crestFactor,
      currentLUFS: currentLUFS,
      targetLUFS: targetLUFS,
      targetGainLinear: Math.max(0.25, Math.min(4.0, targetGainLinear)),
      avgZCR: avgZCR,
      needsBrightening: avgZCR < 0.08,
      needsTaming: avgZCR > 0.15,
      dynamicRange: sections.length > 0
        ? Math.max.apply(null, sections.map(function (s) { return s.rmsdB; })) - Math.min.apply(null, sections.map(function (s) { return s.rmsdB; }))
        : 0,
      sections: sections,
      numSections: sections.length,
      sampleRate: sr
    };

    if (this.onAnalysisComplete) this.onAnalysisComplete(this.analysis);
    return this.analysis;
  }

  // ============ REAL-TIME ADAPTIVE ANALYZER ============

  _startLiveAnalyzer() {
    if (this._analyzerTimer) clearInterval(this._analyzerTimer);

    var fftSize = 2048;
    var analyser = this._liveNodes.fftAnalyser;
    analyser.fftSize = fftSize;
    analyser.smoothingTimeConstant = 0.7;
    var freqData = new Float32Array(analyser.frequencyBinCount);
    var sr = this.audioContext.sampleRate;
    var binHz = sr / fftSize;
    var self = this;

    this._analyzerTimer = setInterval(function () {
      if (!self.isPlaying || !self._liveNodes) return;

      analyser.getFloatFrequencyData(freqData);

      var getBandEnergy = function (freqLow, freqHigh) {
        var binLow = Math.floor(freqLow / binHz);
        var binHigh = Math.min(Math.ceil(freqHigh / binHz), freqData.length - 1);
        var sum = 0, count = 0;
        for (var i = binLow; i <= binHigh; i++) {
          sum += freqData[i];
          count++;
        }
        return count > 0 ? sum / count : -100;
      };

      var subEnergy = getBandEnergy(20, 60);
      var bassEnergy = getBandEnergy(60, 180);
      var mudEnergy = getBandEnergy(200, 400);
      var midEnergy = getBandEnergy(400, 1500);
      var presenceEnergy = getBandEnergy(2000, 5000);
      var airEnergy = getBandEnergy(8000, 16000);

      var avgEnergy = (subEnergy + bassEnergy + mudEnergy + midEnergy + presenceEnergy + airEnergy) / 6;

      var bloom = self.bloomAmount;

      var bassDeviation = bassEnergy - avgEnergy - self._targetCurve.bass.targetRel;
      var lowCorrection = -bassDeviation * 0.35 * bloom;

      var mudDeviation = mudEnergy - avgEnergy - self._targetCurve.lowMid.targetRel;
      var mudCorrection = -mudDeviation * 0.4 * bloom;

      var presDeviation = presenceEnergy - avgEnergy - self._targetCurve.presence.targetRel;
      var presCorrection = -presDeviation * 0.35 * bloom;

      var airDeviation = airEnergy - avgEnergy - self._targetCurve.air.targetRel;
      var airCorrection = -airDeviation * 0.3 * bloom;

      var clamp = function (v, min, max) { return Math.max(min, Math.min(max, v)); };
      var lowGain = clamp(lowCorrection, -3, 4);
      var mudGain = clamp(mudCorrection, -5, 0);
      var presGain = clamp(presCorrection, -2, 5);
      var airGain = clamp(airCorrection, -3, 4);

      var timeData = new Float32Array(analyser.fftSize);
      self._liveNodes.fftAnalyser.getFloatTimeDomainData(timeData);
      var liveRMS = 0, livePeak = 0;
      for (var i = 0; i < timeData.length; i++) {
        liveRMS += timeData[i] * timeData[i];
        var a = Math.abs(timeData[i]);
        if (a > livePeak) livePeak = a;
      }
      liveRMS = Math.sqrt(liveRMS / timeData.length);
      var liveCrest = livePeak > 0 && liveRMS > 0
        ? 20 * Math.log10(livePeak) - 20 * Math.log10(liveRMS)
        : 12;

      var compThreshold = -14 - (bloom * 10) - (Math.max(0, liveCrest - 10) * 0.5);
      var compRatio = 1.5 + (bloom * 1.0) + (Math.max(0, liveCrest - 12) * 0.1);

      var now = self.audioContext.currentTime;
      var rampTime = now + 0.12;

      var nodes = self._liveNodes;
      if (nodes.eqLow) {
        nodes.eqLow.gain.cancelScheduledValues(now);
        nodes.eqLow.gain.linearRampToValueAtTime(lowGain, rampTime);
      }
      if (nodes.eqMud) {
        nodes.eqMud.gain.cancelScheduledValues(now);
        nodes.eqMud.gain.linearRampToValueAtTime(mudGain, rampTime);
      }
      if (nodes.eqPresence) {
        nodes.eqPresence.gain.cancelScheduledValues(now);
        nodes.eqPresence.gain.linearRampToValueAtTime(presGain, rampTime);
      }
      if (nodes.eqAir) {
        nodes.eqAir.gain.cancelScheduledValues(now);
        nodes.eqAir.gain.linearRampToValueAtTime(airGain, rampTime);
      }
      if (nodes.comp) {
        nodes.comp.threshold.cancelScheduledValues(now);
        nodes.comp.threshold.linearRampToValueAtTime(clamp(compThreshold, -40, -6), rampTime);
        nodes.comp.ratio.cancelScheduledValues(now);
        nodes.comp.ratio.linearRampToValueAtTime(clamp(compRatio, 1.2, 6), rampTime);
      }

      self.liveCorrections = {
        lowGain: lowGain,
        mudGain: mudGain,
        presenceGain: presGain,
        airGain: airGain,
        compThreshold: clamp(compThreshold, -40, -6),
        compRatio: clamp(compRatio, 1.2, 6),
        inputGain: nodes.inputGain ? nodes.inputGain.gain.value : 1
      };

      if (self.onLiveUpdate) self.onLiveUpdate(self.liveCorrections);

    }, 80);
  }

  _stopLiveAnalyzer() {
    if (this._analyzerTimer) {
      clearInterval(this._analyzerTimer);
      this._analyzerTimer = null;
    }
  }

  // ============ PROCESSING CHAIN ============

  _buildChain(ctx, buffer, isOffline) {
    var source = ctx.createBufferSource();
    source.buffer = buffer;

    var a = this.analysis;
    var bloom = this.bloomAmount;

    var inputGain = ctx.createGain();
    if (a) {
      var correction = 1 + (a.targetGainLinear - 1) * bloom;
      inputGain.gain.value = Math.max(0.5, Math.min(2.5, correction));
    } else {
      inputGain.gain.value = 1.0;
    }

    var inputAnalyser = ctx.createAnalyser();
    inputAnalyser.fftSize = 2048;
    inputAnalyser.smoothingTimeConstant = 0.8;

    var fftAnalyser = ctx.createAnalyser();
    fftAnalyser.fftSize = 2048;
    fftAnalyser.smoothingTimeConstant = 0.7;

    var comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18 - (bloom * 8);
    comp.ratio.value = 2.0 + (bloom * 0.8);
    comp.knee.value = 10 - (bloom * 4);
    comp.attack.value = 0.003;
    comp.release.value = 0.06 + (bloom * 0.04);

    var hpFilter = ctx.createBiquadFilter();
    hpFilter.type = 'highpass';
    hpFilter.frequency.value = 25 + (bloom * 5);
    hpFilter.Q.value = 0.7;

    var eqLow = ctx.createBiquadFilter();
    eqLow.type = 'lowshelf';
    eqLow.frequency.value = 100;
    eqLow.gain.value = 1.5 * bloom;

    var eqMud = ctx.createBiquadFilter();
    eqMud.type = 'peaking';
    eqMud.frequency.value = 300;
    eqMud.Q.value = 1.4;
    eqMud.gain.value = -1.5 * bloom;

    var eqPresence = ctx.createBiquadFilter();
    eqPresence.type = 'peaking';
    eqPresence.frequency.value = 3200;
    eqPresence.Q.value = 0.8;
    eqPresence.gain.value = 2.0 * bloom;

    var eqAir = ctx.createBiquadFilter();
    eqAir.type = 'highshelf';
    eqAir.frequency.value = 10000;
    eqAir.gain.value = 1.0 * bloom;

    var limiterShaper = ctx.createWaveShaper();
    limiterShaper.curve = this._createLimiterCurve(-1);
    limiterShaper.oversample = '4x';

    var safetyLimiter = ctx.createDynamicsCompressor();
    safetyLimiter.threshold.value = -0.5;
    safetyLimiter.knee.value = 0;
    safetyLimiter.ratio.value = 20;
    safetyLimiter.attack.value = 0.0003;
    safetyLimiter.release.value = 0.03;

    var outputGain = ctx.createGain();
    outputGain.gain.value = 0.92;

    var outputAnalyser = ctx.createAnalyser();
    outputAnalyser.fftSize = 2048;
    outputAnalyser.smoothingTimeConstant = 0.8;

    var bypassGain = ctx.createGain();
    bypassGain.gain.value = this.isBypassed ? 0 : 1;
    var cleanGain = ctx.createGain();
    cleanGain.gain.value = this.isBypassed ? 1 : 0;

    // SERIAL ROUTING
    source.connect(inputGain);
    inputGain.connect(inputAnalyser);
    inputAnalyser.connect(fftAnalyser);

    fftAnalyser.connect(comp);
    comp.connect(hpFilter);
    hpFilter.connect(eqLow);
    eqLow.connect(eqMud);
    eqMud.connect(eqPresence);
    eqPresence.connect(eqAir);
    eqAir.connect(limiterShaper);
    limiterShaper.connect(safetyLimiter);
    safetyLimiter.connect(bypassGain);

    fftAnalyser.connect(cleanGain);

    bypassGain.connect(outputGain);
    cleanGain.connect(outputGain);
    outputGain.connect(outputAnalyser);

    return {
      source: source,
      inputGain: inputGain,
      inputAnalyser: inputAnalyser,
      fftAnalyser: fftAnalyser,
      comp: comp,
      hpFilter: hpFilter,
      eqLow: eqLow,
      eqMud: eqMud,
      eqPresence: eqPresence,
      eqAir: eqAir,
      limiterShaper: limiterShaper,
      safetyLimiter: safetyLimiter,
      bypassGain: bypassGain,
      cleanGain: cleanGain,
      outputGain: outputGain,
      outputAnalyser: outputAnalyser
    };
  }

  _createLimiterCurve(ceilingDb) {
    var samples = 8192;
    var curve = new Float32Array(samples);
    var ceiling = Math.pow(10, ceilingDb / 20);
    for (var i = 0; i < samples; i++) {
      var x = (i * 2) / samples - 1;
      if (Math.abs(x) <= ceiling * 0.7) {
        curve[i] = x;
      } else {
        var sign = x > 0 ? 1 : -1;
        var absX = Math.abs(x);
        var knee = ceiling * 0.7;
        var kneeRange = ceiling - knee;
        if (absX <= ceiling) {
          var t = (absX - knee) / kneeRange;
          curve[i] = sign * (knee + kneeRange * (1 - Math.pow(1 - t, 2)));
        } else {
          curve[i] = sign * ceiling;
        }
      }
    }
    return curve;
  }

  // ============ PLAYBACK ============

  play() {
    if (!this.audioBuffer || !this.audioContext) return;
    this.stop();

    if (!this.analysis) this._analyzeTrackSync();

    var nodes = this._buildChain(this.audioContext, this.audioBuffer, false);
    this.sourceNode = nodes.source;
    this.inputAnalyser = nodes.inputAnalyser;
    this.outputAnalyser = nodes.outputAnalyser;
    this.compressor = nodes.comp;
    this._liveNodes = nodes;

    nodes.outputAnalyser.connect(this.audioContext.destination);

    this.sourceNode.start(0, this.pauseOffset);
    this.startTime = this.audioContext.currentTime - this.pauseOffset;
    this.isPlaying = true;

    this._startLiveAnalyzer();

    var self = this;
    this.sourceNode.onended = function () {
      if (self.isPlaying) {
        self.isPlaying = false;
        self.pauseOffset = 0;
        self._stopLiveAnalyzer();
        if (self.onPlaybackEnd) self.onPlaybackEnd();
      }
    };
  }

  pause() {
    if (!this.isPlaying) return;
    this.pauseOffset = this.audioContext.currentTime - this.startTime;
    this._stopLiveAnalyzer();
    try { this.sourceNode.stop(); } catch (e) {}
    this.isPlaying = false;
  }

  stop() {
    this._stopLiveAnalyzer();
    if (this.sourceNode) {
      try { this.sourceNode.stop(); } catch (e) {}
      this.sourceNode.disconnect();
      this.sourceNode = null;
    }
    this.isPlaying = false;
    this._liveNodes = null;
  }

  resetToStart() {
    var wasPlaying = this.isPlaying;
    this.stop();
    this.pauseOffset = 0;
    if (wasPlaying) this.play();
  }

  seek(time) {
    if (!this.audioBuffer) return;
    var wasPlaying = this.isPlaying;
    this.stop();
    this.pauseOffset = Math.max(0, Math.min(time, this.audioBuffer.duration));
    if (wasPlaying) this.play();
  }

  getCurrentTime() {
    if (!this.audioBuffer) return 0;
    if (this.isPlaying) {
      return Math.min(this.audioContext.currentTime - this.startTime, this.audioBuffer.duration);
    }
    return this.pauseOffset;
  }

  getDuration() {
    return this.audioBuffer ? this.audioBuffer.duration : 0;
  }

  // ============ PARAMETER SETTERS ============

  setBloom(v) { this.bloomAmount = v; }

  setBypassed(b) {
    this.isBypassed = b;
    if (this._liveNodes) {
      var now = this.audioContext.currentTime;
      this._liveNodes.bypassGain.gain.cancelScheduledValues(now);
      this._liveNodes.cleanGain.gain.cancelScheduledValues(now);
      if (b) {
        this._liveNodes.bypassGain.gain.linearRampToValueAtTime(0, now + 0.02);
        this._liveNodes.cleanGain.gain.linearRampToValueAtTime(1, now + 0.02);
      } else {
        this._liveNodes.bypassGain.gain.linearRampToValueAtTime(1, now + 0.02);
        this._liveNodes.cleanGain.gain.linearRampToValueAtTime(0, now + 0.02);
      }
    }
  }

  // ============ METERING ============

  getInputLevel() {
    if (!this.inputAnalyser) return -60;
    var data = new Float32Array(this.inputAnalyser.fftSize);
    this.inputAnalyser.getFloatTimeDomainData(data);
    var sum = 0;
    for (var i = 0; i < data.length; i++) sum += data[i] * data[i];
    var rms = Math.sqrt(sum / data.length);
    return rms > 0 ? 20 * Math.log10(rms) : -60;
  }

  getOutputLevel() {
    if (!this.outputAnalyser) return -60;
    var data = new Float32Array(this.outputAnalyser.fftSize);
    this.outputAnalyser.getFloatTimeDomainData(data);
    var sum = 0, peak = 0;
    for (var i = 0; i < data.length; i++) {
      var a = Math.abs(data[i]);
      sum += data[i] * data[i];
      if (a > peak) peak = a;
    }
    this.peakLevel = peak > 0 ? 20 * Math.log10(peak) : -60;
    var rms = Math.sqrt(sum / data.length);
    var level = rms > 0 ? 20 * Math.log10(rms) : -60;
    this.lufsEstimate = level - 0.691;
    return level;
  }

  getGainReduction() {
    if (!this.compressor) return 0;
    return this.compressor.reduction || 0;
  }

  getPeakLevel() { return this.peakLevel; }
  getLUFS() { return this.lufsEstimate; }
  getLiveCorrections() { return this.liveCorrections; }

  getLiveSpectrum() {
    if (!this._liveNodes || !this._liveNodes.fftAnalyser) return null;
    var analyser = this._liveNodes.fftAnalyser;
    var data = new Float32Array(analyser.frequencyBinCount);
    analyser.getFloatFrequencyData(data);
    return data;
  }

  getWaveformData() {
    if (!this.audioBuffer) return null;
    var ch = this.audioBuffer.getChannelData(0);
    var samples = 480;
    var block = Math.floor(ch.length / samples);
    var data = new Float32Array(samples);
    for (var i = 0; i < samples; i++) {
      var sum = 0;
      var start = i * block;
      for (var j = 0; j < block; j++) sum += Math.abs(ch[start + j] || 0);
      data[i] = sum / block;
    }
    return data;
  }

  getSectionEnergies() {
    if (!this.analysis) return null;
    return this.analysis.sections.map(function (s) {
      return { startTime: s.startTime, endTime: s.endTime, rmsdB: s.rmsdB };
    });
  }

  // ============ OFFLINE EXPORT ============

  async exportWAV(sampleRate, bitDepth) {
    if (!this.audioBuffer) return null;
    if (!this.analysis) this._analyzeTrackSync();

    var sr = parseInt(sampleRate);
    var bd = parseInt(bitDepth);
    var offCtx = new OfflineAudioContext(
      this.audioBuffer.numberOfChannels,
      Math.ceil(this.audioBuffer.duration * sr),
      sr
    );

    var nodes = this._buildChain(offCtx, this.audioBuffer, true);
    nodes.outputAnalyser.connect(offCtx.destination);
    nodes.source.start();

    var rendered = await offCtx.startRendering();
    return this._bufferToWAV(rendered, bd);
  }

  _bufferToWAV(buffer, bitsPerSample) {
    var numCh = buffer.numberOfChannels;
    var sr = buffer.sampleRate;
    var bytesPerSample = bitsPerSample / 8;
    var blockAlign = numCh * bytesPerSample;
    var numSamples = buffer.length;
    var dataSize = numSamples * blockAlign;

    var ab = new ArrayBuffer(44 + dataSize);
    var v = new DataView(ab);
    var ws = function (o, s) { for (var i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };

    ws(0, 'RIFF');
    v.setUint32(4, 36 + dataSize, true);
    ws(8, 'WAVE');
    ws(12, 'fmt ');
    v.setUint32(16, 16, true);
    v.setUint16(20, bitsPerSample === 32 ? 3 : 1, true);
    v.setUint16(22, numCh, true);
    v.setUint32(24, sr, true);
    v.setUint32(28, sr * blockAlign, true);
    v.setUint16(32, blockAlign, true);
    v.setUint16(34, bitsPerSample, true);
    ws(36, 'data');
    v.setUint32(40, dataSize, true);

    var channels = [];
    for (var c = 0; c < numCh; c++) channels.push(buffer.getChannelData(c));

    var offset = 44;
    for (var i = 0; i < numSamples; i++) {
      for (var c2 = 0; c2 < numCh; c2++) {
        var s = Math.max(-1, Math.min(1, channels[c2][i]));
        if (bitsPerSample === 32) {
          v.setFloat32(offset, s, true);
        } else if (bitsPerSample === 24) {
          var int24 = Math.round(s * 8388607);
          v.setUint8(offset, int24 & 0xFF);
          v.setUint8(offset + 1, (int24 >> 8) & 0xFF);
          v.setUint8(offset + 2, (int24 >> 16) & 0xFF);
        } else {
          v.setInt16(offset, Math.round(s * 32767), true);
        }
        offset += bytesPerSample;
      }
    }

    return new Blob([ab], { type: 'audio/wav' });
  }
}
