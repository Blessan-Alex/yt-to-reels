import argparse
import requests
import time
import os
import sys
from youtube_downloader import download_youtube_video_to_path

def main():
    parser = argparse.ArgumentParser(description='Worker Runner')
    parser.add_argument('--jobId', required=True, help='Job ID')
    parser.add_argument('--url', required=True, help='YouTube URL')
    parser.add_argument('--quality', help='Target video quality (e.g. 1080p, 720p)', default=None)
    args = parser.parse_args()

    base_url = os.environ.get('NEXT_BASE_URL', 'http://localhost:3000')
    api_url = f"{base_url}/api/jobs/{args.jobId}/update"
    
    print(f"Starting worker for Job {args.jobId} (URL: {args.url}, Quality: {args.quality or 'Best'})")
    print(f"API Target: {api_url}")

    # 1. Create job folders
    job_base_dir = os.path.join("data", "jobs", args.jobId)
    source_dir = os.path.join(job_base_dir, "source")
    logs_dir = os.path.join(job_base_dir, "logs")
    
    os.makedirs(source_dir, exist_ok=True)
    os.makedirs(logs_dir, exist_ok=True)
    
    log_file_path = os.path.join(logs_dir, "worker.log")

    def log(msg):
        timestamp = time.strftime("[%Y-%m-%d %H:%M:%S]")
        line = f"{timestamp} {msg}"
        print(line)
        with open(log_file_path, "a", encoding="utf-8") as f:
            f.write(line + "\n")

    log(f"Started job {args.jobId}")

    # 2. Update to DOWNLOADING
    log("Status: DOWNLOADING")
    try:
        requests.post(api_url, json={
            "state": "DOWNLOADING",
            "progress": 5,
            "message": f"Downloading video ({args.quality or 'Best'})...",
            "assets": [
                {"kind": "OTHER", "path": f"data/jobs/{args.jobId}/logs/worker.log"}
            ]
        }).raise_for_status()
    except Exception as e:
        log(f"Error updating status to DOWNLOADING: {e}")
        # Continue anyway to try processing

    # 3. Download Video
    output_mp4_path = os.path.join(source_dir, "source.mp4")
    
    try:
        log("Downloading video...")
        
        # Check for quality argument
        quality_arg = args.quality
        if quality_arg == "Best": # Handle UI default value just in case
            quality_arg = None
            
        download_youtube_video_to_path(args.url, output_mp4_path, quality=quality_arg)
        log("Download complete.")
        
        file_size = os.path.getsize(output_mp4_path)
        log(f"File size: {file_size} bytes")

        # 4. Update to READY
        log("Status: READY")
        requests.post(api_url, json={
            "state": "READY",
            "progress": 100,
            "message": "Video downloaded successfully",
            "assets": [
                {"kind": "SOURCE_MP4", "path": f"data/jobs/{args.jobId}/source/source.mp4", "bytes": file_size}
            ]
        }).raise_for_status()
        
    except Exception as e:
        log(f"Job FAILED: {e}")
        try:
             requests.post(api_url, json={
                "state": "FAILED",
                "progress": 0,
                "message": "Processing failed",
                "error": str(e)
            })
        except:
            pass
        sys.exit(1)

    log("Worker finished successfully.")

if __name__ == "__main__":
    main()
