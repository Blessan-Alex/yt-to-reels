import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { PostSegmentsRequest } from "@/lib/types";

export async function POST(
    request: Request,
    { params }: { params: Promise<{ jobId: string }> }
) {
    try {
        const { jobId } = await params;
        const body = (await request.json()) as PostSegmentsRequest;

        if (!body.segments || !Array.isArray(body.segments)) {
            return NextResponse.json({ error: "Invalid segments" }, { status: 400 });
        }

        const count = await prisma.transcriptSegment.createMany({
            data: body.segments.map((s) => ({
                jobId,
                startSec: s.startSec,
                endSec: s.endSec,
                text: s.text,
            })),
        });

        return NextResponse.json({ inserted: count.count });
    } catch (error) {
        console.error("Error posting segments:", error);
        return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
    }
}
