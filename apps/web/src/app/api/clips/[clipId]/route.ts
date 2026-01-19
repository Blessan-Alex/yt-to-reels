import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

// PATCH /api/clips/[clipId] - Update clip properties (e.g., includeSubtitles)
export async function PATCH(
    request: NextRequest,
    { params }: { params: Promise<{ clipId: string }> }
) {
    try {
        const { clipId } = await params;
        const body = await request.json();

        // Validate clip exists
        const existingClip = await prisma.clip.findUnique({
            where: { id: clipId },
        });

        if (!existingClip) {
            return NextResponse.json({ error: 'Clip not found' }, { status: 404 });
        }

        // Build update data (only allow specific fields)
        const updateData: {
            includeSubtitles?: boolean;
            name?: string;
            cropMode?: 'AUTO' | 'MANUAL';
            cropX?: number | null;
            cropZoom?: number;
        } = {};

        if (typeof body.includeSubtitles === 'boolean') {
            updateData.includeSubtitles = body.includeSubtitles;
        }

        if (typeof body.name === 'string') {
            updateData.name = body.name.trim() || null;
        }

        // Handle cropMode
        if (body.cropMode === 'AUTO' || body.cropMode === 'MANUAL') {
            updateData.cropMode = body.cropMode;
            if (body.cropMode === 'AUTO') {
                updateData.cropX = null;
                updateData.cropZoom = 1.0;
            }
        }

        // Handle cropX (only valid for MANUAL mode)
        if (body.cropMode === 'MANUAL' && typeof body.cropX === 'number') {
            if (body.cropX < 0 || body.cropX > 1) {
                return NextResponse.json({ error: 'cropX must be between 0 and 1' }, { status: 400 });
            }
            updateData.cropX = body.cropX;
        }

        // Handle cropZoom (optional)
        if (typeof body.cropZoom === 'number') {
            if (body.cropZoom < 1.0 || body.cropZoom > 2.0) {
                return NextResponse.json({ error: 'cropZoom must be between 1.0 and 2.0' }, { status: 400 });
            }
            updateData.cropZoom = body.cropZoom;
        }

        // If no valid fields to update
        if (Object.keys(updateData).length === 0) {
            return NextResponse.json({ error: 'No valid fields to update' }, { status: 400 });
        }

        // Update the clip
        const updatedClip = await prisma.clip.update({
            where: { id: clipId },
            data: updateData,
        });

        return NextResponse.json({
            clip: {
                clipId: updatedClip.id,
                includeSubtitles: updatedClip.includeSubtitles,
                name: updatedClip.name,
                cropMode: updatedClip.cropMode,
                cropX: updatedClip.cropX,
                cropZoom: updatedClip.cropZoom,
            },
        });
    } catch (error) {
        console.error('Failed to update clip:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

// GET /api/clips/[clipId] - Get single clip details
export async function GET(
    request: NextRequest,
    { params }: { params: Promise<{ clipId: string }> }
) {
    try {
        const { clipId } = await params;

        const clip = await prisma.clip.findUnique({
            where: { id: clipId },
        });

        if (!clip) {
            return NextResponse.json({ error: 'Clip not found' }, { status: 404 });
        }

        return NextResponse.json({
            clip: {
                id: clip.id,
                jobId: clip.jobId,
                name: clip.name,
                startSec: clip.startSec,
                endSec: clip.endSec,
                includeSubtitles: clip.includeSubtitles,
                cropMode: clip.cropMode,
                createdAt: clip.createdAt,
                updatedAt: clip.updatedAt,
            },
        });
    } catch (error) {
        console.error('Failed to get clip:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
