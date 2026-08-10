import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CopyIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ExportIcon,
  ImportIcon,
  MinusIcon,
  PauseIcon,
  PlayIcon,
  PlusIcon,
  StartIcon,
  TrashIcon,
  ZoomInIcon,
  ZoomOutIcon,
} from './icons.jsx';
import {
  DEFAULT_DURATION,
  DEFAULT_SNAP_INTERVAL,
  addClipToLane,
  clamp,
  cloneValue,
  contentEnd,
  createId,
  findClip,
  getAllClips,
  getVisibleLanes,
  mapAllClips,
  normalizeTracks,
  parseTimelineDocument,
  removeClip,
  serializeTimeline,
} from './timeline-model.js';
import './MiniTimeline.css';

const MIN_ZOOM = 20;
const MAX_ZOOM = 240;
const DEFAULT_ZOOM = 80;

const defaultClipTypes = [
  { id: 'default', label: 'Clip', color: '#2f6da8', defaultData: { name: 'Clip' } },
];

const editableTarget = (target) => target instanceof HTMLElement && Boolean(target.closest('input, textarea, select, [contenteditable="true"]'));

const formatTime = (seconds) => {
  const safe = Math.max(0, Number(seconds) || 0);
  const minutes = Math.floor(safe / 60).toString().padStart(2, '0');
  const wholeSeconds = Math.floor(safe % 60).toString().padStart(2, '0');
  const hundredths = Math.floor((safe % 1) * 100).toString().padStart(2, '0');
  return `${minutes}:${wholeSeconds}:${hundredths}`;
};

const visualGrid = (zoom) => {
  if (zoom >= 160) return 0.1;
  if (zoom >= 90) return 0.25;
  if (zoom >= 50) return 0.5;
  return 1;
};

const Button = ({ label, children, className = '', ...props }) => (
  <button type="button" className={`mini-timeline__button ${className}`} aria-label={label} title={label} {...props}>{children}</button>
);

