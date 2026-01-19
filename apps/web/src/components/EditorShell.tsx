import React, { useEffect, useState, useRef, useCallback } from 'react';
import { formatTime } from '@/lib/format';
import { ClipList, ClipDto } from '@/components/ClipList';
import { FramingOverlay } from '@/components/FramingOverlay';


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

type SearchMode = 'keyword' | 'semantic';

type KeywordResult = {
    segmentId: number;
    startSec: number;
    endSec: number;
    text: string;
    snippet: string;
    matchRanges: [number, number][];
};

type SemanticResult = {
    chunkId: number;
    startSec: number;
    endSec: number;
    score: number;
    text: string;
    snippet: string;
};

type SearchResult = KeywordResult | SemanticResult;

function isSemanticResult(result: SearchResult): result is SemanticResult {
    return 'score' in result;
}

function highlightText(text: string, matchRanges: [number, number][]): React.ReactNode {
    if (!matchRanges || matchRanges.length === 0) {
        return text;
    }

    // Sort ranges by start index
    const sortedRanges = [...matchRanges].sort((a, b) => a[0] - b[0]);
    const parts: React.ReactNode[] = [];
    let lastEnd = 0;

    for (let i = 0; i < sortedRanges.length; i++) {
        const [start, end] = sortedRanges[i];

        // Add text before this match
        if (start > lastEnd) {
            parts.push(<span key={`text-${i}`}>{text.slice(lastEnd, start)}</span>);
        }

        // Add highlighted match
        parts.push(
            <mark key={`mark-${i}`} className="bg-yellow-200 text-gray-900 px-0.5 rounded">
                {text.slice(start, end)}
            </mark>
        );

        lastEnd = end;
    }

    // Add remaining text
    if (lastEnd < text.length) {
        parts.push(<span key="text-end">{text.slice(lastEnd)}</span>);
    }

    return <>{parts}</>;
}

