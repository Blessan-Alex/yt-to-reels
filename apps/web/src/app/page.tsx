"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function Home() {
    const [url, setUrl] = useState("");
    const [loading, setLoading] = useState(false);
    const router = useRouter();

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        try {
            const res = await fetch("/api/jobs", {
                method: "POST",
                body: JSON.stringify({ sourceUrl: url }),
                headers: { "Content-Type": "application/json" },
            });
            const data = await res.json();
            if (data.jobId) {
                router.push(`/editor/${data.jobId}`);
            } else {
                alert("Failed to create job: " + JSON.stringify(data));
            }
        } catch (err) {
            alert("Error: " + err);
        } finally {
            setLoading(false);
        }
    };

    return (
        <main className="flex min-h-screen flex-col items-center justify-center p-24">
            <div className="z-10 max-w-5xl w-full items-center justify-center font-mono text-sm lg:flex">
                <div className="bg-white dark:bg-zinc-800 p-8 rounded-xl shadow-lg w-full max-w-md">
                    <h1 className="text-2xl font-bold mb-6 text-center">Create New Job</h1>
                    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                        <input
                            type="text"
                            placeholder="YouTube URL"
                            className="p-3 border rounded dark:bg-zinc-700 dark:border-zinc-600"
                            value={url}
                            onChange={(e) => setUrl(e.target.value)}
                            required
                        />
                        <button
                            type="submit"
                            disabled={loading}
                            className="bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 px-4 rounded transition-colors disabled:opacity-50"
                        >
                            {loading ? "Creating..." : "Create Job"}
                        </button>
                    </form>
                </div>
            </div>
        </main>
    );
}
