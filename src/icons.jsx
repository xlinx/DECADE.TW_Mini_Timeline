const Icon = ({ children }) => <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{children}</svg>;

export const PlayIcon = () => <Icon><path d="m8 5 11 7-11 7Z" /></Icon>;
export const PauseIcon = () => <Icon><path d="M9 5v14M15 5v14" /></Icon>;
export const StartIcon = () => <Icon><path d="M5 5v14M19 6l-9 6 9 6Z" /></Icon>;
export const PlusIcon = () => <Icon><path d="M12 5v14M5 12h14" /></Icon>;
export const MinusIcon = () => <Icon><path d="M5 12h14" /></Icon>;
export const TrashIcon = () => <Icon><path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 11v5M14 11v5" /></Icon>;
export const CopyIcon = () => <Icon><rect x="8" y="8" width="11" height="11" rx="2" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></Icon>;
export const ImportIcon = () => <Icon><path d="M12 3v12M7 10l5 5 5-5M5 21h14" /></Icon>;
export const ExportIcon = () => <Icon><path d="M12 15V3M7 8l5-5 5 5M5 21h14" /></Icon>;
export const ZoomInIcon = () => <Icon><circle cx="10" cy="10" r="6" /><path d="m15 15 5 5M10 7v6M7 10h6" /></Icon>;
export const ZoomOutIcon = () => <Icon><circle cx="10" cy="10" r="6" /><path d="m15 15 5 5M7 10h6" /></Icon>;
export const ChevronRightIcon = () => <Icon><path d="m9 5 7 7-7 7" /></Icon>;
export const ChevronDownIcon = () => <Icon><path d="m5 9 7 7 7-7" /></Icon>;
