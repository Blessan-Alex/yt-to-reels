import { CreateJobRequest, UpdateJobRequest } from "./types";

export function validateCreateJob(body: any): CreateJobRequest | null {
    if (!body || typeof body.sourceUrl !== "string") return null;
    // Simple check
    if (!body.sourceUrl.includes("youtu")) return null;
    return { sourceUrl: body.sourceUrl };
}

export function validateUpdateJob(body: any): UpdateJobRequest | null {
    if (!body) return null;
    // In a real app we'd check enums, etc.
    return body as UpdateJobRequest;
}
