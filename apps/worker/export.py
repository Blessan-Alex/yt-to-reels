import os
import sys
import time
import requests
import json
import traceback
import shutil
from utils import Edit, FaceCrop, Subtitles
from utils.ffmpeg_crop import apply_manual_crop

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
    derived_dir = os.path.join(export_dir, "derived")
    
    os.makedirs(export_dir, exist_ok=True)
    os.makedirs(logs_dir, exist_ok=True)
    os.makedirs(derived_dir, exist_ok=True)
    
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
        include_subtitles = target_clip.get("includeSubtitles", True)
        log(f"Found clip: {start_sec}s - {end_sec}s, subtitles={include_subtitles}")

        # Step C: Trim Clip (0-15%)
        source_path = os.path.join(job_dir, "source", "source.mp4")
        if not os.path.exists(source_path):
            raise Exception(f"Source file not found at {source_path}")
            
        clip_raw_path = os.path.join(export_dir, "clip_raw.mp4")
        
        update_status("EXPORTING", 10, "Trimming clip...")
        trim_success = Edit.crop_video(source_path, clip_raw_path, start_sec, end_sec)
        
        if not trim_success or not os.path.exists(clip_raw_path):
             raise Exception("Trimming operation failed")
             
        log("Trimming complete")
        
        # Step D: Convert to 9:16 (15-70%)
        clip_vertical_path = os.path.join(export_dir, "clip_vertical.mp4")
        
        # Read crop settings
        crop_mode = target_clip.get("cropMode", "AUTO")
        crop_x = target_clip.get("cropX")
        crop_zoom = target_clip.get("cropZoom", 1.0)
        
        log(f"Crop config: mode={crop_mode}, x={crop_x}, zoom={crop_zoom}")

        if crop_mode == "MANUAL" and crop_x is not None:
            # MANUAL PATH
            update_status("EXPORTING", 15, "Applying manual 9:16 crop...")
            log("Starting manual FFmpeg crop...")
            
            try:
                apply_manual_crop(clip_raw_path, clip_vertical_path, crop_x, crop_zoom)
                update_status("EXPORTING", 65, "Manual crop complete")
                log("Manual crop complete")
            except Exception as e:
                raise Exception(f"Manual crop failed: {str(e)}")
                
        else:
            # AUTO PATH (FaceCrop)
            update_status("EXPORTING", 15, "Auto face crop...")
            log("Starting Auto FaceCrop...")
            
            clip_vertical_no_audio = os.path.join(export_dir, "clip_vertical_no_audio.mp4")
            
            def on_crop_progress(pct):
                # Map 0-1.0 to 15-65%
                total_prog = 15 + int(pct * 50)
                if total_prog % 5 == 0:
                     update_status("EXPORTING", total_prog, f"Auto face crop... {int(pct*100)}%")

            FaceCrop.crop_to_vertical(clip_raw_path, clip_vertical_no_audio, progress_callback=on_crop_progress)
            
            if not os.path.exists(clip_vertical_no_audio):
                 raise Exception("FaceCrop failed to create output")
                 
            log("FaceCrop (video) complete")
            
            # Step E: Add Audio back (70-85%)
            update_status("EXPORTING", 70, "Processing Audio...")
            FaceCrop.combine_videos(clip_raw_path, clip_vertical_no_audio, clip_vertical_path)
            
            if os.path.exists(clip_vertical_no_audio):
                os.remove(clip_vertical_no_audio)
                
            if not os.path.exists(clip_vertical_path):
                raise Exception("Audio merge failed")

            log("9:16 conversion complete")

        # Step F: Subtitles (85-97%) - only if enabled
        final_source = clip_vertical_path  # Default: use vertical without subtitles
        
        if include_subtitles:
            update_status("EXPORTING", 85, "Burning subtitles...")
            log("Subtitle burn-in enabled, fetching transcript...")
            
            # Fetch transcript
            transcript_url = f"{api_base_url}/api/jobs/{job_id}/transcript"
            log(f"Fetching transcript from {transcript_url}")
            resp = requests.get(transcript_url)
            resp.raise_for_status()
            transcript_data = resp.json()
            segments = transcript_data.get("segments", [])
            log(f"Fetched {len(segments)} transcript segments")
            
            # Slice transcript to clip time window and convert to clip-local times
            clip_duration = end_sec - start_sec
            clip_segments = []
            
            for seg in segments:
                seg_start = seg.get("startSec", 0)
                seg_end = seg.get("endSec", 0)
                seg_text = seg.get("text", "").strip()
                
                # Include segment if it overlaps with clip window
                if seg_end > start_sec and seg_start < end_sec and seg_text:
                    # Convert to clip-local times
                    local_start = max(0, seg_start - start_sec)
                    local_end = min(clip_duration, seg_end - start_sec)
                    
                    clip_segments.append({
                        "start": round(local_start, 3),
                        "end": round(local_end, 3),
                        "text": seg_text
                    })
            
            log(f"Sliced to {len(clip_segments)} segments for clip window")
            
            # Save debug file
            transcript_slice_path = os.path.join(derived_dir, "transcript_slice.json")
            with open(transcript_slice_path, "w", encoding="utf-8") as f:
                json.dump({
                    "clipStart": start_sec,
                    "clipEnd": end_sec,
                    "clipDuration": clip_duration,
                    "segments": clip_segments
                }, f, indent=2)
            log(f"Saved transcript slice to {transcript_slice_path}")
            
            if clip_segments:
                # Convert to format expected by add_subtitles_to_video: [(text, start, end), ...]
                transcriptions = [(seg["text"], seg["start"], seg["end"]) for seg in clip_segments]
                
                clip_subtitled_path = os.path.join(export_dir, "clip_subtitled.mp4")
                
                update_status("EXPORTING", 90, "Rendering subtitles...")
                Subtitles.add_subtitles_to_video(
                    clip_vertical_path,
                    clip_subtitled_path,
                    transcriptions,
                    video_start_time=0  # Using clip-local times
                )
                
                if os.path.exists(clip_subtitled_path):
                    final_source = clip_subtitled_path
                    log("Subtitle burn-in complete")
                else:
                    log("WARNING: Subtitle burn-in failed, using video without subtitles")
            else:
                log("No transcript segments in clip window, skipping subtitles")
        else:
            log("Subtitles disabled for this clip")

        # Step G: Finalize (97-100%)
        update_status("EXPORTING", 97, "Finalizing...")
        final_path = os.path.join(export_dir, "final.mp4")
        shutil.copy2(final_source, final_path)
        
        file_size = os.path.getsize(final_path)
        
        # Step H: Done
        assets = [
            {"kind": "EXPORT_MP4", "path": final_path, "bytes": file_size}
        ]
        
        update_status("DONE", 100, "Export ready", output_path=final_path, assets=assets)
        log("Export Finished Successfully")

    except Exception as e:
        log(f"CRITICAL FAILURE: {traceback.format_exc()}")
        update_status("FAILED", 0, "Export failed", error=str(e))
        sys.exit(1)
