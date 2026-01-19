
import React from 'react';
import { formatTime } from '@/lib/format';

export type ClipDto = {
    id: string;
    name?: string | null;
    startSec: number;
    endSec: number;
    durationSec?: number;
    createdAt: string;
};

type ClipListProps = {
    clips: ClipDto[];
    onClipClick: (startSec: number, endSec: number) => void;
    isLoading?: boolean;
    activeClipId?: string | null;
};

export const ClipList: React.FC<ClipListProps> = ({ clips, onClipClick, isLoading, activeClipId }) => {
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
                return (
                    <div
                        key={clip.id}
                        onClick={() => onClipClick(clip.startSec, clip.endSec)}
                        className={`
                            p-3 hover:bg-blue-50 cursor-pointer transition-colors duration-150 group
                            ${activeClipId === clip.id ? 'bg-blue-50 border-l-4 border-blue-500' : 'border-l-4 border-transparent'}
                        `}
                    >
                        <div className="flex justify-between items-start mb-1">
                            <h3 className="text-sm font-semibold text-gray-700 group-hover:text-blue-700 truncate pr-2">
                                {clip.name || 'Untitled Clip'}
                            </h3>
                            <span className="text-xs font-mono text-gray-400 bg-gray-100 px-1.5 py-0.5 rounded">
                                {formatTime(duration)}
                            </span>
                        </div>
                        <div className="flex items-center text-xs text-gray-500 font-mono space-x-1">
                            <span>{formatTime(clip.startSec)}</span>
                            <span>→</span>
                            <span>{formatTime(clip.endSec)}</span>
                        </div>
                    </div>
                );
            })}
        </div>
    );
};
