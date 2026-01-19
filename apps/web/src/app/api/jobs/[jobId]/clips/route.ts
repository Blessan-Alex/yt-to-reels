
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

interface RouteContext {
    params: {
        jobId: string;
    };
}

// GET /api/jobs/[jobId]/clips
export async function GET(request: NextRequest, { params }: { params: Promise<{ jobId: string }> }) {
    try {
        const { jobId } = await params;

        const clips = await prisma.clip.findMany({
            where: { jobId },
            orderBy: { createdAt: 'desc' },
        });

        const clipsWithDuration = clips.map((clip) => ({
            ...clip,
            durationSec: clip.endSec - clip.startSec,
        }));

        return NextResponse.json({ clips: clipsWithDuration });
    } catch (error) {
        console.error('Failed to list clips:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

// POST /api/jobs/[jobId]/clips
export async function POST(request: NextRequest, { params }: { params: Promise<{ jobId: string }> }) {
    try {
        const { jobId } = await params;
        const body = await request.json();
        const { startSec, endSec, name, includeSubtitles = true } = body;

        // Validation
        if (typeof startSec !== 'number' || typeof endSec !== 'number') {
            return NextResponse.json({ error: 'Invalid timestamps' }, { status: 400 });
        }
        if (startSec < 0 || endSec <= startSec) {
            return NextResponse.json({ error: 'Invalid range' }, { status: 400 });
        }
        if (endSec - startSec < 1.0) {
            return NextResponse.json({ error: 'Clip too short (min 1s)' }, { status: 400 });
        }

        const job = await prisma.job.findUnique({ where: { id: jobId } });
        if (!job) {
            return NextResponse.json({ error: 'Job not found' }, { status: 404 });
        }

        // Name generation
        let finalName = name;
        if (!finalName || finalName.trim() === '') {
            const count = await prisma.clip.count({ where: { jobId } });
            finalName = `Clip ${count + 1}`;
        }

        const clip = await prisma.clip.create({
            data: {
                jobId,
                name: finalName,
                startSec,
                endSec,
                cropMode: 'AUTO',
                includeSubtitles,
            },
        });

        return NextResponse.json({ clip });
    } catch (error) {
        console.error('Failed to create clip:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
