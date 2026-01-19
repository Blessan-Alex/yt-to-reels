import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { UpdateExportRequest } from "@/lib/types";

export async function POST(
    request: Request,
    { params }: { params: Promise<{ exportId: string }> }
) {
    try {
        const { exportId } = await params;
        const body = (await request.json()) as UpdateExportRequest;

        const updateData: any = {};
        if (body.state) updateData.state = body.state;
        if (body.progress !== undefined) updateData.progress = body.progress;
        if (body.message !== undefined) updateData.message = body.message;
        if (body.error !== undefined) updateData.error = body.error;
        if (body.outputPath !== undefined) updateData.outputPath = body.outputPath;

        const exportRow = await prisma.export.update({
            where: { id: exportId },
            data: updateData,
        });

        return NextResponse.json({ exportId: exportRow.id, state: exportRow.state, progress: exportRow.progress });
    } catch (error) {
        console.error("Error updating export:", error);
        return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
    }
}
