import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { UpdateExportRequest } from "@/lib/types";
import { AssetKind } from "@prisma/client";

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

        // Transaction to ensure atomicity
        const exportRow = await prisma.$transaction(async (tx) => {
            const updatedExport = await tx.export.update({
                where: { id: exportId },
                data: updateData,
            });

            if (body.assets && body.assets.length > 0) {
                // Ensure we have the jobId from the export
                const currentExport = await tx.export.findUnique({
                    where: { id: exportId },
                    select: { jobId: true }
                });

                if (currentExport) {
                    for (const asset of body.assets) {
                        await tx.asset.create({
                            data: {
                                jobId: currentExport.jobId,
                                kind: asset.kind as AssetKind,
                                path: asset.path,
                                bytes: asset.bytes || null,
                            }
                        });
                    }
                }
            }

            return updatedExport;
        });

        return NextResponse.json({
            exportId: exportRow.id,
            state: exportRow.state,
            progress: exportRow.progress
        });
    } catch (error) {
        console.error("Error updating export:", error);
        return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
    }
}
