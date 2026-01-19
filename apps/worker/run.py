import argparse
import requests
import time
import os
import sys

def main():
    parser = argparse.ArgumentParser(description='Fake Worker')
    parser.add_argument('--jobId', required=True, help='Job ID')
    parser.add_argument('--url', required=True, help='YouTube URL')
    args = parser.parse_args()

    base_url = os.environ.get('NEXT_BASE_URL', 'http://localhost:3000')
    api_url = f"{base_url}/api/jobs/{args.jobId}/update"
    
    print(f"Starting worker for Job {args.jobId} (URL: {args.url})")
    print(f"API Target: {api_url}")

    # 1. Create job folder (Fake)
    job_dir = os.path.join("data", "jobs", args.jobId, "logs")
    os.makedirs(job_dir, exist_ok=True)
    with open(os.path.join(job_dir, "worker.log"), "w") as f:
        f.write(f"Started job {args.jobId}\n")

    # 2. Update to DOWNLOADING
    print("-> Status: DOWNLOADING")
    try:
        resp = requests.post(api_url, json={
            "state": "DOWNLOADING",
            "progress": 10,
            "message": "Downloading (fake)...",
            "assets": [
                {"kind": "OTHER", "path": f"data/jobs/{args.jobId}/logs/worker.log"}
            ]
        })
        resp.raise_for_status()
    except Exception as e:
        print(f"Error updating status: {e}")
        sys.exit(1)

    time.sleep(2)

    # 3. Update to READY
    print("-> Status: READY")
    try:
        resp = requests.post(api_url, json={
            "state": "READY",
            "progress": 100,
            "message": "Ready (Phase 1 fake)",
            "assets": [
                {"kind": "SOURCE_MP4", "path": f"data/jobs/{args.jobId}/source.mp4"}
            ]
        })
        resp.raise_for_status()
    except Exception as e:
        print(f"Error updating status: {e}")
        sys.exit(1)

    print("Worker finished successfully.")

if __name__ == "__main__":
    main()
