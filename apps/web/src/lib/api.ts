
export async function createJob(sourceUrl: string, quality?: string): Promise<{ jobId: string }> {
    const res = await fetch("/api/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sourceUrl, quality }),
    });

    if (!res.ok) {
        const errorText = await res.text();
        throw new Error(errorText || "Failed to create job");
    }

    return res.json();
}

export async function getJob(jobId: string): Promise<any> {
    const res = await fetch(`/api/jobs/${jobId}`);

    if (!res.ok) {
        throw new Error(`Failed to fetch job: ${res.statusText}`);
    }

    return res.json();
}
