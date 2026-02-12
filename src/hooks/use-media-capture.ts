import { useState } from 'react';
import { db } from '../lib/storage/db';
import { syncManager } from '../lib/sync/queue';
import { v4 as uuidv4 } from 'uuid'; // Note: In real app, install uuid package or use crypto.randomUUID()

export function useMediaCapture() {
    const [isCapturing, setIsCapturing] = useState(false);

    const saveMedia = async (file: Blob, type: 'image' | 'audio') => {
        setIsCapturing(true);
        try {
            const assetId = crypto.randomUUID();
            await db.assets.add({
                uuid: assetId,
                file,
                type,
                timestamp: Date.now(),
                syncStatus: 'pending',
                uploadProgress: 0,
            });

            // Trigger sync if online
            if (navigator.onLine) {
                syncManager.startSync();
            }
            return assetId;
        } catch (error) {
            console.error('Failed to save to IDB', error);
            throw error;
        } finally {
            setIsCapturing(false);
        }
    };

    return { saveMedia, isCapturing };
}
