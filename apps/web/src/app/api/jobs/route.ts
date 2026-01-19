import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { validateCreateJob } from "@/lib/validate";

export async function POST(request: Request) {
    try {
        const body = await request.json();
        const validated = validateCreateJob(body);

        if (!validated) {
            return NextResponse.json({ error: "Invalid request" }, { status: 400 });
        }

        const job = await prisma.job.create({
            data: {
                sourceUrl: validated.sourceUrl,
                quality: body.quality || null,
            },
        });

        // Auto-trigger worker (Phase 3.5 implementation)
        try {
            const { spawn } = await import("child_process");
            const path = await import("path");

            // Resolve worker script path. process.cwd() in "npm run dev" (apps/web) is .../apps/web
            // Worker is in .../apps/worker/run.py
            const workerScriptPath = path.resolve(process.cwd(), "../worker/run.py");

            console.log(`[API] Spawning worker: python ${workerScriptPath} --jobId ${job.id}`);

            const workerProcess = spawn("python", [
                workerScriptPath,
                "--jobId", job.id,
                "--url", validated.sourceUrl,
                "--quality", job.quality || "Best"
            ], {
                detached: true,
                stdio: "ignore", // Detach completely
                cwd: path.resolve(process.cwd(), "../../"), // Run from root
                env: { ...process.env } // Inherit env vars including NEXT_BASE_URL
            });

            workerProcess.unref(); // Allow parent to exit independent of child

        } catch (spawnError) {
            console.error("Failed to spawn worker:", spawnError);
            // Non-blocking error, job created but worker failed to start automatically
        }

        return NextResponse.json({ jobId: job.id, state: job.state });
    } catch (error) {
        console.error("Error creating job:", error);
        return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
    }
}
