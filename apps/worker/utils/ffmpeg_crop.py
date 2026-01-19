import subprocess
import json
import os

def get_video_dimensions(video_path):
    """Get video width and height using ffprobe."""
    cmd = [
        'ffprobe', '-v', 'error',
        '-select_streams', 'v:0',
        '-show_entries', 'stream=width,height',
        '-of', 'json',
        video_path
    ]
    # Ensure full path to ffprobe if needed, or rely on PATH
    # Using shell=True for Windows compatibility if strict execution fails across envs, 
    # but separate args safer. Trying direct execution first.
    try:
        result = subprocess.run(cmd, capture_output=True, text=True, check=True)
        data = json.loads(result.stdout)
        stream = data['streams'][0]
        return int(stream['width']), int(stream['height'])
    except Exception as e:
        print(f"Error checking dimensions for {video_path}: {e}")
        raise

def calculate_crop_params(width, height, crop_x, crop_zoom=1.0):
    """Calculate FFmpeg crop parameters for 9:16 vertical output."""
    # Base crop width for 9:16 aspect at zoom=1
    # 9:16 means width = height * 9 / 16
    crop_width = round(height * 9 / 16)
    
    # Apply zoom: zoom > 1 means smaller crop area (zoomed in)
    # Actually, cropZoom usually means "scale factor". 
    # Spec says: "cropZoom increases crop width? careful" -> "Zoom should reduce crop area (zoom in)"
    # CW = round(CW0 / cropZoom)
    
    crop_width = round(crop_width / crop_zoom)
    
    # Ensure crop width doesn't exceed video width
    crop_width = min(crop_width, width)
    
    # Crop height is full height (unless we want to zoom vertically too? Spec says keep CH=H)
    # Actually if we zoom in, we probably want to maintain 9:16 aspect ratio of the CROP box.
    # If we only reduce width, we change aspect ratio? 
    # Wait, output must be 9:16.
    # If we zoom in, we are taking a smaller chunk of the original image?
    # Spec "Simplest MVP: implement only horizontal framing (cropZoom locked to 1.0)"
    # But later spec says "Zoom should reduce crop area".
    # Let's stick to MVP: CH = H.
    crop_height = height
    
    # Calculate x position from normalized cropX (center of crop)
    # cropX is center, 0.0 left .. 1.0 right
    x_center = crop_x * width
    x1 = round(x_center - crop_width / 2)
    
    # Clamp to valid range
    x1 = max(0, min(x1, width - crop_width))
    y1 = 0
    
    return crop_width, crop_height, x1, y1

def apply_manual_crop(input_path, output_path, crop_x, crop_zoom=1.0):
    """Apply manual 9:16 crop using FFmpeg."""
    width, height = get_video_dimensions(input_path)
    cw, ch, x1, y1 = calculate_crop_params(width, height, crop_x, crop_zoom)
    
    print(f"Manual Crop: {width}x{height} -> crop={cw}:{ch}:{x1}:{y1} (zoom={crop_zoom})")
    
    cmd = [
        'ffmpeg', '-y', '-i', input_path,
        '-vf', f'crop={cw}:{ch}:{x1}:{y1}',
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18',
        '-c:a', 'aac', '-b:a', '192k',
        output_path
    ]
    
    subprocess.run(cmd, check=True)
    return True
