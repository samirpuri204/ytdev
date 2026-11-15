/** Shared shapes. Kept dependency-free so both the server bundle and the worker can use them. */

export type FormatRow = {
  id: string;
  label: string;
  ext: string;
  height: number | null;
  width: number | null;
  fps: number | null;
  vcodec: string | null;
  acodec: string | null;
  filesize: number | null;
  tbr: number | null;
  note: string;
  needsMerge: boolean;
};
