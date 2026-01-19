import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { spawn } from "child_process";
import path from "path";

// Define Request Body Type
interface CreateExportBody {
    clipId: string;
    format?: string;
    aspect?: string;
    resolution?: string;
}

export async function POST(
    request: Request,
    { params }: { params: Promise<{ jobId: string }> }
) {
    try {
        const { jobId } = await params;
        const body = (await request.json()) as CreateExportBody;

        if (!body.clipId) {
            return NextResponse.json({ error: "clipId is required" }, { status: 400 });
        }

        // Validate Job and Clip
        const clip = await prisma.clip.findUnique({
            where: { id: body.clipId },
        });

        if (!clip || clip.jobId !== jobId) {
            return NextResponse.json({ error: "Clip not found or does not belong to job" }, { status: 404 });
        }

        // Create Export Record
        const newExport = await prisma.export.create({
            data: {
                jobId: jobId,
                clipId: body.clipId,
                state: "CREATED",
                progress: 0,
                message: "Queued",
            },
        });

        // Trigger Worker
        try {
            // Worker script: apps/worker/run_export.py
            // Current CWD: apps/web
            const workerScriptPath = path.resolve(process.cwd(), "../worker/run_export.py");

            console.log(`[API] Spawning export worker: python ${workerScriptPath} --jobId ${jobId} --exportId ${newExport.id}`);

            // Use shell with 'start /B' on Windows for true background execution
            const command = `start /B python "${workerScriptPath}" --jobId ${jobId} --exportId ${newExport.id} --clipId ${body.clipId}`;

            const workerProcess = spawn(command, [], {
                shell: true,
                detached: true,
                stdio: "ignore",
                cwd: path.resolve(process.cwd(), "../../"),
                env: { ...process.env }
            });

            workerProcess.unref();

        } catch (spawnError) {
            console.error("Failed to spawn export worker:", spawnError);
            // We still return success as the record was created, but log the error.
            // In a real system we might update state to FAILED immediately.
            await prisma.export.update({
                where: { id: newExport.id },
                data: {
                    state: "FAILED",
                    message: "Failed to start worker process",
                    error: String(spawnError)
                }
            });
            return NextResponse.json({ error: "Failed to start export worker" }, { status: 500 });
        }

        return NextResponse.json({
            exportId: newExport.id,
            state: newExport.state
        });

    } catch (error) {
        console.error("Error creating export:", error);
        return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
    }
}
