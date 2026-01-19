import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { validateUpdateJob } from "@/lib/validate";

export async function POST(
    request: Request,
    { params }: { params: Promise<{ jobId: string }> }
) {
    try {
        const { jobId } = await params;
        const body = await request.json();
        const validated = validateUpdateJob(body);

        if (!validated) {
            return NextResponse.json({ error: "Invalid request" }, { status: 400 });
        }

        // Prepare update data
        const updateData: any = {};
        if (validated.state) updateData.state = validated.state;
        if (validated.progress !== undefined) updateData.progress = validated.progress;
        if (validated.message !== undefined) updateData.message = validated.message;
        if (validated.error !== undefined) updateData.error = validated.error;
        if (validated.title !== undefined) updateData.title = validated.title;
        if (validated.durationSec !== undefined) updateData.durationSec = validated.durationSec;

        // Handle assets (create only, no dedupe for Phase 1 as per spec)
        if (validated.assets && validated.assets.length > 0) {
            await prisma.asset.createMany({
                data: validated.assets.map((a: any) => ({
                    jobId,
                    kind: a.kind,
                    path: a.path,
                    bytes: a.bytes,
                })),
            });
        }

        const job = await prisma.job.update({
            where: { id: jobId },
            data: updateData,
        });

        return NextResponse.json({ jobId: job.id, state: job.state, progress: job.progress });
    } catch (error) {
        console.error("Error updating job:", error);
        return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
    }
}
