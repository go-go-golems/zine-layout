import React, { useRef, useEffect } from 'react';
import type { PageLayoutResolvedSettings } from './PageLayoutPreview';

interface SplitGeometry {
  source_x: number;
  source_y: number;
  source_w: number;
  source_h: number;
  dest_w: number;
  dest_h: number;
}

interface SpreadGeometry {
  center_x: number;
  gutter_width_px: number;
  overlap_px: number;
  left_page: SplitGeometry;
  right_page: SplitGeometry;
}

interface PageSpreadSplitPreviewProps {
  fullPageCanvas: HTMLCanvasElement | null;
  spreadGeometry: SpreadGeometry;
  side: 'left' | 'right';
  settings: PageLayoutResolvedSettings;
  className?: string;
  maxSizePx?: number;
}

export const PageSpreadSplitPreview: React.FC<PageSpreadSplitPreviewProps> = ({
  fullPageCanvas,
  spreadGeometry,
  side,
  settings,
  className = '',
  maxSizePx = 400,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !spreadGeometry) {
      console.log(`[PageSpreadSplitPreview] Missing canvas or geometry for ${side} page`);
      return;
    }
    
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const splitGeom = side === 'left' ? spreadGeometry.left_page : spreadGeometry.right_page;
    const { source_x, source_y, source_w, source_h, dest_w, dest_h } = splitGeom;

    console.log(`[PageSpreadSplitPreview] Rendering ${side} page`);
    console.log('  Source:', { x: source_x, y: source_y, w: source_w, h: source_h });
    console.log('  Dest:', { w: dest_w, h: dest_h });
    console.log('  Full canvas:', fullPageCanvas ? 'available' : 'null');

    // Set canvas size
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(dest_w * dpr));
    canvas.height = Math.max(1, Math.round(dest_h * dpr));
    canvas.style.width = '100%';
    canvas.style.height = '100%';

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // White background
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, dest_w, dest_h);

    // Draw the cropped portion from the full page canvas
    if (fullPageCanvas && source_w > 0 && source_h > 0 && dest_w > 0 && dest_h > 0) {
      try {
        console.log(`[PageSpreadSplitPreview] Drawing ${side} page from full canvas`);
        ctx.drawImage(
          fullPageCanvas,
          source_x,
          source_y,
          source_w,
          source_h,
          0,
          0,
          dest_w,
          dest_h
        );
      } catch (err) {
        console.error(`Failed to draw ${side} page:`, err);
      }
    } else {
      console.log(`[PageSpreadSplitPreview] Cannot draw ${side} page - missing canvas or invalid dimensions`);
    }

    // Draw gutter overlap marker (dashed line at the gutter edge)
    const gutterOverlapPx = settings.gutterOverlapIn * settings.dpi;
    ctx.save();
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.6)';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 4]);
    
    if (side === 'left') {
      // Mark at right edge (where it would bind)
      const lineX = dest_w - 1;
      ctx.beginPath();
      ctx.moveTo(lineX, 0);
      ctx.lineTo(lineX, dest_h);
      ctx.stroke();
    } else {
      // Mark at left edge (where it would bind)
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, dest_h);
      ctx.stroke();
    }
    ctx.restore();

    // Optional: Draw page border
    ctx.save();
    ctx.strokeStyle = '#9ca3af';
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, dest_w - 1, dest_h - 1);
    ctx.restore();

  }, [fullPageCanvas, spreadGeometry, side, settings]);

  const splitGeom = side === 'left' ? spreadGeometry.left_page : spreadGeometry.right_page;
  const containerStyle: React.CSSProperties = {
    maxWidth: `${maxSizePx}px`,
    aspectRatio: splitGeom.dest_w && splitGeom.dest_h 
      ? `${splitGeom.dest_w} / ${splitGeom.dest_h}`
      : undefined,
  };

  return (
    <div className={`w-full ${className}`} style={containerStyle}>
      <canvas ref={canvasRef} className="block w-full h-full" />
    </div>
  );
};

