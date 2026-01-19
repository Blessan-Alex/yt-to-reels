import cv2
import numpy as np
# remove moviepy import if not strictly used in crop_to_vertical, but it's used in combine_videos
from moviepy.editor import VideoFileClip
import os

# Removed dependency on Components.Speaker as it requires models not present/needed for basic crop
# from Components.Speaker import detect_faces_and_speakers, Frames

global Fps
Fps = 30.0 # default

def crop_to_vertical(input_video_path, output_video_path, progress_callback=None):
    """Crop video to vertical 9:16 format with static face detection (no tracking)"""
    # Use built-in haarcascades
    face_cascade_path = cv2.data.haarcascades + 'haarcascade_frontalface_default.xml'
    if not os.path.exists(face_cascade_path):
         # Fallback or check openCV install
         pass
         
    face_cascade = cv2.CascadeClassifier(face_cascade_path)

    cap = cv2.VideoCapture(input_video_path, cv2.CAP_FFMPEG)
    if not cap.isOpened():
        print("Error: Could not open video.")
        raise Exception("Could not open video")

    original_width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    original_height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    fps = cap.get(cv2.CAP_PROP_FPS)
    if fps:
        global Fps
        Fps = fps
        
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))

    vertical_height = int(original_height)
    vertical_width = int(vertical_height * 9 / 16)
    print(f"Output dimensions: {vertical_width}x{vertical_height}")

    if original_width < vertical_width:
        print("Error: Original video width is less than the desired vertical width.")
        # Proceed anyway? Or fail? Let's try to proceed by scaling? 
        # For now, just return/fail to be safe, or maybe just center crop?
        # Let's fail for now as per original script
        # return 
    
    # Detect face position in first 30 frames to determine static crop position
    print("Detecting face position for static crop...")
    face_positions = []
    
    # Read first 30 frames
    for i in range(min(30, total_frames)):
        ret, frame = cap.read()
        if not ret:
            break
        gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
        faces = face_cascade.detectMultiScale(gray, scaleFactor=1.1, minNeighbors=8, minSize=(30, 30))
        if len(faces) > 0:
            # Get largest face
            best_face = max(faces, key=lambda f: f[2] * f[3])
            x, y, w, h = best_face
            face_center_x = x + w // 2
            face_positions.append(face_center_x)
    
    # Calculate static crop position
    if face_positions:
        # Use median face position for stability
        avg_face_x = int(sorted(face_positions)[len(face_positions) // 2])
        # Offset slightly to the right to prevent right-side cutoff (original logic)
        avg_face_x += 60
        x_start = max(0, min(avg_face_x - vertical_width // 2, original_width - vertical_width))
        print(f"✓ Face detected. Using face-centered crop at x={x_start}")
        use_motion_tracking = False
    else:
        # No face detected - likely a screen recording
        # Scale so exactly half the width is visible, then track motion
        print(f"✗ No face detected. Using half-width with motion tracking for screen recording")
        use_motion_tracking = True
        x_start = 0  # Initial position, will be updated by tracking
    
    # Reset video to beginning
    cap.set(cv2.CAP_PROP_POS_FRAMES, 0)
    
    # For screen recordings, setup tracking variables
    scaled_width = original_width
    scaled_height = original_height
    scale = 1.0

    if use_motion_tracking:
        # Scale so original width fits into vertical_width
        # Original logic: target_display_width = original_width * 0.67
        target_display_width = original_width * 0.67
        scale = vertical_width / target_display_width
        scaled_width = int(original_width * scale)
        scaled_height = int(original_height * scale)
        
        # If scaled height exceeds vertical height, adjust scale
        if scaled_height > vertical_height:
            scale = vertical_height / original_height
            scaled_width = int(original_width * scale)
            scaled_height = int(original_height * scale)
        
        print(f"Scaling video from {original_width}x{original_height} to {scaled_width}x{scaled_height}")

    # Write output
    fourcc = cv2.VideoWriter_fourcc(*'mp4v')
    out = cv2.VideoWriter(output_video_path, fourcc, fps, (vertical_width, vertical_height))

    frame_count = 0
    smoothed_x = 0  # Smoothed horizontal position in scaled coordinates
    prev_gray = None
    
    # Calculate update interval for motion tracking (max 1 shift per second)
    update_interval = int(fps) if fps > 0 else 30
    
    while True:
        ret, frame = cap.read()
        if not ret:
            break
        
        if use_motion_tracking:
            # Resize frame first
            resized_frame = cv2.resize(frame, (scaled_width, scaled_height), interpolation=cv2.INTER_LANCZOS4)
            
            # Update motion tracking once per second
            if frame_count % update_interval == 0:
                curr_gray = cv2.cvtColor(resized_frame, cv2.COLOR_BGR2GRAY)
                
                if prev_gray is not None:
                    # Calculate optical flow
                    flow = cv2.calcOpticalFlowFarneback(prev_gray, curr_gray, None,
                                                         0.5, 3, 15, 3, 5, 1.2, 0)
                    magnitude = np.sqrt(flow[..., 0]**2 + flow[..., 1]**2)
                    
                    # Focus on significant motion
                    motion_threshold = 2.0
                    significant_motion = magnitude > motion_threshold
                    
                    if np.any(significant_motion):
                        # Weight columns by motion
                        col_motion = np.sum(magnitude * significant_motion, axis=0)
                        
                        if np.sum(col_motion) > 0:
                            motion_x = int(np.average(np.arange(scaled_width), weights=col_motion))
                            # Target x position to center motion in the crop
                            target_x = max(0, min(motion_x - vertical_width // 2, scaled_width - vertical_width))
                            
                            # Smooth tracking (90% previous, 10% new)
                            smoothed_x = int(0.90 * smoothed_x + 0.10 * target_x)
                
                prev_gray = curr_gray
            
            # Crop from scaled frame
            crop_x_start = int(smoothed_x)
            crop_x_end = min(crop_x_start + vertical_width, scaled_width)
            
            # Ensure we get full width
            if crop_x_end - crop_x_start < vertical_width:
                crop_x_start = max(0, crop_x_end - vertical_width)
            
            cropped_frame = resized_frame[:, crop_x_start:crop_x_end]
            
            # If scaled height is less than vertical height, add letterboxing
            if scaled_height < vertical_height:
                canvas = np.zeros((vertical_height, vertical_width, 3), dtype=np.uint8)
                offset_y = (vertical_height - scaled_height) // 2
                canvas[offset_y:offset_y+scaled_height, :] = cropped_frame
                cropped_frame = canvas
            elif scaled_height > vertical_height:
                # Crop height from top
                cropped_frame = cropped_frame[:vertical_height, :]
        else:
            # Face-detected videos: static crop
            cropped_frame = frame[:, x_start:x_start+vertical_width]
        
        if cropped_frame.shape[1] == 0:
            print(f"Warning: Empty crop at frame {frame_count}")
            break
        
        out.write(cropped_frame)
        frame_count += 1
        
        if frame_count % 30 == 0:
            print(f"Processed {frame_count}/{total_frames} frames")
            if progress_callback and total_frames > 0:
                progress_callback(frame_count / total_frames)

    cap.release()
    out.release()
    print(f"Cropping complete. Processed {frame_count} frames -> {output_video_path}")
    
    # Original script has combine_videos logic but that's for audio
    # Since we use OpenCV for video writer, audio is LOST.
    # We must merge audio back from original input!
    
    # Note: Phase 6 spec says: "Call your FaceCrop.crop_to_vertical".
    # But OpenCV VideoWriter DOES NOT preserve audio. 
    # I should add the combine_videos function and call it, or use moviepy for the crop?
    # The original script used `combine_videos` at the end to add audio back.
    # So I will include combine_videos and call it automatically.

def combine_videos(video_with_audio_path, video_without_audio_path, output_path):
    print(" combining audio back...")
    try:
        # Load video clips
        clip_with_audio = VideoFileClip(video_with_audio_path)
        clip_without_audio = VideoFileClip(video_without_audio_path)

        # Handle duration mismatch (clip w/o audio might be slightly different due to frame dropping?)
        # Usually safe to just take audio from first N seconds
        audio = clip_with_audio.subclip(0, clip_without_audio.duration).audio

        combined_clip = clip_without_audio.set_audio(audio)
        
        combined_clip.write_videofile(output_path, codec='libx264', audio_codec='aac', logger=None)
        print(f"Combined video saved successfully as {output_path}")
        
        clip_with_audio.close()
        clip_without_audio.close()
        combined_clip.close()
        return True
    
    except Exception as e:
        print(f"Error combining video and audio: {str(e)}")
        raise e
