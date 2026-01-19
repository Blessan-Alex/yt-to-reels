import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(
    request: Request,
    { params }: { params: Promise<{ jobId: string }> } // Use Promise for dynamic route params
) {
    try {
        const { jobId } = await params; // Await the promise
        const job = await prisma.job.findUnique({
            where: { id: jobId },
            include: { assets: true },
        });

        if (!job) {
            return NextResponse.json({ error: "Job not found" }, { status: 404 });
        }

        return NextResponse.json({
            jobId: job.id,
            sourceUrl: job.sourceUrl,
            state: job.state,
            progress: job.progress,
            message: job.message,
            error: job.error,
            title: job.title,
            durationSec: job.durationSec,
            assets: job.assets,
            createdAt: job.createdAt,
            updatedAt: job.updatedAt,
        });
    } catch (error) {
        console.error("Error fetching job:", error);
        return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
    }
}