export const EditorShell: React.FC<EditorShellProps> = ({ jobId, jobState, sourceUrl }) => {
    const videoRef = useRef<HTMLVideoElement>(null);
    const [transcript, setTranscript] = useState<TranscriptSegment[]>([]);
    const [isLoadingTranscript, setIsLoadingTranscript] = useState(false);
    const [activeSegmentId, setActiveSegmentId] = useState<number | null>(null);

    // Search State
    const [searchQuery, setSearchQuery] = useState('');
    const [searchMode, setSearchMode] = useState<SearchMode>(() => {
        if (typeof window !== 'undefined') {
            return (localStorage.getItem('searchMode') as SearchMode) || 'keyword';
        }
        return 'keyword';
    });
    const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
    const [isSearching, setIsSearching] = useState(false);
    const [searchError, setSearchError] = useState<string | null>(null);
    const searchTimeoutRef = useRef<NodeJS.Timeout | null>(null);

    // Clip State
    const [inSec, setInSec] = useState<number | null>(null);
    const [outSec, setOutSec] = useState<number | null>(null);
    const [clips, setClips] = useState<ClipDto[]>([]);
    const [isLoadingClips, setIsLoadingClips] = useState(false);
    const [isSavingClip, setIsSavingClip] = useState(false);

    // Framing State
    const [activeClipId, setActiveClipId] = useState<string | null>(null);
    const [activeClipCropX, setActiveClipCropX] = useState<number | null>(null);
    const [activeClipCropMode, setActiveClipCropMode] = useState<'AUTO' | 'MANUAL'>('AUTO');
    const [unsavedCropX, setUnsavedCropX] = useState<number | null>(null);
    const [showFramingOverlay, setShowFramingOverlay] = useState(false);



    // Persist search mode
    useEffect(() => {
        localStorage.setItem('searchMode', searchMode);
    }, [searchMode]);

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

    // Search function
    const performSearch = useCallback(async (query: string, mode: SearchMode) => {
        if (query.trim().length < 2) {
            setSearchResults([]);
            setSearchError(null);
            return;
        }

        setIsSearching(true);
        setSearchError(null);

        try {
            const params = new URLSearchParams({
                q: query,
                mode: mode,
                limit: '30',
                offset: '0'
            });

            const res = await fetch(`/api/jobs/${jobId}/search?${params}`);
            const data = await res.json();

            if (data.error) {
                setSearchError(data.error);
                setSearchResults([]);
            } else {
                setSearchResults(data.results || []);
            }
        } catch (err) {
            console.error("Search failed:", err);
            setSearchError("Search failed");
            setSearchResults([]);
        } finally {
            setIsSearching(false);
        }
    }, [jobId]);

    // Debounced search
    useEffect(() => {
        if (searchTimeoutRef.current) {
            clearTimeout(searchTimeoutRef.current);
        }

        if (searchQuery.trim().length < 2) {
            setSearchResults([]);
            setSearchError(null);
            return;
        }

        const debounceMs = searchMode === 'keyword' ? 300 : 500;
        searchTimeoutRef.current = setTimeout(() => {
            performSearch(searchQuery, searchMode);
        }, debounceMs);

        return () => {
            if (searchTimeoutRef.current) {
                clearTimeout(searchTimeoutRef.current);
            }
        };
    }, [searchQuery, searchMode, performSearch]);

    // Handle Enter key for immediate search
    const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter') {
            if (searchTimeoutRef.current) {
                clearTimeout(searchTimeoutRef.current);
            }
            performSearch(searchQuery, searchMode);
        }
    };

    // Active segment highlight
    useEffect(() => {
        const video = videoRef.current;
        if (!video) return;

        const handleTimeUpdate = () => {
            const t = video.currentTime;
            const active = transcript.find(s => t >= s.startSec && t < s.endSec);
            if (active) {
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

    const handleClipClick = (clip: ClipDto) => {
        handleSeek(clip.startSec);
        setActiveClipId(clip.id);
        setActiveClipCropMode(clip.cropMode || 'AUTO');
        setActiveClipCropX(clip.cropX ?? null);
        setUnsavedCropX(clip.cropMode === 'MANUAL' ? clip.cropX ?? 0.5 : null);
        setShowFramingOverlay(true);
    };



    // --- Clip Logic ---

    const handleSetIn = () => {
        if (!videoRef.current) return;
        const t = videoRef.current.currentTime;
        setInSec(t);
        if (outSec !== null && outSec <= t) {
            setOutSec(null);
        }
        setShowFramingOverlay(false);
        setActiveClipId(null);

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
                }),
            });

            if (res.ok) {
                fetchClips();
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
        setShowFramingOverlay(false);
        setActiveClipId(null);
    };

    // Framing Handlers
    const handleCropChange = (newCropX: number) => {
        setUnsavedCropX(newCropX);
        // Automatically switch to manual mode UI locally
        if (activeClipCropMode !== 'MANUAL') {
            // We don't change saved state yet, just UI
            // But we need to update the overlay to show manual controls
            // Overlay uses cropMode prop.
        }
    };

    const handleSaveFraming = async () => {
        if (!activeClipId || unsavedCropX === null) return;

        try {
            const res = await fetch(`/api/clips/${activeClipId}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    cropMode: 'MANUAL',
                    cropX: unsavedCropX,
                    cropZoom: 1.0 // MVP default
                })
            });

            if (res.ok) {
                const data = await res.json();
                // Update local list
                setClips(prev => prev.map(c => c.id === activeClipId ? {
                    ...c,
                    cropMode: 'MANUAL',
                    cropX: unsavedCropX,
                    cropZoom: 1.0
                } : c));

                setActiveClipCropMode('MANUAL');
                setActiveClipCropX(unsavedCropX);
                // setUnsavedCropX(null); // Keep it set so it doesn't jump

                // Show toast?
            } else {
                alert("Failed to save framing");
            }
        } catch (e) {
            console.error("Save framing failed", e);
        }
    };

    const handleResetFraming = async () => {
        if (!activeClipId) return;

        try {
            const res = await fetch(`/api/clips/${activeClipId}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    cropMode: 'AUTO'
                })
            });

            if (res.ok) {
                setClips(prev => prev.map(c => c.id === activeClipId ? {
                    ...c,
                    cropMode: 'AUTO',
                    cropX: null,
                    cropZoom: 1.0
                } : c));

                setActiveClipCropMode('AUTO');
                setActiveClipCropX(null);
                setUnsavedCropX(null);
            }
        } catch (e) {
            console.error("Reset framing failed", e);
        }
    };

    // Keyboard shortcuts
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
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
                    if (activeClipId && unsavedCropX !== null) {
                        // Save framing
                        e.preventDefault();
                        handleSaveFraming();
                    }
                    break;
                case 'escape':
                    clearPoints();
                    break;
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [inSec, outSec, activeClipId, unsavedCropX]); // Dependencies for shortcuts

    const isSearchActive = searchQuery.trim().length >= 2;

    return (
        <div className="flex flex-col lg:flex-row h-[calc(100vh-64px)] overflow-hidden bg-gray-50">

            {/* LEFT COLUMN: Search + Transcript */}
            <div className="w-full lg:w-[350px] bg-white border-r border-gray-200 flex flex-col h-full shadow-sm z-10">
                {/* Search Header */}
                <div className="p-3 border-b border-gray-200 bg-gray-50 space-y-3">
                    {/* Search Input */}
                    <div className="relative">
                        <input
                            type="text"
                            placeholder="Search transcript…"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            onKeyDown={handleSearchKeyDown}
                            className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                        />
                        <svg
                            className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400"
                            xmlns="http://www.w3.org/2000/svg"
                            fill="none"
                            viewBox="0 0 24 24"
                            stroke="currentColor"
                        >
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                        </svg>
                        {isSearching && (
                            <div className="absolute right-3 top-1/2 -translate-y-1/2">
                                <div className="animate-spin h-4 w-4 border-2 border-blue-500 border-t-transparent rounded-full"></div>
                            </div>
                        )}
                    </div>

                    {/* Mode Switch */}
                    <div className="flex rounded-lg bg-gray-200 p-0.5">
                        <button
                            onClick={() => setSearchMode('keyword')}
                            className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${searchMode === 'keyword'
                                ? 'bg-white text-gray-900 shadow-sm'
                                : 'text-gray-600 hover:text-gray-900'
                                }`}
                        >
                            Keyword
                        </button>
                        <button
                            onClick={() => setSearchMode('semantic')}
                            className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${searchMode === 'semantic'
                                ? 'bg-white text-gray-900 shadow-sm'
                                : 'text-gray-600 hover:text-gray-900'
                                }`}
                        >
                            Semantic
                        </button>
                    </div>
                </div>

                {/* Panel Title */}
                <div className="px-4 py-2 border-b border-gray-100 flex justify-between items-center">
                    <h2 className="text-sm font-bold text-gray-700 uppercase tracking-wide">
                        {isSearchActive ? 'Search Results' : 'Transcript'}
                    </h2>
                    <span className="text-xs text-gray-500 font-medium bg-gray-200 px-2 py-1 rounded-full">
                        {isSearchActive ? searchResults.length : transcript.length}
                    </span>
                </div>

                {/* Content Area */}
                <div className="flex-1 overflow-y-auto">
                    {/* Error State */}
                    {searchError && (
                        <div className="p-4 m-3 bg-red-50 text-red-700 rounded-lg text-sm">
                            {searchError}
                        </div>
                    )}

                    {/* Search Results */}
                    {isSearchActive && !searchError && (
                        <>
                            {searchResults.length === 0 && !isSearching && (
                                <div className="p-8 text-center">
                                    <p className="text-gray-500 text-sm">No results found.</p>
                                </div>
                            )}
                            <div className="divide-y divide-gray-100">
                                {searchResults.map((result, idx) => (
                                    <div
                                        key={isSemanticResult(result) ? result.chunkId : result.segmentId}
                                        onClick={() => handleSeek(result.startSec)}
                                        className="group flex items-start gap-3 p-3 hover:bg-blue-50 cursor-pointer transition-colors border-l-4 border-transparent hover:border-blue-400"
                                    >
                                        <div className="flex flex-col items-center gap-1 w-14 shrink-0">
                                            <span className="text-xs font-mono text-gray-400 group-hover:text-blue-500">
                                                {formatTime(result.startSec)}
                                            </span>
                                            {isSemanticResult(result) && (
                                                <span className="text-[10px] text-gray-400 bg-gray-100 px-1.5 py-0.5 rounded">
                                                    {(result.score * 100).toFixed(0)}%
                                                </span>
                                            )}
                                        </div>
                                        <p className="text-sm text-gray-700 leading-relaxed group-hover:text-gray-900">
                                            {!isSemanticResult(result) && 'matchRanges' in result
                                                ? highlightText(result.text, result.matchRanges)
                                                : result.text
                                            }
                                        </p>
                                    </div>
                                ))}
                            </div>
                        </>
                    )}

                    {/* Normal Transcript */}
                    {!isSearchActive && (
                        <>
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
                        </>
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
                    <div className="w-full max-w-4xl aspect-video bg-black rounded-lg shadow-2xl flex items-center justify-center mb-6 relative overflow-hidden ring-1 ring-black/10 group">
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

                        {/* Framing Overlay Integration */}
                        {showFramingOverlay && activeClipId && (sourceUrl) && (
                            <FramingOverlay
                                cropX={unsavedCropX ?? activeClipCropX ?? 0.5}
                                cropMode={unsavedCropX !== null ? 'MANUAL' : activeClipCropMode}
                                onChange={handleCropChange}
                                onSave={handleSaveFraming}
                                onReset={handleResetFraming}
                            />
                        )}

                        {/* Framing Overlay Integration */}
                        {showFramingOverlay && activeClipId && (sourceUrl) && (
                            <FramingOverlay
                                cropX={unsavedCropX ?? activeClipCropX ?? 0.5}
                                cropMode={unsavedCropX !== null ? 'MANUAL' : activeClipCropMode}
                                onChange={handleCropChange}
                                onSave={handleSaveFraming}
                                onReset={handleResetFraming}
                            />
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
                    onClipClick={handleClipClick}
                    isLoading={isLoadingClips}
                    activeClipId={activeClipId}
                />
            </div>

        </div>
    );
};
