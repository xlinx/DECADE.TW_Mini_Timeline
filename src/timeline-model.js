export const DEFAULT_SNAP_INTERVAL = 0.1;
export const DEFAULT_DURATION = 60;

export const cloneValue = (value) => JSON.parse(JSON.stringify(value));
export const clamp = (value, minimum, maximum) => Math.min(Math.max(value, minimum), maximum);

export const createId = (prefix = 'item') => (
  `${prefix}-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`}`
);

const uniqueId = (candidate, usedIds) => {
  const base = String(candidate || createId('item'));
  let result = base;
  let suffix = 2;
  while (usedIds.has(result)) {
    result = `${base}-${suffix}`;
    suffix += 1;
  }
  usedIds.add(result);
  return result;
};

export const normalizeTracks = (value, options = {}) => {
  const snapInterval = Math.max(0.001, Number(options.snapInterval) || DEFAULT_SNAP_INTERVAL);
  const fallback = Array.isArray(options.fallback) ? options.fallback : [];
  const sourceRows = Array.isArray(value) ? value : fallback;
  const usedLaneIds = new Set();
  const usedClipIds = new Set();

  const normalizeActions = (actions) => Array.isArray(actions)
    ? actions.filter((clip) => clip && typeof clip === 'object').map((clip) => {
      const start = Math.max(0, Number.isFinite(Number(clip.start)) ? Number(clip.start) : 0);
      const endValue = Number.isFinite(Number(clip.end)) ? Number(clip.end) : start + 1;
      return {
        ...clip,
        id: uniqueId(clip.id, usedClipIds),
        start,
        end: Math.max(start + snapInterval, endValue),
        type: String(clip.type || clip.effectId || options.defaultType || 'default'),
        data: clip.data && typeof clip.data === 'object' ? clip.data : {},
      };
    })
    : [];

  return sourceRows.filter((track) => track && typeof track === 'object').map((track, trackIndex) => ({
    ...track,
    id: uniqueId(track.id || `track-${trackIndex + 1}`, usedLaneIds),
    name: String(track.name || track.id || `Track ${trackIndex + 1}`),
    collapsed: Boolean(track.collapsed),
    actions: normalizeActions(track.actions),
    subTracks: (Array.isArray(track.subTracks) ? track.subTracks : [])
      .filter((subTrack) => subTrack && typeof subTrack === 'object')
      .map((subTrack, subTrackIndex) => ({
        ...subTrack,
        id: uniqueId(subTrack.id || `layer-${subTrackIndex + 1}`, usedLaneIds),
        name: String(subTrack.name || subTrack.id || `Layer ${subTrackIndex + 1}`),
        actions: normalizeActions(subTrack.actions),
      })),
  }));
};

export const getAllClips = (tracks) => tracks.flatMap((track) => [
  ...track.actions,
  ...track.subTracks.flatMap((subTrack) => subTrack.actions),
]);

export const getVisibleLanes = (tracks) => tracks.flatMap((track, trackIndex) => {
  const parent = {
    key: `track:${track.id}`,
    id: track.id,
    name: track.name,
    actions: track.actions,
    trackIndex,
    subTrackIndex: null,
    isSubTrack: false,
  };
  if (track.collapsed) return [parent];
  return [parent, ...track.subTracks.map((subTrack, subTrackIndex) => ({
    key: `sub:${track.id}:${subTrack.id}`,
    id: subTrack.id,
    name: subTrack.name,
    actions: subTrack.actions,
    trackIndex,
    subTrackIndex,
    isSubTrack: true,
  }))];
});

export const mapAllClips = (tracks, mapper) => tracks.map((track) => ({
  ...track,
  actions: track.actions.map(mapper),
  subTracks: track.subTracks.map((subTrack) => ({
    ...subTrack,
    actions: subTrack.actions.map(mapper),
  })),
}));

export const removeClip = (tracks, clipId) => tracks.map((track) => ({
  ...track,
  actions: track.actions.filter((clip) => clip.id !== clipId),
  subTracks: track.subTracks.map((subTrack) => ({
    ...subTrack,
    actions: subTrack.actions.filter((clip) => clip.id !== clipId),
  })),
}));

export const addClipToLane = (tracks, laneKey, clip) => tracks.map((track) => {
  if (laneKey === `track:${track.id}`) return { ...track, actions: [...track.actions, clip] };
  return {
    ...track,
    subTracks: track.subTracks.map((subTrack) => laneKey === `sub:${track.id}:${subTrack.id}`
      ? { ...subTrack, actions: [...subTrack.actions, clip] }
      : subTrack),
  };
});

export const findClip = (tracks, clipId, visibleOnly = false) => {
  const lanes = visibleOnly ? getVisibleLanes(tracks) : tracks.flatMap((track, trackIndex) => [
    { key: `track:${track.id}`, actions: track.actions, trackIndex, subTrackIndex: null },
    ...track.subTracks.map((subTrack, subTrackIndex) => ({
      key: `sub:${track.id}:${subTrack.id}`,
      actions: subTrack.actions,
      trackIndex,
      subTrackIndex,
    })),
  ]);
  for (const lane of lanes) {
    const clip = lane.actions.find((item) => item.id === clipId);
    if (clip) return { clip, lane };
  }
  return null;
};

export const contentEnd = (tracks) => Math.max(0, ...getAllClips(tracks).map((clip) => clip.end));

export const serializeTimeline = (tracks, duration) => ({
  version: 1,
  duration,
  tracks: cloneValue(tracks),
});

export const parseTimelineDocument = (document, options = {}) => {
  if (Array.isArray(document)) {
    const tracks = normalizeTracks(document, options);
    return { tracks, duration: Math.max(options.defaultDuration || DEFAULT_DURATION, contentEnd(tracks)) };
  }
  if (!document || typeof document !== 'object' || !Array.isArray(document.tracks)) {
    throw new Error('Timeline JSON must contain a tracks array.');
  }
  const tracks = normalizeTracks(document.tracks, options);
  const requestedDuration = Number(document.duration);
  const duration = Math.max(
    options.defaultDuration || DEFAULT_DURATION,
    contentEnd(tracks),
    Number.isFinite(requestedDuration) ? requestedDuration : 0,
  );
  return { tracks, duration };
};
