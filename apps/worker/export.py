import os
import sys
import time
import requests
import json
import traceback
import shutil
from utils import Edit, FaceCrop

def run_export_job(job_id, export_id, clip_id, api_base_url):
    print(f"Starting Export Job: Job={job_id}, Export={export_id}, Clip={clip_id}")
    
    # API endpoints
    export_update_url = f"{api_base_url}/api/exports/{export_id}/update"
    # helper to update status
    def update_status(state, progress, message, error=None, output_path=None, assets=None):
        payload = {
            "state": state,
            "progress": progress,
            "message": message
        }
        if error: payload["error"] = str(error)
        if output_path: payload["outputPath"] = output_path
        if assets: payload["assets"] = assets
        
        try:
            print(f"API Update: {payload}")
            resp = requests.post(export_update_url, json=payload, timeout=10)
            print(f"API Response: {resp.status_code} - {resp.text[:200] if resp.text else 'empty'}")
            resp.raise_for_status()
        except Exception as e:
            print(f"Failed to update API: {e}")

    # Step A: Setup Folder
    job_dir = os.path.join("data", "jobs", job_id)
    export_dir = os.path.join(job_dir, "exports", export_id)
    logs_dir = os.path.join(export_dir, "logs")
    
    os.makedirs(export_dir, exist_ok=True)
    os.makedirs(logs_dir, exist_ok=True)
    
    # Redirect stdout/stderr to log file (basic implementation)
    # For now, we'll just print to stdout, which parent process might capture?
    # Or write to file explicitly as requested?
    log_file = os.path.join(logs_dir, "export.log")
    
    def log(msg):
        timestamp = time.strftime("[%Y-%m-%d %H:%M:%S]")
        line = f"{timestamp} {msg}"
        print(line)
        with open(log_file, "a", encoding="utf-8") as f:
            f.write(line + "\n")

    log(f"Initialized export {export_id}")

    try:
        # Step B: Update state to EXPORTING
        update_status("EXPORTING", 5, "Starting export...")
        
        # Step B.1: Fetch Clip Details
        # We need startSec and endSec.
        # Calling GET /api/jobs/{jobId}/clips
        clips_url = f"{api_base_url}/api/jobs/{job_id}/clips"
        log(f"Fetching clips from {clips_url}")
        resp = requests.get(clips_url)
        resp.raise_for_status()
        data = resp.json()
        clips = data.get("clips", [])
        
        target_clip = next((c for c in clips if c["id"] == clip_id), None)
        if not target_clip:
            raise Exception(f"Clip {clip_id} not found in job {job_id}")
            
        start_sec = target_clip["startSec"]
        end_sec = target_clip["endSec"]
        log(f"Found clip: {start_sec}s - {end_sec}s")

        # Step C: Trim Clip
        source_path = os.path.join(job_dir, "source", "source.mp4")
        if not os.path.exists(source_path):
            raise Exception(f"Source file not found at {source_path}")
            
        clip_raw_path = os.path.join(export_dir, "clip_raw.mp4")
        
        update_status("EXPORTING", 10, "Trimming clip...")
        trim_success = Edit.crop_video(source_path, clip_raw_path, start_sec, end_sec)
        
        if not trim_success or not os.path.exists(clip_raw_path):
             raise Exception("Trimming operation failed")
             
        log("Trimming complete")
        
        # Step D: Convert to 9:16
        update_status("EXPORTING", 40, "Cropping to 9:16...")
        
        # Intermediate file for video only (no audio)
        clip_vertical_no_audio = os.path.join(export_dir, "clip_vertical_no_audio.mp4")
        clip_vertical_path = os.path.join(export_dir, "clip_vertical.mp4")
        
        # 1. Crop (No Audio)
        def on_crop_progress(pct):
            # Map 0-1.0 to 40-75%
            total_prog = 40 + int(pct * 35)
            # Update only every 5%
            if total_prog % 5 == 0:
                 update_status("EXPORTING", total_prog, f"Cropping to 9:16... {int(pct*100)}%")

        FaceCrop.crop_to_vertical(clip_raw_path, clip_vertical_no_audio, progress_callback=on_crop_progress)
        
        if not os.path.exists(clip_vertical_no_audio):
             raise Exception("FaceCrop failed to create output")
             
        log("FaceCrop (video) complete")
        
        # 2. Add Audio back
        update_status("EXPORTING", 75, "Processing Audio...")
        FaceCrop.combine_videos(clip_raw_path, clip_vertical_no_audio, clip_vertical_path)
        
        # Cleanup intermediate no-audio file
        if os.path.exists(clip_vertical_no_audio):
            os.remove(clip_vertical_no_audio)
            
        if not os.path.exists(clip_vertical_path):
            raise Exception("Audio merge failed")

        log("9:16 conversion complete")

        # Step E: Finalize
        update_status("EXPORTING", 90, "Finalizing...")
        final_path = os.path.join(export_dir, "final.mp4")
        shutil.copy2(clip_vertical_path, final_path)
        
        file_size = os.path.getsize(final_path)
        
        # Step F: Done
        assets = [
            {"kind": "EXPORT_MP4", "path": final_path, "bytes": file_size}
        ]
        
        update_status("DONE", 100, "Export ready", output_path=final_path, assets=assets)
        log("Export Finished Successfully")

    except Exception as e:
        log(f"CRITICAL FAILURE: {traceback.format_exc()}")
        update_status("FAILED", 0, "Export failed", error=str(e))
        sys.exit(1)
