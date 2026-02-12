# 旅遊記憶 AI 自動合成系統架構設計

## 1. 系統數據流向 (System Data Flow)

### 高層架構圖

graph TD
    User(("用戶 User"))
    subgraph Client ["前端 PWA (Mobile)"]
        UI["React UI"]
        IDB[("IndexedDB / LocalForage")]
        SW["Service Worker / Background Sync"]
        Upl["Resumable Uploader"]
    end

    subgraph Cloud ["後端服務 (Serverless/Container)"]
        API["API Gateway"]
        Auth["Auth Service"]
        MetaDB[("Metadata DB - Postgres")]
        ObjStore[("Object Storage - S3")]
        
        subgraph BatchProcessing ["每日排程 22:00"]
            Trigger(("Cron Trigger"))
            Orchestrator["Workflow Orchestrator (Temporal/Step Functions)"]
            
            subgraph AIServices ["AI 處理核心"]
                STT["STT Service (Whisper/M4T)"]
                TTS["TTS Service (SeamlessM4T)"]
                LLM["LLM (Script Refinement)"]
            end
            
            subgraph MediaEngine ["合成引擎"]
                TimeSync["Duration Calculator"]
                SubGen["Subtitle Generator (ASS/SRT)"]
                FFmpeg["FFmpeg Worker Cluster"]
            end
        end
    end

    User --> |"拍攝/錄音"| UI
    UI --> |"寫入"| IDB
    IDB --> |"Sync"| SW
    SW --> |"Multipart Upload"| API
    API --> |"Metadata"| MetaDB
    API --> |"Raw Assets"| ObjStore
    
    Trigger --> Orchestrator
    Orchestrator --> |"Fetch Daily Assets"| MetaDB
    Orchestrator --> |"Raw Audio"| STT
    STT --> |"Text"| LLM
    LLM --> |"Refined Script"| TTS
    TTS --> |"Audio Stream"| MediaEngine
    Orchestrator --> |"Raw Images"| MediaEngine
    MediaEngine --> |"Compose"| FFmpeg
    FFmpeg --> |"Final MP4"| ObjStore
    Orchestrator --> |"Update Status"| MetaDB
    Orchestrator --> |"Push Notification"| User

---

## 2. 前端核心組件設計 (Frontend Architecture)

### 核心技術選型
- **Framework**: React 19 (利用 Actions 與 Optimistic Updates)
- **State Management**: TanStack Query (Server State) + Zustand (Client Global State)
- **Offline Storage**: `idb-keyval` 或 `RxDB` (若資料關聯複雜)，推薦使用 **Dexie.js** (容易封裝 IndexedDB)。
- **File Upload**: `Uppy` 或 `react-uploady` (支援斷點續傳 Resumable Uploads, Tus 協議)。

### 模組詳細設計

#### A. 離線儲存與同步層 (`OfflineSyncLayer`)
不依賴即時網路，所有採集動作視為「本地優先」。

1. **資料模型 (Schema - SQLite/Postgres via SQLAlchemy/Pydantic)**
    ```python
    from pydantic import BaseModel
    from enum import Enum
    from datetime import datetime
    from typing import Optional

    class SyncStatus(str, Enum):
        PENDING = 'pending'
        UPLOADING = 'uploading'
        SYNCED = 'synced'
        FAILED = 'failed'

    class AssetType(str, Enum):
        IMAGE = 'image'
        AUDIO = 'audio'
        TEXT = 'text'

    class MemoryAsset(BaseModel):
        id: str  # UUID
        local_uri: str  # Path to local storage
        type: AssetType
        timestamp: float
        sync_status: SyncStatus = SyncStatus.PENDING
        retry_count: int = 0
        s3_key: Optional[str] = None
        
        class Config:
             from_attributes = True
    ```

3.  **FFmpeg 合成指令 (Python Wrapper)**
    使用 `ffmpeg-python` 或 `subprocess` 進行串接：
    ```python
    import ffmpeg

    def create_video_pipeline(images, audio_track, output_path):
        # Input Streams
        input_audio = ffmpeg.input(audio_track)
        
        # Image inputs with loops
        streams = []
        for img in images:
            streams.append(
                ffmpeg.input(img['path'], loop=1, t=img['duration'])
                .filter('fade', t='in', st=0, d=0.5)
                .filter('fade', t='out', st=img['duration']-0.5, d=0.5)
            )
            
        # Concatenate Video
        joined = ffmpeg.concat(*streams, n=len(images), v=1, a=0)
        
        # Add Subtitles & Audio
        output = (
            joined
            .filter('subtitles', 'subs.srt', force_style='Fontname=Noto Sans TC,FontSize=24')
            .output(input_audio, output_path, shortest=None)
        )
        
        output.run(overwrite_output=True)
    ```

---

## 5. 資料與刪除策略 (Data Lifecycle)

### 軟刪除與生命週期 (DLM)

1.  **狀態機設計**:
    *   Asset Table 欄位: `status`, `storage_class`, `soft_deleted_at`.
    *   Day 1 (上傳): `status: 'active'`, `storage_class: 'STANDARD'`.
    *   Day 2 (合成後): `status: 'processed'`.
    
2.  **每日清理 Job (Cleanup Worker)**:
    *   查詢 `status: 'processed'` 且 `created_at < now - 24h` 的 raw assets。
    *   **Action**: 不是刪除，而是轉換 Storage Class。
        *   `S3 Standard` -> `S3 Intelligent-Tiering` 或 `Glacier Instant Retrieval` (視回看頻率)。
    *   影片檔 (Output MP4) 則保留在 Standard 或 CDN 背後的 bucket。
    
3.  **真正刪除**:
    *   用戶手動刪除專案時，標記 `is_deleted = true`。
    *   保留 30 天 Grace Period 後，物理刪除 (Hard Delete)。
