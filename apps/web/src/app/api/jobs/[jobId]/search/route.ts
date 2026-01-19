import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { spawn } from "child_process";
import path from "path";

type SearchMode = "keyword" | "semantic";

interface KeywordResult {
    segmentId: number;
    startSec: number;
    endSec: number;
    text: string;
    snippet: string;
    matchRanges: [number, number][];
}

interface SemanticResult {
    chunkId: number;
    startSec: number;
    endSec: number;
    score: number;
    text: string;
    snippet: string;
}

function computeMatchRanges(text: string, query: string): [number, number][] {
    const ranges: [number, number][] = [];
    const textLower = text.toLowerCase();
    const queryLower = query.toLowerCase();

    let startIndex = 0;
    while (true) {
        const idx = textLower.indexOf(queryLower, startIndex);
        if (idx === -1) break;
        ranges.push([idx, idx + query.length]);
        startIndex = idx + 1;
    }

    return ranges;
}

export async function GET(
    request: Request,
    { params }: { params: Promise<{ jobId: string }> }
) {
    const startTime = Date.now();

    try {
        const { jobId } = await params;
        const { searchParams } = new URL(request.url);

        // Parse query params
        const q = searchParams.get("q") || "";
        const mode = (searchParams.get("mode") || "keyword") as SearchMode;
        const limit = Math.min(parseInt(searchParams.get("limit") || "30"), 100);
        const offset = parseInt(searchParams.get("offset") || "0");
        const context = searchParams.get("context") === "true";

        // Validate query length
        if (q.trim().length < 2) {
            return NextResponse.json({
                jobId,
                mode,
                query: q,
                limit,
                offset,
                results: [],
                tookMs: Date.now() - startTime
            });
        }

        // Verify job exists
        const job = await prisma.job.findUnique({ where: { id: jobId } });
        if (!job) {
            return NextResponse.json({ error: "Job not found" }, { status: 404 });
        }

        if (mode === "keyword") {
            return await handleKeywordSearch(jobId, q, limit, offset, startTime);
        } else if (mode === "semantic") {
            return await handleSemanticSearch(jobId, q, limit, startTime);
        } else {
            return NextResponse.json({ error: "Invalid mode" }, { status: 400 });
        }

    } catch (error) {
        console.error("Search error:", error);
        return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
    }
}

async function handleKeywordSearch(
    jobId: string,
    q: string,
    limit: number,
    offset: number,
    startTime: number
) {
    const qLower = q.toLowerCase();
    const likePattern = `%${qLower}%`;

    // Use raw SQL for case-insensitive LIKE search
    const segments = await prisma.$queryRaw<Array<{
        id: number;
        startSec: number;
        endSec: number;
        text: string;
    }>>`
        SELECT id, startSec, endSec, text
        FROM TranscriptSegment
        WHERE jobId = ${jobId}
          AND LOWER(text) LIKE ${likePattern}
        ORDER BY startSec ASC
        LIMIT ${limit} OFFSET ${offset}
    `;

    const results: KeywordResult[] = segments.map(seg => ({
        segmentId: seg.id,
        startSec: seg.startSec,
        endSec: seg.endSec,
        text: seg.text,
        snippet: seg.text,
        matchRanges: computeMatchRanges(seg.text, q)
    }));

    return NextResponse.json({
        jobId,
        mode: "keyword",
        query: q,
        limit,
        offset,
        results,
        tookMs: Date.now() - startTime
    });
}

async function handleSemanticSearch(
    jobId: string,
    q: string,
    limit: number,
    startTime: number
): Promise<NextResponse> {
    // Find embeddings asset for this job
    const embeddingsAsset = await prisma.asset.findFirst({
        where: {
            jobId,
            kind: "EMBEDDINGS_NPY"
        }
    });

    if (!embeddingsAsset) {
        return NextResponse.json({
            jobId,
            mode: "semantic",
            query: q,
            results: [],
            tookMs: Date.now() - startTime,
            error: "No embeddings found for this job. Semantic search requires embeddings to be indexed first."
        });
    }

    // Resolve absolute path for embeddings file
    const projectRoot = process.cwd();
    const embeddingsPath = path.resolve(projectRoot, "..", "..", embeddingsAsset.path);

    // Spawn Python semantic search script
    const pythonScript = path.resolve(projectRoot, "..", "worker", "semantic_search.py");

    try {
        const searchResults = await runSemanticSearchPython(
            pythonScript,
            jobId,
            embeddingsPath,
            q,
            limit
        );

        if (searchResults.error) {
            return NextResponse.json({
                jobId,
                mode: "semantic",
                query: q,
                results: [],
                tookMs: Date.now() - startTime,
                error: searchResults.error
            });
        }

        // Map embeddingIndex to TranscriptChunk rows
        const embeddingIndices = searchResults.results.map((r: any) => r.embeddingIndex);

        const chunks = await prisma.transcriptChunk.findMany({
            where: {
                jobId,
                embeddingIndex: { in: embeddingIndices }
            }
        });

        // Create a map for quick lookup
        const chunkMap = new Map(chunks.map(c => [c.embeddingIndex, c]));

        const results: SemanticResult[] = searchResults.results
            .map((r: any) => {
                const chunk = chunkMap.get(r.embeddingIndex);
                if (!chunk) return null;
                return {
                    chunkId: chunk.id,
                    startSec: chunk.startSec,
                    endSec: chunk.endSec,
                    score: r.score,
                    text: chunk.text,
                    snippet: chunk.text
                };
            })
            .filter((r: SemanticResult | null): r is SemanticResult => r !== null);

        return NextResponse.json({
            jobId,
            mode: "semantic",
            query: q,
            results,
            tookMs: Date.now() - startTime
        });

    } catch (error: any) {
        console.error("Semantic search Python error:", error);
        return NextResponse.json({
            jobId,
            mode: "semantic",
            query: q,
            results: [],
            tookMs: Date.now() - startTime,
            error: error.message || "Semantic search failed"
        });
    }
}

function runSemanticSearchPython(
    scriptPath: string,
    jobId: string,
    embeddingsPath: string,
    query: string,
    topK: number
): Promise<{ results: any[]; error?: string }> {
    return new Promise((resolve, reject) => {
        const args = [
            scriptPath,
            "--jobId", jobId,
            "--embeddingsPath", embeddingsPath,
            "--query", query,
            "--topK", topK.toString()
        ];

        const proc = spawn("python", args, {
            cwd: path.dirname(scriptPath),
            shell: false,
            timeout: 20000 // 20 second timeout
        });

        let stdout = "";
        let stderr = "";

        proc.stdout.on("data", (data) => {
            stdout += data.toString();
        });

        proc.stderr.on("data", (data) => {
            stderr += data.toString();
        });

        proc.on("close", (code) => {
            if (code !== 0) {
                reject(new Error(`Python script exited with code ${code}: ${stderr}`));
                return;
            }

            try {
                const result = JSON.parse(stdout);
                resolve(result);
            } catch (e) {
                reject(new Error(`Failed to parse Python output: ${stdout}`));
            }
        });

        proc.on("error", (err) => {
            reject(err);
        });
    });
}
