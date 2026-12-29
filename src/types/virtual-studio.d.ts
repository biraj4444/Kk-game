declare module 'virtual:studio-snapshot' {
  export interface StudioSnapshotEntry {
    content: string;
    size: number;
    folder: string;
    name: string;
    ext: string;
    protectedDelete: boolean;
  }
  export const STUDIO_SNAPSHOT: Record<string, StudioSnapshotEntry>;
}
