"use client";

import React, { useEffect, useState, useCallback } from 'react';
import { JobStatusHeader } from '@/components/JobStatusHeader';
import { EditorShell } from '@/components/EditorShell';
import { getJob } from '@/lib/api';

type EditorClientProps = {
    jobId: string;
};

type JobData = {
    jobId: string;
    state: string;
    progress: number;
    message?: string | null;
    error?: string | null;
    updatedAt?: string | null;
    [key: string]: any;
};

export default function EditorClient({ jobId }: EditorClientProps) {
    const [job, setJob] = useState<JobData | null>(null);
    const [isPolling, setIsPolling] = useState(true);
    const [pollError, setPollError] = useState<string | null>(null);

    const fetchJobStatus = useCallback(async () => {
        try {
            const data = await getJob(jobId);
            setJob(data);
            setPollError(null);

            // Phase 3 note: We can stop polling on READY, but if we need post-READY updates later, adjust here.
            // For now, READY is fine to stop polling as download is done.
            if (['READY', 'FAILED', 'CANCELED'].includes(data.state)) {
                setIsPolling(false);
            }
        } catch (err: any) {
            console.error("Poll error:", err);
            setPollError("Connection issue.");
            // Do not stop polling on network error, just show warning (resilience)
        }
    }, [jobId]);

    useEffect(() => {
        // Initial fetch
        fetchJobStatus();

        // Start polling
        const intervalId = setInterval(() => {
            if (isPolling) {
                fetchJobStatus();
            }
        }, 1500);

        return () => clearInterval(intervalId);
    }, [jobId, isPolling, fetchJobStatus]);

    if (!job) {
        // Initial loading state before first poll succeeds
        return (
            <div className="flex items-center justify-center min-h-screen bg-gray-50">
                <div className="text-center">
                    <svg className="animate-spin h-8 w-8 text-blue-600 mx-auto mb-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                    </svg>
                    <p className="text-gray-500 font-medium">Loading job...</p>
                </div>
            </div>
        );
    }

    // Phase 3: Find source asset
    const sourceAsset = job.assets?.find((a: any) => a.kind === 'SOURCE_MP4');
    const sourceUrl = sourceAsset ? `/api/assets/${sourceAsset.id}` : null;

    return (
        <div className="flex flex-col min-h-screen bg-white">
            <JobStatusHeader
                jobId={job.jobId}
                state={job.state}
                progress={job.progress}
                message={job.message}
                error={job.error}
                isPolling={isPolling}
                pollError={pollError}
            />
            <EditorShell jobId={job.jobId} jobState={job.state} sourceUrl={sourceUrl} />
        </div>
    );
}
