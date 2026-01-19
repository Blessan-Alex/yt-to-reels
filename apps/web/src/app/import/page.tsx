"use client";

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createJob } from '@/lib/api';

export default function ImportPage() {
    const [sourceUrl, setSourceUrl] = useState('');
    const [quality, setQuality] = useState('Best'); // Default
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const router = useRouter();

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!sourceUrl.trim()) {
            setError("Please paste a YouTube URL.");
            return;
        }

        setLoading(true);
        setError(null);

        try {
            // If "Best" is selected, send undefined/null to backend or handle logic
            const selectedQuality = quality === 'Best' ? undefined : quality;
            const { jobId } = await createJob(sourceUrl, selectedQuality);
            router.push(`/editor/${jobId}`);
        } catch (err: any) {
            setError(err.message || 'An unexpected error occurred.');
            setLoading(false);
        }
    };

    return (
        <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
            <div className="w-full max-w-md bg-white rounded-xl shadow-lg border border-gray-100 overflow-hidden">

                {/* Header */}
                <div className="px-8 py-6 bg-white border-b border-gray-100 text-center">
                    <h1 className="text-xl font-bold text-gray-800">Import YouTube Video</h1>
                    <p className="text-sm text-gray-500 mt-1">Paste a link to start creating reels</p>
                </div>

                {/* Content */}
                <div className="p-8">
                    <form onSubmit={handleSubmit} className="space-y-6">

                        {/* Input Group */}
                        <div className="space-y-2">
                            <label htmlFor="url" className="text-xs font-semibold text-gray-700 uppercase tracking-wider">
                                YouTube URL
                            </label>
                            <input
                                id="url"
                                type="text"
                                placeholder="https://www.youtube.com/watch?v=..."
                                value={sourceUrl}
                                onChange={(e) => setSourceUrl(e.target.value)}
                                className={`w-full px-4 py-3 bg-gray-50 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all ${error ? 'border-red-300 focus:ring-red-200' : 'border-gray-200'}`}
                                disabled={loading}
                            />
                        </div>

                        {/* Quality Selection */}
                        <div className="space-y-2">
                            <label htmlFor="quality" className="text-xs font-semibold text-gray-700 uppercase tracking-wider">
                                Video Quality
                            </label>
                            <select
                                id="quality"
                                value={quality}
                                onChange={(e) => setQuality(e.target.value)}
                                className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
                                disabled={loading}
                            >
                                <option value="Best">Best Available (Default)</option>
                                <option value="2160p">2160p (4K)</option>
                                <option value="1440p">1440p (2K)</option>
                                <option value="1080p">1080p (HD)</option>
                                <option value="720p">720p (HD)</option>
                                <option value="480p">480p</option>
                                <option value="360p">360p</option>
                            </select>
                        </div>

                        {error && (
                            <p className="text-xs text-red-600 bg-red-50 p-2 rounded border border-red-100 animate-fadeIn">
                                {error}
                            </p>
                        )}

                        {/* Submit Button */}
                        <button
                            type="submit"
                            disabled={loading}
                            className="w-full py-3 px-4 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg shadow-md hover:shadow-lg transition-all transform active:scale-95 disabled:opacity-70 disabled:cursor-not-allowed flex justify-center items-center space-x-2"
                        >
                            {loading ? (
                                <>
                                    <svg className="animate-spin h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                                    </svg>
                                    <span>Creating...</span>
                                </>
                            ) : (
                                <span>Create Job</span>
                            )}
                        </button>
                    </form>

                    {/* Debug Link (Optional but requested) */}
                    <div className="mt-6 pt-6 border-t border-gray-100 text-center">
                        <p className="text-xs text-gray-400">
                            Already have a job ID? <a className="text-blue-500 hover:underline cursor-pointer">Open Editor (coming soon)</a>
                        </p>
                    </div>

                </div>
            </div>
        </div>
    );
}
