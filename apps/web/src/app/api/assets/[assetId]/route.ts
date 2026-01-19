import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import fs from "fs";
import path from "path";
import { promisify } from "util";

// Get file stats promisified
const stat = promisify(fs.stat);

export async function GET(
    request: Request,
    { params }: { params: Promise<{ assetId: string }> }
) {
    try {
        const { assetId } = await params;

        // 1. Look up asset
        const asset = await prisma.asset.findUnique({
            where: { id: assetId },
        });

        if (!asset) {
            return NextResponse.json({ error: "Asset not found" }, { status: 404 });
        }

        // 2. Validate asset kind (Phase 3: sourcing MP4 only for now, but good to be safe)
        if (asset.kind !== "SOURCE_MP4") {
            // We can allow others later, but for now strict
            // actually, let's allow general download if needed, but streaming logic is specific to video usually
        }

        // 3. Resolve path safely
        // Worker runs from repo root, so paths are relative to repo root
        // But Next.js runs from apps/web, so we need to resolve ../../
        const projectRoot = path.resolve(process.cwd(), "../../");
        const baseDir = path.resolve(projectRoot, "data", "jobs");
        const filePath = path.resolve(projectRoot, asset.path); // asset.path is relative e.g. "data/jobs/..."

        console.log(`[Asset] Serving: ${filePath}`);

        // Security check: ensure filePath is within baseDir
        if (!filePath.startsWith(baseDir)) {
            console.error(`Security alert: Attempted path traversal. Asset: ${asset.path}, Resolved: ${filePath}, Base: ${baseDir}`);
            return NextResponse.json({ error: "Access denied" }, { status: 403 });
        }

        // 4. Verify file exists
        if (!fs.existsSync(filePath)) {
            console.error(`File not found: ${filePath}`);
            return NextResponse.json({ error: "File not found on disk" }, { status: 404 });
        }

        const fileStats = await stat(filePath);
        const fileSize = fileStats.size;
        const range = request.headers.get("range");

        // 5. Handle Range Request
        if (range) {
            const parts = range.replace(/bytes=/, "").split("-");
            const start = parseInt(parts[0], 10);
            const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;

            if (start >= fileSize) {
                return new NextResponse(null, {
                    status: 416,
                    headers: {
                        "Content-Range": `bytes */${fileSize}`,
                    },
                });
            }

            const chunksize = (end - start) + 1;
            const fileStream = fs.createReadStream(filePath, { start, end });

            // Create response with stream
            // Note: NextResponse with stream needs explicit casting or use standard Response
            return new NextResponse(fileStream as any, {
                status: 206,
                headers: {
                    "Content-Range": `bytes ${start}-${end}/${fileSize}`,
                    "Accept-Ranges": "bytes",
                    "Content-Length": chunksize.toString(),
                    "Content-Type": "video/mp4",
                    "Cache-Control": "no-store", // useful for dev
                },
            });

        } else {
            // Full file
            const fileStream = fs.createReadStream(filePath);
            return new NextResponse(fileStream as any, {
                status: 200,
                headers: {
                    "Content-Length": fileSize.toString(),
                    "Content-Type": "video/mp4",
                    "Accept-Ranges": "bytes",
                },
            });
        }

    } catch (error) {
        console.error("Error streaming asset:", error);
        return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
    }
}
