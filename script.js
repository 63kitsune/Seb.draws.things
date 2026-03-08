const CELL_SIZE = 24;
const STORAGE_KEY = 'frame-picker-state-v1';
const DEFAULT_FRAME_RATE = 30;
const AUTO_VIDEO_SOURCES = [
  'video.mp4',
  'a.mp4',
  'video.webm',
];

const elements = {
  framesModeBtn: document.getElementById('framesModeBtn'),
  pixelsModeBtn: document.getElementById('pixelsModeBtn'),
  framesMode: document.getElementById('framesMode'),
  pixelsMode: document.getElementById('pixelsMode'),
  sourceVideo: document.getElementById('sourceVideo'),
  videoFileInput: document.getElementById('videoFileInput'),
  frameUploadInput: document.getElementById('frameUploadInput'),
  jsonImportInput: document.getElementById('jsonImportInput'),
  togglePlaybackBtn: document.getElementById('togglePlaybackBtn'),
  mainLoadPresetBtn: document.getElementById('mainLoadPresetBtn'),
  saveFrameBtn: document.getElementById('saveFrameBtn'),
  downloadFrameBtn: document.getElementById('downloadFrameBtn'),
  speedSelect: document.getElementById('speedSelect'),
  timelineBar: document.getElementById('timelineBar'),
  timelinePlayhead: document.getElementById('timelinePlayhead'),
  timelineMarkers: document.getElementById('timelineMarkers'),
  currentFrameLabel: document.getElementById('currentFrameLabel'),
  savedFrameCountLabel: document.getElementById('savedFrameCountLabel'),
  savedFrameList: document.getElementById('savedFrameList'),
  clearSavedFramesBtn: document.getElementById('clearSavedFramesBtn'),
  frameModeStatus: document.getElementById('frameModeStatus'),
  videoSourceLabel: document.getElementById('videoSourceLabel'),
  videoMetaLabel: document.getElementById('videoMetaLabel'),
  pixelFrameInput: document.getElementById('pixelFrameInput'),
  selectFrameBtn: document.getElementById('selectFrameBtn'),
  highlightColorInput: document.getElementById('highlightColorInput'),
  captureFrameForPixelsBtn: document.getElementById('captureFrameForPixelsBtn'),
  uploadFrameBtn: document.getElementById('uploadFrameBtn'),
  exportJsonBtn: document.getElementById('exportJsonBtn'),
  importJsonBtn: document.getElementById('importJsonBtn'),
  loadPresetBtn: document.getElementById('loadPresetBtn'),
  pixelModeStatus: document.getElementById('pixelModeStatus'),
  pixelFrameList: document.getElementById('pixelFrameList'),
  pixelFrameCountLabel: document.getElementById('pixelFrameCountLabel'),
  pixelEditorTitle: document.getElementById('pixelEditorTitle'),
  pixelEditorMeta: document.getElementById('pixelEditorMeta'),
  downloadStoredFrameBtn: document.getElementById('downloadStoredFrameBtn'),
  downloadPixelMaskBtn: document.getElementById('downloadPixelMaskBtn'),
  clearPixelsBtn: document.getElementById('clearPixelsBtn'),
  deleteFrameBtn: document.getElementById('deleteFrameBtn'),
  pixelFrameCanvas: document.getElementById('pixelFrameCanvas'),
  pixelOverlayCanvas: document.getElementById('pixelOverlayCanvas'),
  pixelPreviewCanvas: document.getElementById('pixelPreviewCanvas'),
  previewMeta: document.getElementById('previewMeta'),
  pixelCountChip: document.getElementById('pixelCountChip'),
};

const frameContext = elements.pixelFrameCanvas.getContext('2d');
const overlayContext = elements.pixelOverlayCanvas.getContext('2d');
const previewContext = elements.pixelPreviewCanvas.getContext('2d');

const runtime = {
  activeMode: 'frames',
  activePixelFrame: null,
  videoObjectUrl: '',
  frameImageCache: new Map(),
  isPainting: false,
  paintValue: true,
  paintedCells: new Set(),
  persistTimer: 0,
  highlightColor: 'rgba(36, 221, 87, 0.6)',
  isAutoLoadingFrames: false,
};

const state = loadState();

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return createEmptyState();
    }
    return sanitizeState(JSON.parse(raw));
  } catch (error) {
    console.error(error);
    return createEmptyState();
  }
}

function createEmptyState() {
  return {
    version: 1,
    currentFrame: 0,
    savedFrames: [],
    frameImages: {},
    pixelsByFrame: {},
  };
}

function sanitizeState(value) {
  const clean = createEmptyState();
  if (!value || typeof value !== 'object') {
    return clean;
  }

  clean.currentFrame = sanitizeFrameNumber(value.currentFrame) ?? 0;
  clean.savedFrames = normalizeFrameList(value.savedFrames || []);

  if (value.frameImages && typeof value.frameImages === 'object') {
    for (const [frameKey, imageRecord] of Object.entries(value.frameImages)) {
      const frameNum = sanitizeFrameNumber(frameKey);
      if (frameNum === null) continue;
      if (!imageRecord || typeof imageRecord !== 'object') continue;
      if (typeof imageRecord.dataUrl !== 'string' || !imageRecord.dataUrl.startsWith('data:image/')) {
        continue;
      }
      clean.frameImages[String(frameNum)] = {
        dataUrl: imageRecord.dataUrl,
        width: Number(imageRecord.width) || 0,
        height: Number(imageRecord.height) || 0,
        updatedAt: Number(imageRecord.updatedAt) || Date.now(),
      };
    }
  }

  if (value.pixelsByFrame && typeof value.pixelsByFrame === 'object') {
    for (const [frameKey, pixels] of Object.entries(value.pixelsByFrame)) {
      const frameNum = sanitizeFrameNumber(frameKey);
      if (frameNum === null) continue;
      clean.pixelsByFrame[String(frameNum)] = sanitizePixels(pixels);
    }
  }

  const union = new Set(clean.savedFrames);
  Object.keys(clean.frameImages).forEach((key) => union.add(Number(key)));
  clean.savedFrames = [...union].sort((a, b) => a - b);
  return clean;
}

function persistState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch (error) {
    console.error(error);
    setStatus('frameModeStatus', 'Local storage is full. Remove some saved frames or images.', true);
    return false;
  }
}

function schedulePersist() {
  window.clearTimeout(runtime.persistTimer);
  runtime.persistTimer = window.setTimeout(() => {
    persistState();
  }, 150);
}

function sanitizeFrameNumber(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) {
    return null;
  }
  return Math.round(num);
}

