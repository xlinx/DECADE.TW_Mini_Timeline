import type { CSSProperties, ReactNode } from 'react';

export interface TimelineClip<TData extends Record<string, unknown> = Record<string, unknown>> {
  id: string;
  start: number;
  end: number;
  type: string;
  data: TData & { name?: string };
  [key: string]: unknown;
}

export interface TimelineSubTrack<TClip extends TimelineClip = TimelineClip> {
  id: string;
  name: string;
  actions: TClip[];
  [key: string]: unknown;
}

export interface TimelineTrack<TClip extends TimelineClip = TimelineClip> {
  id: string;
  name: string;
  collapsed?: boolean;
  actions: TClip[];
  subTracks?: TimelineSubTrack<TClip>[];
  [key: string]: unknown;
}

export interface ClipTypeDefinition {
  id: string;
  label: string;
  color?: string;
  defaultData?: Record<string, unknown>;
}

export interface TimelineLifecycleContext<TClip extends TimelineClip = TimelineClip> {
  time: number;
  previousTime: number;
  playing: boolean;
  rate: number;
  track: TimelineTrack<TClip> | null;
  subTrack: TimelineSubTrack<TClip> | null;
}

export interface TimelineChangeDetail {
  type: string;
  clipId?: string;
  [key: string]: unknown;
}

export interface MiniTimelineProps<TClip extends TimelineClip = TimelineClip> {
  value?: TimelineTrack<TClip>[];
  defaultValue?: TimelineTrack<TClip>[];
  onChange?: (tracks: TimelineTrack<TClip>[], detail: TimelineChangeDetail) => void;
  clipTypes?: ClipTypeDefinition[];
  duration?: number;
  defaultDuration?: number;
  onDurationChange?: (duration: number) => void;
  storageKey?: string;
  snapInterval?: number;
  minDuration?: number;
  playbackRate?: number;
  defaultPlaybackRate?: number;
  onPlaybackRateChange?: (rate: number) => void;
  onTimeChange?: (time: number) => void;
  onClipEnter?: (clip: TClip, context: TimelineLifecycleContext<TClip>) => void;
  onClipUpdate?: (clip: TClip, context: TimelineLifecycleContext<TClip>) => void;
  onClipLeave?: (clip: TClip, context: TimelineLifecycleContext<TClip>) => void;
  onActiveClipChange?: (clip: TClip | null) => void;
  className?: string;
  ariaLabel?: string;
}

export interface TimelineDocument<TClip extends TimelineClip = TimelineClip> {
  version: 1;
  duration: number;
  tracks: TimelineTrack<TClip>[];
}

export declare const MiniTimeline: <TClip extends TimelineClip = TimelineClip>(props: MiniTimelineProps<TClip>) => ReactNode;
export default MiniTimeline;

export declare const DEFAULT_DURATION: number;
export declare const DEFAULT_SNAP_INTERVAL: number;
export declare function normalizeTracks<TClip extends TimelineClip = TimelineClip>(value: unknown, options?: Record<string, unknown>): TimelineTrack<TClip>[];
export declare function parseTimelineDocument<TClip extends TimelineClip = TimelineClip>(document: unknown, options?: Record<string, unknown>): { tracks: TimelineTrack<TClip>[]; duration: number };
export declare function serializeTimeline<TClip extends TimelineClip = TimelineClip>(tracks: TimelineTrack<TClip>[], duration: number): TimelineDocument<TClip>;
