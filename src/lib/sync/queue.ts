import { db, MemoryAsset } from '../storage/db';

const RETRY_DELAY = 5000; // 5 seconds
const MAX_RETRIES = 3;

export class SyncManager {
    private isSyncing = false;

    async startSync() {
        if (this.isSyncing || !navigator.onLine) return;
        this.isSyncing = true;

        try {
            const pendingAssets = await db.assets
                .where('syncStatus')
                .equals('pending')
                .or('syncStatus')
                .equals('failed')
                .toArray();

            for (const asset of pendingAssets) {
                if (!navigator.onLine) break; // Stop if went offline
                await this.processAsset(asset);
            }
        } finally {
            this.isSyncing = false;
        }
    }

    private async processAsset(asset: MemoryAsset) {
        try {
            await db.assets.update(asset.id!, { syncStatus: 'uploading' });

            // Simulate Chunked Upload (Replace with actual Tus/Multipart logic)
            await this.mockUpload(asset);

            await db.assets.update(asset.id!, {
                syncStatus: 'synced',
                uploadProgress: 100,
                remoteUrl: `https://mock-s3.com/${asset.uuid}`
            });
            console.log(`Synced asset: ${asset.uuid}`);

        } catch (error) {
            console.error(`Failed to sync asset ${asset.uuid}`, error);
            await db.assets.update(asset.id!, { syncStatus: 'failed' });
        }
    }

    // Mock Upload function to simulate network delay and progress
    private async mockUpload(asset: MemoryAsset) {
        const totalSize = asset.file.size;
        const chunkSize = 1024 * 1024; // 1MB chunks
        let uploaded = 0;

        while (uploaded < totalSize) {
            await new Promise(resolve => setTimeout(resolve, 500)); // Simulate latency
            uploaded += chunkSize;
            const progress = Math.min(100, Math.round((uploaded / totalSize) * 100));

            await db.assets.update(asset.id!, { uploadProgress: progress });
        }
    }
}

export const syncManager = new SyncManager();

// Setup listener for online status
window.addEventListener('online', () => {
    console.log('Online detected, starting sync...');
    syncManager.startSync();
});
