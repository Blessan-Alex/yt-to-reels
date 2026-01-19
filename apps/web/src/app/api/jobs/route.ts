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
            },
        });

        return NextResponse.json({ jobId: job.id, state: job.state });
    } catch (error) {
        console.error("Error creating job:", error);
        return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
    }
}
