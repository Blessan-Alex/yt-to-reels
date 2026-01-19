import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(
    request: Request,
    { params }: { params: Promise<{ exportId: string }> }
) {
    try {
        const { exportId } = await params;

        const exportRecord = await prisma.export.findUnique({
            where: { id: exportId },
        });

        if (!exportRecord) {
            return NextResponse.json({ error: "Export not found" }, { status: 404 });
        }

        let download = null;
        if (exportRecord.state === "DONE" && exportRecord.outputPath) {
            // Find the asset created for this export path
            const asset = await prisma.asset.findFirst({
                where: {
                    jobId: exportRecord.jobId,
                    path: exportRecord.outputPath,
                }
            });

            if (asset) {
                download = {
                    assetId: asset.id,
                    url: `/api/assets/${asset.id}`
                };
            }
        }

        return NextResponse.json({
            exportId: exportRecord.id,
            jobId: exportRecord.jobId,
            clipId: exportRecord.clipId,
            state: exportRecord.state,
            progress: exportRecord.progress,
            message: exportRecord.message,
            error: exportRecord.error,
            download: download
        });

    } catch (error) {
        console.error("Error fetching export:", error);
        return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
    }
}
