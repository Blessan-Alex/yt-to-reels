from moviepy.video.io.VideoFileClip import VideoFileClip
from moviepy.editor import VideoFileClip
import subprocess
import os

def extractAudio(video_path, audio_path="audio.wav"):
    try:
        video_clip = VideoFileClip(video_path)
        video_clip.audio.write_audiofile(audio_path)
        video_clip.close()
        print(f"Extracted audio to: {audio_path}")
        return audio_path
    except Exception as e:
        print(f"An error occurred while extracting audio: {e}")
        return None


def crop_video(input_file, output_file, start_time, end_time):
    print(f"Trimming video {input_file} -> {output_file} ({start_time}-{end_time})")
    try:
        with VideoFileClip(input_file) as video:
            # Ensure end_time doesn't exceed video duration
            if video.duration and end_time > video.duration:
                 # Small buffer to avoid edge cases if barely over
                if end_time > video.duration + 1.0:
                     print(f"Warning: Requested end time ({end_time}s) exceeds video duration ({video.duration}s). Capping.")
                end_time = video.duration - 0.1

            cropped_video = video.subclip(start_time, end_time)
            # Use appropriate codec and preset for speed vs quality
            # strict=False allows for slightly malformed timestamps from generic edits
            cropped_video.write_videofile(output_file, codec='libx264', audio_codec='aac', logger=None)
        return True
    except Exception as e:
        print(f"Error trimming video: {e}")
        raise e
