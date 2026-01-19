"use client";

import { useEffect, useState, use } from "react";
import { JobState, AssetKind } from "@/lib/types";

export default function EditorPage({ params }: { params: Promise<{ jobId: string }> }) {
    const { jobId } = use(params);
    const [job, setJob] = useState<any>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        let interval: NodeJS.Timeout;

        const fetchJob = async () => {
            try {
                const res = await fetch(`/api/jobs/${jobId}`);
                if (res.ok) {
                    const data = await res.json();
                    setJob(data);

                    if (["READY", "FAILED", "CANCELED"].includes(data.state)) {
                        clearInterval(interval);
                    }
                }
            } catch (err) {
                console.error(err);
            } finally {
                setLoading(false);
            }
        };

        fetchJob();
        interval = setInterval(fetchJob, 1500); // Poll every 1.5s

        return () => clearInterval(interval);
    }, [jobId]);

    if (loading && !job) return <div className="p-10">Loading...</div>;
    if (!job) return <div className="p-10">Job not found</div>;

    const runCommand = `python apps/worker/run.py --jobId="${job.jobId}" --url="${job.sourceUrl}"`;

    return (
        <main className="flex min-h-screen flex-col items-center p-24">
            <div className="w-full max-w-3xl space-y-8">
                <div className="bg-white dark:bg-zinc-800 p-8 rounded-xl shadow-lg">
                    <div className="flex justify-between items-start mb-6">
                        <div>
                            <h1 className="text-3xl font-bold mb-2">Job Status</h1>
                            <p className="font-mono text-sm text-gray-500">{job.jobId}</p>
                        </div>
                        <div className={`px-4 py-2 rounded-full font-bold text-sm ${job.state === 'READY' ? 'bg-green-100 text-green-800' :
                                job.state === 'FAILED' ? 'bg-red-100 text-red-800' :
                                    'bg-blue-100 text-blue-800'
                            }`}>
                            {job.state}
                        </div>
                    </div>

                    <div className="mb-6">
                        <div className="flex justify-between text-sm mb-1">
                            <span>Progress</span>
                            <span>{job.progress}%</span>
                        </div>
                        <div className="w-full bg-gray-200 rounded-full h-2.5 dark:bg-gray-700">
                            <div
                                className="bg-blue-600 h-2.5 rounded-full transition-all duration-500"
                                style={{ width: `${job.progress}%` }}
                            ></div>
                        </div>
                    </div>

                    <p className="text-gray-600 dark:text-gray-300 mb-6">
                        {job.message || "No status message"}
                    </p>

                    {job.error && (
                        <div className="bg-red-50 border-l-4 border-red-500 p-4 mb-6">
                            <p className="text-red-700">{job.error}</p>
                        </div>
                    )}

                    <div className="bg-zinc-100 dark:bg-zinc-900 p-4 rounded text-xs font-mono break-all relative group">
                        <p className="mb-1 text-gray-500">Run Worker (Manual):</p>
                        <div>{runCommand}</div>
                    </div>
                </div>

                {job.assets && job.assets.length > 0 && (
                    <div className="bg-white dark:bg-zinc-800 p-8 rounded-xl shadow-lg">
                        <h2 className="text-xl font-bold mb-4">Assets</h2>
                        <ul className="space-y-2">
                            {job.assets.map((asset: any) => (
                                <li key={asset.id} className="flex justify-between text-sm border-b pb-2 dark:border-zinc-700">
                                    <span className="font-semibold">{asset.kind}</span>
                                    <span className="font-mono text-gray-500">{asset.path}</span>
                                </li>
                            ))}
                        </ul>
                    </div>
                )}
            </div>
        </main>
    );
}
