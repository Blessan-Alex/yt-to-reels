import sys
print(f"Python executable: {sys.executable}")
try:
    import moviepy.editor
    print("moviepy imported successfully")
except ImportError as e:
    print(f"moviepy failed: {e}")

try:
    from faster_whisper import WhisperModel
    print("faster_whisper imported successfully")
except ImportError as e:
    print(f"faster_whisper failed: {e}")
