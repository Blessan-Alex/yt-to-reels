import React from 'react';

type EditorShellProps = {
    jobId: string;
    jobState: string;
    sourceUrl?: string | null;
};

export const EditorShell: React.FC<EditorShellProps> = ({ jobId, jobState, sourceUrl }) => {
    return (
        <div className="flex flex-col lg:flex-row h-[calc(100vh-64px)] overflow-hidden bg-gray-50">

            {/* LEFT COLUMN: Transcript Placeholder */}
            <div className="w-full lg:w-[320px] bg-white border-r border-gray-200 flex flex-col h-full">
                <div className="p-4 border-b border-gray-200">
                    <h2 className="text-sm font-semibold text-gray-700 uppercase tracking-wide">Transcript</h2>
                </div>
                <div className="flex-1 p-6 space-y-4 overflow-y-auto">
                    <div className="p-4 bg-gray-50 rounded border border-gray-100 text-center">
                        <p className="text-gray-500 text-sm mb-4">Transcript will appear here after transcription.</p>
                        <div className="space-y-3 animate-pulse">
                            <div className="h-2 bg-gray-200 rounded w-3/4 mx-auto"></div>
                            <div className="h-2 bg-gray-200 rounded w-5/6 mx-auto"></div>
                            <div className="h-2 bg-gray-200 rounded w-2/3 mx-auto"></div>
                            <div className="h-2 bg-gray-200 rounded w-4/5 mx-auto"></div>
                        </div>
                    </div>
                </div>
            </div>

            {/* CENTER COLUMN: Preview Placeholder */}
            <div className="flex-1 flex flex-col bg-gray-100 min-h-[500px]">
                <div className="p-4 border-b border-gray-200 bg-white lg:bg-transparent">
                    <h2 className="text-sm font-semibold text-gray-700 uppercase tracking-wide">Preview</h2>
                </div>

                <div className="flex-1 flex flex-col items-center justify-center p-8">
                    {/* Video Player or Placeholder */}
                    <div className="w-full max-w-4xl aspect-video bg-black rounded-lg shadow-lg flex items-center justify-center mb-8 relative overflow-hidden group">
                        {sourceUrl ? (
                            <video
                                src={sourceUrl}
                                controls
                                preload="metadata"
                                className="w-full h-full object-contain"
                            />
                        ) : (
                            <div className="text-center text-gray-500">
                                <p className="text-lg font-medium">Video preview coming in Phase 3</p>
                                <p className="text-sm mt-2">Job ID: {jobId}</p>
                            </div>
                        )}
                    </div>

                    {/* Controls Placeholder */}
                    <div className="flex space-x-4">
                        <button disabled className="px-6 py-2 bg-gray-300 text-gray-500 rounded font-medium cursor-not-allowed">
                            Set IN
                        </button>
                        <button disabled className="px-6 py-2 bg-gray-300 text-gray-500 rounded font-medium cursor-not-allowed">
                            Set OUT
                        </button>
                    </div>
                </div>
            </div>

            {/* RIGHT COLUMN: Clips Placeholder */}
            <div className="w-full lg:w-[320px] bg-white border-l border-gray-200 flex flex-col h-full">
                <div className="p-4 border-b border-gray-200">
                    <h2 className="text-sm font-semibold text-gray-700 uppercase tracking-wide">Clips</h2>
                </div>
                <div className="flex-1 p-6 flex flex-col items-center justify-center text-gray-400">
                    <svg className="w-12 h-12 mb-3 text-gray-300" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
                    </svg>
                    <p className="font-medium text-sm">No clips yet</p>
                    <p className="text-xs mt-1">Create clips in later phases.</p>
                </div>
            </div>

        </div>
    );
};
