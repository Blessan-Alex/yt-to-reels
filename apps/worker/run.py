import argparse
import requests
import time
import os
import sys
import math
import json
from moviepy.editor import VideoFileClip
from faster_whisper import WhisperModel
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

    # Helper: Extract Audio
    def extract_audio(video_path, audio_path):
        log(f"Extracting audio from {video_path} to {audio_path}...")
        try:
            video = VideoFileClip(video_path)
            video.audio.write_audiofile(audio_path, codec='pcm_s16le', verbose=False, logger=None)
            video.close()
            return True
        except Exception as e:
            log(f"Audio extraction failed: {e}")
            raise e

    # Helper: Transcribe
    def transcribe_audio(audio_path, model_size="base.en"):
        log(f"Transcribing audio (model: {model_size})...")
        try:
            model = WhisperModel(model_size, device="cpu", compute_type="int8")
            segments, info = model.transcribe(audio_path, beam_size=5)
            
            # Convert generator to list and clean
            result_segments = []
            for segment in segments:
                text = segment.text.strip()
                if not text:
                    continue
                result_segments.append({
                    "startSec": segment.start,
                    "endSec": segment.end,
                    "text": text
                })
            return result_segments
        except Exception as e:
            log(f"Transcription failed: {e}")
            raise e

    # Helper: Upload Batches
    def upload_transcript(job_id, segments, api_base_url):
        batch_size = 200
        total_batches = math.ceil(len(segments) / batch_size)
        log(f"Uploading {len(segments)} segments in {total_batches} batches...")

        url = f"{api_base_url}/api/jobs/{job_id}/transcript/segments"
        
        for i in range(total_batches):
            batch = segments[i*batch_size : (i+1)*batch_size]
            payload = {
                "segments": batch,
                "batchIndex": i,
                "batchCount": total_batches,
                "mode": "replace" if i == 0 else "append"
            }
            
            # Retry logic
            for attempt in range(3):
                try:
                    resp = requests.post(url, json=payload, timeout=10)
                    resp.raise_for_status()
                    break
                except Exception as e:
                    if attempt == 2:
                        raise e
                    time.sleep(0.5 * (2 ** attempt)) # Exponential backoff
            
            # Update progress
            progress = 50 + int(45 * (i + 1) / total_batches)
            requests.post(api_url, json={
                "state": "TRANSCRIBING",
                "progress": progress,
                "message": f"Uploading transcript {i+1}/{total_batches}"
            })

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

        # 3.5 Audio Extraction
        audio_path = os.path.join(source_dir, "audio.wav")
        extract_audio(output_mp4_path, audio_path)
        
        # Update status
        requests.post(api_url, json={
            "state": "AUDIO_EXTRACTING",
            "progress": 50,
            "message": "Audio extracted",
            "assets": [
                {"kind": "AUDIO_WAV", "path": f"data/jobs/{args.jobId}/source/audio.wav", "bytes": os.path.getsize(audio_path)}
            ]
        }).raise_for_status()

        # 3.6 Transcription
        requests.post(api_url, json={"state": "TRANSCRIBING", "progress": 50, "message": "Starting transcription..."})
        
        segments = transcribe_audio(audio_path)
        
        # Save local JSON cache
        transcript_path = os.path.join(job_base_dir, "derived", "transcript.json")
        os.makedirs(os.path.dirname(transcript_path), exist_ok=True)
        with open(transcript_path, "w", encoding="utf-8") as f:
            json.dump({"jobId": args.jobId, "language": "en", "segments": segments}, f, indent=2)

        # Upload to API
        upload_transcript(args.jobId, segments, base_url)

        # 3.7 Embedding Indexing (Phase 9)
        log("Status: INDEXING")
        requests.post(api_url, json={
            "state": "INDEXING",
            "progress": 96,
            "message": "Building search embeddings...",
            "assets": [
                {"kind": "SOURCE_MP4", "path": f"data/jobs/{args.jobId}/source/source.mp4", "bytes": file_size},
                {"kind": "TRANSCRIPT_JSON", "path": f"data/jobs/{args.jobId}/derived/transcript.json"}
            ]
        }).raise_for_status()

        # Run embedding indexer as subprocess
        try:
            import subprocess
            indexer_script = os.path.join(os.path.dirname(__file__), "index_embeddings.py")
            indexer_result = subprocess.run(
                ["python", indexer_script, "--jobId", args.jobId, "--baseUrl", base_url],
                capture_output=True,
                text=True,
                timeout=300  # 5 minute timeout
            )
            
            if indexer_result.returncode != 0:
                log(f"Indexer warning: {indexer_result.stderr}")
            else:
                log("Indexer completed successfully")
                if indexer_result.stdout:
                    for line in indexer_result.stdout.strip().split('\n'):
                        log(f"  {line}")
        except subprocess.TimeoutExpired:
            log("Indexer timed out, continuing without embeddings")
        except Exception as ie:
            log(f"Indexer error (non-fatal): {ie}")

        # 4. Update to READY
        log("Status: READY")
        requests.post(api_url, json={
            "state": "READY",
            "progress": 100,
            "message": "Processing complete",
            "assets": [
                {"kind": "SOURCE_MP4", "path": f"data/jobs/{args.jobId}/source/source.mp4", "bytes": file_size},
                {"kind": "TRANSCRIPT_JSON", "path": f"data/jobs/{args.jobId}/derived/transcript.json"}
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
