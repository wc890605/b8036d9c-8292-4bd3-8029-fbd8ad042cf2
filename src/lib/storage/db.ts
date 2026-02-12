import Dexie, { Table } from 'dexie';

export interface MemoryAsset {
    id?: number; // Auto-incremented
    uuid: string; // Unique ID for sync
    file: Blob;
    type: 'image' | 'audio' | 'text';
    timestamp: number;
    latitude?: number;
    longitude?: number;
    syncStatus: 'pending' | 'uploading' | 'synced' | 'failed';
    uploadProgress: number; // 0-100
    remoteUrl?: string;
    projectId?: string;
}

export class TravelMemoryDB extends Dexie {
    assets!: Table<MemoryAsset>;

    constructor() {
        super('TravelMemoryDB');
        this.version(1).stores({
            assets: '++id, uuid, type, timestamp, syncStatus, projectId'
        });
    }
}

export const db = new TravelMemoryDB();
