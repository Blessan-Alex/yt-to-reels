import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { CreateExportRequest } from "@/lib/types";

export async function POST(
    request: Request,
    { params }: { params: Promise<{ jobId: string }> }
) {
    try {
        const { jobId } = await params;
        const body = (await request.json()) as CreateExportRequest;

        const exportRow = await prisma.export.create({
            data: {
                jobId,
                clipId: body.clipId || null,
            },
        });

        return NextResponse.json({ exportId: exportRow.id, state: exportRow.state });
    } catch (error) {
        console.error("Error creating export:", error);
        return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
    }
}
