import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(
    request: Request,
    { params }: { params: Promise<{ jobId: string }> }
) {
    try {
        const { jobId } = await params;

        const job = await prisma.job.findUnique({ where: { id: jobId } });
        if (!job) {
            return NextResponse.json({ error: "Job not found" }, { status: 404 });
        }

        const segments = await prisma.transcriptSegment.findMany({
            where: { jobId },
            orderBy: { startSec: "asc" },
            select: {
                id: true,
                startSec: true,
                endSec: true,
                text: true,
            },
        });

        return NextResponse.json({
            jobId,
            language: "en",
            segments,
        });

    } catch (error) {
        console.error("Error fetching transcript:", error);
        return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
    }
}