export const MiniTimeline = ({
  value,
  defaultValue = [],
  onChange,
  clipTypes = defaultClipTypes,
  duration: controlledDuration,
  defaultDuration = DEFAULT_DURATION,
  onDurationChange,
  storageKey,
  snapInterval = DEFAULT_SNAP_INTERVAL,
  minDuration = DEFAULT_SNAP_INTERVAL,
  playbackRate: controlledRate,
  defaultPlaybackRate = 1,
  onPlaybackRateChange,
  onTimeChange,
  onClipEnter,
  onClipUpdate,
  onClipLeave,
  onActiveClipChange,
  className = '',
  ariaLabel = 'Timeline editor',
}) => {
  const normalizedSnap = Math.max(0.001, Number(snapInterval) || DEFAULT_SNAP_INTERVAL);
  const normalizedMinDuration = Math.max(normalizedSnap, Number(minDuration) || normalizedSnap);
  const defaultType = clipTypes[0]?.id || 'default';
  const typeMap = useMemo(() => new Map(clipTypes.map((type) => [type.id, type])), [clipTypes]);

  const readInitial = () => {
    if (typeof window !== 'undefined' && storageKey) {
      try {
        const stored = window.localStorage.getItem(storageKey);
        if (stored) return parseTimelineDocument(JSON.parse(stored), { defaultDuration, snapInterval: normalizedSnap, defaultType });
      } catch { /* fall through to defaults */ }
    }
    const tracks = normalizeTracks(defaultValue, { snapInterval: normalizedSnap, defaultType });
    return { tracks, duration: Math.max(defaultDuration, contentEnd(tracks)) };
  };

  const [initial] = useState(readInitial);
  const [internalTracks, setInternalTracks] = useState(initial.tracks);
  const [internalDuration, setInternalDuration] = useState(initial.duration);
  const [internalRate, setInternalRate] = useState(defaultPlaybackRate);
  const [selectedId, setSelectedId] = useState(null);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [zoom, setZoom] = useState(DEFAULT_ZOOM);
  const [autoScroll, setAutoScroll] = useState(true);
  const [activeClip, setActiveClip] = useState(null);
  const [message, setMessage] = useState('');
  const [contextMenu, setContextMenu] = useState(null);

  const tracks = useMemo(() => value === undefined
    ? internalTracks
    : normalizeTracks(value, { snapInterval: normalizedSnap, defaultType }), [defaultType, internalTracks, normalizedSnap, value]);
  const latestContentEnd = contentEnd(tracks);
  const requestedDuration = controlledDuration === undefined ? internalDuration : Number(controlledDuration);
  const totalDuration = Math.max(defaultDuration, latestContentEnd, Number.isFinite(requestedDuration) ? requestedDuration : 0);
  const rate = controlledRate === undefined ? internalRate : controlledRate;
  const lanes = useMemo(() => getVisibleLanes(tracks), [tracks]);
  const selected = getAllClips(tracks).find((clip) => clip.id === selectedId) || null;
  const canvasWidth = totalDuration * zoom;

  const tracksRef = useRef(tracks);
  const durationRef = useRef(totalDuration);
  const rateRef = useRef(rate);
  const timeRef = useRef(time);
  const playingRef = useRef(false);
  const viewportRef = useRef(null);
  const headersRef = useRef(null);
  const playheadRef = useRef(null);
  const fileInputRef = useRef(null);
  const contextMenuRef = useRef(null);
  const animationRef = useRef(0);
  const lastRenderRef = useRef(0);
  const playbackStartRef = useRef({ clock: 0, time: 0 });
  const activeRef = useRef(new Map());
  const gestureRef = useRef(null);
  const panRef = useRef(null);

  useEffect(() => { tracksRef.current = tracks; }, [tracks]);
  useEffect(() => { durationRef.current = totalDuration; }, [totalDuration]);
  useEffect(() => { rateRef.current = rate; }, [rate]);
  useEffect(() => { timeRef.current = time; }, [time]);

  const persist = useCallback((nextTracks, nextDuration) => {
    if (!storageKey || typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(serializeTimeline(nextTracks, nextDuration)));
      setMessage('');
    } catch {
      setMessage('Timeline changes could not be saved.');
    }
  }, [storageKey]);

  const commitTracks = useCallback((updater, detail = { type: 'change' }) => {
    const current = tracksRef.current;
    const next = typeof updater === 'function' ? updater(current) : updater;
    tracksRef.current = next;
    if (value === undefined) setInternalTracks(next);
    onChange?.(cloneValue(next), detail);
    persist(next, durationRef.current);
  }, [onChange, persist, value]);

  const commitDuration = useCallback((requested) => {
    const next = Math.max(defaultDuration, contentEnd(tracksRef.current), Number(requested) || 0);
    durationRef.current = next;
    if (controlledDuration === undefined) setInternalDuration(next);
    onDurationChange?.(next);
    persist(tracksRef.current, next);
  }, [controlledDuration, defaultDuration, onDurationChange, persist]);

  const setRate = (next) => {
    if (controlledRate === undefined) setInternalRate(next);
    onPlaybackRateChange?.(next);
    rateRef.current = next;
    if (playingRef.current) playbackStartRef.current = { clock: performance.now(), time: timeRef.current };
  };

  const snap = useCallback((next) => Math.round(next / normalizedSnap) * normalizedSnap, [normalizedSnap]);

  const lifecycleContext = useCallback((clip, nextTime, previousTime) => {
    const found = findClip(tracksRef.current, clip.id);
    const track = found ? tracksRef.current[found.lane.trackIndex] : null;
    const subTrack = found?.lane.subTrackIndex == null ? null : track?.subTracks[found.lane.subTrackIndex];
    return { time: nextTime, previousTime, playing: playingRef.current, rate: rateRef.current, track, subTrack };
  }, []);

  const leaveAll = useCallback((nextTime = timeRef.current) => {
    activeRef.current.forEach((clip) => onClipLeave?.(clip, lifecycleContext(clip, nextTime, timeRef.current)));
    activeRef.current.clear();
  }, [lifecycleContext, onClipLeave]);

  const updateLifecycle = useCallback((nextTime, previousTime) => {
    const current = new Set();
    getAllClips(tracksRef.current).forEach((clip) => {
      if (nextTime < clip.start || nextTime >= clip.end) return;
      current.add(clip.id);
      const context = lifecycleContext(clip, nextTime, previousTime);
      if (!activeRef.current.has(clip.id)) {
        activeRef.current.set(clip.id, clip);
        onClipEnter?.(clip, context);
      } else onClipUpdate?.(clip, context);
    });
    activeRef.current.forEach((clip, id) => {
      if (!current.has(id)) {
        onClipLeave?.(clip, lifecycleContext(clip, nextTime, previousTime));
        activeRef.current.delete(id);
      }
    });
    const nextActive = getAllClips(tracksRef.current).find((clip) => current.has(clip.id)) || null;
    if (nextActive?.id !== activeClip?.id) {
      setActiveClip(nextActive);
      onActiveClipChange?.(nextActive);
    }
  }, [activeClip?.id, lifecycleContext, onActiveClipChange, onClipEnter, onClipLeave, onClipUpdate]);

  const seek = useCallback((requested) => {
    const next = clamp(Number(requested) || 0, 0, durationRef.current);
    const previous = timeRef.current;
    leaveAll(next);
    timeRef.current = next;
    if (playheadRef.current) playheadRef.current.style.transform = `translate3d(${next * zoom}px,0,0)`;
    setTime(next);
    onTimeChange?.(next);
    if (playingRef.current) {
      playbackStartRef.current = { clock: performance.now(), time: next };
      updateLifecycle(next, previous);
    } else {
      const nextActive = getAllClips(tracksRef.current).find((clip) => next >= clip.start && next < clip.end) || null;
      setActiveClip(nextActive);
      onActiveClipChange?.(nextActive);
    }
  }, [leaveAll, onActiveClipChange, onTimeChange, updateLifecycle, zoom]);

  const pause = useCallback(() => {
    playingRef.current = false;
    setPlaying(false);
    cancelAnimationFrame(animationRef.current);
    setTime(timeRef.current);
    leaveAll();
  }, [leaveAll]);

  const play = useCallback(() => {
    if (timeRef.current >= durationRef.current) seek(0);
    playbackStartRef.current = { clock: performance.now(), time: timeRef.current };
    playingRef.current = true;
    setPlaying(true);
  }, [seek]);

  useEffect(() => {
    if (!playing) return undefined;
    const tick = (clock) => {
      const previous = timeRef.current;
      const elapsed = (clock - playbackStartRef.current.clock) / 1000;
      const next = playbackStartRef.current.time + elapsed * rateRef.current;
      if (next >= durationRef.current) {
        seek(durationRef.current);
        pause();
        return;
      }
      timeRef.current = next;
      if (playheadRef.current) playheadRef.current.style.transform = `translate3d(${next * zoom}px,0,0)`;
      updateLifecycle(next, previous);
      if (clock - lastRenderRef.current > 80) {
        lastRenderRef.current = clock;
        setTime(next);
        onTimeChange?.(next);
      }
      if (autoScroll && viewportRef.current) {
        const viewport = viewportRef.current;
        const x = next * zoom;
        if (x > viewport.scrollLeft + viewport.clientWidth - 100) viewport.scrollLeft = Math.max(0, x - viewport.clientWidth * 0.35);
      }
      animationRef.current = requestAnimationFrame(tick);
    };
    animationRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(animationRef.current);
  }, [autoScroll, onTimeChange, pause, playing, seek, updateLifecycle, zoom]);

  useEffect(() => () => {
    cancelAnimationFrame(animationRef.current);
    leaveAll();
  }, [leaveAll]);

  const removeSelected = useCallback(() => {
    if (!selectedId) return;
    commitTracks((current) => removeClip(current, selectedId), { type: 'delete-clip', clipId: selectedId });
    setSelectedId(null);
  }, [commitTracks, selectedId]);

  useEffect(() => {
    const keydown = (event) => {
      if (editableTarget(event.target)) return;
      if (event.code === 'Space') {
        event.preventDefault();
        playingRef.current ? pause() : play();
      } else if ((event.key === 'Delete' || event.key === 'Backspace') && selectedId) {
        event.preventDefault();
        removeSelected();
      }
    };
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  }, [pause, play, removeSelected, selectedId]);

  const updateClip = (clipId, mapper, detailType = 'update-clip') => commitTracks(
    (current) => mapAllClips(current, (clip) => clip.id === clipId ? mapper(clip) : clip),
    { type: detailType, clipId },
  );

  const startClipGesture = (event, clipId, mode) => {
    if (event.button !== 0 || editableTarget(event.target)) return;
    event.preventDefault();
    event.stopPropagation();
    const found = findClip(tracksRef.current, clipId, true);
    if (!found) return;
    setSelectedId(clipId);
    event.currentTarget.setPointerCapture?.(event.pointerId);
    gestureRef.current = {
      mode,
      clipId,
      pointerId: event.pointerId,
      startX: event.clientX,
      originalStart: found.clip.start,
      originalEnd: found.clip.end,
      originalLaneKey: found.lane.key,
    };
  };

  const moveClipGesture = (event) => {
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    const delta = (event.clientX - gesture.startX) / zoom;
    const durationValue = gesture.originalEnd - gesture.originalStart;
    let start = gesture.originalStart;
    let end = gesture.originalEnd;
    let laneKey = gesture.originalLaneKey;
    if (gesture.mode === 'move') {
      start = Math.max(0, snap(gesture.originalStart + delta));
      end = start + durationValue;
      laneKey = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-mini-lane]')?.dataset.miniLane || laneKey;
    } else if (gesture.mode === 'left') start = clamp(snap(gesture.originalStart + delta), 0, gesture.originalEnd - normalizedMinDuration);
    else end = Math.max(gesture.originalStart + normalizedMinDuration, snap(gesture.originalEnd + delta));

    commitTracks((current) => {
      const found = findClip(current, gesture.clipId);
      if (!found) return current;
      const nextClip = { ...found.clip, start, end };
      return addClipToLane(removeClip(current, gesture.clipId), gesture.mode === 'move' ? laneKey : gesture.originalLaneKey, nextClip);
    }, { type: gesture.mode === 'move' ? 'move-clip' : 'trim-clip', clipId: gesture.clipId });
  };

  const endClipGesture = (event) => {
    if (gestureRef.current?.pointerId === event.pointerId) gestureRef.current = null;
  };

  const laneTime = (event) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return clamp(snap((event.clientX - rect.left) / zoom), 0, totalDuration);
  };

  const createClip = (laneKey, event) => {
    if (event.target.closest('.mini-timeline__clip')) return;
    const defaultLength = Math.max(1, normalizedMinDuration);
    const start = Math.min(laneTime(event), Math.max(0, totalDuration - normalizedMinDuration));
    const type = typeMap.get(defaultType);
    const clip = {
      id: createId('clip'),
      start,
      end: Math.min(totalDuration, start + defaultLength),
      type: defaultType,
      data: { name: type?.label || 'Clip', ...(type?.defaultData || {}) },
    };
    commitTracks((current) => addClipToLane(current, laneKey, clip), { type: 'create-clip', clipId: clip.id });
    setSelectedId(clip.id);
  };

  const addTrack = () => commitTracks((current) => [...current, {
    id: createId('track'), name: `Track ${current.length + 1}`, collapsed: false, actions: [], subTracks: [],
  }], { type: 'add-track' });

  const addSubTrack = (trackIndex) => commitTracks((current) => current.map((track, index) => index === trackIndex ? {
    ...track,
    collapsed: false,
    subTracks: [...track.subTracks, { id: createId('layer'), name: `Layer ${track.subTracks.length + 1}`, actions: [] }],
  } : track), { type: 'add-sub-track' });

  const deleteTrack = (trackIndex) => {
    if (tracksRef.current.length <= 1) return;
    if (!window.confirm('Delete this track, its sub-tracks, and all clips?')) return;
    commitTracks((current) => current.filter((_, index) => index !== trackIndex), { type: 'delete-track' });
    setSelectedId(null);
  };

  const deleteSubTrack = (trackIndex, subTrackIndex) => {
    if (!window.confirm('Delete this sub-track and all clips?')) return;
    commitTracks((current) => current.map((track, index) => index === trackIndex ? {
      ...track,
      subTracks: track.subTracks.filter((_, subIndex) => subIndex !== subTrackIndex),
    } : track), { type: 'delete-sub-track' });
    setSelectedId(null);
  };

  const openContext = (event, clipId, laneKey) => {
    event.preventDefault();
    event.stopPropagation();
    setSelectedId(clipId);
    setContextMenu({
      clipId, laneKey,
      x: clamp(event.clientX, 8, window.innerWidth - 176),
      y: clamp(event.clientY, 8, window.innerHeight - 92),
    });
  };

  const duplicateClip = () => {
    const found = findClip(tracksRef.current, contextMenu.clipId);
    if (!found) return;
    const durationValue = found.clip.end - found.clip.start;
    const copy = { ...cloneValue(found.clip), id: createId('clip'), start: found.clip.end, end: found.clip.end + durationValue };
    commitTracks((current) => addClipToLane(current, contextMenu.laneKey, copy), { type: 'duplicate-clip', clipId: copy.id });
    setSelectedId(copy.id);
    setContextMenu(null);
  };

  const deleteContextClip = () => {
    const clipId = contextMenu.clipId;
    const active = activeRef.current.get(clipId);
    if (active) onClipLeave?.(active, lifecycleContext(active, timeRef.current, timeRef.current));
    commitTracks((current) => removeClip(current, clipId), { type: 'delete-clip', clipId });
    activeRef.current.delete(clipId);
    setSelectedId(null);
    setContextMenu(null);
  };

  useEffect(() => {
    if (!contextMenu) return undefined;
    contextMenuRef.current?.focus();
    const pointerdown = (event) => { if (!contextMenuRef.current?.contains(event.target)) setContextMenu(null); };
    const keydown = (event) => { if (event.key === 'Escape') setContextMenu(null); };
    window.addEventListener('pointerdown', pointerdown);
    window.addEventListener('keydown', keydown);
    return () => {
      window.removeEventListener('pointerdown', pointerdown);
      window.removeEventListener('keydown', keydown);
    };
  }, [contextMenu]);

  const wheel = useCallback((event) => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    event.preventDefault();
    if (event.metaKey) {
      const rect = viewport.getBoundingClientRect();
      const pointerX = event.clientX - rect.left;
      const pointerTime = (viewport.scrollLeft + pointerX) / zoom;
      const nextZoom = clamp(zoom + (event.deltaY < 0 ? 10 : -10), MIN_ZOOM, MAX_ZOOM);
      setZoom(nextZoom);
      requestAnimationFrame(() => { viewport.scrollLeft = Math.max(0, pointerTime * nextZoom - pointerX); });
    } else if (event.ctrlKey) viewport.scrollLeft += event.deltaX || event.deltaY;
    else {
      viewport.scrollLeft += event.deltaX;
      viewport.scrollTop += event.deltaY;
    }
  }, [zoom]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return undefined;
    viewport.addEventListener('wheel', wheel, { passive: false });
    return () => viewport.removeEventListener('wheel', wheel);
  }, [wheel]);

  const beginPan = (event) => {
    if (event.button !== 2 || event.target.closest('.mini-timeline__clip')) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    panRef.current = { id: event.pointerId, x: event.clientX, y: event.clientY, left: viewportRef.current.scrollLeft, top: viewportRef.current.scrollTop };
  };
  const movePan = (event) => {
    const pan = panRef.current;
    if (!pan || pan.id !== event.pointerId) return;
    viewportRef.current.scrollLeft = pan.left - (event.clientX - pan.x);
    viewportRef.current.scrollTop = pan.top - (event.clientY - pan.y);
  };
  const endPan = (event) => { if (panRef.current?.id === event.pointerId) panRef.current = null; };

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(serializeTimeline(tracksRef.current, durationRef.current), null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `mini-timeline-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const importJson = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const parsed = parseTimelineDocument(JSON.parse(await file.text()), { defaultDuration, snapInterval: normalizedSnap, defaultType });
      pause();
      commitTracks(parsed.tracks, { type: 'import' });
      commitDuration(parsed.duration);
      setSelectedId(null);
      seek(0);
      setMessage('Timeline imported.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Timeline import failed.');
    }
  };

  const grid = visualGrid(zoom);
  const major = zoom >= 100 ? 1 : zoom >= 50 ? 2 : 5;
  const ticks = [];
  for (let tick = 0; tick <= totalDuration; tick += grid) ticks.push(Number(tick.toFixed(4)));

  return (
    <section className={`mini-timeline ${className}`} aria-label={ariaLabel}>
      <header className="mini-timeline__toolbar">
        <div className="mini-timeline__group">
          <Button label="Return to start" onClick={() => { pause(); seek(0); }}><StartIcon /></Button>
          <Button label={playing ? 'Pause' : 'Play'} className="is-primary" onClick={() => playing ? pause() : play()}>{playing ? <PauseIcon /> : <PlayIcon />}</Button>
          <output className="mini-timeline__time">{formatTime(time)}</output>
          <span className="mini-timeline__muted">/ {formatTime(totalDuration)}</span>
        </div>
        <div className="mini-timeline__active" aria-live="polite">
          <span>ACTIVE</span><strong>{activeClip?.data?.name || activeClip?.id || '—'}</strong>
        </div>
        <div className="mini-timeline__group mini-timeline__tools">
          <label>Duration <input type="number" min={latestContentEnd} step={normalizedSnap} value={totalDuration} onChange={(event) => commitDuration(event.target.value)} /> s</label>
          <select aria-label="Playback rate" value={rate} onChange={(event) => setRate(Number(event.target.value))}>{[0.25, 0.5, 1, 1.5, 2].map((item) => <option key={item} value={item}>{item}×</option>)}</select>
          <label><input type="checkbox" checked={autoScroll} onChange={(event) => setAutoScroll(event.target.checked)} /> Auto-scroll</label>
          <Button label="Zoom out" onClick={() => setZoom((current) => Math.max(MIN_ZOOM, current - 20))}><ZoomOutIcon /></Button>
          <span className="mini-timeline__muted">{Math.round(zoom / DEFAULT_ZOOM * 100)}%</span>
          <Button label="Zoom in" onClick={() => setZoom((current) => Math.min(MAX_ZOOM, current + 20))}><ZoomInIcon /></Button>
          <Button label="Add track" onClick={addTrack}><PlusIcon /> Track</Button>
          <Button label="Export JSON" onClick={exportJson}><ExportIcon /></Button>
          <Button label="Import JSON" onClick={() => fileInputRef.current?.click()}><ImportIcon /></Button>
          <input ref={fileInputRef} className="mini-timeline__file" type="file" accept="application/json,.json" onChange={importJson} />
        </div>
      </header>

      {selected && <div className="mini-timeline__inspector">
        <select aria-label="Clip type" value={selected.type} onChange={(event) => {
          const nextType = typeMap.get(event.target.value);
          updateClip(selected.id, (clip) => ({ ...clip, type: event.target.value, data: { ...(nextType?.defaultData || {}), ...clip.data } }), 'change-type');
        }}>{clipTypes.map((type) => <option key={type.id} value={type.id}>{type.label}</option>)}</select>
        <label>Name <input value={selected.data?.name || ''} onChange={(event) => updateClip(selected.id, (clip) => ({ ...clip, data: { ...clip.data, name: event.target.value } }))} /></label>
        <label>Start <input type="number" step={normalizedSnap} min="0" value={selected.start} onChange={(event) => updateClip(selected.id, (clip) => ({ ...clip, start: clamp(snap(Number(event.target.value)), 0, clip.end - normalizedMinDuration) }))} /> s</label>
        <label>End <input type="number" step={normalizedSnap} min={selected.start + normalizedMinDuration} value={selected.end} onChange={(event) => updateClip(selected.id, (clip) => ({ ...clip, end: Math.max(clip.start + normalizedMinDuration, snap(Number(event.target.value))) }))} /> s</label>
        <label>Length <input type="number" step={normalizedSnap} min={normalizedMinDuration} value={selected.end - selected.start} onChange={(event) => updateClip(selected.id, (clip) => ({ ...clip, end: clip.start + Math.max(normalizedMinDuration, snap(Number(event.target.value))) }))} /> s</label>
        <Button label="Delete selected clip" className="is-danger" onClick={removeSelected}><TrashIcon /></Button>
      </div>}

      <div className="mini-timeline__workspace">
        <aside className="mini-timeline__headers">
          <div className="mini-timeline__corner">TRACKS</div>
          <div ref={headersRef} className="mini-timeline__header-scroll">
            {lanes.map((lane) => {
              const track = tracks[lane.trackIndex];
              if (lane.isSubTrack) {
                const subTrack = track.subTracks[lane.subTrackIndex];
                return <div className="mini-timeline__track mini-timeline__track--sub" key={lane.key}>
                  <span>└</span>
                  <input aria-label="Sub-track name" value={subTrack.name} onChange={(event) => commitTracks((current) => current.map((item, index) => index === lane.trackIndex ? { ...item, subTracks: item.subTracks.map((sub, subIndex) => subIndex === lane.subTrackIndex ? { ...sub, name: event.target.value } : sub) } : item), { type: 'rename-sub-track' })} />
                  <small>{subTrack.actions.length}</small>
                  <Button label="Delete sub-track" onClick={() => deleteSubTrack(lane.trackIndex, lane.subTrackIndex)}><MinusIcon /></Button>
                </div>;
              }
              return <div className="mini-timeline__track" key={lane.key}>
                <Button label={track.collapsed ? 'Expand sub-tracks' : 'Collapse sub-tracks'} disabled={!track.subTracks.length} onClick={() => commitTracks((current) => current.map((item, index) => index === lane.trackIndex ? { ...item, collapsed: !item.collapsed } : item), { type: 'toggle-track' })}>{track.collapsed ? <ChevronRightIcon /> : <ChevronDownIcon />}</Button>
                <div><strong>{track.name}</strong><small>{track.actions.length} clips · {track.subTracks.length} sub</small></div>
                <Button label="Add sub-track" onClick={() => addSubTrack(lane.trackIndex)}><PlusIcon /></Button>
                <Button label="Delete track" disabled={tracks.length <= 1} onClick={() => deleteTrack(lane.trackIndex)}><MinusIcon /></Button>
              </div>;
            })}
          </div>
        </aside>

        <div ref={viewportRef} className="mini-timeline__viewport" onContextMenu={(event) => event.preventDefault()} onPointerDown={beginPan} onPointerMove={movePan} onPointerUp={endPan} onPointerCancel={endPan} onScroll={(event) => {
          if (headersRef.current) headersRef.current.scrollTop = event.currentTarget.scrollTop;
          if (contextMenu) setContextMenu(null);
        }}>
          <div className="mini-timeline__canvas" style={{ width: canvasWidth }}>
            <div className="mini-timeline__ruler" onPointerDown={(event) => { if (event.button === 0) { event.currentTarget.setPointerCapture?.(event.pointerId); seek(laneTime(event)); } }} onPointerMove={(event) => { if (event.currentTarget.hasPointerCapture?.(event.pointerId)) seek(laneTime(event)); }}>
              {ticks.map((tick) => {
                const isMajor = Math.abs(tick / major - Math.round(tick / major)) < 0.001;
                return <i key={tick} className={isMajor ? 'is-major' : ''} style={{ left: tick * zoom }}>{isMajor && <b>{formatTime(tick).slice(0, 5)}</b>}</i>;
              })}
            </div>
            {lanes.map((lane) => <div key={lane.key} data-mini-lane={lane.key} className={`mini-timeline__lane${lane.isSubTrack ? ' is-sub' : ''}`} onDoubleClick={(event) => createClip(lane.key, event)}>
              {lane.actions.map((clip) => {
                const type = typeMap.get(clip.type);
                const width = Math.max(8, (clip.end - clip.start) * zoom);
                return <div key={clip.id} className={`mini-timeline__clip${selectedId === clip.id ? ' is-selected' : ''}`} style={{ left: clip.start * zoom, width, '--clip-color': type?.color || '#526274' }} role="button" tabIndex="0" aria-label={`${clip.data?.name || clip.id}, ${formatTime(clip.start)} to ${formatTime(clip.end)}`} onClick={(event) => { event.stopPropagation(); setSelectedId(clip.id); }} onContextMenu={(event) => openContext(event, clip.id, lane.key)} onPointerDown={(event) => startClipGesture(event, clip.id, 'move')} onPointerMove={moveClipGesture} onPointerUp={endClipGesture} onPointerCancel={endClipGesture}>
                  <button type="button" className="mini-timeline__trim is-left" aria-label="Trim start" onPointerDown={(event) => startClipGesture(event, clip.id, 'left')} />
                  <small>{type?.label || clip.type}</small><strong>{clip.data?.name || clip.id}</strong>{width > 130 && <span>{formatTime(clip.end - clip.start)}</span>}
                  <button type="button" className="mini-timeline__trim is-right" aria-label="Trim end" onPointerDown={(event) => startClipGesture(event, clip.id, 'right')} />
                </div>;
              })}
            </div>)}
            <div ref={playheadRef} className="mini-timeline__playhead" style={{ transform: `translate3d(${time * zoom}px,0,0)` }}><span /></div>
          </div>
        </div>
      </div>

      {contextMenu && <div ref={contextMenuRef} className="mini-timeline__menu" style={{ left: contextMenu.x, top: contextMenu.y }} role="menu" tabIndex="-1">
        <button type="button" role="menuitem" onClick={duplicateClip}><CopyIcon /> Duplicate</button>
        <button type="button" role="menuitem" className="is-danger" onClick={deleteContextClip}><TrashIcon /> Delete</button>
      </div>}

      <footer className="mini-timeline__status"><span>Snap {normalizedSnap}s · ⌘+wheel zoom · Ctrl+wheel scroll · Right-drag pan</span>{message && <span role="alert">{message}</span>}</footer>
    </section>
  );
};

export default MiniTimeline;
