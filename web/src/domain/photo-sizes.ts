export const PHOTO_WIDTHS = [320, 640, 768, 960, 1280] as const;
export type PhotoWidth = (typeof PHOTO_WIDTHS)[number];
