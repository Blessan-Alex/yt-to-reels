import React from 'react';

type JobStatusHeaderProps = {
    jobId: string;
    state: string;
    progress: number;
    message?: string | null;
    error?: string | null;
    lastUpdatedAt?: string | null;
    isPolling?: boolean;
    pollError?: string | null;
};

export const JobStatusHeader: React.FC<JobStatusHeaderProps> = ({
    jobId,
    state,
    progress,
    message,
    error,
    isPolling,
    pollError,
}) => {
    const getBadgeColor = (status: string) => {
        switch (status) {
            case 'READY':
                return 'bg-green-100 text-green-800';
            case 'FAILED':
                return 'bg-red-100 text-red-800';
            case 'DOWNLOADING':
            case 'TRANSCRIBING':
                return 'bg-blue-100 text-blue-800';
            default:
                return 'bg-gray-100 text-gray-800';
        }
    };

    return (
        <div className="sticky top-0 z-50 w-full bg-white border-b border-gray-200 shadow-sm">
            {/* Main Header Bar */}
            <div className="flex items-center justify-between px-4 py-3">
                {/* Left: Job ID */}
                <div className="flex items-center space-x-4">
                    <span className="text-sm font-medium text-gray-500">Job: {jobId}</span>
                </div>

                {/* Middle: State & Message */}
                <div className="flex items-center space-x-3 flex-1 justify-center">
                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium uppercase ${getBadgeColor(state)}`}>
                        {state}
                    </span>
                    {message && (
                        <span className="text-sm text-gray-600 truncate max-w-md">
                            {message}
                        </span>
                    )}
                </div>

                {/* Right: Progress */}
                <div className="flex items-center space-x-3 w-64 justify-end">
                    <div className="flex-1 w-full bg-gray-200 rounded-full h-2.5">
                        <div
                            className="bg-blue-600 h-2.5 rounded-full transition-all duration-500 ease-out"
                            style={{ width: `${Math.max(0, Math.min(100, progress))}%` }}
                        ></div>
                    </div>
                    <span className="text-sm font-medium text-gray-700 min-w-[3rem] text-right">
                        {progress}%
                    </span>
                </div>
            </div>

            {/* Error / Warning Area */}
            {(error || pollError) && (
                <div className={`px-4 py-2 text-sm text-center ${error ? 'bg-red-50 text-red-700' : 'bg-yellow-50 text-yellow-700'}`}>
                    {error ? (
                        <span>Error: {error}</span>
                    ) : (
                        <span>{pollError} Retrying...</span>
                    )}
                </div>
            )}
        </div>
    );
};
