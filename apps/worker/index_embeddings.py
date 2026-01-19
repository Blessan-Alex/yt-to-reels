"""
Embedding Indexer for Semantic Search (Phase 9)

This script:
1. Loads transcript from cached JSON or fetches via API
2. Chunks transcript into 10-second windows
3. Generates embeddings using sentence-transformers/all-MiniLM-L6-v2
4. Saves embeddings.npy to disk
5. Uploads chunks to Next.js API
6. Registers embeddings asset via job update API
"""

import argparse
import json
import os
import sys
import requests
import math
import numpy as np

def main():
    parser = argparse.ArgumentParser(description='Embedding Indexer')
    parser.add_argument('--jobId', required=True, help='Job ID')
    parser.add_argument('--transcriptPath', help='Path to transcript.json (optional, will fetch from API if not provided)')
    parser.add_argument('--baseUrl', default='http://localhost:3000', help='Next.js base URL')
    args = parser.parse_args()

    job_id = args.jobId
    base_url = args.baseUrl
    
    print(f"[Indexer] Starting embedding indexer for job {job_id}")
    
    # 1. Load transcript
    transcript_path = args.transcriptPath
    if not transcript_path:
        transcript_path = os.path.join("data", "jobs", job_id, "derived", "transcript.json")
    
    segments = []
    if os.path.exists(transcript_path):
        print(f"[Indexer] Loading transcript from {transcript_path}")
        with open(transcript_path, "r", encoding="utf-8") as f:
            data = json.load(f)
            segments = data.get("segments", [])
    else:
        print(f"[Indexer] Fetching transcript from API")
        try:
            resp = requests.get(f"{base_url}/api/jobs/{job_id}/transcript", timeout=30)
            resp.raise_for_status()
            data = resp.json()
            segments = data.get("segments", [])
        except Exception as e:
            print(f"[Indexer] Error fetching transcript: {e}")
            sys.exit(1)
    
    if not segments:
        print("[Indexer] No segments found, exiting")
        sys.exit(0)
    
    print(f"[Indexer] Loaded {len(segments)} segments")
    
    # 2. Chunk transcript into 10-second windows
    window_sec = 10.0
    stride_sec = 10.0  # No overlap for speed
    
    max_end = max(seg.get("endSec", seg.get("end_sec", 0)) for seg in segments)
    print(f"[Indexer] Transcript duration: {max_end:.1f}s")
    
    chunks = []
    t = 0.0
    chunk_idx = 0
    
    while t < max_end:
        window_end = min(t + window_sec, max_end)
        
        # Find segments that overlap with this window
        window_segments = []
        for seg in segments:
            seg_start = seg.get("startSec", seg.get("start_sec", 0))
            seg_end = seg.get("endSec", seg.get("end_sec", 0))
            seg_text = seg.get("text", "")
            
            # Check for overlap
            if seg_end > t and seg_start < window_end:
                window_segments.append(seg_text)
        
        # Join text from overlapping segments
        joined_text = " ".join(window_segments).strip()
        
        if joined_text:
            chunks.append({
                "startSec": t,
                "endSec": window_end,
                "text": joined_text,
                "embeddingIndex": chunk_idx
            })
            chunk_idx += 1
        
        t += stride_sec
    
    print(f"[Indexer] Created {len(chunks)} chunks")
    
    if not chunks:
        print("[Indexer] No chunks created, exiting")
        sys.exit(0)
    
    # 3. Generate embeddings with sentence-transformers
    print("[Indexer] Loading sentence-transformers model...")
    try:
        from sentence_transformers import SentenceTransformer
        model = SentenceTransformer('sentence-transformers/all-MiniLM-L6-v2')
    except ImportError:
        print("[Indexer] Error: sentence-transformers not installed")
        print("[Indexer] Run: pip install sentence-transformers torch")
        sys.exit(1)
    
    texts = [c["text"] for c in chunks]
    print(f"[Indexer] Generating embeddings for {len(texts)} chunks...")
    embeddings = model.encode(texts, show_progress_bar=True, convert_to_numpy=True)
    
    print(f"[Indexer] Embeddings shape: {embeddings.shape}")
    
    # 4. Save embeddings to disk
    derived_dir = os.path.join("data", "jobs", job_id, "derived")
    os.makedirs(derived_dir, exist_ok=True)
    
    embeddings_path = os.path.join(derived_dir, "embeddings.npy")
    np.save(embeddings_path, embeddings.astype(np.float32))
    embeddings_size = os.path.getsize(embeddings_path)
    print(f"[Indexer] Saved embeddings to {embeddings_path} ({embeddings_size} bytes)")
    
    # Also save chunks.json for debugging
    chunks_path = os.path.join(derived_dir, "chunks.json")
    with open(chunks_path, "w", encoding="utf-8") as f:
        json.dump({"chunks": chunks}, f, indent=2)
    print(f"[Indexer] Saved chunks metadata to {chunks_path}")
    
    # 5. Upload chunks to Next.js API in batches
    batch_size = 200
    total_batches = math.ceil(len(chunks) / batch_size)
    print(f"[Indexer] Uploading {len(chunks)} chunks in {total_batches} batches...")
    
    chunks_url = f"{base_url}/api/jobs/{job_id}/chunks"
    
    for i in range(total_batches):
        batch = chunks[i * batch_size : (i + 1) * batch_size]
        payload = {
            "chunks": batch,
            "batchIndex": i,
            "batchCount": total_batches,
            "mode": "replace" if i == 0 else "append"
        }
        
        for attempt in range(3):
            try:
                resp = requests.post(chunks_url, json=payload, timeout=30)
                resp.raise_for_status()
                result = resp.json()
                print(f"[Indexer] Batch {i+1}/{total_batches}: inserted {result.get('inserted', 0)} chunks")
                break
            except Exception as e:
                if attempt == 2:
                    print(f"[Indexer] Failed to upload batch {i+1}: {e}")
                    sys.exit(1)
                import time
                time.sleep(0.5 * (2 ** attempt))
    
    # 6. Register embeddings asset via job update API
    print("[Indexer] Registering embeddings asset...")
    update_url = f"{base_url}/api/jobs/{job_id}/update"
    
    update_payload = {
        "message": "Embeddings built",
        "assets": [
            {
                "kind": "EMBEDDINGS_NPY",
                "path": f"data/jobs/{job_id}/derived/embeddings.npy",
                "bytes": embeddings_size
            }
        ]
    }
    
    try:
        resp = requests.post(update_url, json=update_payload, timeout=10)
        resp.raise_for_status()
        print("[Indexer] Embeddings asset registered successfully")
    except Exception as e:
        print(f"[Indexer] Warning: Failed to register asset: {e}")
    
    print("[Indexer] Indexing complete!")

if __name__ == "__main__":
    main()
