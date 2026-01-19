
import React from 'react';
import EditorClient from './EditorClient';

export default async function EditorPage({ params }: { params: Promise<{ jobId: string }> }) {
    const { jobId } = await params;
    return <EditorClient jobId={jobId} />;
}
