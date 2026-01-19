import os
import ffmpeg
from pytubefix import YouTube

def download_youtube_video_to_path(url: str, output_mp4_path: str, quality: str = None) -> str:
    """
    Downloads YouTube video and writes exactly to output_mp4_path.
    Args:
        url: YouTube URL
        output_mp4_path: Full path to write final MP4
        quality: Optional quality string (e.g. "1080p", "720p"). If None, picks best.
    """
    # Ensure parent directory exists
    os.makedirs(os.path.dirname(output_mp4_path), exist_ok=True)

    print(f"Initializing download for: {url}")
    if quality:
        print(f"Target Quality: {quality}")
        
    yt = YouTube(url)

    # Filter streams
    # 1. Video
    video_query = yt.streams.filter(type="video")
    
    video_stream = None
    if quality:
        # Try finding exact match
        # pytube resolution is string like "1080p"
        # We try to match exactly, if not found, fallback to best
        video_stream = video_query.filter(res=quality).first()
        if not video_stream:
             print(f"Warning: Quality {quality} not found. Fallback to best available.")
    
    if not video_stream:
        # Best available
        video_stream = video_query.order_by('resolution').desc().first()
    
    # 2. Audio: content only
    audio_stream = yt.streams.filter(only_audio=True).first()

    if not video_stream:
        raise Exception("No video stream found")

    print(f"Selected video stream: {video_stream.resolution} (Progressive: {video_stream.is_progressive})")

    # Define temp paths relative to output
    base_dir = os.path.dirname(output_mp4_path)
    temp_video_path = os.path.join(base_dir, "temp_video_raw.mp4")
    temp_audio_path = os.path.join(base_dir, "temp_audio_raw.mp4")     

    try:
        if video_stream.is_progressive:
            print("Downloading progressive stream...")
            video_stream.download(output_path=base_dir, filename="temp_progressive.mp4")
            
            # Rename to final
            if os.path.exists(output_mp4_path):
                os.remove(output_mp4_path)
            os.rename(os.path.join(base_dir, "temp_progressive.mp4"), output_mp4_path)
            
        else:
            # Adaptive case: download separate and merge
            print("Downloading adaptive video stream...")
            video_file = video_stream.download(output_path=base_dir, filename="temp_video_raw.mp4")
            
            print("Downloading audio stream...")
            audio_file = audio_stream.download(output_path=base_dir, filename="temp_audio_raw.mp4")

            print("Merging video and audio...")
            
            input_video = ffmpeg.input(video_file)
            input_audio = ffmpeg.input(audio_file)
            
            ffmpeg.output(input_video, input_audio, output_mp4_path, vcodec='libx264', acodec='aac').run(overwrite_output=True)
            
            # Cleanup temp
            if os.path.exists(video_file):
                os.remove(video_file)
            if os.path.exists(audio_file):
                os.remove(audio_file)

        print(f"Download complete: {output_mp4_path}")
        return output_mp4_path

    except Exception as e:
        print(f"Download failed: {e}")
        # Cleanup temp files on failure
        if os.path.exists(temp_video_path):
             try: os.remove(temp_video_path)
             except: pass
        if os.path.exists(temp_audio_path):
             try: os.remove(temp_audio_path)
             except: pass
        raise e
