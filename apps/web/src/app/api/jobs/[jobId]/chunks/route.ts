import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

interface ChunkInput {
    startSec: number;
    endSec: number;
    text: string;
    embeddingIndex: number;
}

export async function POST(
    request: Request,
    { params }: { params: Promise<{ jobId: string }> }
) {
    try {
        const { jobId } = await params;
        const body = await request.json();
        const { mode, chunks, batchIndex, batchCount } = body;

        // Validation
        if (!chunks || !Array.isArray(chunks)) {
            return NextResponse.json({ error: "Invalid chunks format" }, { status: 400 });
        }

        const job = await prisma.job.findUnique({ where: { id: jobId } });
        if (!job) {
            return NextResponse.json({ error: "Job not found" }, { status: 404 });
        }

        // Handle replacement mode - delete existing chunks on first batch
        if (mode === "replace" && batchIndex === 0) {
            await prisma.transcriptChunk.deleteMany({
                where: { jobId }
            });
        }

        // Validate and format chunks
        const safeChunks = chunks.map((c: ChunkInput) => ({
            jobId,
            startSec: parseFloat(String(c.startSec)),
            endSec: parseFloat(String(c.endSec)),
            text: c.text?.trim() || "",
            embeddingIndex: parseInt(String(c.embeddingIndex))
        })).filter(c => c.endSec > c.startSec && !isNaN(c.embeddingIndex));

        if (safeChunks.length > 0) {
            await prisma.transcriptChunk.createMany({
                data: safeChunks
            });
        }

        return NextResponse.json({
            inserted: safeChunks.length,
            mode,
            batchIndex,
            batchCount
        });

    } catch (error) {
        console.error("Error saving transcript chunks:", error);
        return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
    }
}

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

        const chunks = await prisma.transcriptChunk.findMany({
            where: { jobId },
            orderBy: { startSec: "asc" },
            select: {
                id: true,
                startSec: true,
                endSec: true,
                text: true,
                embeddingIndex: true
            }
        });

        return NextResponse.json({
            jobId,
            chunks,
            count: chunks.length
        });

    } catch (error) {
        console.error("Error fetching transcript chunks:", error);
        return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
    }
}
