import subprocess
import os
import tempfile

def format_ass_time(seconds):
    """Convert seconds to ASS timestamp format: H:MM:SS.cc"""
    hours = int(seconds // 3600)
    minutes = int((seconds % 3600) // 60)
    secs = int(seconds % 60)
    centiseconds = int((seconds % 1) * 100)
    return f"{hours}:{minutes:02d}:{secs:02d}.{centiseconds:02d}"

def generate_ass_file(transcriptions, output_path, video_width=1080, video_height=1920):
    """
    Generate an ASS subtitle file from transcriptions.
    
    Args:
        transcriptions: List of (text, start, end) tuples with clip-local times
        output_path: Path to write the .ass file
        video_width: Video width for positioning
        video_height: Video height for positioning
    """
    # Calculate font size (5% of video height)
    fontsize = int(video_height * 0.045)
    
    # Margin from bottom (10% of height)
    margin_bottom = int(video_height * 0.10)
    
    # ASS header with styling
    ass_content = f"""[Script Info]
Title: Subtitles
ScriptType: v4.00+
PlayResX: {video_width}
PlayResY: {video_height}
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Arial,{fontsize},&H00FFFFFF,&H000000FF,&H00000000,&H80000000,1,0,0,0,100,100,0,0,1,3,0,2,20,20,{margin_bottom},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    
    # Add dialogue events
    for text, start, end in transcriptions:
        clean_text = text.strip()
        if not clean_text:
            continue
        
        # Escape special ASS characters
        escaped_text = clean_text.replace("\\", "\\\\").replace("{", "\\{").replace("}", "\\}")
        
        start_time = format_ass_time(start)
        end_time = format_ass_time(end)
        
        ass_content += f"Dialogue: 0,{start_time},{end_time},Default,,0,0,0,,{escaped_text}\n"
    
    # Write ASS file
    with open(output_path, 'w', encoding='utf-8') as f:
        f.write(ass_content)
    
    print(f"Generated ASS file: {output_path}")
    return output_path

def add_subtitles_to_video(input_video, output_video, transcriptions, video_start_time=0):
    """
    Add subtitles to video using FFmpeg with ASS subtitles.
    
    Args:
        input_video: Path to input video file
        output_video: Path to output video file
        transcriptions: List of (text, start, end) tuples with clip-local times
        video_start_time: Start time offset (use 0 for clip-local times)
    """
    if not transcriptions:
        print("No transcriptions provided, copying video without subtitles")
        import shutil
        shutil.copy2(input_video, output_video)
        return
    
    # Process transcriptions (adjust for video_start_time if needed)
    processed_transcriptions = []
    for text, start, end in transcriptions:
        adjusted_start = max(0, start - video_start_time)
        adjusted_end = end - video_start_time
        if adjusted_end > 0 and text.strip():
            processed_transcriptions.append((text.strip(), adjusted_start, adjusted_end))
    
    if not processed_transcriptions:
        print("No valid transcription segments after processing")
        import shutil
        shutil.copy2(input_video, output_video)
        return
    
    # Get video dimensions using ffprobe
    probe_cmd = [
        'ffprobe', '-v', 'error',
        '-select_streams', 'v:0',
        '-show_entries', 'stream=width,height',
        '-of', 'csv=p=0',
        input_video
    ]
    
    try:
        result = subprocess.run(probe_cmd, capture_output=True, text=True, check=True)
        width, height = map(int, result.stdout.strip().split(','))
        print(f"Video dimensions: {width}x{height}")
    except Exception as e:
        print(f"Could not probe video dimensions: {e}, using defaults")
        width, height = 1080, 1920
    
    # Create temp ASS file in same directory as output
    output_dir = os.path.dirname(output_video) or '.'
    ass_path = os.path.join(output_dir, 'subtitles.ass')
    
    # Generate ASS file
    generate_ass_file(processed_transcriptions, ass_path, width, height)
    
    print(f"Burning {len(processed_transcriptions)} subtitle segments using FFmpeg+ASS...")
    
    # Escape the ASS path for FFmpeg filter (Windows paths need special handling)
    # Replace backslashes and colons for FFmpeg filter syntax
    ass_path_escaped = ass_path.replace('\\', '/').replace(':', '\\:')
    
    # Run FFmpeg with subtitles filter
    ffmpeg_cmd = [
        'ffmpeg', '-y',
        '-i', input_video,
        '-vf', f"subtitles='{ass_path_escaped}'",
        '-c:v', 'libx264',
        '-crf', '18',
        '-preset', 'veryfast',
        '-c:a', 'copy',
        output_video
    ]
    
    print(f"Running FFmpeg: {' '.join(ffmpeg_cmd)}")
    
    try:
        result = subprocess.run(ffmpeg_cmd, capture_output=True, text=True, timeout=300)
        if result.returncode != 0:
            print(f"FFmpeg stderr: {result.stderr[-2000:] if result.stderr else 'none'}")
            raise Exception(f"FFmpeg failed with code {result.returncode}")
        print(f"✓ Subtitles burned successfully -> {output_video}")
    except subprocess.TimeoutExpired:
        raise Exception("FFmpeg subtitle burn-in timed out (>5 minutes)")
    except Exception as e:
        print(f"FFmpeg subtitle burn-in failed: {e}")
        # Clean up ASS file on failure
        if os.path.exists(ass_path):
            os.remove(ass_path)
        raise
    finally:
        # Clean up ASS file
        if os.path.exists(ass_path):
            os.remove(ass_path)
