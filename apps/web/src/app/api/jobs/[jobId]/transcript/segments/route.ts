import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function POST(
    request: Request,
    { params }: { params: Promise<{ jobId: string }> }
) {
    try {
        const { jobId } = await params;
        const body = await request.json();
        const { segments, batchIndex, batchCount, mode } = body;

        // Validation
        if (!segments || !Array.isArray(segments)) {
            return NextResponse.json({ error: "Invalid segments format" }, { status: 400 });
        }

        const job = await prisma.job.findUnique({ where: { id: jobId } });
        if (!job) {
            return NextResponse.json({ error: "Job not found" }, { status: 404 });
        }

        // Handle replacement mode (clear existing)
        if (mode === "replace" && batchIndex === 0) {
            await prisma.transcriptSegment.deleteMany({
                where: { jobId },
            });
        }

        // Validate and format segments
        const safeSegments = segments.map((s: any) => ({
            jobId,
            startSec: parseFloat(s.startSec),
            endSec: parseFloat(s.endSec),
            text: s.text?.trim() || "",
        })).filter(s => s.endSec > s.startSec); // Basic sanity check

        if (safeSegments.length > 0) {
            await prisma.transcriptSegment.createMany({
                data: safeSegments,
            });
        }

        return NextResponse.json({
            inserted: safeSegments.length,
            mode,
            batchIndex,
            batchCount
        });

    } catch (error) {
        console.error("Error saving transcript segments:", error);
        return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
    }
}
