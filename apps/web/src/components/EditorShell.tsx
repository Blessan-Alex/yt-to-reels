import React, { useEffect, useState, useRef, useCallback } from 'react';
import { formatTime } from '@/lib/format';
import { ClipList, ClipDto } from '@/components/ClipList';

type EditorShellProps = {
    jobId: string;
    jobState: string;
    sourceUrl?: string | null;
};

type TranscriptSegment = {
    id: number;
    startSec: number;
    endSec: number;
    text: string;
};

export const EditorShell: React.FC<EditorShellProps> = ({ jobId, jobState, sourceUrl }) => {
    const videoRef = useRef<HTMLVideoElement>(null);
    const [transcript, setTranscript] = useState<TranscriptSegment[]>([]);
    const [isLoadingTranscript, setIsLoadingTranscript] = useState(false);
    const [activeSegmentId, setActiveSegmentId] = useState<number | null>(null);

    // Clip State
    const [inSec, setInSec] = useState<number | null>(null);
    const [outSec, setOutSec] = useState<number | null>(null);
    const [clips, setClips] = useState<ClipDto[]>([]);
    const [isLoadingClips, setIsLoadingClips] = useState(false);
    const [isSavingClip, setIsSavingClip] = useState(false);

    // Fetch transcript when ready
    useEffect(() => {
        const canFetch = ['TRANSCRIBING', 'READY', 'INDEXING', 'GENERATING_PREVIEW', 'AUDIO_EXTRACTING'].includes(jobState);
        if (canFetch && transcript.length === 0 && !isLoadingTranscript) {
            setIsLoadingTranscript(true);
            fetch(`/api/jobs/${jobId}/transcript`)
                .then(res => res.json())
                .then(data => {
                    if (data.segments) {
                        setTranscript(data.segments);
                    }
                })
                .catch(err => console.error("Failed to load transcript", err))
                .finally(() => setIsLoadingTranscript(false));
        }
    }, [jobId, jobState, transcript.length, isLoadingTranscript]);

    // Fetch clips on load
    const fetchClips = useCallback(() => {
        setIsLoadingClips(true);
        fetch(`/api/jobs/${jobId}/clips`)
            .then(res => res.json())
            .then(data => {
                if (data.clips) {
                    setClips(data.clips);
                }
            })
            .catch(err => console.error("Failed to load clips", err))
            .finally(() => setIsLoadingClips(false));
    }, [jobId]);

    useEffect(() => {
        fetchClips();
    }, [fetchClips]);

    // Active segment highlight
    useEffect(() => {
        const video = videoRef.current;
        if (!video) return;

        const handleTimeUpdate = () => {
            const t = video.currentTime;
            const active = transcript.find(s => t >= s.startSec && t < s.endSec);
            if (active) {
                // Optimization: Only update if changed to avoid heavy re-renders
                setActiveSegmentId(prev => (prev !== active.id ? active.id : prev));
            }
        };

        video.addEventListener('timeupdate', handleTimeUpdate);
        return () => video.removeEventListener('timeupdate', handleTimeUpdate);
    }, [transcript]);

    const handleSeek = (time: number) => {
        if (videoRef.current) {
            videoRef.current.currentTime = time;
        }
    };

    // --- Clip Logic ---

    const currentTime = videoRef.current?.currentTime || 0;

    const handleSetIn = () => {
        if (!videoRef.current) return;
        const t = videoRef.current.currentTime;
        setInSec(t);
        // If OUT exists and is before NEW IN, clear OUT
        if (outSec !== null && outSec <= t) {
            setOutSec(null);
        }
    };

    const handleSetOut = () => {
        if (!videoRef.current) return;
        const t = videoRef.current.currentTime;

        if (inSec === null) {
            alert("Please set IN point first.");
            return;
        }
        if (t <= inSec) {
            alert("OUT point must be after IN point.");
            return;
        }
        setOutSec(t);
    };

    const handleSaveClip = async () => {
        if (inSec === null || outSec === null) return;
        setIsSavingClip(true);

        try {
            const res = await fetch(`/api/jobs/${jobId}/clips`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    startSec: inSec,
                    endSec: outSec,
                    // name is optional, server handles auto-naming
                }),
            });

            if (res.ok) {
                const data = await res.json();
                // Optimistic append or refetch
                fetchClips();
                // Reset IN/OUT
                setInSec(null);
                setOutSec(null);
            } else {
                const err = await res.json();
                alert(`Error saving clip: ${err.error}`);
            }
        } catch (e) {
            console.error(e);
            alert("Failed to save clip.");
        } finally {
            setIsSavingClip(false);
        }
    };

    const clearPoints = () => {
        setInSec(null);
        setOutSec(null);
    };

    // Keyboard shortcuts
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            // Ignore if typing in an input
            if ((e.target as HTMLElement).tagName === 'INPUT' || (e.target as HTMLElement).tagName === 'TEXTAREA') {
                return;
            }

            switch (e.key.toLowerCase()) {
                case 'i':
                    handleSetIn();
                    break;
                case 'o':
                    handleSetOut();
                    break;
                case 's':
                    if (inSec !== null && outSec !== null) {
                        handleSaveClip();
                    }
                    break;
                case 'escape':
                    clearPoints();
                    break;
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [inSec, outSec, handleSetIn, handleSetOut, handleSaveClip]);
    // Note: Dependencies here might be stale if functions aren't wrapped in useCallback or refined.
    // Ideally use refs for current values inside listener or simpler approach.
    // Re-attaching listener on state change is fine for MVP.


    return (
        <div className="flex flex-col lg:flex-row h-[calc(100vh-64px)] overflow-hidden bg-gray-50">

            {/* LEFT COLUMN: Transcript */}
            <div className="w-full lg:w-[350px] bg-white border-r border-gray-200 flex flex-col h-full shadow-sm z-10">
                <div className="p-4 border-b border-gray-200 bg-gray-50 flex justify-between items-center">
                    <h2 className="text-sm font-bold text-gray-700 uppercase tracking-wide">Transcript</h2>
                    <span className="text-xs text-gray-500 font-medium bg-gray-200 px-2 py-1 rounded-full">{transcript.length} lines</span>
                </div>

                <div className="flex-1 overflow-y-auto">
                    {transcript.length === 0 ? (
                        <div className="p-8 text-center">
                            {['CREATED', 'DOWNLOADING', 'AUDIO_EXTRACTING'].includes(jobState) ? (
                                <div className="space-y-4">
                                    <div className="animate-spin h-6 w-6 border-2 border-blue-500 border-t-transparent rounded-full mx-auto"></div>
                                    <p className="text-sm text-gray-500">Waiting for transcription...</p>
                                </div>
                            ) : (
                                <div className="p-4 bg-yellow-50 text-yellow-700 rounded text-sm">
                                    No transcript available.
                                </div>
                            )}
                        </div>
                    ) : (
                        <div className="divide-y divide-gray-100">
                            {transcript.map((seg) => (
                                <div
                                    key={seg.id}
                                    onClick={() => handleSeek(seg.startSec)}
                                    className={`
                                        group flex items-start gap-3 p-3 hover:bg-blue-50 cursor-pointer transition-colors duration-150
                                        ${activeSegmentId === seg.id ? 'bg-blue-50 border-l-4 border-blue-500' : 'border-l-4 border-transparent'}
                                    `}
                                >
                                    <span className="text-xs font-mono text-gray-400 mt-1 select-none w-12 shrink-0 group-hover:text-blue-400">
                                        {formatTime(seg.startSec)}
                                    </span>
                                    <p className="text-sm text-gray-700 leading-relaxed group-hover:text-gray-900">
                                        {seg.text}
                                    </p>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>

            {/* CENTER COLUMN: Preview */}
            <div className="flex-1 flex flex-col bg-gray-100 min-h-[500px]">
                <div className="p-4 border-b border-gray-200 bg-white lg:bg-transparent flex justify-between items-center">
                    <h2 className="text-sm font-semibold text-gray-700 uppercase tracking-wide">Preview</h2>
                    {/* Status Chips */}
                    <div className="flex space-x-2">
                        {inSec !== null && (
                            <span className="text-xs bg-green-100 text-green-700 px-2 py-1 rounded font-medium border border-green-200">
                                IN: {formatTime(inSec)}
                            </span>
                        )}
                        {outSec !== null && (
                            <span className="text-xs bg-red-100 text-red-700 px-2 py-1 rounded font-medium border border-red-200">
                                OUT: {formatTime(outSec)}
                            </span>
                        )}
                        {inSec !== null && outSec !== null && (
                            <span className="text-xs bg-blue-100 text-blue-700 px-2 py-1 rounded font-medium border border-blue-200">
                                DUR: {formatTime(outSec - inSec)}
                            </span>
                        )}
                    </div>
                </div>

                <div className="flex-1 flex flex-col items-center justify-center p-8">
                    <div className="w-full max-w-4xl aspect-video bg-black rounded-lg shadow-2xl flex items-center justify-center mb-6 relative overflow-hidden ring-1 ring-black/10">
                        {sourceUrl ? (
                            <video
                                ref={videoRef}
                                src={sourceUrl}
                                controls
                                className="w-full h-full object-contain"
                            />
                        ) : (
                            <div className="text-center text-gray-500">
                                <p className="text-lg font-medium">Video Loading...</p>
                                <p className="text-sm mt-2">State: {jobState}</p>
                            </div>
                        )}
                    </div>

                    {/* Clip Controls */}
                    <div className="w-full max-w-4xl bg-white p-4 rounded-lg shadow-sm border border-gray-200 flex items-center justify-between">
                        <div className="flex space-x-4">
                            <button
                                onClick={handleSetIn}
                                disabled={!sourceUrl}
                                className="flex flex-col items-center px-4 py-2 bg-gray-50 hover:bg-gray-100 active:bg-gray-200 text-gray-700 rounded border border-gray-200 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                title="Shortcut: I"
                            >
                                <span className="font-bold text-sm">Set IN</span>
                                <span className="text-[10px] text-gray-400 font-mono mt-0.5">I</span>
                            </button>
                            <button
                                onClick={handleSetOut}
                                disabled={!sourceUrl}
                                className="flex flex-col items-center px-4 py-2 bg-gray-50 hover:bg-gray-100 active:bg-gray-200 text-gray-700 rounded border border-gray-200 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                title="Shortcut: O"
                            >
                                <span className="font-bold text-sm">Set OUT</span>
                                <span className="text-[10px] text-gray-400 font-mono mt-0.5">O</span>
                            </button>
                        </div>

                        <div className="flex items-center space-x-4">
                            {(inSec !== null || outSec !== null) && (
                                <button
                                    onClick={clearPoints}
                                    className="text-xs text-gray-400 hover:text-red-500 underline"
                                >
                                    Clear Selection
                                </button>
                            )}
                            <button
                                onClick={handleSaveClip}
                                disabled={inSec === null || outSec === null || isSavingClip}
                                className="px-6 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded shadow-sm disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center"
                                title="Shortcut: S"
                            >
                                {isSavingClip ? (
                                    <>
                                        <svg className="animate-spin -ml-1 mr-2 h-4 w-4 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                                            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                                        </svg>
                                        Saving...
                                    </>
                                ) : (
                                    "Save Clip"
                                )}
                            </button>
                        </div>
                    </div>
                </div>
            </div>

            {/* RIGHT COLUMN: Clips */}
            <div className="hidden xl:flex w-[300px] bg-white border-l border-gray-200 flex-col h-full z-10">
                <div className="p-4 border-b border-gray-200 flex justify-between items-center">
                    <h2 className="text-sm font-semibold text-gray-700 uppercase tracking-wide">Clips</h2>
                    <span className="text-xs text-gray-500 font-medium bg-gray-100 px-2 py-1 rounded-full">{clips.length}</span>
                </div>
                <ClipList
                    jobId={jobId}
                    clips={clips}
                    onClipClick={(start) => handleSeek(start)}
                    isLoading={isLoadingClips}
                />
            </div>

        </div>
    );
};
