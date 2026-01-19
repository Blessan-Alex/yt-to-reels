import { JobState, ExportState, AssetKind, CropMode } from "@prisma/client";

export { JobState, ExportState, AssetKind, CropMode };

export interface CreateJobRequest {
    sourceUrl: string;
}

export interface UpdateJobRequest {
    state?: JobState;
    progress?: number;
    message?: string | null;
    error?: string | null;
    title?: string | null;
    durationSec?: number | null;
    assets?: {
        kind: AssetKind;
        path: string;
        bytes?: number | null;
    }[];
}

export interface PostSegmentsRequest {
    segments: {
        startSec: number;
        endSec: number;
        text: string;
    }[];
}

export interface CreateExportRequest {
    clipId?: string | null;
}

export interface UpdateExportRequest {
    state?: ExportState;
    progress?: number;
    message?: string | null;
    error?: string | null;
    outputPath?: string | null;
    assets?: {
        kind: AssetKind;
        path: string;
        bytes?: number | null;
    }[];
}
