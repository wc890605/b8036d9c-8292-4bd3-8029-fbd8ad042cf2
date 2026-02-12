import { useEffect } from 'react';
import { db } from './lib/storage/db';

function App() {
    useEffect(() => {
        // Check DB connection on mount
        db.open().then(() => console.log('DB Opened')).catch(err => console.error('DB Error', err));
    }, []);

    return (
        <div className="min-h-screen bg-gray-900 text-white p-4">
            <h1 className="text-2xl font-bold mb-4">Travel Memory AI</h1>
            <p className="text-gray-400">Offline-first PWA for capturing memories.</p>
        </div>
    )
}

export default App
