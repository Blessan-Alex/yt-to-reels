import React, { useEffect, useRef, useState, useCallback } from 'react';

type FramingOverlayProps = {
    cropX: number; // 0.0 to 1.0
    cropMode: 'AUTO' | 'MANUAL';
    onChange: (newCropX: number) => void;
    onSave: () => void;
    onReset: () => void;
};

export const FramingOverlay: React.FC<FramingOverlayProps> = ({
    cropX,
    cropMode,
    onChange,
    onSave,
    onReset,
}) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const dragRef = useRef<{ startX: number; startCropX: number } | null>(null);
    const [isDragging, setIsDragging] = useState(false);

    // Compute styles for the overlay elements
    // We assume the parent container has the exact aspect ratio of the displayed video
    // (EditorShell handles this wrapper)

    const getCropFrameStyles = (currentCropX: number) => {
        // Crop width is height * 9/16, but in % relative to container width?
        // No, easier to work in % from the start.
        // If container matches video, aspect ratio is known on runtime but not here.
        // Wait, spec says "cropFrameW = containerH * 9/16".
        // CSS alone is hard if aspect ratio varies.
        // We need JS to know dimensions.
        return {};
    };

    const [dimensions, setDimensions] = useState<{ width: number; height: number; cropWidth: number } | null>(null);

    const updateDimensions = useCallback(() => {
        if (!containerRef.current) return;
        const { width, height } = containerRef.current.getBoundingClientRect();

        // Target 9:16 aspect ratio relative to height
        // height is 100% of video height
        // crop height = video height
        // crop width = video height * 9 / 16
        const cropWidth = height * (9 / 16);

        setDimensions({ width, height, cropWidth });
    }, []);

    useEffect(() => {
        updateDimensions();
        window.addEventListener('resize', updateDimensions);
        return () => window.removeEventListener('resize', updateDimensions);
    }, [updateDimensions]);

    // Handle Drag
    const handlePointerDown = (e: React.PointerEvent) => {
        e.preventDefault();
        e.stopPropagation(); // Prevent video play/pause

        if (!dimensions) return;

        setIsDragging(true);
        dragRef.current = {
            startX: e.clientX,
            startCropX: cropX,
        };

        // Capture pointer
        (e.target as Element).setPointerCapture(e.pointerId);
    };

    const handlePointerMove = (e: React.PointerEvent) => {
        if (!isDragging || !dragRef.current || !dimensions) return;

        e.preventDefault();

        const deltaX = e.clientX - dragRef.current.startX;
        // Convert delta pixels to processed cropX delta
        // cropX is normalized 0..1
        // xCenterPx = cropX * width
        // newCenterPx = xCenterPx + deltaX
        // newCropX = newCenterPx / width

        const deltaCropX = deltaX / dimensions.width;
        let newCropX = dragRef.current.startCropX + deltaCropX;

        // Clamp
        // cropWidth in normalized units
        const cropWidthNorm = dimensions.cropWidth / dimensions.width;
        const halfCrop = cropWidthNorm / 2;

        // Center must be between [halfCrop, 1 - halfCrop]
        // Actually spec says x1 = xCenter - CW/2 checked against 0..W-CW
        // So xCenter must be in [CW/2, W - CW/2]
        // Normalized: [halfCrop, 1 - halfCrop]

        newCropX = Math.max(halfCrop, Math.min(newCropX, 1 - halfCrop));

        onChange(newCropX);
    };

    const handlePointerUp = (e: React.PointerEvent) => {
        if (isDragging) {
            setIsDragging(false);
            dragRef.current = null;
            (e.target as Element).releasePointerCapture(e.pointerId);
        }
    };

    // Keyboard Nudge
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (!dimensions) return;

            // Only if we suspect focus is near? Or global?
            // Global might interfere. Let's rely on user clicking overlay to focus?
            // Actually, best to attach to window if this component is mounted only when active.

            let delta = 0;
            if (e.key === 'ArrowLeft') delta = -0.01;
            if (e.key === 'ArrowRight') delta = 0.01;

            if (delta !== 0) {
                if (e.shiftKey) delta *= 5;
                e.preventDefault(); // Stop video seek
                e.stopPropagation();

                const cropWidthNorm = dimensions.cropWidth / dimensions.width;
                const halfCrop = cropWidthNorm / 2;
                let newCropX = cropX + delta;
                newCropX = Math.max(halfCrop, Math.min(newCropX, 1 - halfCrop));

                onChange(newCropX);
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [dimensions, cropX, onChange]);

    if (!dimensions) return <div ref={containerRef} className="absolute inset-0 z-20" />;

    // Render logic
    const { width, height, cropWidth } = dimensions;
    const leftPx = (cropX * width) - (cropWidth / 2);

    return (
        <div
            ref={containerRef}
            className="absolute inset-0 z-20 select-none touch-none"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={handlePointerUp}
        >
            {/* Scrim Left */}
            <div
                className="absolute top-0 bottom-0 left-0 bg-black/60 backdrop-blur-[1px]"
                style={{ width: `${leftPx}px` }}
            />

            {/* Scrim Right */}
            <div
                className="absolute top-0 bottom-0 right-0 bg-black/60 backdrop-blur-[1px]"
                style={{ left: `${leftPx + cropWidth}px` }}
            />

            {/* Crop Frame */}
            <div
                className="absolute top-0 bottom-0 cursor-ew-resize group"
                style={{
                    left: `${leftPx}px`,
                    width: `${cropWidth}px`,
                    boxShadow: '0 0 0 1px rgba(255,255,255,0.3) inset'
                }}
            >
                {/* Border / Handles */}
                <div className="absolute inset-0 border-2 border-white/70 rounded-xl pointer-events-none"></div>

                {/* Center Guide (Subtle) */}
                <div className="absolute inset-x-0 top-0 bottom-0 border-r border-white/10 w-1/2 pointer-events-none"></div>

                {/* Safe Area Guides (Bottom) */}
                <div className="absolute inset-x-0 bottom-[15%] h-px bg-white/20 pointer-events-none"></div>
                <div className="absolute inset-x-0 bottom-[25%] h-px bg-white/20 pointer-events-none"></div>

                {/* Vertical Handles */}
                <div className="absolute top-1/2 -left-1 w-2 h-12 bg-white/80 rounded-full -translate-y-1/2 shadow-lg"></div>
                <div className="absolute top-1/2 -right-1 w-2 h-12 bg-white/80 rounded-full -translate-y-1/2 shadow-lg"></div>

                {/* Drag hint overlay on hover */}
                <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                    <span className="bg-black/50 text-white text-[10px] px-2 py-1 rounded-full backdrop-blur-sm pointer-events-none">
                        Drag to reframe
                    </span>
                </div>
            </div>

            {/* Controls Bar (Floating at bottom center of overlay?) 
                Or passed up to parent? 
                Let's put a small status pill at top center 
            */}
            <div className="absolute top-4 left-1/2 -translate-x-1/2 flex items-center gap-2 pointer-events-auto">
                <div className={`
                    px-3 py-1.5 rounded-full text-xs font-semibold shadow-lg backdrop-blur-md border flex items-center gap-2
                    ${cropMode === 'MANUAL'
                        ? 'bg-purple-500/90 text-white border-purple-400'
                        : 'bg-black/60 text-white border-white/20'}
                 `}>
                    <span className={`w-2 h-2 rounded-full ${cropMode === 'MANUAL' ? 'bg-white animate-pulse' : 'bg-green-400'}`}></span>
                    {cropMode === 'MANUAL' ? 'Manual Framing' : 'Auto Face Crop'}
                </div>

                {cropMode === 'MANUAL' && (
                    <>
                        <button
                            onClick={(e) => { e.stopPropagation(); onSave(); }}
                            className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold rounded-full shadow-lg transition-transform hover:scale-105 active:scale-95"
                        >
                            Save
                        </button>
                        <button
                            onClick={(e) => { e.stopPropagation(); onReset(); }}
                            className="p-1.5 bg-white/10 hover:bg-white/20 text-white rounded-full backdrop-blur-md transition-colors"
                            title="Reset to Auto"
                        >
                            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                            </svg>
                        </button>
                    </>
                )}
            </div>
        </div>
    );
};
