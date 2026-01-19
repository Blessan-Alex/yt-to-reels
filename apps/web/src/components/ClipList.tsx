import React, { useState, useEffect } from 'react';
import { formatTime } from '@/lib/format';

export type ClipDto = {
    id: string;
    name?: string | null;
    startSec: number;
    endSec: number;
    durationSec?: number;
    includeSubtitles?: boolean;
    cropMode?: 'AUTO' | 'MANUAL';
    cropX?: number | null;
    cropZoom?: number;
    createdAt: string;
};

type ClipListProps = {
    jobId: string;
    clips: ClipDto[];
    onClipClick: (clip: ClipDto) => void;
    isLoading?: boolean;
    activeClipId?: string | null;
};

type ExportState = {
    exportId: string;
    state: string; // CREATED, EXPORTING, DONE, FAILED
    progress: number;
    downloadUrl: string | null;
    error: string | null;
};

export const ClipList: React.FC<ClipListProps> = ({ jobId, clips, onClipClick, isLoading, activeClipId }) => {
    // Local state to track exports per clip
    const [exports, setExports] = useState<Record<string, ExportState>>({});
    // Local state for subtitle toggles (optimistic UI)
    const [subtitleToggles, setSubtitleToggles] = useState<Record<string, boolean>>({});

    // Initialize subtitle toggles from clips
    useEffect(() => {
        const initialToggles: Record<string, boolean> = {};
        clips.forEach(clip => {
            if (subtitleToggles[clip.id] === undefined) {
                initialToggles[clip.id] = clip.includeSubtitles ?? true;
            }
        });
        if (Object.keys(initialToggles).length > 0) {
            setSubtitleToggles(prev => ({ ...prev, ...initialToggles }));
        }
    }, [clips]);

    // Polling effect for exports
    useEffect(() => {
        const activeUploads = Object.entries(exports).filter(([_, status]) =>
            ['CREATED', 'EXPORTING'].includes(status.state) && status.exportId !== 'pending'
        );

        if (activeUploads.length === 0) return;

        const interval = setInterval(() => {
            activeUploads.forEach(async ([clipId, status]) => {
                try {
                    const res = await fetch(`/api/exports/${status.exportId}`);
                    if (res.ok) {
                        const data = await res.json();
                        setExports(prev => ({
                            ...prev,
                            [clipId]: {
                                exportId: data.exportId,
                                state: data.state,
                                progress: data.progress,
                                downloadUrl: data.download ? data.download.url : null,
                                error: data.error
                            }
                        }));
                    }
                } catch (e) {
                    console.error("Poll error", e);
                }
            });
        }, 1500);

        return () => clearInterval(interval);
    }, [exports]);

    const handleExport = async (e: React.MouseEvent, clipId: string) => {
        e.stopPropagation();

        try {
            setExports(prev => ({
                ...prev,
                [clipId]: {
                    exportId: 'pending',
                    state: 'CREATED',
                    progress: 0,
                    downloadUrl: null,
                    error: null
                }
            }));

            const res = await fetch(`/api/jobs/${jobId}/exports`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ clipId })
            });

            if (res.ok) {
                const data = await res.json();
                setExports(prev => ({
                    ...prev,
                    [clipId]: {
                        exportId: data.exportId,
                        state: data.state,
                        progress: 0,
                        downloadUrl: null,
                        error: null
                    }
                }));
            } else {
                const err = await res.json();
                alert(`Export failed: ${err.error}`);
                setExports(prev => {
                    const next = { ...prev };
                    delete next[clipId];
                    return next;
                });
            }
        } catch (err) {
            console.error(err);
            alert("Export request failed");
            setExports(prev => {
                const next = { ...prev };
                delete next[clipId];
                return next;
            });
        }
    };

    const handleSubtitleToggle = async (e: React.MouseEvent, clipId: string, currentValue: boolean) => {
        e.stopPropagation();
        const newValue = !currentValue;

        // Optimistic update
        setSubtitleToggles(prev => ({ ...prev, [clipId]: newValue }));

        try {
            const res = await fetch(`/api/clips/${clipId}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ includeSubtitles: newValue })
            });

            if (!res.ok) {
                // Revert on error
                setSubtitleToggles(prev => ({ ...prev, [clipId]: currentValue }));
                console.error("Failed to update subtitle toggle");
            }
        } catch (err) {
            // Revert on error
            setSubtitleToggles(prev => ({ ...prev, [clipId]: currentValue }));
            console.error("Failed to update subtitle toggle", err);
        }
    };

    if (isLoading && clips.length === 0) {
        return (
            <div className="flex-1 flex flex-col items-center justify-center text-gray-400">
                <div className="animate-spin h-6 w-6 border-2 border-blue-500 border-t-transparent rounded-full mb-2"></div>
                <p className="text-sm">Loading clips...</p>
            </div>
        );
    }

    if (clips.length === 0) {
        return (
            <div className="flex-1 p-6 flex flex-col items-center justify-center text-gray-400">
                <svg className="w-12 h-12 mb-3 text-gray-300" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
                </svg>
                <p className="font-medium text-sm">No clips yet</p>
                <p className="text-xs mt-1 text-gray-400">Set IN/OUT to create one</p>
            </div>
        );
    }

    return (
        <div className="flex-1 overflow-y-auto divide-y divide-gray-100">
            {clips.map((clip) => {
                const duration = clip.endSec - clip.startSec;
                const exportStatus = exports[clip.id];
                const subtitlesEnabled = subtitleToggles[clip.id] ?? clip.includeSubtitles ?? true;
                const isManualCrop = clip.cropMode === 'MANUAL';

                return (
                    <div
                        key={clip.id}
                        onClick={() => onClipClick(clip)}
                        className={`
                            p-3 hover:bg-blue-50 cursor-pointer transition-colors duration-150 group flex flex-col gap-2
                            ${activeClipId === clip.id ? 'bg-blue-50 border-l-4 border-blue-500' : 'border-l-4 border-transparent'}
                        `}
                    >
                        <div className="flex justify-between items-start">
                            <h3 className="text-sm font-semibold text-gray-700 group-hover:text-blue-700 truncate pr-2">
                                {clip.name || 'Untitled Clip'}
                            </h3>
                            <span className="text-xs font-mono text-gray-400 bg-gray-100 px-1.5 py-0.5 rounded">
                                {formatTime(duration)}
                            </span>
                        </div>
                        <div className="flex items-center justify-between">
                            <div className="flex items-center text-xs text-gray-500 font-mono space-x-1">
                                <span>{formatTime(clip.startSec)}</span>
                                <span>→</span>
                                <span>{formatTime(clip.endSec)}</span>
                            </div>

                            <div className="flex items-center gap-2">
                                {/* Framing Mode Badge */}
                                <span className={`
                                    text-[10px] font-medium px-1.5 py-0.5 rounded flex items-center gap-1
                                    ${activeClipId === clip.id ? 'opacity-100' : 'opacity-70 group-hover:opacity-100'}
                                    transition-opacity
                                    ${isManualCrop
                                        ? 'bg-purple-100 text-purple-700 border border-purple-200'
                                        : 'bg-green-50 text-green-600 border border-green-200'}
                                `}>
                                    {isManualCrop ? 'Manual' : 'Auto'}
                                </span>

                                {/* Subtitles Toggle */}
                                <button
                                    onClick={(e) => handleSubtitleToggle(e, clip.id, subtitlesEnabled)}
                                    className={`
                                        flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium
                                        transition-all duration-200 border
                                        ${subtitlesEnabled
                                            ? 'bg-blue-50 text-blue-600 border-blue-200 hover:bg-blue-100'
                                            : 'bg-white text-gray-400 border-gray-200 hover:bg-gray-50 hover:text-gray-500'}
                                    `}
                                    title={subtitlesEnabled ? "Subtitles enabled" : "Subtitles disabled"}
                                >
                                    <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 24 24">
                                        <path d="M19 4H5a2 2 0 00-2 2v12a2 2 0 002 2h14a2 2 0 002-2V6a2 2 0 00-2-2zm-8 10H7v-2h4v2zm6 0h-4v-2h4v2zm0-4H7V8h10v2z" />
                                    </svg>
                                    <span>CC</span>
                                    {subtitlesEnabled && (
                                        <svg className="w-2.5 h-2.5" fill="currentColor" viewBox="0 0 20 20">
                                            <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                                        </svg>
                                    )}
                                </button>
                            </div>
                        </div>

                        {/* Export Actions */}
                        <div className="flex items-center justify-end" onClick={(e) => e.stopPropagation()}>
                            {!exportStatus && (
                                <button
                                    onClick={(e) => handleExport(e, clip.id)}
                                    className="text-xs bg-white hover:bg-gray-100 border border-gray-200 text-gray-600 px-2 py-1 rounded shadow-sm transition-colors"
                                >
                                    Export
                                </button>
                            )}

                            {exportStatus && ['CREATED', 'EXPORTING'].includes(exportStatus.state) && (
                                <div className="flex items-center space-x-2">
                                    <div className="w-16 h-1.5 bg-gray-200 rounded-full overflow-hidden">
                                        <div
                                            className="h-full bg-blue-500 transition-all duration-500"
                                            style={{ width: `${exportStatus.progress}%` }}
                                        />
                                    </div>
                                    <span className="text-[10px] text-gray-500">{exportStatus.progress}%</span>
                                </div>
                            )}

                            {exportStatus && exportStatus.state === 'DONE' && exportStatus.downloadUrl && (
                                <a
                                    href={exportStatus.downloadUrl}
                                    download
                                    className="text-xs bg-green-50 text-green-700 hover:bg-green-100 border border-green-200 px-2 py-1 rounded font-medium transition-colors"
                                >
                                    Download
                                </a>
                            )}

                            {exportStatus && exportStatus.state === 'FAILED' && (
                                <span
                                    className="text-xs text-red-500 cursor-help"
                                    title={exportStatus.error || 'Unknown error'}
                                >
                                    Failed
                                </span>
                            )}
                        </div>
                    </div>
                );
            })}
        </div>
    );
};