function normalizeFrameList(values) {
  const list = [];
  const seen = new Set();
  for (const value of values) {
    const frameNum = sanitizeFrameNumber(value);
    if (frameNum === null || seen.has(frameNum)) {
      continue;
    }
    seen.add(frameNum);
    list.push(frameNum);
  }
  return list.sort((a, b) => a - b);
}

function sanitizePixels(values) {
  if (!Array.isArray(values)) {
    return [];
  }
  const output = [];
  const seen = new Set();
  for (const item of values) {
    if (!Array.isArray(item) || item.length !== 2) {
      continue;
    }
    const row = Number(item[0]);
    const col = Number(item[1]);
    if (!Number.isInteger(row) || !Number.isInteger(col) || row < 0 || col < 0) {
      continue;
    }
    const key = `${row}:${col}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    output.push([row, col]);
  }
  output.sort((left, right) => left[0] - right[0] || left[1] - right[1]);
  return output;
}

function setStatus(elementKey, message, isError = false) {
  const element = elements[elementKey];
  element.textContent = message;
  element.style.color = isError ? 'var(--danger)' : 'var(--muted)';
}

function getCurrentFrameNumber() {
  if (!Number.isFinite(elements.sourceVideo.currentTime)) {
    return state.currentFrame;
  }
  return Math.max(0, Math.round(elements.sourceVideo.currentTime * DEFAULT_FRAME_RATE));
}

function getFrameNumbersForPixels() {
  const frameNums = new Set(state.savedFrames);
  Object.keys(state.pixelsByFrame).forEach((frame) => frameNums.add(Number(frame)));
  Object.keys(state.frameImages).forEach((frame) => frameNums.add(Number(frame)));
  return [...frameNums].filter(Number.isFinite).sort((a, b) => a - b);
}

function getPixels(frameNum) {
  return state.pixelsByFrame[String(frameNum)] || [];
}

function setPixels(frameNum, pixels) {
  state.pixelsByFrame[String(frameNum)] = sanitizePixels(pixels);
  persistState();
  renderPixelsMode();
}

function setCurrentFrame(frameNum) {
  state.currentFrame = frameNum;
  schedulePersist();
  elements.currentFrameLabel.textContent = `Frame ${frameNum}`;
}

function switchMode(mode) {
  runtime.activeMode = mode;
  const isFrames = mode === 'frames';
  elements.framesMode.hidden = !isFrames;
  elements.pixelsMode.hidden = isFrames;
  elements.framesModeBtn.classList.toggle('is-active', isFrames);
  elements.pixelsModeBtn.classList.toggle('is-active', !isFrames);
  if (!isFrames) {
    renderPixelsMode();
  }
}

async function autoLoadVideo() {
  for (const source of AUTO_VIDEO_SOURCES) {
    const loaded = await tryLoadVideoSource(source);
    if (loaded) {
      return;
    }
  }
  elements.videoSourceLabel.textContent = 'No auto video found';
  setStatus('frameModeStatus', 'Put video.mp4 next to the site or use “Use another video”.', true);
}

function revokeRuntimeVideoObjectUrl() {
  if (runtime.videoObjectUrl) {
    URL.revokeObjectURL(runtime.videoObjectUrl);
    runtime.videoObjectUrl = '';
  }
}

async function resolveVideoSourceUrl(source) {
  try {
    const response = await fetch(source);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const blob = await response.blob();
    revokeRuntimeVideoObjectUrl();
    runtime.videoObjectUrl = URL.createObjectURL(blob);
    return runtime.videoObjectUrl;
  } catch (error) {
    console.warn('[resolveVideoSourceUrl] Falling back to direct source for', source, error);
    return source;
  }
}

function tryLoadVideoSource(source) {
  return new Promise((resolve) => {
    const video = elements.sourceVideo;
    const onLoaded = () => {
      cleanup();
      elements.videoSourceLabel.textContent = source;
      elements.videoMetaLabel.textContent = formatVideoMeta();
      setStatus('frameModeStatus', 'Video loaded. Save frames with S.', false);
      renderFramesMode();
      resolve(true);
    };
    const onError = () => {
      cleanup();
      resolve(false);
    };
    const cleanup = () => {
      video.removeEventListener('loadedmetadata', onLoaded);
      video.removeEventListener('error', onError);
    };

    video.addEventListener('loadedmetadata', onLoaded, { once: true });
    video.addEventListener('error', onError, { once: true });

    const loadSource = async () => {
      video.src = await resolveVideoSourceUrl(source);
      video.load();
    };

    loadSource();
  });
}

function formatVideoMeta() {
  const video = elements.sourceVideo;
  if (!Number.isFinite(video.duration) || !video.duration) {
    return 'Waiting for metadata...';
  }
  return `${video.videoWidth}×${video.videoHeight} • ${formatTime(video.duration)}`;
}

function formatTime(seconds) {
  const whole = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(whole / 60);
  const secs = whole % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function getEstimatedTotalFrames() {
  const video = elements.sourceVideo;
  if (Number.isFinite(video.duration) && video.duration > 0) {
    return Math.max(1, Math.round(video.duration * DEFAULT_FRAME_RATE));
  }
  const biggestSaved = state.savedFrames[state.savedFrames.length - 1] || 0;
  return Math.max(biggestSaved + 1, state.currentFrame + 1, 1);
}

function updateTimeline() {
  const totalFrames = getEstimatedTotalFrames();
  const currentFrame = getCurrentFrameNumber();
  const progress = Math.max(0, Math.min(1, currentFrame / totalFrames));
  elements.timelinePlayhead.style.width = `${progress * 100}%`;
  elements.currentFrameLabel.textContent = `Frame ${currentFrame}`;
  setCurrentFrame(currentFrame);
}

function renderTimelineMarkers() {
  const totalFrames = getEstimatedTotalFrames();
  elements.timelineMarkers.innerHTML = '';
  for (const frameNum of state.savedFrames) {
    const marker = document.createElement('div');
    marker.className = 'timeline-marker';
    marker.style.left = `${(frameNum / totalFrames) * 100}%`;
    marker.title = `Frame ${frameNum}`;
    elements.timelineMarkers.appendChild(marker);
  }
}

function renderFramesMode() {
  elements.savedFrameCountLabel.textContent = `${state.savedFrames.length} saved frames`;
  elements.videoMetaLabel.textContent = formatVideoMeta();
  renderTimelineMarkers();
  renderSavedFrameList();
  updateTimeline();
}

function renderSavedFrameList() {
  elements.savedFrameList.innerHTML = '';
  if (!state.savedFrames.length) {
    elements.savedFrameList.innerHTML = '<div class="frame-meta">No frames saved yet.</div>';
    return;
  }

  for (const frameNum of state.savedFrames) {
    const tile = document.createElement('article');
    tile.className = 'frame-tile';
    if (frameNum === runtime.activePixelFrame) {
      tile.classList.add('active');
    }
    const hasPixels = getPixels(frameNum).length > 0;
    const hasImage = Boolean(state.frameImages[String(frameNum)]);
    tile.innerHTML = `
      <div>
        <strong>Frame ${frameNum}</strong>
        <div class="frame-meta">${hasImage ? 'stored image' : 'no image'} • ${hasPixels ? `${getPixels(frameNum).length} selected cells` : 'no selected cells'}</div>
      </div>
      <div class="tile-actions">
        <button class="button button-soft" type="button" data-action="jump">Jump</button>
        <button class="button button-soft" type="button" data-action="pixels">Pixels</button>
        <button class="button button-ghost" type="button" data-action="download">Download</button>
        <button class="button button-danger" type="button" data-action="remove">Delete</button>
      </div>
    `;
    tile.querySelector('[data-action="jump"]').addEventListener('click', () => jumpToFrame(frameNum));
    tile.querySelector('[data-action="pixels"]').addEventListener('click', () => {
      runtime.activePixelFrame = frameNum;
      elements.pixelFrameInput.value = String(frameNum);
      switchMode('pixels');
    });
    tile.querySelector('[data-action="download"]').addEventListener('click', () => downloadStoredFrame(frameNum));
    tile.querySelector('[data-action="remove"]').addEventListener('click', () => deleteFrame(frameNum));
    elements.savedFrameList.appendChild(tile);
  }
}

async function togglePlayback() {
  const video = elements.sourceVideo;
  if (!video.src) {
    return;
  }
  if (video.paused) {
    await video.play();
  } else {
    video.pause();
  }
  syncPlaybackLabel();
}

function syncPlaybackLabel() {
  elements.togglePlaybackBtn.textContent = elements.sourceVideo.paused ? 'Play' : 'Pause';
}

function hasSeekableRange(video) {
  return video.seekable && video.seekable.length > 0;
}

function getSeekableBounds(video) {
  if (!hasSeekableRange(video)) {
    return null;
  }
  return {
    start: video.seekable.start(0),
    end: video.seekable.end(video.seekable.length - 1),
  };
}

function isVideoReadyForSeeking(video) {
  return Boolean(
    video.src &&
    Number.isFinite(video.duration) &&
    video.duration > 0 &&
    video.readyState >= HTMLMediaElement.HAVE_METADATA &&
    hasSeekableRange(video),
  );
}

function waitForVideoToBecomeSeekable(video, timeout = 4000) {
  if (isVideoReadyForSeeking(video)) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    let timeoutId = null;

    const cleanup = () => {
      video.removeEventListener('loadedmetadata', checkReady);
      video.removeEventListener('loadeddata', checkReady);
      video.removeEventListener('canplay', checkReady);
      video.removeEventListener('canplaythrough', checkReady);
      video.removeEventListener('progress', checkReady);
      video.removeEventListener('durationchange', checkReady);
      video.removeEventListener('error', onError);
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
    };

    const finish = () => {
      cleanup();
      resolve();
    };

    const fail = (message) => {
      cleanup();
      reject(new Error(message));
    };

    const checkReady = () => {
      if (isVideoReadyForSeeking(video)) {
        finish();
      }
    };

    const onError = () => {
      fail('Video error while preparing to seek.');
    };

    video.addEventListener('loadedmetadata', checkReady);
    video.addEventListener('loadeddata', checkReady);
    video.addEventListener('canplay', checkReady);
    video.addEventListener('canplaythrough', checkReady);
    video.addEventListener('progress', checkReady);
    video.addEventListener('durationchange', checkReady);
    video.addEventListener('error', onError, { once: true });

    timeoutId = setTimeout(() => {
      const bounds = getSeekableBounds(video);
      const detail = bounds
        ? `Seekable range is ${bounds.start.toFixed(2)}s to ${bounds.end.toFixed(2)}s.`
        : 'The browser has not exposed a seekable range for this video.';
      fail(`Video is not seekable yet. ${detail}`);
    }, timeout);

    checkReady();
  });
}

function seekToTime(seconds) {
  return new Promise((resolve, reject) => {
    const video = elements.sourceVideo;
    
    if (!video.src || !Number.isFinite(video.duration)) {
      reject(new Error('Video not ready for seeking.'));
      return;
    }

    const finish = () => {
      video.pause();
      updateTimeline();
      resolve();
    };

    const fail = (message) => {
      video.pause();
      updateTimeline();
      reject(new Error(message));
    };

    const verifyAndFinish = (target) => {
      if (Math.abs(video.currentTime - target) <= 0.35) {
        console.log('[seekToTime] Verified seek at', video.currentTime);
        finish();
        return true;
      }
      return false;
    };

    const run = async () => {
      try {
        await waitForVideoToBecomeSeekable(video);
      } catch (error) {
        console.error('[seekToTime] Video not seekable:', error.message);
        fail(error.message);
        return;
      }

      const bounds = getSeekableBounds(video);
      const target = bounds
        ? Math.max(bounds.start, Math.min(bounds.end, seconds))
        : Math.max(0, Math.min(video.duration, seconds));

      console.log('[seekToTime] Seeking from', video.currentTime, 'to', target, 'within', bounds);

      if (Math.abs(video.currentTime - target) < 0.1) {
        console.log('[seekToTime] Already at target');
        finish();
        return;
      }

      let timeoutId = null;

      const cleanup = () => {
        video.removeEventListener('seeked', onSeeked);
        video.removeEventListener('timeupdate', onTimeUpdate);
        video.removeEventListener('error', onError);
        if (timeoutId) {
          clearTimeout(timeoutId);
          timeoutId = null;
        }
      };

      const onTimeUpdate = () => {
        if (verifyAndFinish(target)) {
          cleanup();
        }
      };

      const onSeeked = () => {
        console.log('[seekToTime] seeked event fired, currentTime:', video.currentTime, 'target:', target);
        if (verifyAndFinish(target)) {
          cleanup();
          return;
        }

        const seekBounds = getSeekableBounds(video);
        const detail = seekBounds
          ? `Seekable range is ${seekBounds.start.toFixed(2)}s to ${seekBounds.end.toFixed(2)}s.`
          : 'The browser did not expose a seekable range after seeking.';
        cleanup();
        fail(`Video seek did not move to ${target.toFixed(2)}s. ${detail}`);
      };

      const onError = () => {
        cleanup();
        fail('Video error during seek.');
      };

      video.addEventListener('seeked', onSeeked);
      video.addEventListener('timeupdate', onTimeUpdate);
      video.addEventListener('error', onError, { once: true });

      timeoutId = setTimeout(() => {
        cleanup();
        fail(`Timed out seeking to ${target.toFixed(2)}s.`);
      }, 3000);

      video.pause();

      try {
        if (typeof video.fastSeek === 'function') {
          video.fastSeek(target);
        } else {
          video.currentTime = target;
        }
        console.log('[seekToTime] After request currentTime is', video.currentTime, 'target is', target);
      } catch (error) {
        cleanup();
        fail(error.message || 'Unable to seek video.');
      }
    };

    run();
  });
}

async function jumpToFrame(frameNum) {
  await seekToTime(frameNum / DEFAULT_FRAME_RATE);
  renderFramesMode();
}

async function stepFrames(delta) {
  console.log('stepFrames called with delta:', delta);
  elements.sourceVideo.pause();
  syncPlaybackLabel();
  const nextFrame = Math.max(0, getCurrentFrameNumber() + delta);
  console.log('Stepping to frame:', nextFrame);
  try {
    await jumpToFrame(nextFrame);
  } catch (error) {
    console.error('stepFrames failed:', error);
    setStatus('frameModeStatus', error.message, true);
  }
}

function getStorageMimeType(canvas) {
  const webp = canvas.toDataURL('image/webp', 0.92);
  if (webp.startsWith('data:image/webp')) {
    return 'image/webp';
  }
  return 'image/jpeg';
}

function captureCurrentFrameImage() {
  const video = elements.sourceVideo;
  if (!video.videoWidth || !video.videoHeight) {
    throw new Error('No video frame is available yet.');
  }

  const canvas = document.createElement('canvas');
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);

  const frameNum = getCurrentFrameNumber();
  const mimeType = getStorageMimeType(canvas);
  const dataUrl = canvas.toDataURL(mimeType, 0.94);
  return { frameNum, width: canvas.width, height: canvas.height, dataUrl, canvas };
}

function saveCurrentVideoFrame() {
  try {
    const capture = captureCurrentFrameImage();
    state.frameImages[String(capture.frameNum)] = {
      dataUrl: capture.dataUrl,
      width: capture.width,
      height: capture.height,
      updatedAt: Date.now(),
    };
    state.savedFrames = normalizeFrameList([...state.savedFrames, capture.frameNum]);
    setCurrentFrame(capture.frameNum);
    runtime.activePixelFrame = capture.frameNum;
    if (persistState()) {
      setStatus('frameModeStatus', `Saved frame ${capture.frameNum} to local storage.`, false);
      renderFramesMode();
      renderPixelsMode();
    }
  } catch (error) {
    setStatus('frameModeStatus', error.message, true);
  }
}

function downloadCanvas(canvas, filename) {
  const link = document.createElement('a');
  link.href = canvas.toDataURL('image/png');
  link.download = filename;
  link.click();
}

function downloadCurrentVideoFrame() {
  try {
    const capture = captureCurrentFrameImage();
    downloadCanvas(capture.canvas, `frame-${capture.frameNum}.png`);
    setStatus('frameModeStatus', `Downloaded frame ${capture.frameNum}.`, false);
  } catch (error) {
    setStatus('frameModeStatus', error.message, true);
  }
}

function downloadStoredFrame(frameNum) {
  const imageRecord = state.frameImages[String(frameNum)];
  if (!imageRecord) {
    setStatus('pixelModeStatus', `Frame ${frameNum} has no stored image yet.`, true);
    return;
  }
  const link = document.createElement('a');
  link.href = imageRecord.dataUrl;
  let extension = 'png';
  if (imageRecord.dataUrl.includes('image/webp')) {
    extension = 'webp';
  } else if (imageRecord.dataUrl.includes('image/jpeg')) {
    extension = 'jpg';
  }
  link.download = `frame-${frameNum}.${extension}`;
  link.click();
}

function deleteFrame(frameNum) {
  state.savedFrames = state.savedFrames.filter((value) => value !== frameNum);
  delete state.frameImages[String(frameNum)];
  delete state.pixelsByFrame[String(frameNum)];
  runtime.frameImageCache.delete(frameNum);
  if (runtime.activePixelFrame === frameNum) {
    runtime.activePixelFrame = getFrameNumbersForPixels()[0] ?? null;
  }
  persistState();
  renderFramesMode();
  renderPixelsMode();
}

function clearAllSavedFrames() {
  state.savedFrames = [];
  state.frameImages = {};
  state.pixelsByFrame = {};
  runtime.frameImageCache.clear();
  runtime.activePixelFrame = null;
  persistState();
  renderFramesMode();
  renderPixelsMode();
}

function ensurePixelFrameSelection() {
  const availableFrames = getFrameNumbersForPixels();
  if (runtime.activePixelFrame === null && availableFrames.length) {
    runtime.activePixelFrame = availableFrames[0];
  }
  if (runtime.activePixelFrame !== null) {
    elements.pixelFrameInput.value = String(runtime.activePixelFrame);
  }
}

function renderPixelsMode() {
  ensurePixelFrameSelection();
  const frames = getFrameNumbersForPixels();
  elements.pixelFrameCountLabel.textContent = `${frames.length} frames`;
  renderPixelFrameList(frames);
  renderPixelEditor();
}

function renderPixelFrameList(frames) {
  elements.pixelFrameList.innerHTML = '';
  if (!frames.length) {
    elements.pixelFrameList.innerHTML = '<div class="frame-meta">Import JSON, save a frame, or upload one.</div>';
    return;
  }

  for (const frameNum of frames) {
    const tile = document.createElement('article');
    tile.className = 'frame-tile';
    if (frameNum === runtime.activePixelFrame) {
      tile.classList.add('active');
    }
    const pixels = getPixels(frameNum).length;
    const hasImage = Boolean(state.frameImages[String(frameNum)]);
    tile.innerHTML = `
      <div>
        <strong>Frame ${frameNum}</strong>
        <div class="frame-meta">${pixels} selected cells • ${hasImage ? 'image ready' : 'pixels only'}</div>
      </div>
      <div class="tile-actions">
        <button class="button button-soft" type="button" data-action="open">Open</button>
        <button class="button button-soft" type="button" data-action="grab">Load Video Frame</button>
      </div>
    `;
    tile.querySelector('[data-action="open"]').addEventListener('click', () => {
      runtime.activePixelFrame = frameNum;
      renderPixelsMode();
    });
    tile.querySelector('[data-action="grab"]').addEventListener('click', async () => {
      console.log('Load Video Frame clicked for frame', frameNum);
      try {
        if (!elements.sourceVideo.src) {
          setStatus('pixelModeStatus', 'No video is loaded.', true);
          return;
        }
        await seekToTime(frameNum / DEFAULT_FRAME_RATE);
        const capture = captureCurrentFrameImage();
        state.frameImages[String(frameNum)] = {
          dataUrl: capture.dataUrl,
          width: capture.width,
          height: capture.height,
          updatedAt: Date.now(),
        };
        state.savedFrames = normalizeFrameList([...state.savedFrames, frameNum]);
        runtime.frameImageCache.delete(frameNum);
        runtime.activePixelFrame = frameNum;
        elements.pixelFrameInput.value = String(frameNum);
        persistState();
        setStatus('pixelModeStatus', `Loaded frame ${frameNum} from the video.`, false);
        renderFramesMode();
        renderPixelsMode();
      } catch (error) {
        console.error('Load Video Frame failed:', error);
        setStatus('pixelModeStatus', error.message, true);
      }
    });
    elements.pixelFrameList.appendChild(tile);
  }
}

function loadFrameImage(frameNum) {
  if (runtime.frameImageCache.has(frameNum)) {
    return Promise.resolve(runtime.frameImageCache.get(frameNum));
  }

  const record = state.frameImages[String(frameNum)];
  if (!record) {
    return Promise.resolve(null);
  }

  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      runtime.frameImageCache.set(frameNum, image);
      resolve(image);
    };
    image.onerror = () => reject(new Error(`Failed to load stored frame ${frameNum}.`));
    image.src = record.dataUrl;
  });
}

async function renderPixelEditor() {
  const frameNum = runtime.activePixelFrame;
  if (frameNum === null) {
    clearEditorCanvases();
    elements.pixelEditorTitle.textContent = 'Pixel Editor';
    elements.pixelEditorMeta.textContent = 'Pick a frame to begin.';
    const allFrames = getFrameNumbersForPixels();
    if (allFrames.length > 0) {
      elements.previewMeta.textContent = `${allFrames.length} frames available. Select one to edit.`;
    } else {
      elements.previewMeta.textContent = 'No frame selected.';
    }
    elements.pixelCountChip.textContent = '0 pixels';
    return;
  }

  elements.pixelEditorTitle.textContent = `Pixel Editor • Frame ${frameNum}`;
  const pixels = getPixels(frameNum);
  elements.pixelCountChip.textContent = `${pixels.length} pixels`;

  try {
    const image = await loadFrameImage(frameNum);
    if (!image) {
      clearEditorCanvases();
      elements.pixelEditorMeta.textContent = 'No stored image. Load it from the video or upload one.';
      const totalCells = Object.values(state.pixelsByFrame).reduce((sum, p) => sum + p.length, 0);
      const totalFrames = getFrameNumbersForPixels().length;
      elements.previewMeta.textContent = `${totalFrames} frames with ${totalCells} total selected cells.`;
      return;
    }

    const width = Math.floor(image.naturalWidth / CELL_SIZE) * CELL_SIZE;
    const height = Math.floor(image.naturalHeight / CELL_SIZE) * CELL_SIZE;
    elements.pixelFrameCanvas.width = width;
    elements.pixelFrameCanvas.height = height;
    elements.pixelOverlayCanvas.width = width;
    elements.pixelOverlayCanvas.height = height;
    elements.pixelPreviewCanvas.width = width;
    elements.pixelPreviewCanvas.height = height;

    frameContext.clearRect(0, 0, width, height);
    frameContext.drawImage(image, 0, 0, width, height);
    drawOverlay(width, height, pixels);
    await drawPreview(width, height, pixels);

    const rows = height / CELL_SIZE;
    const cols = width / CELL_SIZE;
    elements.pixelEditorMeta.textContent = `${width}×${height} cropped to ${cols}×${rows} cells.`;
    
    // Update preview metadata to show combined view info
    const allFrames = getFrameNumbersForPixels();
    const totalCells = Object.values(state.pixelsByFrame).reduce((sum, p) => sum + p.length, 0);
    elements.previewMeta.textContent = `Combined preview: ${allFrames.length} frames • ${totalCells} total selected cells.`;
  } catch (error) {
    clearEditorCanvases();
    elements.pixelEditorMeta.textContent = error.message;
  }
}

function clearEditorCanvases() {
  for (const canvas of [elements.pixelFrameCanvas, elements.pixelOverlayCanvas, elements.pixelPreviewCanvas]) {
    canvas.width = 1;
    canvas.height = 1;
  }
  frameContext.clearRect(0, 0, 1, 1);
  overlayContext.clearRect(0, 0, 1, 1);
  previewContext.clearRect(0, 0, 1, 1);
}

function drawOverlay(width, height, pixels) {
  overlayContext.clearRect(0, 0, width, height);
  overlayContext.fillStyle = runtime.highlightColor;
  for (const [row, col] of pixels) {
    overlayContext.fillRect(col * CELL_SIZE, row * CELL_SIZE, CELL_SIZE, CELL_SIZE);
  }

  overlayContext.beginPath();
  overlayContext.strokeStyle = 'rgba(34, 27, 19, 0.16)';
  overlayContext.lineWidth = 1;
  for (let x = 0; x <= width; x += CELL_SIZE) {
    overlayContext.moveTo(x + 0.5, 0);
    overlayContext.lineTo(x + 0.5, height);
  }
  for (let y = 0; y <= height; y += CELL_SIZE) {
    overlayContext.moveTo(0, y + 0.5);
    overlayContext.lineTo(width, y + 0.5);
  }
  overlayContext.stroke();
}

async function loadPreviewImage() {
  try {
    console.log('[loadPreviewImage] Attempting to load preview.png...');
    const response = await fetch('preview.png');
    if (!response.ok) {
      console.log('[loadPreviewImage] preview.png not found');
      return false;
    }
    const blob = await response.blob();
    const img = new Image();
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = reject;
      img.src = URL.createObjectURL(blob);
    });
    
    // Draw the preview image
    previewContext.canvas.width = img.naturalWidth;
    previewContext.canvas.height = img.naturalHeight;
    previewContext.clearRect(0, 0, img.naturalWidth, img.naturalHeight);
    previewContext.drawImage(img, 0, 0);
    console.log('[loadPreviewImage] preview.png loaded and displayed');
    return true;
  } catch (e) {
    console.error('[loadPreviewImage] Failed to load preview.png:', e);
    return false;
  }
}

async function drawPreview() {
  previewContext.clearRect(0, 0, previewContext.canvas.width, previewContext.canvas.height);
  
  const frames = getFrameNumbersForPixels();
  console.log('[drawPreview] Starting preview render for frames:', frames);
  
  // Load all images concurrently
  const loadPromises = frames.map(async (frameNum) => {
    const pixels = getPixels(frameNum);
    if (!pixels || pixels.length === 0) return null;
    
    try {
      const img = await loadFrameImage(frameNum);
      console.log(`[drawPreview] Loaded image for frame ${frameNum}`);
      return { frameNum, img, pixels };
    } catch (e) {
      console.error(`[drawPreview] Failed to load image for frame ${frameNum}:`, e);
      return null;
    }
  });
  
  const results = await Promise.all(loadPromises);
  console.log('[drawPreview] All images loaded, starting render...');
  
  // Draw all loaded frames
  for (const data of results) {
    if (!data) continue;
    const { frameNum, img, pixels } = data;
    
    for (const [row, col] of pixels) {
      try {
        const x = col * CELL_SIZE;
        const y = row * CELL_SIZE;
        previewContext.drawImage(img, x, y, CELL_SIZE, CELL_SIZE, x, y, CELL_SIZE, CELL_SIZE);
      } catch (e) {
        console.error(`[drawPreview] Error drawing pixel at [${row}, ${col}] from frame ${frameNum}:`, e);
      }
    }
    console.log(`[drawPreview] Finished rendering frame ${frameNum}`);
  }
  
  console.log('[drawPreview] Preview render complete');
}

function getFrameNumberFromInput() {
  const frameNum = sanitizeFrameNumber(elements.pixelFrameInput.value);
  if (frameNum === null) {
    throw new Error('Enter a valid frame number first.');
  }
  return frameNum;
}

function openFrameFromInput() {
  try {
    const frameNum = getFrameNumberFromInput();
    runtime.activePixelFrame = frameNum;
    state.savedFrames = normalizeFrameList([...state.savedFrames, frameNum]);
    persistState();
    renderFramesMode();
    renderPixelsMode();
  } catch (error) {
    setStatus('pixelModeStatus', error.message, true);
  }
}

async function captureFrameForPixels() {
  try {
    const frameNum = getFrameNumberFromInput();
    if (!elements.sourceVideo.src) {
      throw new Error('No video is loaded.');
    }
    await seekToTime(frameNum / DEFAULT_FRAME_RATE);
    const capture = captureCurrentFrameImage();
    state.frameImages[String(frameNum)] = {
      dataUrl: capture.dataUrl,
      width: capture.width,
      height: capture.height,
      updatedAt: Date.now(),
    };
    state.savedFrames = normalizeFrameList([...state.savedFrames, frameNum]);
    runtime.frameImageCache.delete(frameNum);
    runtime.activePixelFrame = frameNum;
    persistState();
    setStatus('pixelModeStatus', `Loaded frame ${frameNum} from the video.`, false);
    renderFramesMode();
    renderPixelsMode();
  } catch (error) {
    setStatus('pixelModeStatus', error.message, true);
  }
}

function uploadFrameForPixels(file) {
  try {
    const frameNum = getFrameNumberFromInput();
    const reader = new FileReader();
    reader.onload = () => {
      const image = new Image();
      image.onload = () => {
        state.frameImages[String(frameNum)] = {
          dataUrl: String(reader.result),
          width: image.naturalWidth,
          height: image.naturalHeight,
          updatedAt: Date.now(),
        };
        state.savedFrames = normalizeFrameList([...state.savedFrames, frameNum]);
        runtime.frameImageCache.delete(frameNum);
        runtime.activePixelFrame = frameNum;
        persistState();
        setStatus('pixelModeStatus', `Uploaded custom frame ${frameNum}.`, false);
        renderFramesMode();
        renderPixelsMode();
      };
      image.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  } catch (error) {
    setStatus('pixelModeStatus', error.message, true);
  }
}

function getCellFromPointer(event) {
  const canvas = elements.pixelOverlayCanvas;
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;
  const x = (event.clientX - rect.left) * scaleX;
  const y = (event.clientY - rect.top) * scaleY;
  const col = Math.floor(x / CELL_SIZE);
  const row = Math.floor(y / CELL_SIZE);
  if (row < 0 || col < 0) {
    return null;
  }
  const maxRows = Math.floor(canvas.height / CELL_SIZE);
  const maxCols = Math.floor(canvas.width / CELL_SIZE);
  if (row >= maxRows || col >= maxCols) {
    return null;
  }
  return { row, col, key: `${row}:${col}` };
}

function commitPaintCell(cell) {
  if (!cell || runtime.paintedCells.has(cell.key)) {
    return;
  }
  runtime.paintedCells.add(cell.key);
  const frameNum = runtime.activePixelFrame;
  if (frameNum === null) {
    return;
  }
  const current = new Map(getPixels(frameNum).map((pixel) => [`${pixel[0]}:${pixel[1]}`, pixel]));
  if (runtime.paintValue) {
    current.set(cell.key, [cell.row, cell.col]);
  } else {
    current.delete(cell.key);
  }
  setPixels(frameNum, [...current.values()]);
}

function beginPaint(event) {
  if (runtime.activePixelFrame === null || elements.pixelOverlayCanvas.width <= 1) {
    return;
  }
  const cell = getCellFromPointer(event);
  if (!cell) {
    return;
  }
  const pixels = new Set(getPixels(runtime.activePixelFrame).map((pixel) => `${pixel[0]}:${pixel[1]}`));
  runtime.isPainting = true;
  runtime.paintValue = !pixels.has(cell.key);
  runtime.paintedCells.clear();
  elements.pixelOverlayCanvas.setPointerCapture(event.pointerId);
  commitPaintCell(cell);
}

function movePaint(event) {
  if (!runtime.isPainting) {
    return;
  }
  commitPaintCell(getCellFromPointer(event));
}

function endPaint(event) {
  if (!runtime.isPainting) {
    return;
  }
  runtime.isPainting = false;
  runtime.paintedCells.clear();
  try {
    elements.pixelOverlayCanvas.releasePointerCapture(event.pointerId);
  } catch (error) {
    console.debug(error);
  }
}

function clearPixelsForActiveFrame() {
  if (runtime.activePixelFrame === null) {
    return;
  }
  setPixels(runtime.activePixelFrame, []);
  setStatus('pixelModeStatus', `Cleared pixels for frame ${runtime.activePixelFrame}.`, false);
}

async function autoLoadAllFramesFromVideo() {
  if (runtime.isAutoLoadingFrames) {
    console.log('[autoLoadAllFramesFromVideo] Already loading, skipping');
    return;
  }

  const frames = getFrameNumbersForPixels();
  if (frames.length === 0) {
    console.log('[autoLoadAllFramesFromVideo] No frames to load');
    return;
  }

  if (!elements.sourceVideo.src) {
    console.log('[autoLoadAllFramesFromVideo] No video loaded');
    setStatus('pixelModeStatus', 'No video is loaded. Load a video first.', true);
    return;
  }

  runtime.isAutoLoadingFrames = true;
  setStatus('pixelModeStatus', 'Auto-loading frames from video...', false);

  let loadedCount = 0;
  for (const frameNum of frames) {
    // Skip if already has image
    if (state.frameImages[String(frameNum)]) {
      console.log('[autoLoadAllFramesFromVideo] Frame', frameNum, 'already has image, skipping');
      continue;
    }

    try {
      console.log('[autoLoadAllFramesFromVideo] Loading frame', frameNum);
      await seekToTime(frameNum / DEFAULT_FRAME_RATE);
      // Add delay to ensure frame data is ready
      await new Promise(resolve => setTimeout(resolve, 50));
      const capture = captureCurrentFrameImage();
      state.frameImages[String(frameNum)] = {
        dataUrl: capture.dataUrl,
        width: capture.width,
        height: capture.height,
        updatedAt: Date.now(),
      };
      runtime.frameImageCache.delete(frameNum);
      loadedCount++;
      console.log('[autoLoadAllFramesFromVideo] Loaded frame', frameNum);
    } catch (error) {
      console.error('[autoLoadAllFramesFromVideo] Failed to load frame', frameNum, error);
    }
  }

  persistState();
  runtime.isAutoLoadingFrames = false;
  setStatus('pixelModeStatus', `Auto-loaded ${loadedCount} frame(s) from video.`, false);
  renderPixelsMode();
}

async function loadPresetJson() {
  try {
    const response = await fetch('preset.json');
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const raw = await response.json();
    const imported = {};
    for (const [frameKey, pixels] of Object.entries(raw)) {
      const frameNum = sanitizeFrameNumber(frameKey);
      if (frameNum === null) continue;
      imported[String(frameNum)] = sanitizePixels(pixels);
    }
    state.pixelsByFrame = { ...state.pixelsByFrame, ...imported };
    state.savedFrames = normalizeFrameList([...state.savedFrames, ...Object.keys(imported).map(Number)]);
    runtime.activePixelFrame = Number(Object.keys(imported)[0] || runtime.activePixelFrame);
    persistState();
    setStatus('pixelModeStatus', `Loaded ${Object.keys(imported).length} frame entries from preset.json.`, false);
    switchMode('pixels');
    renderFramesMode();
    renderPixelsMode();
    // Auto-load frames after importing
    setTimeout(() => autoLoadAllFramesFromVideo(), 100);
  } catch (error) {
    console.error('[loadPresetJson]', error);
    setStatus('pixelModeStatus', `Could not load preset.json: ${error.message}`, true);
  }
}

async function downloadPixelMask() {
  const allFrames = getFrameNumbersForPixels();
  if (allFrames.length === 0) {
    setStatus('pixelModeStatus', 'No frames with pixels to download.', true);
    return;
  }

  // Find the maximum dimensions needed
  let maxWidth = 0;
  let maxHeight = 0;
  for (const frameNum of allFrames) {
    const image = await loadFrameImage(frameNum);
    if (image) {
      maxWidth = Math.max(maxWidth, Math.floor(image.naturalWidth / CELL_SIZE) * CELL_SIZE);
      maxHeight = Math.max(maxHeight, Math.floor(image.naturalHeight / CELL_SIZE) * CELL_SIZE);
    }
  }

  if (maxWidth === 0 || maxHeight === 0) {
    setStatus('pixelModeStatus', 'No frame images available to download.', true);
    return;
  }

  // Create canvas with combined result
  const canvas = document.createElement('canvas');
  canvas.width = maxWidth;
  canvas.height = maxHeight;
  const context = canvas.getContext('2d');

  // Draw all frames' selected pixels
  for (const frameNum of allFrames) {
    const framePixels = getPixels(frameNum);
    if (framePixels.length === 0) continue;
    
    const image = await loadFrameImage(frameNum);
    if (!image) continue;

    // Draw each selected pixel
    for (const [row, col] of framePixels) {
      const srcX = col * CELL_SIZE;
      const srcY = row * CELL_SIZE;
      context.drawImage(
        image,
        srcX, srcY, CELL_SIZE, CELL_SIZE,
        srcX, srcY, CELL_SIZE, CELL_SIZE
      );
    }
  }

  downloadCanvas(canvas, 'combined-pixels.png');
  setStatus('pixelModeStatus', `Downloaded combined pixels from ${allFrames.length} frames.`, false);
}

function exportJson() {
  const payload = {};
  for (const frameNum of getFrameNumbersForPixels()) {
    payload[String(frameNum)] = getPixels(frameNum);
  }
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'frame_pixels.json';
  link.click();
  URL.revokeObjectURL(url);
  setStatus('pixelModeStatus', 'Exported frame_pixels.json.', false);
}

function importJson(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const raw = JSON.parse(String(reader.result));
      const imported = {};
      for (const [frameKey, pixels] of Object.entries(raw)) {
        const frameNum = sanitizeFrameNumber(frameKey);
        if (frameNum === null) {
          continue;
        }
        imported[String(frameNum)] = sanitizePixels(pixels);
      }
      state.pixelsByFrame = { ...state.pixelsByFrame, ...imported };
      state.savedFrames = normalizeFrameList([...state.savedFrames, ...Object.keys(imported).map(Number)]);
      runtime.activePixelFrame = Number(Object.keys(imported)[0] || runtime.activePixelFrame);
      persistState();
      setStatus('pixelModeStatus', `Imported ${Object.keys(imported).length} frame entries.`, false);
      renderFramesMode();
      renderPixelsMode();
      // Auto-load frames after importing
      setTimeout(() => autoLoadAllFramesFromVideo(), 100);
    } catch (error) {
      setStatus('pixelModeStatus', 'Could not import that JSON file.', true);
    }
  };
  reader.readAsText(file);
}

function handleKeyboardShortcuts(event) {
  if (runtime.activeMode !== 'frames') {
    return;
  }
  const tagName = document.activeElement?.tagName || '';
  if (['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(tagName)) {
    return;
  }
  if (event.code === 'Space') {
    event.preventDefault();
    togglePlayback();
    return;
  }
  if (event.code === 'ArrowRight') {
    event.preventDefault();
    stepFrames(event.shiftKey ? 5 : 1);
    return;
  }
  if (event.code === 'ArrowLeft') {
    event.preventDefault();
    stepFrames(event.shiftKey ? -5 : -1);
    return;
  }
  if (event.key === 's' || event.key === 'S') {
    event.preventDefault();
    saveCurrentVideoFrame();
    return;
  }
  if (event.key === 'd' || event.key === 'D') {
    event.preventDefault();
    downloadCurrentVideoFrame();
  }
}

function bindEvents() {
  elements.framesModeBtn.addEventListener('click', () => switchMode('frames'));
  elements.pixelsModeBtn.addEventListener('click', () => switchMode('pixels'));
  elements.togglePlaybackBtn.addEventListener('click', togglePlayback);
  elements.mainLoadPresetBtn.addEventListener('click', loadPresetJson);
  elements.saveFrameBtn.addEventListener('click', saveCurrentVideoFrame);
  elements.downloadFrameBtn.addEventListener('click', downloadCurrentVideoFrame);
  elements.clearSavedFramesBtn.addEventListener('click', clearAllSavedFrames);
  elements.speedSelect.addEventListener('change', () => {
    elements.sourceVideo.playbackRate = Number(elements.speedSelect.value);
  });
  elements.timelineBar.addEventListener('click', async (event) => {
    console.log('Timeline clicked');
    const rect = elements.timelineBar.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    if (Number.isFinite(elements.sourceVideo.duration)) {
      try {
        await seekToTime(elements.sourceVideo.duration * ratio);
      } catch (error) {
        console.error('Timeline seek failed:', error);
        setStatus('frameModeStatus', error.message, true);
      }
    } else {
      console.error('Video duration not available');
    }
  });
  elements.timelineBar.addEventListener('keydown', async (event) => {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      await stepFrames(1);
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      await stepFrames(-1);
    }
  });
  elements.sourceVideo.addEventListener('play', syncPlaybackLabel);
  elements.sourceVideo.addEventListener('pause', syncPlaybackLabel);
  elements.sourceVideo.addEventListener('timeupdate', updateTimeline);
  elements.sourceVideo.addEventListener('loadedmetadata', renderFramesMode);
  elements.videoFileInput.addEventListener('change', (event) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    revokeRuntimeVideoObjectUrl();
    runtime.videoObjectUrl = URL.createObjectURL(file);
    elements.sourceVideo.src = runtime.videoObjectUrl;
    elements.sourceVideo.load();
    elements.videoSourceLabel.textContent = file.name;
    setStatus('frameModeStatus', 'Loaded custom video file.', false);
  });
  elements.selectFrameBtn.addEventListener('click', openFrameFromInput);
  elements.highlightColorInput.addEventListener('input', () => {
    const value = elements.highlightColorInput.value.trim();
    // Basic validation for rgba format
    if (value.match(/^rgba?\(/)) {
      runtime.highlightColor = value;
      // Re-render overlay if we're in pixel mode and have an active frame
      if (runtime.activeMode === 'pixels' && runtime.activePixelFrame !== null) {
        renderPixelsMode();
      }
    }
  });
  elements.captureFrameForPixelsBtn.addEventListener('click', captureFrameForPixels);
  elements.uploadFrameBtn.addEventListener('click', () => elements.frameUploadInput.click());
  elements.frameUploadInput.addEventListener('change', (event) => {
    const file = event.target.files?.[0];
    if (file) {
      uploadFrameForPixels(file);
    }
    event.target.value = '';
  });
  elements.exportJsonBtn.addEventListener('click', exportJson);
  elements.loadPresetBtn.addEventListener('click', loadPresetJson);
  elements.importJsonBtn.addEventListener('click', () => elements.jsonImportInput.click());
  elements.jsonImportInput.addEventListener('change', (event) => {
    const file = event.target.files?.[0];
    if (file) {
      importJson(file);
    }
    event.target.value = '';
  });
  elements.downloadStoredFrameBtn.addEventListener('click', () => {
    if (runtime.activePixelFrame !== null) {
      downloadStoredFrame(runtime.activePixelFrame);
    }
  });
  elements.downloadPixelMaskBtn.addEventListener('click', downloadPixelMask);
  elements.clearPixelsBtn.addEventListener('click', clearPixelsForActiveFrame);
  elements.deleteFrameBtn.addEventListener('click', () => {
    if (runtime.activePixelFrame !== null) {
      deleteFrame(runtime.activePixelFrame);
    }
  });
  elements.pixelOverlayCanvas.addEventListener('pointerdown', beginPaint);
  elements.pixelOverlayCanvas.addEventListener('pointermove', movePaint);
  elements.pixelOverlayCanvas.addEventListener('pointerup', endPaint);
  elements.pixelOverlayCanvas.addEventListener('pointerleave', endPaint);
  window.addEventListener('keydown', handleKeyboardShortcuts);
}

// Handle URL fragment navigation (#preview shows fullscreen preview)
async function handleHashNavigation() {
  const hash = window.location.hash.slice(1) || 'main';
  console.log('[hashNav] Current hash:', hash);
  
  if (hash === 'preview') {
    // Switch to pixels mode immediately
    if (runtime.currentMode !== 'pixels') {
      switchMode('pixels');
    }
    
    // Show fullscreen preview
    document.body.classList.add('preview-fullscreen');
    
    // Try to load preview.png instantly
    const previewLoaded = await loadPreviewImage();
    
    if (previewLoaded) {
      console.log('[hashNav] preview.png displayed, loading frames in background...');
      // Scroll to preview
      setTimeout(() => {
        elements.pixelPreviewCanvas.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 50);
    }
    
    // Auto-load preset if nothing is loaded yet (in background)
    if (!state.pixelsByFrame || Object.keys(state.pixelsByFrame).length === 0) {
      console.log('[hashNav] No preset loaded, auto-loading preset.json...');
      try {
        // Fetch preset.json
        const response = await fetch('preset.json');
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        const raw = await response.json();
        const imported = {};
        for (const [frameKey, pixels] of Object.entries(raw)) {
          const frameNum = sanitizeFrameNumber(frameKey);
          if (frameNum === null) continue;
          imported[String(frameNum)] = sanitizePixels(pixels);
        }
        state.pixelsByFrame = { ...state.pixelsByFrame, ...imported };
        state.savedFrames = normalizeFrameList([...state.savedFrames, ...Object.keys(imported).map(Number)]);
        runtime.activePixelFrame = Number(Object.keys(imported)[0] || runtime.activePixelFrame);
        persistState();
        renderFramesMode();
        renderPixelsMode();
        
        // Load frames in background only if no frame images exist
        const hasFrameImages = Object.keys(state.frameImages || {}).length > 0;
        if (!hasFrameImages && !previewLoaded) {
          console.log('[hashNav] No cached frames, loading from video in background...');
          setTimeout(() => autoLoadAllFramesFromVideo(), 500);
        } else {
          console.log('[hashNav] Using cached frames or preview.png');
        }
      } catch (e) {
        console.error('[hashNav] Failed to auto-load preset:', e);
        if (!previewLoaded) {
          setStatus('pixelModeStatus', 'Failed to load preset and preview.png', true);
        }
      }
    } else if (!previewLoaded) {
      // Preset already loaded, just render
      await drawPreview();
    }
  } else {
    // Normal view
    document.body.classList.remove('preview-fullscreen');
  }
}

// Listen for hash changes
window.addEventListener('hashchange', handleHashNavigation);

function init() {
  bindEvents();
  syncPlaybackLabel();
  elements.pixelFrameInput.value = String(state.currentFrame || 0);
  elements.highlightColorInput.value = runtime.highlightColor;
  renderFramesMode();
  renderPixelsMode();
  autoLoadVideo();
  handleHashNavigation(); // Handle initial hash on page load
}

init();